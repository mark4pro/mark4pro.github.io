/*
	Ball Bouncers
	Seen from the side. Players 1 and 3 stand on the floor, 2 and 4 on the ceiling (their gravity pulls
	up). Roll with Left/Right, hold Forward (A on a controller) to charge a jump and aim it (Left/Right
	or the stick), let go to leap. Point bubbles float in the middle: green +1, yellow +2, purple +1 and
	-1 to every opponent. A ball in the air leaves a tail; touching someone else's tail pops you, which
	costs you a point, and you come back on your side a moment later. Balls bounce off each other, so
	you can jump off one another. With 4 players there can be teams: floor (1 and 3) against ceiling
	(2 and 4), and teammates' tails don't pop you.
*/
const BB = new function() {
	//Match settings (setup screen), saved between sessions
	this.settings = {
		"players": 2,
		"map": 0,
		"winningPoints": 10,
		"bubbles": 3, //point bubbles on the board at once
		"teams": false, //floor against ceiling, 4 players only
		"ai": false,
		"aiPlayers": 1 //the highest numbered players are the AI ones
	};
	Object.assign(this.settings, save.get("BB_Setup", {}));
	this.saveSettings = () => save.set("BB_Setup", this.settings);

	//Gameplay numbers. Speeds are px per frame and gravity px per frame per frame, at 60 fps (scaled for other frame rates)
	this.config = {
		"ballSize": 50,
		"gravity": 0.4,
		"minJump": 6, //launch speed with no charge
		"maxJump": 21.5, //and fully charged, enough to reach the other side
		"chargeTime": 0.9, //seconds to charge fully
		"maxAim": dtr(75), //how far a jump can lean from straight up (or down)
		"aimSpeed": dtr(2.5), //per frame, aiming with keys
		"rollSpeed": 5.5,
		"airControl": 0.12, //sideways push in the air
		"maxAirSpeed": 9, //air control can't push sideways faster than this
		"bounceOff": 7, //least speed a ball in the air leaves another ball with
		"tailTime": 0.65, //seconds a tail point lasts
		"tailWidth": 18,
		"popRadius": 0.72, //of the ball's radius, touching a tail with this pops you
		"respawnTime": 2,
		"safeTime": 1.5, //seconds after coming back that tails can't pop you
		"deathPenalty": 1,
		"bubbleRespawn": 0.6 //seconds before a collected bubble comes back
	};

	//Point bubbles. x = amount for whoever got it (using op r), y = amount for each opponent (using op o).
	//weight = how often it shows up compared to the others
	this.bubbleTypes = [
		{"color": "lime", "size": 14, "weight": 5, "x": 1, "r": "add", "y": null, "o": null, "description": "Gives you 1 point"},
		{"color": "#FFFD00", "size": 14, "weight": 3, "x": 2, "r": "add", "y": null, "o": null, "description": "Gives you 2 points"},
		{"color": "#C040FF", "size": 14, "weight": 2, "x": 1, "r": "add", "y": 1, "o": "sub", "description": "Gives you 1 point and takes 1 from each opponent"}
	];

	const looks = [
		{"ball": () => assets.balls.blue, "color": "deepskyblue", "tail": "rgb(40, 140, 255)"},
		{"ball": () => assets.balls.red, "color": "red", "tail": "rgb(255, 50, 60)"},
		{"ball": () => assets.balls.yellow, "color": "yellow", "tail": "rgb(255, 230, 40)"},
		{"ball": () => assets.balls.green, "color": "lime", "tail": "rgb(60, 230, 80)"}
	];
	this.playerColor = (n) => looks[n - 1].color;
	this.teamNames = {"1": "Floor Team", "-1": "Ceiling Team"};

	this.players = [];
	this.points = [0, 0, 0, 0];
	this.map = null;
	this.running = false;
	this.winner = 0;
	this.time = 0; //seconds of play, for tails and bubbles

	let bubbles = [];
	let effects = []; //pops and point popups: {obj, t, life, update}
	let teamScores = []; //big faint team scores near each team's surface: {obj, side}

	const f = () => clamp(en.dt * 60, 0, 3);
	const radius = () => this.config.ballSize / 2;
	this.teamsOn = () => this.settings.teams && this.players.length == 4;
	this.sameTeam = (a, b) => a === b || (this.teamsOn() && a.side == b.side);

	//Which way a jump goes: aim is the lean from straight away from the player's surface, + is to the right
	this.jumpDir = (side, aim) => ({"x": Math.sin(aim), "y": -side * Math.cos(aim)});
	this.jumpSpeed = (charge) => this.config.minJump + clamp(charge, 0, 1) * (this.config.maxJump - this.config.minJump);

	//Solid map objects a ball bumps into, found once per match. reach = how far from its middle it goes
	let solidList = [];
	const findSolids = () => {
		solidList = this.map.objects.filter(o => o.base.collidable && (o.base.id.hasTag("Wall") || o.base.id.hasTag("Bounce"))).map(o => ({"o": o, "reach": (o.size != undefined) ? Math.hypot(o.size.x, o.size.y) / 2 : Infinity}));
	}
	const probe = circleShape(0, 0, 0);
	this.solidAt = (x, y, r) => {
		probe.x = x;
		probe.y = y;
		probe.r = r;
		for (const s of solidList) {
			const pos = s.o.base.pos;
			if (Math.abs(pos.x - x) > s.reach + r || Math.abs(pos.y - y) > s.reach + r) continue;
			if (shapeVsShape(probe, getCollisionShape(s.o))) return true;
		}
		return false;
	}

	/*
		Where a jump goes, frame by frame, until it hits something or runs out of frames.
		Used for the aiming dots and by the AI. Returns [{x, y, f}], every "every" frames
	*/
	this.predict = (x, y, side, aim, charge, frames=90, every=1) => {
		const d = this.jumpDir(side, aim);
		const s = this.jumpSpeed(charge);
		const w = en.screenMg.resolution.x;
		let vx = d.x * s, vy = d.y * s;
		const out = [];
		for (let k=1; k<=frames; k++) {
			vy += this.config.gravity * side;
			x += vx;
			y += vy;
			if (x < 0) x += w;
			if (x > w) x -= w;
			if (k > 3 && this.solidAt(x, y, radius() - 2)) break;
			if (k % every == 0) out.push({"x": x, "y": y, "f": k});
		}
		return out;
	}

	//Points
	const changePoints = (n, op, amount) => {
		let p = this.points[n - 1];
		switch (op) {
			case "add": p += amount; break;
			case "sub": p = Math.max(0, p - amount); break;
			case "mul": p = (p != 0) ? p * amount : p + 1; break;
			case "div": if (p != 0) p /= amount; break;
			case "set": p = amount; break;
		}
		this.points[n - 1] = Math.floor(p);
	}
	this.opponents = (p) => this.players.filter(q => !this.sameTeam(p, q));
	const applyPoints = (p, type) => {
		if (this.winner != 0) return;
		if (type.x != null) changePoints(p.n, type.r, type.x);
		if (type.y != null) for (const q of this.opponents(p)) changePoints(q.n, type.o, type.y);
	}
	this.teamPoints = (side) => this.players.filter(p => p.side == side).reduce((a, p) => a + this.points[p.n - 1], 0);

	//Effects: a burst of light when a ball pops, numbers floating up off bubbles and pops
	const pop = (x, y, color) => {
		const q = light(7, id("pop", ["ballBouncers"]), color, vec2(x, y), fill2(60), 10);
		q.create();
		effects.push({"obj": q, "t": 0, "life": 0.45, "update": (e, k) => {
			q.size.set(60 + k * 180, 60 + k * 180);
			q.base.alpha = 1 - k;
		}});
	}
	const popup = (x, y, txt, color) => {
		const q = worldText(7, id("popup", ["ballBouncers"]), txt, "Arial", 30, color, vec2(x, y));
		q.addShadow(shadow("black", vec2(1, 1), 3));
		q.create();
		effects.push({"obj": q, "t": 0, "life": 0.8, "update": (e, k) => {
			q.base.pos.y = y - k * 45;
			q.base.alpha = 1 - k * k;
		}});
	}
	const updateEffects = (dt) => {
		for (let i=effects.length - 1; i>=0; i--) {
			const e = effects[i];
			e.t += dt;
			const k = e.t / e.life;
			if (k >= 1) {
				e.obj.base.destroy();
				effects.splice(i, 1);
				continue;
			}
			e.update(e, k);
		}
	}
	const clearEffects = () => {
		for (const e of effects) e.obj.base.destroy();
		effects = [];
	}

	//Bubbles
	const pickType = () => {
		const total = this.bubbleTypes.reduce((a, t) => a + (t.weight || 1), 0);
		let r = rangeFloat(0, total, 4);
		for (let i=0; i<this.bubbleTypes.length; i++) {
			r -= this.bubbleTypes[i].weight || 1;
			if (r <= 0) return i;
		}
		return 0;
	}
	//Random spot in a bubble zone, clear of walls, other bubbles and balls
	const findSpot = (r) => {
		const zones = this.map.zones.bubble;
		let x = 640, y = 360;
		for (let tries=0; tries<40; tries++) {
			const z = zones[rangeInt(0, zones.length - 1)];
			if (z == undefined) break;
			x = rangeFloat(z.x - z.w / 2 + r, z.x + z.w / 2 - r, 2);
			y = rangeFloat(z.y - z.h / 2 + r, z.y + z.h / 2 - r, 2);
			if (this.solidAt(x, y, r + 10)) continue;
			if (bubbles.some(b => b.obj != null && Math.hypot(b.x - x, b.y - y) < 120)) continue;
			if (this.players.some(p => !p.dead && Math.hypot(p.obj.base.pos.x - x, p.obj.base.pos.y - y) < 90)) continue;
			break;
		}
		return {"x": x, "y": y};
	}
	const spawnBubble = (b) => {
		b.type = pickType();
		const data = this.bubbleTypes[b.type];
		const spot = findSpot(data.size);
		b.x = spot.x;
		b.y = spot.y;
		b.phase = rangeFloat(0, PI2, 3);
		b.wait = 0;
		b.r = data.size;
		b.obj = light(3, id("bubble", ["ballBouncers", "bubble"]), data.color, vec2(b.x, b.y), fill2(data.size * 3.2), data.size * 0.7);
		b.obj.create();
	}
	const clearBubbles = () => {
		for (const b of bubbles) if (b.obj) b.obj.base.destroy();
		bubbles = [];
	}
	this.bubbles = () => bubbles.filter(b => b.obj != null);
	const updateBubbles = (dt) => {
		for (const b of bubbles) {
			if (b.obj == null) {
				b.wait -= dt;
				if (b.wait <= 0) spawnBubble(b);
				continue;
			}
			b.obj.base.pos.set(b.x, b.y + Math.sin(this.time * 2 + b.phase) * 6);
		}
	}
	const collect = (p, b) => {
		const data = this.bubbleTypes[b.type];
		applyPoints(p, data);
		popup(b.obj.base.pos.x, b.obj.base.pos.y - 10, "+" + data.x, data.color);
		if (data.y != null) for (const q of this.opponents(p)) if (!q.dead) popup(q.obj.base.pos.x, q.obj.base.pos.y - 30 * q.side, "-" + data.y, "red");
		b.obj.base.destroy();
		b.obj = null;
		b.wait = this.config.bubbleRespawn;
	}

	//Players
	const makePlayer = (n) => {
		const s = this.map.spawns[n - 1];
		const size = this.config.ballSize;
		const look = looks[n - 1];
		const obj = quad(5, id("ball_" + n, ["ballBouncers", "ball"]), look.ball(), vec2(s.x, s.y), fill2(size));
		obj.base.collidable = true;
		obj.base.collider = circleCollider(size / 2);
		obj.addShadow(shadow(look.tail, vec2(), 14));
		obj.create();

		const label = worldText(8, id("ball_" + n + "_label", ["ballBouncers"]), "", "Arial", 22, "white", vec2(s.x, s.y));
		label.addShadow(shadow("black", vec2(1, 1), 3));
		label.create();

		const tail = trail(4, id("ball_" + n + "_tail", ["ballBouncers", "tail"]), look.tail, this.config.tailWidth);
		tail.tailWidth = 0.25;
		tail.breakDist = 100;
		tail.base.comp = "lighter";
		tail.create();

		//Aiming: an arrow that grows with the charge and dots along where the jump will go
		const arrow = quad(6, id("ball_" + n + "_aim", ["ballBouncers"]), "white", vec2(s.x, s.y), vec2(10, 6));
		arrow.hidden = true;
		arrow.create();
		const dots = [];
		for (let i=0; i<14; i++) {
			const d = circle(4, id("ball_" + n + "_dot", ["ballBouncers"]), look.color, vec2(), 8);
			d.hidden = true;
			d.create();
			dots.push(d);
		}

		const st = this.settings;
		const p = {
			"n": n,
			"ai": st.ai && n > st.players - clamp(st.aiPlayers, 0, st.players),
			"side": (n % 2 == 1) ? 1 : -1, //1 = floor (gravity down), -1 = ceiling (gravity up)
			"obj": obj,
			"label": label,
			"tail": tail,
			"arrow": arrow,
			"dots": dots,
			"vx": 0,
			"vy": 0,
			"grounded": false,
			"charging": false,
			"charge": 0,
			"aim": 0,
			"spin": 0,
			"dead": false,
			"respawn": 0,
			"safe": this.config.safeTime,
			"lastTail": null
		};
		p.destroy = () => {
			for (const o of [obj, label, tail, arrow].concat(dots)) o.base.destroy();
		}
		return p;
	}
	this.getPlayer = (n) => this.players.find(p => p.n == n) || null;

	const respawn = (p) => {
		const s = this.map.spawns[p.n - 1];
		p.obj.base.pos.set(s.x, s.y);
		p.vx = p.vy = 0;
		p.charge = 0;
		p.charging = false;
		p.aim = 0;
		p.dead = false;
		p.safe = this.config.safeTime;
		p.obj.hidden = false;
		p.label.hidden = false;
	}
	const popPlayer = (p) => {
		const pos = p.obj.base.pos;
		p.dead = true;
		p.respawn = this.config.respawnTime;
		p.charging = false;
		p.obj.hidden = true;
		p.label.hidden = true;
		pop(pos.x, pos.y, looks[p.n - 1].tail);
		if (this.winner == 0 && this.config.deathPenalty > 0) {
			changePoints(p.n, "sub", this.config.deathPenalty);
			popup(pos.x, pos.y, "-" + this.config.deathPenalty, "red");
		}
	}

	this.start = () => {
		this.stop();
		this.saveSettings();
		this.map = bbMaps[clamp(this.settings.map, 0, bbMaps.length - 1)];
		this.map.load();
		findSolids();
		this.points = [0, 0, 0, 0];
		this.winner = 0;
		this.time = 0;
		for (let n=1; n<=this.settings.players; n++) this.players.push(makePlayer(n));
		for (let i=0; i<clamp(this.settings.bubbles, 1, 10); i++) {
			const b = {"obj": null, "wait": 0};
			bubbles.push(b);
			spawnBubble(b);
		}
		if (this.teamsOn()) {
			for (const side of [1, -1]) {
				const q = worldText(1, id("team_score", ["ballBouncers"]), "", "Arial", 110, (side == 1) ? "rgb(150, 185, 255)" : "rgb(255, 150, 170)", vec2(640, (side == 1) ? 590 : 130));
				q.base.alpha = 0.2;
				q.create();
				teamScores.push({"obj": q, "side": side});
			}
		}
		this.running = true;
	}

	this.stop = () => {
		this.running = false;
		for (const p of this.players) p.destroy();
		this.players = [];
		clearBubbles();
		clearEffects();
		for (const t of teamScores) t.obj.base.destroy();
		teamScores = [];
		if (this.map != null) this.map.unload();
		this.map = null;
		solidList = [];
	}

	//Highest score (team score with teams) at or over the target wins, unless it's a tie
	const checkWin = () => {
		if (this.winner != 0) return;
		const goal = this.settings.winningPoints;
		if (this.teamsOn()) {
			const floor = this.teamPoints(1), ceiling = this.teamPoints(-1);
			if (Math.max(floor, ceiling) < goal || floor == ceiling) return;
			const side = (floor > ceiling) ? 1 : -1;
			//The team's top scorer stands for it on the win screen
			const best = this.players.filter(p => p.side == side).sort((a, b) => this.points[b.n - 1] - this.points[a.n - 1])[0];
			this.winner = best.n;
			menus.showWin(best.n, this.teamNames[side] + " Wins!");
			return;
		}
		const ranked = this.players.map(p => ({"n": p.n, "pts": this.points[p.n - 1]})).sort((a, b) => b.pts - a.pts);
		if (ranked.length < 2 || ranked[0].pts < goal || ranked[0].pts == ranked[1].pts) return;
		this.winner = ranked[0].n;
		menus.showWin(this.winner);
	}

	/*
		Input: {move: -1..1, jump: held, aim: lean to aim at (radians) or null, aimTurn: -1..1 to turn the aim}.
		Keys: Left/Right roll (or turn the aim while charging), Forward charges. Controller: the stick rolls
		(or points the jump while charging), A charges
	*/
	const readInput = (p) => {
		if (p.ai) return bbAI.think(p);
		const kb = en.keyBinder;
		const dir = (kb.isDown("P" + p.n + " Right") ? 1 : 0) - (kb.isDown("P" + p.n + " Left") ? 1 : 0);
		const input = {"move": dir, "jump": kb.isDown("P" + p.n + " Forward"), "aim": null, "aimTurn": dir};
		const pad = en.gamepads.player(p.n);
		if (pad.connected) {
			if (pad.isDown("a")) input.jump = true;
			if (pad.left.mag > 0) {
				input.move = clamp(pad.left.x * 1.4, -1, 1);
				//Stick pointing away from the surface sets the aim directly
				const lean = Math.atan2(pad.left.x, -p.side * pad.left.y);
				if (pad.left.mag > 0.35 && Math.abs(lean) < dtr(110)) {
					input.aim = clamp(lean, -this.config.maxAim, this.config.maxAim);
					input.aimTurn = 0;
				}
			}
		}
		return input;
	}

	const contactTmp = contact();
	const moveBall = (p, input, fs, dt) => {
		const cfg = this.config;
		const pos = p.obj.base.pos;
		const res = en.screenMg.resolution;

		if (p.grounded) {
			if (input.jump) {
				//Charging: stop rolling and aim
				p.charging = true;
				p.charge = Math.min(1, p.charge + dt / cfg.chargeTime);
				if (input.aim != null) p.aim = input.aim;
				else p.aim = clamp(p.aim + input.aimTurn * cfg.aimSpeed * fs, -cfg.maxAim, cfg.maxAim);
				p.vx *= Math.pow(0.8, fs);
			} else if (p.charging) {
				//Let go: jump
				const d = this.jumpDir(p.side, p.aim);
				const s = this.jumpSpeed(p.charge);
				p.vx = d.x * s;
				p.vy = d.y * s;
				p.charging = false;
				p.charge = 0;
				p.grounded = false;
			} else {
				p.vx += (input.move * cfg.rollSpeed - p.vx) * Math.min(1, 0.25 * fs);
			}
		} else {
			p.charging = false;
			p.charge = 0;
			const push = input.move * cfg.airControl * fs;
			if (Math.abs(p.vx + push) < cfg.maxAirSpeed || Math.sign(push) != Math.sign(p.vx)) p.vx += push;
		}

		p.vy += cfg.gravity * p.side * fs;
		pos.x += p.vx * fs;
		pos.y += p.vy * fs;
		if (pos.x < 0) pos.x += res.x;
		if (pos.x > res.x) pos.x -= res.x;

		//Walls: land on the ones under you (for ceiling players, the ones above), bounce off the rest
		p.grounded = false;
		const c = contactTmp;
		for (const s of solidList) {
			const w = s.o;
			if (!pushOut(p.obj, w, c)) continue;
			const n = c.normal; //points into the wall
			const bouncy = w.base.id.hasTag("Bounce");
			const support = !bouncy && n.y * p.side > 0.5;
			if (support) p.grounded = true;
			const vn = p.vx * n.x + p.vy * n.y;
			if (vn <= 0) continue;
			const e = bouncy ? 1 : (support ? (vn > 4 ? 0.3 : 0) : 0.45);
			p.vx -= (1 + e) * vn * n.x;
			p.vy -= (1 + e) * vn * n.y;
			if (bouncy && vn < cfg.bounceOff) {
				p.vx -= (cfg.bounceOff - vn) * n.x;
				p.vy -= (cfg.bounceOff - vn) * n.y;
			}
		}
		if (p.grounded && p.vy * p.side > 0) p.vy = 0;

		p.spin += p.vx * fs / radius() * p.side;
		p.obj.base.rot = p.spin;
	}

	//Balls bounce off each other. One in the air always leaves with some speed, so you can jump off another ball
	const bump = (a, b) => {
		const pa = a.obj.base.pos, pb = b.obj.base.pos;
		let dx = pb.x - pa.x, dy = pb.y - pa.y;
		const dist = Math.hypot(dx, dy);
		const min = radius() * 2;
		if (dist >= min || dist == 0) return;
		dx /= dist;
		dy /= dist;
		//Split the overlap, unless one of them is standing still on its surface
		const overlap = min - dist;
		const shareA = (a.grounded && !b.grounded) ? 0 : ((b.grounded && !a.grounded) ? 1 : 0.5);
		pa.x -= dx * overlap * shareA;
		pa.y -= dy * overlap * shareA;
		pb.x += dx * overlap * (1 - shareA);
		pb.y += dy * overlap * (1 - shareA);

		const rv = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
		if (rv < 0) {
			const k = (1 + 0.9) / 2 * rv;
			a.vx += k * dx;
			a.vy += k * dy;
			b.vx -= k * dx;
			b.vy -= k * dy;
		}
		const off = this.config.bounceOff;
		if (!a.grounded) {
			const out = -(a.vx * dx + a.vy * dy);
			if (out < off) {
				a.vx -= (off - out) * dx;
				a.vy -= (off - out) * dy;
			}
		}
		if (!b.grounded) {
			const out = b.vx * dx + b.vy * dy;
			if (out < off) {
				b.vx += (off - out) * dx;
				b.vy += (off - out) * dy;
			}
		}
	}

	//Tails: a point every few px while in the air, each one fading out over tailTime
	const updateTail = (p) => {
		const tail = p.tail;
		const pos = p.obj.base.pos;
		const life = this.config.tailTime;
		while (tail.points.length > 0 && this.time - tail.points[0].t > life) tail.trim(1);
		const flying = !p.dead && !p.grounded;
		const last = tail.points[tail.points.length - 1];
		if (flying && (last == undefined || Math.hypot(last.x - pos.x, last.y - pos.y) >= 8)) {
			tail.addPoint(pos.x, pos.y, Math.atan2(p.vy, p.vx)).t = this.time;
		}
		for (const pt of tail.points) pt.alpha = clamp(1 - (this.time - pt.t) / life, 0, 1);
		tail.head = flying ? {"x": pos.x, "y": pos.y, "dir": Math.atan2(p.vy, p.vx), "alpha": 1} : null;
	}

	//The arrow and the dots showing where a charging jump will go (people only, the AI doesn't need them)
	const updateAim = (p) => {
		const show = p.charging && !p.dead && !p.ai;
		p.arrow.hidden = !show;
		for (const d of p.dots) d.hidden = true;
		if (!show) return;
		const pos = p.obj.base.pos;
		const d = this.jumpDir(p.side, p.aim);
		const len = 20 + p.charge * 70;
		p.arrow.size.set(len, 6);
		p.arrow.base.rot = Math.atan2(d.y, d.x);
		p.arrow.base.pos.set(pos.x + d.x * (radius() + len / 2), pos.y + d.y * (radius() + len / 2));
		p.arrow.color = (p.charge >= 1) ? looks[p.n - 1].color : "white";
		const path = this.predict(pos.x, pos.y, p.side, p.aim, p.charge, 70, 5);
		path.forEach((pt, i) => {
			const dot = p.dots[i];
			if (!dot) return;
			dot.hidden = false;
			dot.base.pos.set(pt.x, pt.y);
			dot.base.alpha = 0.95 * (1 - i / p.dots.length);
		});
	}

	//Every frame
	this.update = () => {
		if (!this.running || en.isPaused) return;
		const fs = f();
		const dt = Math.min(en.dt, 0.1);
		const map = this.map;
		const res = en.screenMg.resolution;
		const r = radius();
		this.time += dt;

		if (map.script != null) map.script(map, fs);
		updateBubbles(dt);
		updateEffects(dt);

		for (const p of this.players) {
			if (p.dead) {
				p.respawn -= dt;
				if (p.respawn <= 0) respawn(p);
				continue;
			}
			moveBall(p, readInput(p), fs, dt);
			p.safe = Math.max(0, p.safe - dt);
			p.obj.base.alpha = (p.safe > 0) ? 0.45 + 0.55 * Math.abs(Math.sin(this.time * 12)) : 1;
		}
		for (let i=0; i<this.players.length; i++) {
			for (let j=i + 1; j<this.players.length; j++) {
				if (!this.players[i].dead && !this.players[j].dead) bump(this.players[i], this.players[j]);
			}
		}

		for (const p of this.players) {
			updateTail(p);
			if (p.dead) {
				updateAim(p);
				continue;
			}
			const pos = p.obj.base.pos;
			for (const b of bubbles) {
				if (b.obj != null && this.winner == 0 && Math.hypot(b.obj.base.pos.x - pos.x, b.obj.base.pos.y - pos.y) < r + b.r) collect(p, b);
			}
			updateAim(p);

			//Label on the open side of the ball, kept on screen
			const labelHalf = p.label.getWidth() / 2;
			p.label.base.pos.set(clamp(pos.x, labelHalf, res.x - labelHalf), clamp(pos.y - p.side * (r + 14), 60, res.y - 60));
			const pts = this.points[p.n - 1];
			p.label.txt = options.showNames ? profiles.name(p.n) + ": " + pts : pts;
		}

		//Someone else's tail pops you
		if (this.winner == 0) {
			for (const p of this.players) {
				if (p.dead || p.safe > 0) continue;
				const pos = p.obj.base.pos;
				for (const q of this.players) {
					if (this.sameTeam(p, q)) continue;
					if (q.tail.hitCircle(pos.x, pos.y, r * this.config.popRadius, 0.1) != -1) {
						popPlayer(p);
						break;
					}
				}
			}
		}

		for (const t of teamScores) t.obj.txt = String(this.teamPoints(t.side));
		checkWin();
	}

	en.updater.addUpdate(this.update, id("ballBouncers", ["game"]));
}();
