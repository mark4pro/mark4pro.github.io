/*
	Line Battle
	Every player leaves a fading line (a trail ribbon) behind them. Hitting someone else's line kills you and gives them a point.
	Point Collector mode: lines can't kill, you cut them instead, and you score by collecting the glowing goal.
	Teams (4 players, see Scripts/Teams.js): teammates' lines don't kill each other and points count for the team.
*/

const LB = new function() {
	//Match settings (setup screen), saved between sessions. Line look and names live in Options
	this.settings = {
		"players": 2,
		"map": 0,
		"mode": 0, //index into this.modes
		"winningPoints": 10,
		"invertTime": 5, //seconds a player's controls stay inverted
		"obstacles": 0,
		"powerups": false,
		"teams": false, //1 and 3 against 2 and 4, 4 players only
		"ai": false,
		"aiPlayers": 1 //the highest numbered players are the AI ones
	};
	Object.assign(this.settings, save.get("LB_Setup", {}));

	//Bounces a heading off a surface like a mirror. normal points into the surface (from the mover).
	//Already moving away (a glancing touch) leaves the heading alone so it can't flip back into the wall
	const reflectDir = (dir, normal) => {
		const vx = Math.cos(dir), vy = Math.sin(dir);
		const d = vx * normal.x + vy * normal.y;
		if (d <= 0) return dir;
		return Math.atan2(vy - 2 * d * normal.y, vx - 2 * d * normal.x);
	}
	const wallHit = contact();
	//The live end of a player's line, at the ball
	const lineHead = (p) => {
		const h = p.headPt || (p.headPt = {"x": 0, "y": 0, "dir": 0, "alpha": 1});
		h.x = p.obj.base.pos.x;
		h.y = p.obj.base.pos.y;
		h.dir = p.dir;
		h.alpha = options.lineFade ? p.line.points.length / Math.round(options.lineLength) : 1;
		return h;
	}
	const playerHit = contact();
	this.saveSettings = () => save.set("LB_Setup", this.settings);
	this.modes = ["Normal", "Point Collector"];

	//Gameplay numbers. Speeds and turning are per frame at 60 fps (scaled by f for other frame rates)
	this.config = {
		"playerSpeed": 5,
		"turnSpeed": 0.1,
		"playerSize": 50,
		"lineSize": 15,
		"roundDelay": 500 //ms between a death and the next round
	};

	const playerColors = [
		{"ball": assets.balls.blue, "color": "blue"},
		{"ball": assets.balls.red, "color": "red"},
		{"ball": assets.balls.yellow, "color": "yellow"},
		{"ball": assets.balls.green, "color": "green"}
	];

	//Point values. x = amount for whoever hit it (using op r), y = amount for everyone else (using op o)
	this.obstacleTypes = [
		{"color": "darkred", "size": 5, "x": 1, "r": "sub", "y": null, "o": null, "description": "Takes a point away from you."},
		{"color": "#FF4A00", "size": 7, "x": 1, "r": "sub", "y": 1, "o": "sub", "description": "Takes a point away from everyone."}
	];
	this.goalTypes = [
		{"color": "green", "size": 10, "x": 1, "r": "add", "y": null, "o": null, "description": "Gives you 1 point"},
		{"color": "#FFFD00", "size": 10, "x": 2, "r": "add", "y": null, "o": null, "description": "Gives you 2 points"},
		{"color": "purple", "size": 10, "x": 1, "r": "add", "y": 1, "o": "sub", "description": "Steals 1 point from opponents and gives you 1 point"},
		{"color": "lightblue", "size": 10, "x": 2, "r": "mul", "y": null, "o": null, "description": "Doubles your points"},
		{"color": "darkblue", "size": 10, "x": 1, "r": "add", "y": 2, "o": "div", "description": "Halves your opponents points and gives you 1 point"}
	];
	//Tiles in Power-ups.png (25x25 each). time = [min, max] seconds
	this.powerupTypes = [
		{"glow": "#6abe30", "tile": vec2(0, 0), "speed": 7, "time": [1, 10], "description": "Boosts holding players speed"},
		{"glow": "#beba30", "tile": vec2(25, 0), "speed": 3, "time": [1, 10], "description": "Slows down a random player"},
		{"glow": "#a60da8", "tile": vec2(50, 0), "time": null, "description": "Inverts a random player's controls"},
		{"glow": "#0fa9c5", "tile": vec2(0, 25), "time": null, "description": "Switches holding player places with a random player"},
		{"glow": "#0f1dc5", "tile": vec2(25, 25), "time": [1, 10], "description": "Makes holding player invincible for a short time"},
		{"glow": "#bdbdbd", "tile": vec2(50, 25), "time": null, "description": "Uses a random power-up effect"} //random, has to be last
	];
	const blankTile = vec2(0, 50);
	const powerupScale = 1.5;

	this.players = [];
	this.points = [0, 0, 0, 0];
	this.map = null;
	this.running = false;
	this.roundOver = false;
	this.winner = 0; //player number, 0 = none yet

	let obstacles = [];
	let goal = null;
	let powerup = null;
	let hud = [];
	let roundTimer = null;
	const powerupTimer = timer(10000, () => this.spawnPowerup(), false, false);

	const f = () => clamp(en.dt * 60, 0, 3);
	const isPointCollector = () => this.settings.mode == 1;
	this.teamsOn = () => teams.on(this.settings, this.settings.players);
	this.sameTeam = (a, b) => teams.same(this.teamsOn(), a.n, b.n);
	this.opponents = (p) => this.players.filter(q => !this.sameTeam(p, q));
	let teamHud = null;

	//Points
	const changePoints = (n, op, amount) => {
		let p = this.points[n - 1];
		switch (op) {
			case "set": p = amount; break;
			case "add": p += amount; break;
			case "sub": if (p != 0) p -= amount; break;
			case "mul": p = (p != 0) ? p * amount : p + 1; break;
			case "div": if (p != 0) p /= amount; break;
		}
		this.points[n - 1] = Math.floor(p);
	}
	const applyPoints = (n, type) => {
		if (this.winner != 0) return;
		if (type.x != null) changePoints(n, type.r, type.x);
		if (type.y != null) {
			for (const other of this.players) {
				if (!teams.same(this.teamsOn(), n, other.n)) changePoints(other.n, type.o, type.y);
			}
		}
	}

	//Random spot inside a zone that doesn't touch walls or the other pickups
	const findSpot = (zones, radius) => {
		const probe = circleShape(0, 0, radius);
		let x = 640, y = 360;
		for (let tries=0; tries<40; tries++) {
			const z = zones[rangeInt(0, zones.length - 1)];
			if (z == undefined) break;
			x = rangeFloat(z.x - z.w / 2 + radius, z.x + z.w / 2 - radius, 2);
			y = rangeFloat(z.y - z.h / 2 + radius, z.y + z.h / 2 - radius, 2);
			probe.x = x;
			probe.y = y;

			let blocked = false;
			for (const o of this.map.objects) {
				if (o.base.collidable && !o.base.id.hasTag("Exclude") && shapeVsShape(probe, getCollisionShape(o))) {
					blocked = true;
					break;
				}
			}
			const pickups = obstacles.concat(goal != null ? [goal] : [], powerup != null ? [powerup] : []);
			for (const o of pickups) {
				if (blocked) break;
				if (Math.hypot(o.base.pos.x - x, o.base.pos.y - y) < 25 + radius) blocked = true;
			}
			if (!blocked) break;
		}
		return vec2(x, y);
	}

	//Players
	const makePlayer = (n) => {
		const spawn = this.map.spawns[n - 1];
		const look = playerColors[n - 1];
		const size = this.config.playerSize;

		const obj = quad(5, id("player_" + n, ["lineBattle", "player"]), look.ball, vec2(spawn.x, spawn.y), fill2(size));
		obj.base.collidable = true;
		obj.base.collider = circleCollider(size / 2);
		obj.addShadow(shadow("black", vec2(), 5));
		obj.create();

		const label = worldText(8, id("player_" + n + "_label", ["lineBattle"]), "", "Arial", 25, "white", vec2(spawn.x, spawn.y - size / 2));
		label.create();

		const s = this.settings;
		const p = {
			"n": n,
			"ai": s.ai && n > s.players - clamp(s.aiPlayers, 0, s.players),
			"obj": obj,
			"label": label,
			"color": look.color,
			"dir": spawn.dir,
			"speed": this.config.playerSpeed,
			"dead": false,
			"scored": false, //their line killed someone this round
			"powerup": null,
			"invincible": false,
			"inverted": false,
			"hitPlayer": false,
			"line": null,
			"timers": []
		};

		//The line is one ribbon. Wrapping round the screen or going through a portal starts a new stretch of it
		p.line = trail(4, id("player_" + n + "_line", ["lineBattle", "line"]), look.color, this.config.lineSize);
		p.line.base.comp = this.map.lineComp;
		p.line.breakDist = this.config.lineSize * 4;
		p.line.create();
		p.clearLine = () => p.line.clear();

		//Timed effect, replacing the same kind of effect if one is running
		p.effect = (kind, seconds, start, end) => {
			p.timers = p.timers.filter(t => {
				if (t.kind != kind) return true;
				t.stop();
				t.end();
				return false;
			});
			start();
			const t = timer(seconds * 1000, () => {
				end();
				p.timers = p.timers.filter(x => x !== t);
			});
			t.kind = kind;
			t.end = end;
			p.timers.push(t);
		}
		p.destroy = () => {
			for (const t of p.timers) t.stop();
			p.line.base.destroy();
			obj.base.destroy();
			label.base.destroy();
		}
		return p;
	}

	//Obstacles, goal and power-up
	const spawnObstacle = (i) => {
		const type = rangeInt(0, this.obstacleTypes.length - 1);
		const data = this.obstacleTypes[type];
		const o = light(3, id("obstacle_" + i, ["lineBattle", "obstacle"]), data.color, findSpot(this.map.zones.obstacle, data.size), fill2(data.size * 2), 0.5);
		o.type = type;
		o.autoCollider = false;
		o.base.collidable = true;
		o.base.collider = circleCollider(data.size / 2);
		o.create();
		obstacles[i] = o;
	}
	const spawnGoal = () => {
		const type = rangeInt(0, this.goalTypes.length - 1);
		const data = this.goalTypes[type];
		goal = light(3, id("goal", ["lineBattle", "goal"]), data.color, findSpot(this.map.zones.goal, data.size), fill2(data.size * 2), 0.5);
		goal.type = type;
		goal.autoCollider = false;
		goal.base.collidable = true;
		goal.base.collider = circleCollider(data.size / 2);
		goal.create();
	}
	const tileQuad = (layer, name, tile, pos) => {
		const size = 25 * powerupScale;
		const q = quad(layer, id(name, ["lineBattle"]), assets.powerups, pos, fill2(size));
		q.texOffset = tile.dup();
		q.texSize = fill2(25);
		return q;
	}
	const setTile = (q, tile) => {
		if (q.texOffset.isSame(tile)) return;
		q.texOffset.set(tile.x, tile.y);
		q.loadedImage = null; //rebuild the texture
	}
	this.spawnPowerup = () => {
		if (powerup != null || !this.settings.powerups || !this.running) return;
		const type = rangeInt(0, this.powerupTypes.length - 1);
		const data = this.powerupTypes[type];
		powerup = tileQuad(3, "power-up", data.tile, findSpot(this.map.zones.powerup, 25 * powerupScale / 2));
		powerup.type = type;
		powerup.base.collidable = true;
		powerup.base.collider = circleCollider(25 * powerupScale / 2);
		powerup.addShadow(shadow(data.glow, vec2(), 10));
		powerup.create();
	}

	//Power-up HUD in the corners
	const hudSpots = [vec2(30, 30), vec2(1250, 690), vec2(30, 690), vec2(1250, 30)];
	const makeHud = () => {
		clearHud();
		if (!this.settings.powerups) return;
		for (const p of this.players) {
			const q = tileQuad(8, "player_" + p.n + "_powerup_ui", blankTile, hudSpots[p.n - 1].dup());
			q.base.alpha = options.uiAlpha;
			q.addShadow(shadow("white", vec2(), 5));
			q.create();
			hud[p.n - 1] = q;
		}
	}
	const clearHud = () => {
		for (const q of hud) if (q) q.base.destroy();
		hud = [];
	}

	//Spawn zone overlays (Options > Line Battle), shown while their option is on
	let zoneQuads = {"obstacle": [], "goal": [], "powerup": []};
	const zoneColors = {"obstacle": "red", "goal": "lightgreen", "powerup": "cyan"};
	const updateZones = () => {
		const want = {"obstacle": options.obstacleZones, "goal": options.goalZones, "powerup": options.powerupZones};
		for (const kind in zoneQuads) {
			const on = want[kind] && this.map != null;
			if (on && zoneQuads[kind].length == 0) {
				for (const z of this.map.zones[kind]) {
					const q = quad(8, id(kind + "_zone", ["lineBattle", "zone"]), zoneColors[kind], vec2(z.x, z.y), vec2(z.w, z.h));
					q.base.alpha = 0.1;
					q.create();
					zoneQuads[kind].push(q);
				}
			} else if (!on && zoneQuads[kind].length > 0) {
				for (const q of zoneQuads[kind]) q.base.destroy();
				zoneQuads[kind] = [];
			}
		}
	}
	const clearZones = () => {
		for (const kind in zoneQuads) for (const q of zoneQuads[kind]) q.base.destroy();
		zoneQuads = {"obstacle": [], "goal": [], "powerup": []};
	}

	const clearPickups = () => {
		for (const o of obstacles) if (o) o.base.destroy();
		obstacles = [];
		if (goal != null) goal.base.destroy();
		goal = null;
		if (powerup != null) powerup.base.destroy();
		powerup = null;
	}

	//Starts a round: players back at their spawns, fresh pickups. Points carry over
	const startRound = () => {
		for (const p of this.players) p.destroy();
		this.players = [];
		clearPickups();
		for (let n=1; n<=this.settings.players; n++) this.players.push(makePlayer(n));
		for (let i=0; i<this.settings.obstacles; i++) spawnObstacle(i);
		if (isPointCollector()) spawnGoal();
		makeHud();
		powerupTimer.stop();
		powerupTimer.reset();
		if (this.settings.powerups) powerupTimer.start();
		this.roundOver = false;
	}

	//Starts a new match on the chosen map
	this.start = () => {
		this.stop();
		this.saveSettings();
		this.map = lbMaps[clamp(this.settings.map, 0, lbMaps.length - 1)];
		this.map.load();
		this.points = [0, 0, 0, 0];
		this.winner = 0;
		this.running = true;
		if (this.teamsOn()) teamHud = teams.hud("lineBattle");
		startRound();
	}

	this.stop = () => {
		this.running = false;
		if (roundTimer != null) roundTimer.stop();
		powerupTimer.stop();
		for (const p of this.players) p.destroy();
		this.players = [];
		clearPickups();
		clearHud();
		clearZones();
		if (teamHud != null) teamHud.destroy();
		teamHud = null;
		if (this.map != null) this.map.unload();
		this.map = null;
	}

	this.getPlayer = (n) => this.players.find(p => p.n == n) || null;

	//Input
	this.steerTo = (n, angle) => {
		const p = this.getPlayer(n);
		if (p == null || p.dead || p.ai || !this.running) return;
		p.dir = p.inverted ? angle + Math.PI : angle;
	}

	this.usePowerup = (n, forced=null) => {
		const p = this.getPlayer(n);
		if (p == null || !this.running || this.roundOver) return;
		const type = (forced != null) ? forced : p.powerup;
		if (type == null) return;

		const others = this.opponents(p);
		const target = others[rangeInt(0, others.length - 1)];
		const data = this.powerupTypes[type];
		const seconds = data.time ? rangeInt(data.time[0], data.time[1]) : 0;
		p.powerup = null;

		switch (type) {
			case 0: //boost self
				p.effect("speed", seconds, () => p.speed = data.speed, () => p.speed = this.config.playerSpeed);
			break;
			case 1: //slow someone
				if (target) target.effect("speed", seconds, () => target.speed = data.speed, () => target.speed = this.config.playerSpeed);
			break;
			case 2: //invert someone's controls
				if (target) target.effect("invert", this.settings.invertTime, () => target.inverted = true, () => target.inverted = false);
			break;
			case 3: //swap places
				if (target) {
					const a = p.obj.base.pos, b = target.obj.base.pos;
					const ax = a.x, ay = a.y;
					a.set(b.x, b.y);
					b.set(ax, ay);
					p.clearLine();
					target.clearLine();
				}
			break;
			case 4: //invincible
				p.effect("invincible", seconds, () => p.invincible = true, () => p.invincible = false);
			break;
			case 5: //random
				this.usePowerup(n, rangeInt(0, this.powerupTypes.length - 2));
			break;
		}
	}

	//What's on the field (for the AI)
	this.pickups = () => ({"obstacles": obstacles, "goal": goal, "powerup": powerup});

	//Every frame
	this.update = () => {
		if (!this.running || en.isPaused) return;
		const fs = f();
		const map = this.map;
		const res = en.screenMg.resolution;
		const half = this.config.playerSize / 2;

		if (map.script != null) map.script(map, fs);
		updateZones();

		for (const p of this.players) {
			const obj = p.obj;
			const pos = obj.base.pos;

			//Steering and movement
			if (!p.dead && !this.roundOver) {
				let turn = 0;
				if (p.ai) {
					turn = lbAI.think(p, fs);
				} else {
					if (en.keyBinder.isDown("P" + p.n + " Left")) turn -= 1;
					if (en.keyBinder.isDown("P" + p.n + " Right")) turn += 1;
				}
				if (p.inverted) turn = -turn;
				p.dir += turn * this.config.turnSpeed * fs;

				pos.x += Math.cos(p.dir) * p.speed * fs;
				pos.y += Math.sin(p.dir) * p.speed * fs;
			}
			//Same look as the old game, where the sprite faced away from where it moved
			obj.base.rot = p.dir - Math.PI;

			//Wrap around the screen edges
			if (pos.x < 0) pos.x = res.x;
			if (pos.x > res.x) pos.x = 0;
			if (pos.y < 0) pos.y = res.y;
			if (pos.y > res.y) pos.y = 0;

			//Walls
			for (const w of map.objects) {
				const bounce = w.base.id.hasTag("Bounce");
				if (!bounce && !w.base.id.hasTag("Wall")) continue;
				if (pushOut(obj, w, wallHit) && bounce) p.dir = reflectDir(p.dir, wallHit.normal);
			}

			obj.base.shadow.color = p.invincible ? "cyan" : "black";
			obj.base.shadow.blur = p.invincible ? 10 : 5;
			if (p.dead && obj.color !== assets.balls.grey) {
				obj.color = assets.balls.grey;
				obj.loadedImage = null; //rebuild the texture
			}

			if (!this.roundOver) {
				//Obstacles
				for (let i=0; i<obstacles.length; i++) {
					const o = obstacles[i];
					if (o == null || p.invincible || !objCollide(obj, o)) continue;
					applyPoints(p.n, this.obstacleTypes[o.type]);
					o.base.destroy();
					spawnObstacle(i);
				}
				//Goal
				if (goal != null && objCollide(obj, goal)) {
					applyPoints(p.n, this.goalTypes[goal.type]);
					goal.base.destroy();
					goal = null;
					spawnGoal();
				}
				//Power-up
				if (powerup != null && p.powerup == null && objCollide(obj, powerup)) {
					p.powerup = powerup.type;
					powerup.base.destroy();
					powerup = null;
					powerupTimer.restart();
				}

				for (const q of this.players) {
					if (q === p) continue;
					//Bumping into each other: both bounce off along the line between them
					if (objCollide(obj, q.obj)) {
						if (!p.hitPlayer) {
							pushOut(obj, q.obj, playerHit);
							const n = playerHit.normal;
							p.dir = reflectDir(p.dir, n);
							q.dir = reflectDir(q.dir, {"x": -n.x, "y": -n.y});
							p.hitPlayer = true;
							q.hitPlayer = true;
						}
					} else {
						p.hitPlayer = false;
					}

					//Other players' lines (a teammate's line is safe to cross)
					const mate = this.sameTeam(p, q);
					if (!mate && !isPointCollector() && !p.invincible) {
						if (!p.dead && q.line.hitCircle(pos.x, pos.y, half, options.lineAlphaCutoff) != -1) {
							q.scored = true;
							p.dead = true;
						}
					} else if (!mate) {
						//Cut their line where it was hit
						const hit = q.line.hitCircle(pos.x, pos.y, half);
						if (hit != -1) q.line.trim(hit + 1);
					}
				}
			}

			//Name and points above the player, kept on screen
			const labelHalf = p.label.getWidth() / 2;
			p.label.base.pos.set(clamp(pos.x, labelHalf, res.x - labelHalf), Math.max(pos.y - half, p.label.fSize / 2));
			const pts = this.points[p.n - 1];
			p.label.txt = options.showNames ? profiles.name(p.n) + ": " + pts : pts;
			p.label.color = teams.labelColor(this.teamsOn(), p.n);

			//Line: a point every half line width of distance, the oldest goes once it's full.
			//It fades from the head (the ball) to the tail
			const line = p.line;
			const linePts = line.points;
			const lineLength = Math.round(options.lineLength);
			if (linePts.length >= lineLength || (this.roundOver && linePts.length > 0)) line.trim(1);
			const growing = !this.roundOver && !p.dead;
			const last = linePts[linePts.length - 1];
			if (growing && (last == undefined || Math.hypot(last.x - pos.x, last.y - pos.y) >= this.config.lineSize / 2) && linePts.length < lineLength) {
				line.addPoint(pos.x, pos.y, p.dir);
			}
			line.head = growing ? lineHead(p) : null;
			for (let i=0; i<linePts.length; i++) linePts[i].alpha = options.lineFade ? i / lineLength : 1;

			//HUD icon
			const icon = hud[p.n - 1];
			if (icon) {
				setTile(icon, (p.powerup != null) ? this.powerupTypes[p.powerup].tile : blankTile);
				icon.base.alpha = options.uiAlpha;
				icon.hidden = options.uiAlpha <= 0;
			}

			//AI uses its power-up as soon as it has one
			if (p.ai && p.powerup != null && !this.roundOver) this.usePowerup(p.n);
		}

		//A death ends the round (Normal mode); whoever's line did it gets a point
		if (!this.roundOver && !isPointCollector() && this.players.some(p => p.dead)) {
			this.roundOver = true;
			for (const p of this.players) {
				if (p.scored && !p.dead) changePoints(p.n, "add", 1);
				p.scored = false;
			}
			checkWin();
			if (this.winner == 0) roundTimer = timer(this.config.roundDelay, startRound);
		} else if (isPointCollector()) {
			checkWin();
		}
		if (teamHud != null) teamHud.update(this.points, this.players);
	}

	//Highest score at or over the target wins, unless it's a tie
	const checkWin = () => {
		if (this.winner != 0) return;
		if (this.teamsOn()) {
			const w = teams.winner(this.points, this.players, this.settings.winningPoints);
			if (w == null) return;
			this.winner = w.n;
			this.roundOver = true;
			powerupTimer.stop();
			menus.showWin(w.n, w.title);
			return;
		}
		const ranked = this.players.map(p => ({"n": p.n, "pts": this.points[p.n - 1]})).sort((a, b) => b.pts - a.pts);
		if (ranked.length < 2 || ranked[0].pts < this.settings.winningPoints || ranked[0].pts == ranked[1].pts) return;
		this.winner = ranked[0].n;
		this.roundOver = true;
		powerupTimer.stop();
		menus.showWin(this.winner);
	}

	en.updater.addUpdate(this.update, id("lineBattle", ["game"]));
}();
