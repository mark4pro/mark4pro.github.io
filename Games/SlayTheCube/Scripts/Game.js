//Slay The Cube, running on Evil Engine
//Get to the ammo without an enemy cube touching you, then your bullets slay them.
//The enemies only move while you do.
const version = "V2.0.0"; //keep in step with package.json (tools/build.mjs checks)

//The game happens on the old 500x300 field, drawn this many times bigger (the screen is 1000x600 for the menus)
const view = 2;

//Saved settings, as JSON in localStorage
const save = {
	"get": (key, def=null) => {
		try {
			const raw = localStorage.getItem(key);
			return (raw == null) ? def : JSON.parse(raw);
		} catch (e) {
			return def;
		}
	},
	"set": (key, val) => {
		try {
			localStorage.setItem(key, JSON.stringify(val));
		} catch (e) {}
	},
	"num": (key, def=0, min=-Infinity, max=Infinity) => {
		const v = Number(save.get(key, def));
		return isNaN(v) ? def : clamp(v, min, max);
	}
};

/*
	Controls (Settings > Controls). Keyboard codes are KeyboardEvent.code values, saved as "Keybind_<name>".
	The controller is player 1's pad: moving is always the d-pad and left stick, the other buttons can be
	changed and are saved as "Pad_<name>", with the deadzone and which pad to use
*/
const controls = new function() {
	this.keyActions = [
		{"name": "Up", "label": "Move Up", "def": ["ArrowUp", "KeyW"]},
		{"name": "Down", "label": "Move Down", "def": ["ArrowDown", "KeyS"]},
		{"name": "Left", "label": "Move Left", "def": ["ArrowLeft", "KeyA"]},
		{"name": "Right", "label": "Move Right", "def": ["ArrowRight", "KeyD"]},
		{"name": "Continue", "label": "Continue / Select", "def": ["Space", "Enter"]},
		{"name": "Settings", "label": "Settings / Back", "def": ["Escape"]},
		{"name": "Perf", "label": "Performance Graphs", "def": ["Backslash"]} //the engine's own bind
	];
	for (const a of this.keyActions) {
		const saved = save.get("Keybind_" + a.name, null);
		const codes = Array.isArray(saved) ? saved : a.def.slice();
		if (en.keyBinder.getKey(a.name) == null) en.keyBinder.addKey(a.name, codes);
		else en.keyBinder.changeKey(a.name, codes);
	}
	this.getKeys = (name) => en.keyBinder.getKey(name).codes;
	this.setKeys = (name, codes) => {
		en.keyBinder.changeKey(name, codes);
		save.set("Keybind_" + name, codes);
	}
	this.resetKeys = () => {
		for (const a of this.keyActions) this.setKeys(a.name, a.def.slice());
	}
	this.keyPressed = (name) => en.keyBinder.wasPressed(name);

	this.padActions = [
		{"name": "Continue", "label": "Continue / Select", "def": "A"},
		{"name": "Settings", "label": "Settings", "def": "Start"},
		{"name": "Back", "label": "Back", "def": "B"}
	];
	this.pad = {};
	for (const a of this.padActions) {
		const saved = save.get("Pad_" + a.name, null);
		this.pad[a.name] = (typeof saved == "number") ? saved : padButton(a.def);
	}
	this.setPadButton = (name, b) => {
		this.pad[name] = padButton(b);
		save.set("Pad_" + name, this.pad[name]);
	}
	this.resetPad = () => {
		for (const a of this.padActions) this.setPadButton(a.name, a.def);
	}
	this.padPlayer = () => en.gamepads.player(1);
	this.padPressed = (name) => {
		const p = this.padPlayer();
		return p.connected && p.wasPressed(this.pad[name]);
	}
	this.padConnected = () => this.padPlayer().connected;

	this.padPlayer().deadzone = save.num("Pad_Deadzone", 0.2, 0, 0.9);
	this.setDeadzone = (dz) => {
		this.padPlayer().deadzone = dz;
		save.set("Pad_Deadzone", dz);
	}
	//null = the first pad that connects, otherwise that pad (0-3)
	const savedPad = save.get("Pad_Index", null);
	if (typeof savedPad == "number") en.gamepads.setPad(1, savedPad);
	this.setPadIndex = (i) => {
		en.gamepads.setPad(1, i);
		save.set("Pad_Index", i);
	}

	//Where the keys, d-pad and stick point together: -1, 0 or 1 on each axis
	this.direction = (out) => {
		const k = en.keyBinder;
		const p = this.padPlayer();
		let x = (k.isDown("Right") ? 1 : 0) - (k.isDown("Left") ? 1 : 0);
		let y = (k.isDown("Down") ? 1 : 0) - (k.isDown("Up") ? 1 : 0);
		if (p.connected) {
			x += (p.isDown("right") ? 1 : 0) - (p.isDown("left") ? 1 : 0) + Math.round(p.left.x);
			y += (p.isDown("down") ? 1 : 0) - (p.isDown("up") ? 1 : 0) + Math.round(p.left.y);
		}
		out.x = clamp(x, -1, 1);
		out.y = clamp(y, -1, 1);
		return out;
	}

	//Readable names for the menus and hints
	const padNames = ["A", "B", "X", "Y", "L1", "R1", "L2", "R2", "Select", "Start", "L3", "R3", "Up", "Down", "Left", "Right", "Home"];
	this.padButtonName = (b) => padNames[b] || ("Button " + b);
	this.keyName = (code) => {
		if (code == null) return "-";
		if (code == "Escape") return "Esc";
		return code.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Arrow/, "").replace(/^Numpad/, "Num ");
	}
	//What to press for an action: the controller's button while one is plugged in, otherwise the first key
	this.hintName = (name) => (this.padConnected() && this.pad[name] != undefined) ? this.padButtonName(this.pad[name]) : this.keyName(this.getKeys(name)[0]);
}();

//The old game moved everything a few px every 10ms, so the logic still runs in fixed 10ms ticks
const tickTime = 0.01;
const maxTicks = 10; //per frame, so a long stall doesn't fast forward the game
const speed = {"player": 2.5, "enemy": 2, "bullet": 2, "bounce": 1}; //px per tick
const colors = {"wall": "darkred", "gap": "black", "player": "red", "enemies": ["blue", "purple"], "ammo": "lightblue", "bullet": "orange", "text": "white"};
const font = "Consolas, monospace";

const rect = (x=0, y=0, w=0, h=0) => ({"x": x, "y": y, "w": w, "h": h});
const rects = (list=[]) => list.map(r => rect(...r));
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/*
	Levels, in px on the 500x300 field ([x, y, w, h] from the top left)
		walls: block everything
		enemyWalls: drawn like walls, but only block enemies
		playerWalls: not drawn, only block the player (the secret passage through an enemyWall)
		gaps: drawn in the background color over the walls, hinting at a passage
		player, enemies, ammo: where they start (cubes are 30x30, the ammo 10x10)
*/
const levels = [
	{
		"walls": [[-8, 0, 10, 300], [498, 0, 10, 300], [0, 0, 500, 1], [0, 299, 500, 1], [250, 0, 10, 50], [310, 0, 10, 50]],
		"player": [50, 150],
		"enemies": [[400, 150]],
		"ammo": [280, 20]
	},
	{
		"walls": [[0, 0, 40, 300], [440, 0, 60, 300], [0, 0, 500, 10], [0, 185, 500, 115], [0, 0, 187, 145], [225, 0, 275, 145]],
		"player": [50, 150],
		"enemies": [[400, 150]],
		"ammo": [201, 20]
	},
	{
		"walls": [[0, 0, 182, 300], [440, 0, 60, 300], [0, 0, 500, 10], [0, 235, 500, 65], [0, 185, 400, 10]],
		//A door on the left (y 50-90) leads along a corridor and out the bottom right (x 400-440)
		"enemyWalls": [[225, 0, 215, 145]],
		"playerWalls": [[225, 0, 5, 50], [225, 90, 5, 55], [225, 45, 215, 5], [225, 90, 175, 5], [395, 90, 5, 55], [225, 140, 175, 5]],
		"gaps": [[225, 50, 5, 40], [400, 140, 40, 5]],
		"player": [190, 20],
		"enemies": [[400, 150]],
		"ammo": [201, 210]
	},
	{
		"walls": [[0, 0, 182, 300], [440, 0, 60, 300], [0, 0, 500, 10], [0, 235, 500, 65]],
		"player": [190, 20],
		"enemies": [[400, 150], [400, 80]],
		"ammo": [400, 120]
	},
	{
		"walls": [[0, 0, 10, 300], [490, 0, 10, 300], [0, 0, 500, 10], [0, 290, 500, 10]],
		"player": [20, 20],
		"enemies": [[400, 150], [400, 80]],
		"ammo": [400, 120]
	}
];
const maxEnemies = Math.max(...levels.map(l => l.enemies.length));

//Something on the field: its rect plus the quad that draws it (quads are positioned by their center)
const actor = (name="", color="white", layer=1, w=0, h=0) => {
	const a = rect(0, 0, w, h);
	a.alive = false;
	a.quad = quad(layer, id(name, ["stc"]), color, vec2(), vec2(w * view, h * view));
	a.quad.hidden = true;
	a.quad.create();
	return a;
}
const place = (a, pos=[0, 0]) => {
	a.x = pos[0];
	a.y = pos[1];
}

//Moves one axis at a time and stops flush against anything it runs into.
//Returns true if it bumped something, with a.bumpX/a.bumpY set to the way it got pushed back (-1, 0 or 1)
const move = (a, dx=0, dy=0, solids=[]) => {
	a.bumpX = a.bumpY = 0;
	a.x += dx;
	for (const s of solids) {
		if (!overlaps(a, s)) continue;
		a.x = (dx > 0) ? s.x - a.w : s.x + s.w;
		a.bumpX = -Math.sign(dx);
	}
	a.y += dy;
	for (const s of solids) {
		if (!overlaps(a, s)) continue;
		a.y = (dy > 0) ? s.y - a.h : s.y + s.h;
		a.bumpY = -Math.sign(dy);
	}
	return a.bumpX != 0 || a.bumpY != 0;
}
//Hitting a wall stops you and bounces you slowly back off it
const bounce = (a) => {
	a.vx = a.bumpX * speed.bounce;
	a.vy = a.bumpY * speed.bounce;
}
//Step towards a spot, at most maxStep px on each axis
const stepTo = (a, x, y, maxStep, solids=[]) => move(a, clamp(x - a.x, -maxStep, maxStep), clamp(y - a.y, -maxStep, maxStep), solids);

const game = {
	"level": 0, //index into levels
	"state": "", //"playing", "firing" (the bullets are out), "dead", "won", "finished" (after the last level)
	"solids": {"player": [], "enemy": []},
	"dir": "0,0", //input direction, to tell when it changes
	"menuOpen": false, //set by the menus; the game waits while one is open
	"acc": 0
};

game.player = actor("player", colors.player, 4, 30, 30);
game.ammo = actor("ammo", colors.ammo, 3, 10, 10);
game.enemies = [];
game.bullets = [];
for (let i=0; i<maxEnemies; i++) {
	game.enemies.push(actor("enemy", colors.enemies[i % colors.enemies.length], 4, 30, 30));
	game.bullets.push(actor("bullet", colors.bullet, 5, 10, 10));
}

const title = worldText(8, id("title", ["stc", "ui"]), "", font, 50 * view, colors.text, vec2(250 * view, 130 * view), "center", "alphabetic");
const hint = worldText(8, id("hint", ["stc", "ui"]), "", font, 50 * view, colors.text, vec2(250 * view, 170 * view), "center", "alphabetic");
const settingsHint = worldText(8, id("settings_hint", ["stc", "ui"]), "", font, 12 * view, "grey", vec2(250 * view, 280 * view), "center", "alphabetic");
title.create();
hint.create();
settingsHint.create();

//Title, hint (# = the continue button) and font size
const messages = {
	"dead": ["YOU DIED!", "Press #...", 50],
	"won": ["You win!", "Press #...", 50],
	"finished": ["Thanks for playing!", "Press # to restart...", 34]
};

let wallQuads = [];
const loadLevel = (n=0) => {
	game.level = n;
	const lv = levels[n];
	const walls = lv.walls.concat(lv.enemyWalls || []);
	game.solids.player = rects(lv.walls.concat(lv.playerWalls || []));
	game.solids.enemy = rects(walls);

	deleteByTag("wall");
	wallQuads = [];
	const addWall = (r, color, layer) => {
		const q = quad(layer, id("wall", ["stc", "wall"]), color, vec2((r[0] + r[2] * 0.5) * view, (r[1] + r[3] * 0.5) * view), vec2(r[2] * view, r[3] * view));
		q.create();
		wallQuads.push(q);
	}
	for (const r of walls) addWall(r, colors.wall, 1);
	for (const r of (lv.gaps || [])) addWall(r, colors.gap, 2);

	place(game.player, lv.player);
	game.player.alive = true;
	game.player.vx = game.player.vy = 0;
	place(game.ammo, lv.ammo);
	game.ammo.alive = true;
	for (let i=0; i<maxEnemies; i++) {
		const e = game.enemies[i];
		e.alive = i < lv.enemies.length;
		if (e.alive) place(e, lv.enemies[i]);
		e.vx = e.vy = 0;
		game.bullets[i].alive = false;
	}
	game.dir = "0,0";
	game.state = "playing";
}

//Picking up the ammo: you freeze and a bullet homes in on each enemy
const fire = () => {
	const p = game.player;
	game.ammo.alive = false;
	game.enemies.forEach((e, i) => {
		const b = game.bullets[i];
		b.alive = e.alive;
		place(b, [p.x + 20, p.y + 10]);
	});
	game.state = "firing";
}

const tick = (input) => {
	const p = game.player;
	const enemies = game.enemies.filter(e => e.alive);

	if (game.state == "playing") {
		/*
			The enemies only move while you do. Each time you change direction they head the way you were
			from them (they don't steer after that), and letting go stops everything.
			Hitting a wall bounces whoever hit it back off it, and when you hit one the enemies stop
			until you change direction
		*/
		const dir = input.x + "," + input.y;
		if (dir != game.dir) {
			game.dir = dir;
			const moving = input.x != 0 || input.y != 0;
			p.vx = input.x * speed.player;
			p.vy = input.y * speed.player;
			for (const e of enemies) {
				e.vx = moving ? Math.sign(p.x - e.x) * speed.enemy : 0;
				e.vy = moving ? Math.sign(p.y - e.y) * speed.enemy : 0;
			}
		}

		if (move(p, p.vx, p.vy, game.solids.player)) {
			bounce(p);
			for (const e of enemies) e.vx = e.vy = 0;
		}
		for (const e of enemies) {
			if (move(e, e.vx, e.vy, game.solids.enemy)) bounce(e);
		}

		if (enemies.some(e => overlaps(p, e))) game.state = "dead";
		else if (overlaps(p, game.ammo)) fire();
	} else if (game.state == "firing") {
		game.enemies.forEach((e, i) => {
			const b = game.bullets[i];
			if (!e.alive || !b.alive) return;
			//Bullets fly through walls, aiming for the enemy's middle
			stepTo(b, e.x + (e.w - b.w) * 0.5, e.y + (e.h - b.h) * 0.5, speed.bullet);
			if (overlaps(b, e)) {
				e.alive = false;
				b.alive = false;
			}
		});
		if (!game.enemies.some(e => e.alive)) game.state = "won";
	}
}

const ok = () => {
	switch (game.state) {
		case "dead":
			loadLevel(game.level);
		break;
		case "won":
			if (game.level + 1 < levels.length) loadLevel(game.level + 1);
			else game.state = "finished";
		break;
		case "finished":
			loadLevel(0);
		break;
	}
}

//The field is only shown while playing, the messages get a black screen like the old game
const render = () => {
	const msg = messages[game.state];
	const showField = (msg == undefined);
	for (const q of wallQuads) q.hidden = !showField;
	for (const a of [game.ammo, game.player, ...game.enemies, ...game.bullets]) {
		a.quad.hidden = !(showField && a.alive);
		a.quad.base.pos.set((a.x + a.w * 0.5) * view, (a.y + a.h * 0.5) * view);
	}
	title.txt = showField ? "" : msg[0];
	hint.txt = showField ? "" : msg[1].replace("#", controls.hintName("Continue"));
	settingsHint.txt = showField ? "" : controls.hintName("Settings") + ": Settings";
	title.fSize = hint.fSize = (showField ? 50 : msg[2]) * view;
}

//Movement only; Continue and Settings are handled by the menus (Menus.js)
const input = {"x": 0, "y": 0};
const mainLoop = () => {
	//isPaused alone isn't enough: the engine un-pauses on focus if it paused on unfocus, even with a menu open
	if (en.isPaused || game.menuOpen) return;
	game.acc =Math.min(game.acc + en.dt, tickTime * maxTicks);
	controls.direction(input);
	while (game.acc >= tickTime) {
		tick(input);
		game.acc -= tickTime;
	}
	render();
}

en.screenMg.setBGColor("black");
loadLevel(0);
addUpdate(mainLoop, id("mainLoop", ["game"]));

//The settings menu, run once this file finishes
resourceLoader(fPath("Scripts", "Menus.js"), id("Scripts/Menus.js"), 2);
