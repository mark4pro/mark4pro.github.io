//Minigame Collection, running on Evil Engine
const version = "V2.0.0"; //keep in step with package.json (tools/build.mjs checks)

//Paths (relative to Data/)
const imagePath = "Images";
const lbPath = imagePath + "/Line_Battle";
const tbPath = imagePath + "/Tank_Battle";
const modPath = "Mods";

//Assets
const loadImg = (dir, file, name) => resourceLoader(fPath(dir, file), id(name, ["mc", "image"]), 0);
const assets = {
	"mainMenuBG": loadImg(imagePath, "Title_Screen.png", "main_menu_bg"),
	"settingsIcon": loadImg(imagePath + "/Resources", "Settings.png", "settings_icon"),
	"distortionBG": loadImg(lbPath + "/Levels", "Distortion_Level_BG.png", "distortion_bg"),
	"powerups": loadImg(lbPath + "/Objects", "Power-ups.png", "powerups"),
	"balls": {
		"blue": loadImg(lbPath + "/Players", "Blue_Ball.png", "blue_ball"),
		"red": loadImg(lbPath + "/Players", "Red_Ball.png", "red_ball"),
		"yellow": loadImg(lbPath + "/Players", "Yellow_Ball.png", "yellow_ball"),
		"green": loadImg(lbPath + "/Players", "Green_Ball.png", "green_ball"),
		"grey": loadImg(lbPath + "/Players", "Grey_Ball.png", "grey_ball")
	},
	"tanks": {
		"blue": loadImg(tbPath + "/Players", "Blue_Tank.png", "blue_tank"),
		"red": loadImg(tbPath + "/Players", "Red_Tank.png", "red_tank"),
		"yellow": loadImg(tbPath + "/Players", "Yellow_Tank.png", "yellow_tank"),
		"green": loadImg(tbPath + "/Players", "Green_Tank.png", "green_tank"),
		"dead": loadImg(tbPath + "/Players", "Dead_Tank.png", "dead_tank"),
		"background": loadImg(tbPath + "/Levels", "Tank_War_Background_1.png", "tank_background_1"),
		"dirtTracks": loadImg(tbPath + "/Effects", "Dirt_Tracks.png", "dirt_tracks"),
		"dirtRing": loadImg(tbPath + "/Effects", "Dirt_Ring.png", "dirt_ring"),
		//Explosion frames, drawn at their own size like the old game
		"explosion": [[45, 45], [119, 113], [196, 191], [354, 342], [345, 333], [193, 208], [126, 136]].map((sz, i) => ({
			"img": loadImg(tbPath + "/Effects", "Explosion_Frame_" + (i + 1) + ".png", "explosion_" + (i + 1)),
			"size": vec2(sz[0], sz[1])
		}))
	}
};

//Image from any path on disk or a url (avatars). Looks like a loaded image resource to quads
const loadExternalImg = (src="") => {
	const res = {"data": {"img": null, "size": vec2()}, "loaded": false, "error": false};
	const img = new Image();
	img.onload = () => {
		res.data.img = img;
		res.data.size = vec2(img.width, img.height);
		res.loaded = true;
	}
	img.onerror = () => res.error = true;
	if (/^https?:\/\//.test(src)) {
		img.crossOrigin = "anonymous"; //Game Jolt's image server allows it, and it keeps canvases readable
		img.src = src;
	} else {
		try {
			img.src = URL.createObjectURL(new Blob([fs.readFileSync(src)]));
		} catch (e) {
			res.error = true;
		}
	}
	return res;
}

/*
	Saved settings. Values are JSON in localStorage, using the same keys as the old version
	so settings carry over. Old sliders saved their values as strings, so numbers are read with Number()
*/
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
	},
	"bool": (key, def=false) => {
		const v = save.get(key, def);
		return (typeof v == "boolean") ? v : def;
	}
};

//Which screen is showing: "menu", "setup" (Line Battle's), "lineBattle", "tbSetup", "tankBattle", "bbSetup" or "ballBouncers"
const game = {"state": ""};

//Options (Options menu). Each one is saved under its old key and applied right away
const options = new function() {
	const defs = {
		"imageSmoothing": {"key": "Image_Smoothing", "def": true},
		"smoothingQuality": {"key": "Image_Smoothing_Quality", "def": 3, "min": 1, "max": 3},
		"shadows": {"key": "Shadows", "def": true},
		"showFPS": {"key": "Show_FPS", "def": false},
		"showDelta": {"key": "Show_DELTA", "def": false},
		"debugCursor": {"key": "Show_Debug_Cursor", "def": false},
		"obstacleZones": {"key": "Obstacle_Zones_Show", "def": false},
		"goalZones": {"key": "Goal_Zones_Show", "def": false},
		"powerupZones": {"key": "Powerup_Zones_Show", "def": false},
		"lineFade": {"key": "Line_Fade", "def": true},
		"lineLength": {"key": "Line_Length", "def": 50, "min": 10, "max": 200},
		"lineAlphaCutoff": {"key": "Line_Collision_Cutoff", "def": 0, "min": 0, "max": 1},
		"uiAlpha": {"key": "UI_Alpha", "def": 0.5, "min": 0, "max": 1},
		"showNames": {"key": "Show_Name", "def": true}
	};
	for (const [name, d] of Object.entries(defs)) {
		this[name] = (typeof d.def == "boolean") ? save.bool(d.key, d.def) : save.num(d.key, d.def, d.min, d.max);
	}

	this.set = (name, val) => {
		this[name] = val;
		save.set(defs[name].key, val);
		this.apply();
	}

	this.apply = () => {
		en.renderer.setImgSmooth(this.imageSmoothing ? Math.round(this.smoothingQuality) : 0);
		en.renderer.setShadowEnable(this.shadows);
	}
}();
options.apply();

//Players' names and avatars (Options > Players). Names are 8 characters at most, like before
const profiles = new function() {
	this.names = [1, 2, 3, 4].map(n => String(save.get("Player_" + n + "_Name", "Player " + n)).slice(0, 8) || "Player " + n);
	this.avatarPaths = [1, 2, 3, 4].map(n => String(save.get("Player_" + n + "_Avatar", "")));
	this.useGJName = save.bool("GameJolt_Name", false);
	this.useGJAvatar = save.bool("GameJolt_Avatar", false);

	const avatars = [null, null, null, null];
	const loadedPaths = ["", "", "", ""];

	this.setName = (n, name) => {
		this.names[n - 1] = String(name).slice(0, 8);
		save.set("Player_" + n + "_Name", this.names[n - 1]);
	}
	this.setAvatar = (n, path) => {
		this.avatarPaths[n - 1] = path;
		save.set("Player_" + n + "_Avatar", path);
	}
	this.setUseGJ = (name, avatar) => {
		this.useGJName = name;
		this.useGJAvatar = avatar;
		save.set("GameJolt_Name", name);
		save.set("GameJolt_Avatar", avatar);
		this.preload();
	}

	//Player 1 can use their GameJolt name and avatar while logged in
	this.name = (n) => {
		if (n == 1 && this.useGJName && gameJolt.user != null) return gameJolt.user.username.slice(0, 8);
		return this.names[n - 1] || "Player " + n;
	}

	const ballFor = (n) => [assets.balls.blue, assets.balls.red, assets.balls.yellow, assets.balls.green][n - 1];
	const validPath = (p) => p != "" && /\.(png|jpe?g)$/i.test(p) && fs.existsSync(p);

	//Image to show for a player: GameJolt avatar, their avatar file, or their ball
	this.avatar = (n) => {
		let src = "";
		if (n == 1 && this.useGJAvatar && gameJolt.user != null) src = gameJolt.user.avatar_url;
		else if (validPath(this.avatarPaths[n - 1])) src = this.avatarPaths[n - 1];
		if (src == "") return ballFor(n);
		if (loadedPaths[n - 1] != src) {
			avatars[n - 1] = loadExternalImg(src);
			loadedPaths[n - 1] = src;
		}
		return avatars[n - 1].loaded ? avatars[n - 1] : ballFor(n);
	}
	//Starts loading everyone's avatar, so it's ready by the time the win screen wants it
	this.preload = () => {
		for (let n=1; n<=4; n++) this.avatar(n);
	}
}();

/*
	Controls (Controls menu). Keyboard codes are KeyboardEvent.code values, saved as "Keybind_<id>".
	Gamepad buttons are saved per player like before ("Player_<n>_<action>_Bttn"), and so is the deadzone
*/
const controls = new function() {
	this.keyActions = [];
	const addAction = (name, label, def, func=null, single=false, pausable=false) => {
		const codes = save.get("Keybind_" + name, def);
		const bind = en.keyBinder.addKey(name, Array.isArray(codes) ? codes : def, func, single);
		bind.pausable = pausable;
		this.keyActions.push({"name": name, "label": label, "def": def});
	}
	//Left/Right turn (roll in Ball Bouncers), Forward drives a tank or charges a jump, Power-up is Line Battle's
	const playerKeys = {
		1: {"left": ["KeyA"], "right": ["KeyD"], "forward": ["KeyW"], "powerup": ["KeyQ"]},
		2: {"left": ["ArrowLeft"], "right": ["ArrowRight"], "forward": ["ArrowUp"], "powerup": ["Delete"]},
		3: {"left": ["KeyJ"], "right": ["KeyL"], "forward": ["KeyI"], "powerup": ["KeyU"]},
		4: {"left": ["Numpad4"], "right": ["Numpad6"], "forward": ["Numpad8"], "powerup": ["Numpad7"]}
	};
	for (let n=1; n<=4; n++) {
		addAction("P" + n + " Left", "Player " + n + " Left", playerKeys[n].left);
		addAction("P" + n + " Right", "Player " + n + " Right", playerKeys[n].right);
		addAction("P" + n + " Forward", "Player " + n + " Forward / Jump", playerKeys[n].forward);
		addAction("P" + n + " Power-up", "Player " + n + " Use Power-up", playerKeys[n].powerup, () => LB.usePowerup(n), true, true);
	}
	addAction("Menu", "Menu / Back", ["Escape"], () => menus.back(), true);
	addAction("Confirm", "Confirm / Play Again", ["Enter", "NumpadEnter"], () => menus.confirm(), true);
	//The engine's own perf menu bind
	this.keyActions.push({"name": "Perf", "label": "Performance Menu", "def": ["Backslash"]});
	const savedPerf = save.get("Keybind_Perf", null);
	if (Array.isArray(savedPerf)) en.keyBinder.changeKey("Perf", savedPerf);

	this.getKeys = (name) => en.keyBinder.getKey(name).codes;
	this.setKeys = (name, codes) => {
		en.keyBinder.changeKey(name, codes);
		save.set("Keybind_" + name, codes);
	}
	this.resetKeys = () => {
		for (const a of this.keyActions) this.setKeys(a.name, a.def.slice());
	}

	//Gamepad buttons, per player
	this.padActions = [
		{"name": "Use Power-up", "def": "L1", "func": (n) => LB.usePowerup(n), "pausable": true},
		{"name": "Menu", "def": "Start", "func": () => menus.back(), "pausable": false},
		{"name": "Reset Game", "def": "Menu", "func": () => menus.confirm(), "pausable": false}
	];
	this.padBinds = {1: {}, 2: {}, 3: {}, 4: {}};
	for (let n=1; n<=4; n++) {
		for (const a of this.padActions) {
			const saved = padButton(save.get("Player_" + n + "_" + a.name + "_Bttn", a.def));
			const b = en.gamepads.bindButton(n, (saved != undefined) ? saved : a.def, () => a.func(n));
			b.pausable = a.pausable;
			this.padBinds[n][a.name] = b;
		}
		en.gamepads.player(n).deadzone = save.num("Player_" + n + "_Movement_Dead_Zone", 0.2, 0, 0.9);
		en.gamepads.bindStick(n, "left", (stick) => LB.steerTo(n, stick.angle)).pausable = true;
	}
	this.setPadButton = (n, action, button) => {
		this.padBinds[n][action].button = padButton(button);
		save.set("Player_" + n + "_" + action + "_Bttn", padButton(button));
	}
	this.setDeadzone = (n, dz) => {
		en.gamepads.player(n).deadzone = dz;
		save.set("Player_" + n + "_Movement_Dead_Zone", dz);
	}

	//Readable names for the menus
	const padNames = ["A", "B", "X", "Y", "L1", "R1", "L2", "R2", "Select", "Start", "L3", "R3", "Up", "Down", "Left", "Right", "Home"];
	this.padButtonName = (b) => padNames[b] || ("Button " + b);
	this.keyName = (code) => {
		if (code == null) return "-";
		return code.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Arrow/, "").replace(/^Numpad/, "Num ");
	}
}();

//The rest of the game, run in this order once this file finishes
const gameScripts = [
	fPath("Scripts", "Maps.js"),
	fPath("Scripts", "Teams.js"),
	fPath("Scripts/Line_Battle", "Maps.js"),
	fPath("Scripts/Line_Battle", "Line_Battle.js"),
	fPath("Scripts/Line_Battle", "AI.js"),
	fPath("Scripts/Tank_Battle", "Maps.js"),
	fPath("Scripts/Tank_Battle", "Tank_Battle.js"),
	fPath("Scripts/Tank_Battle", "AI.js"),
	fPath("Scripts/Ball_Bouncers", "Maps.js"),
	fPath("Scripts/Ball_Bouncers", "Ball_Bouncers.js"),
	fPath("Scripts/Ball_Bouncers", "AI.js"),
	fPath("Scripts/APIs", "gj-js-api.js"),
	fPath("Scripts", "GameJolt.js"),
	fPath("Scripts", "Mods.js"),
	fPath("Scripts", "Menus.js")
];
for (const f of gameScripts) resourceLoader(f, id(f.path + "/" + f.file), 2);
