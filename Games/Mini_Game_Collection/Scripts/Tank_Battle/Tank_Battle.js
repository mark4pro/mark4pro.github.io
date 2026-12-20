/*
	Tank Battle (Tank War in the old version)
	Tanks turn with Left/Right and drive with Forward, firing while they drive. Hitting a tank wins a
	point; the round ends when one tank is left. Between rounds everyone spends upgrade points
	(2 for a hit, 1 for being hit) on the upgrades in this.upgrades.
	Teams (4 players, see Scripts/Teams.js): bullets pass through teammates, the round ends when one
	team is left and points count for the team.
*/
const TB = new function() {
	//Match settings (setup screen), saved between sessions
	this.settings = {
		"players": 2,
		"map": 0,
		"winningPoints": 10,
		"upgrades": true,
		"teams": false, //1 and 3 against 2 and 4, 4 players only
		"ai": false,
		"aiPlayers": 1 //the highest numbered players are the AI ones
	};
	Object.assign(this.settings, save.get("TB_Setup", {}));
	this.saveSettings = () => save.set("TB_Setup", this.settings);

	//Gameplay numbers. Speeds and turning are per frame at 60 fps (scaled for other frame rates)
	this.config = {
		"tankSize": 50,
		"hitRadius": 22, //tanks are circles this big for bullets and bumping
		"bulletSize": 5,
		"bulletSpeed": 2, //times the tank's speed, like the old game
		"trackEvery": 25, //px driven between dirt tracks
		"trackFade": 1, //alpha lost per second
		"maxTracks": 60, //per tank
		"roundDelay": 600, //ms after the last explosion before the upgrades or the next round
		"killPoints": 1,
		"killUpgradePoints": 2,
		"hitUpgradePoints": 1
	};

	/*
		Upgrades, bought between rounds. levels[0] is what every tank starts with, each upgrade
		moves one step along. To add one: add an entry here and read it with stat(p, key)
	*/
	this.upgrades = [
		{"key": "speed", "name": "Speed", "levels": [10 / 3, 5, 20 / 3]}, //px per frame
		{"key": "fireRate", "name": "Fire Rate", "levels": [400, 350, 300, 250, 200, 150]}, //ms between shots
		{"key": "turn", "name": "Turn Speed", "levels": [dtr(5 / 3), dtr(10 / 3), dtr(5)]} //radians per frame
	];
	const upgrade = (key) => this.upgrades.find(u => u.key == key);
	const stat = (p, key) => {
		const u = upgrade(key);
		return u.levels[clamp(this.loadouts[p.n - 1][key] || 0, 0, u.levels.length - 1)];
	}
	this.stat = stat;

	const looks = [
		{"tank": () => assets.tanks.blue, "bullet": "darkblue", "color": "deepskyblue"},
		{"tank": () => assets.tanks.red, "bullet": "darkred", "color": "red"},
		{"tank": () => assets.tanks.yellow, "bullet": "#9a8a00", "color": "yellow"},
		{"tank": () => assets.tanks.green, "bullet": "darkgreen", "color": "lime"}
	];
	this.playerColor = (n) => looks[n - 1].color;

	this.players = [];
	this.points = [0, 0, 0, 0];
	this.upgradePoints = [0, 0, 0, 0];
	this.loadouts = [{}, {}, {}, {}]; //upgrade levels per player, kept for the whole match
	this.map = null;
	this.running = false;
	this.phase = "play"; //"play", "roundOver" (explosions), "upgrades", "over"
	this.winner = 0;

	let bullets = [];
	let explosions = [];
	let lastScorers = []; //who hit someone this round (they pick upgrades first)
	let roundTimer = null;

	this.teamsOn = () => teams.on(this.settings, this.settings.players);
	this.sameTeam = (a, b) => teams.same(this.teamsOn(), a.n, b.n);
	this.opponents = (p) => this.players.filter(q => !this.sameTeam(p, q));
	let teamHud = null;

	const f = () => clamp(en.dt * 60, 0, 3);
	const tankRot = (dir) => dir + Math.PI / 2; //the sprites face up

	//Players
	const makePlayer = (n) => {
		const s = this.map.spawns[n - 1];
		const size = this.config.tankSize;
		const obj = quad(5, id("tank_" + n, ["tankBattle", "tank"]), looks[n - 1].tank(), vec2(s.x, s.y), fill2(size), tankRot(s.dir));
		obj.base.collidable = true;
		obj.base.collider = circleCollider(this.config.hitRadius);
		obj.addShadow(shadow("rgba(0, 0, 0, 0.7)", vec2(3, 3), 5));
		obj.create();

		const label = worldText(8, id("tank_" + n + "_label", ["tankBattle"]), "", "Arial", 22, "white", vec2(s.x, s.y - size / 2));
		label.addShadow(shadow("black", vec2(1, 1), 3));
		label.create();

		const st = this.settings;
		const p = {
			"n": n,
			"ai": st.ai && n > st.players - clamp(st.aiPlayers, 0, st.players),
			"obj": obj,
			"label": label,
			"dir": s.dir,
			"dead": false,
			"turn": 0, //-1..1 this frame
			"forward": false,
			"fireWait": 0,
			"tracks": [],
			"ring": null,
			"lastTrack": {"x": s.x, "y": s.y}
		};
		p.fireWait = stat(p, "fireRate");
		p.destroy = () => {
			obj.base.destroy();
			label.base.destroy();
			for (const t of p.tracks) t.base.destroy();
			if (p.ring) p.ring.base.destroy();
		}
		return p;
	}

	this.getPlayer = (n) => this.players.find(p => p.n == n) || null;

	//Bullets
	const shoot = (p) => {
		const size = this.config.bulletSize;
		const pos = p.obj.base.pos;
		const reach = this.config.tankSize / 2;
		const q = quad(4, id("bullet", ["tankBattle", "bullet"]), looks[p.n - 1].bullet, vec2(pos.x + Math.cos(p.dir) * reach, pos.y + Math.sin(p.dir) * reach), fill2(size), p.dir);
		q.base.collidable = true;
		q.base.collider = circleCollider(size / 2 + 1);
		q.addShadow(shadow("white", vec2(), 15));
		q.create();
		const speed = stat(p, "speed") * this.config.bulletSpeed;
		bullets.push({"obj": q, "owner": p.n, "vx": Math.cos(p.dir) * speed, "vy": Math.sin(p.dir) * speed});
	}
	const clearBullets = () => {
		for (const b of bullets) b.obj.base.destroy();
		bullets = [];
	}
	this.bullets = () => bullets;

	//Explosions: the old 7 frame animation, fading out over the last frames
	const explosionFrameMs = 70;
	const explode = (x, y) => {
		const frame = assets.tanks.explosion[0];
		const q = quad(7, id("explosion", ["tankBattle"]), frame.img, vec2(x, y), frame.size.dup());
		q.create();
		explosions.push({"obj": q, "t": 0});
	}
	const updateExplosions = (dtMs) => {
		const frames = assets.tanks.explosion;
		for (let i=explosions.length - 1; i>=0; i--) {
			const e = explosions[i];
			e.t += dtMs;
			const k = Math.floor(e.t / explosionFrameMs);
			if (k >= frames.length) {
				e.obj.base.destroy();
				explosions.splice(i, 1);
				continue;
			}
			if (e.obj.color !== frames[k].img) {
				e.obj.color = frames[k].img;
				e.obj.loadedImage = null;
				e.obj.size.set(frames[k].size.x, frames[k].size.y);
			}
			e.obj.base.alpha = (k < 3) ? 1 : clamp(1 - (e.t - 3 * explosionFrameMs) / (4 * explosionFrameMs), 0, 1);
		}
	}
	const clearExplosions = () => {
		for (const e of explosions) e.obj.base.destroy();
		explosions = [];
	}

	//Dirt: tracks behind a moving tank, a ring under one turning on the spot. They fade away
	const updateDirt = (p, dt) => {
		const pos = p.obj.base.pos;
		if (!p.dead && p.forward && Math.hypot(pos.x - p.lastTrack.x, pos.y - p.lastTrack.y) >= this.config.trackEvery) {
			const t = quad(2, id("dirt_track", ["tankBattle"]), assets.tanks.dirtTracks, vec2(pos.x, pos.y), fill2(this.config.tankSize), tankRot(p.dir));
			t.base.alpha = 0.8;
			t.create();
			p.tracks.push(t);
			p.lastTrack = {"x": pos.x, "y": pos.y};
			if (p.tracks.length > this.config.maxTracks) p.tracks.shift().base.destroy();
		}
		if (!p.forward) p.lastTrack = {"x": pos.x, "y": pos.y};

		const spinning = !p.dead && !p.forward && p.turn != 0;
		if (spinning && (p.ring == null || Math.hypot(p.ring.base.pos.x - pos.x, p.ring.base.pos.y - pos.y) > 5)) {
			if (p.ring) p.tracks.push(p.ring); //the old ring fades with the tracks
			p.ring = quad(2, id("dirt_ring", ["tankBattle"]), assets.tanks.dirtRing, vec2(pos.x, pos.y), fill2(this.config.tankSize));
			p.ring.create();
		}
		if (p.ring) {
			const onIt = Math.hypot(p.ring.base.pos.x - pos.x, p.ring.base.pos.y - pos.y) <= 5;
			if (!onIt) {
				p.tracks.push(p.ring);
				p.ring = null;
			}
		}

		for (let i=p.tracks.length - 1; i>=0; i--) {
			const t = p.tracks[i];
			t.base.alpha -= this.config.trackFade * dt * (t.base.id.name == "dirt_ring" ? 1 : 0.8);
			if (t.base.alpha <= 0) {
				t.base.destroy();
				p.tracks.splice(i, 1);
			}
		}
	}

	//Teleports a tank through a map portal it's touching (see Scripts/Maps.js)
	const usePortals = (p) => {
		for (const o of this.map.objects) {
			if (!o.base.id.hasTag("Portal")) continue;
			const exit = this.map.portals[o.base.id.name];
			if (exit == undefined || !objCollide(p.obj, o)) continue;
			const pos = p.obj.base.pos;
			const out = exit(pos.x, pos.y, p.dir);
			pos.set(out.x, out.y);
			p.dir = out.dir;
			return;
		}
	}

	//Rounds
	const startRound = () => {
		for (const p of this.players) p.destroy();
		this.players = [];
		clearBullets();
		clearExplosions();
		for (let n=1; n<=this.settings.players; n++) this.players.push(makePlayer(n));
		this.phase = "play";
		this.shop = null;
		lastScorers = [];
	}

	this.start = () => {
		this.stop();
		this.saveSettings();
		this.map = tbMaps[clamp(this.settings.map, 0, tbMaps.length - 1)];
		this.map.load();
		this.points = [0, 0, 0, 0];
		this.upgradePoints = [0, 0, 0, 0];
		this.loadouts = [{}, {}, {}, {}];
		this.winner = 0;
		this.running = true;
		if (this.teamsOn()) teamHud = teams.hud("tankBattle");
		startRound();
	}

	this.stop = () => {
		this.running = false;
		if (roundTimer != null) roundTimer.stop();
		roundTimer = null;
		for (const p of this.players) p.destroy();
		this.players = [];
		clearBullets();
		clearExplosions();
		this.shop = null;
		if (teamHud != null) teamHud.destroy();
		teamHud = null;
		if (this.map != null) this.map.unload();
		this.map = null;
	}

	//Highest score at or over the target wins, unless it's a tie
	const checkWin = () => {
		if (this.teamsOn()) {
			const w = teams.winner(this.points, this.players, this.settings.winningPoints);
			if (w == null) return false;
			this.winner = w.n;
			this.phase = "over";
			menus.showWin(w.n, w.title);
			return true;
		}
		const ranked = this.players.map(p => ({"n": p.n, "pts": this.points[p.n - 1]})).sort((a, b) => b.pts - a.pts);
		if (ranked.length < 2 || ranked[0].pts < this.settings.winningPoints || ranked[0].pts == ranked[1].pts) return false;
		this.winner = ranked[0].n;
		this.phase = "over";
		menus.showWin(this.winner);
		return true;
	}

	/*
		Upgrades between rounds. this.shop = {queue: player numbers still to go, n: whose turn}.
		AI players buy straight away; people use the upgrade screen, their keys (Left/Right to pick,
		Forward to buy, Confirm when done) or their controller (D-pad or stick to pick, A to buy, B when done)
	*/
	this.shop = null;
	this.canBuy = (n, key) => {
		const u = upgrade(key);
		return this.upgradePoints[n - 1] > 0 && (this.loadouts[n - 1][key] || 0) < u.levels.length - 1;
	}
	this.buy = (key) => {
		if (this.shop == null) return false;
		const n = this.shop.n;
		if (!this.canBuy(n, key)) return false;
		this.loadouts[n - 1][key] = (this.loadouts[n - 1][key] || 0) + 1;
		this.upgradePoints[n - 1]--;
		return true;
	}
	const aiShop = (n) => {
		//Fire rate first, then speed and turning
		for (const key of ["fireRate", "speed", "turn", "fireRate", "fireRate", "speed", "turn", "fireRate", "fireRate"]) {
			if (this.canBuy(n, key)) {
				this.loadouts[n - 1][key] = (this.loadouts[n - 1][key] || 0) + 1;
				this.upgradePoints[n - 1]--;
			}
		}
	}
	const anythingToBuy = (n) => this.upgrades.some(u => this.canBuy(n, u.key));
	this.nextShopper = () => {
		if (this.shop == null) return;
		while (this.shop.queue.length > 0) {
			const n = this.shop.queue.shift();
			const p = this.getPlayer(n);
			if (!anythingToBuy(n)) continue;
			if (p != null && p.ai) {
				aiShop(n);
				continue;
			}
			this.shop.n = n;
			this.shop.pick = 0;
			this.shop.stickX = 0;
			return;
		}
		startRound();
	}
	const openShop = (scorers) => {
		const order = scorers.concat(this.players.map(p => p.n).filter(n => !scorers.includes(n)));
		this.phase = "upgrades";
		this.shop = {"queue": order, "n": 0, "pick": 0};
		this.nextShopper();
	}
	const shopInput = () => {
		if (this.shop == null || this.shop.n == 0) return;
		const sh = this.shop;
		const n = sh.n;
		const kb = en.keyBinder;
		const pad = en.gamepads.player(n);
		//The stick picks once per push, like a key press
		const stickX = pad.connected ? pad.left.x : 0;
		const flick = (stickX <= -0.6 && sh.stickX > -0.6) ? -1 : ((stickX >= 0.6 && sh.stickX < 0.6) ? 1 : 0);
		sh.stickX = stickX;

		const count = this.upgrades.length;
		const left = kb.wasPressed("P" + n + " Left") || (pad.connected && pad.wasPressed("left")) || flick == -1;
		const right = kb.wasPressed("P" + n + " Right") || (pad.connected && pad.wasPressed("right")) || flick == 1;
		if (left) sh.pick = (sh.pick + count - 1) % count;
		if (right) sh.pick = (sh.pick + 1) % count;
		if (kb.wasPressed("P" + n + " Forward") || (pad.connected && pad.wasPressed("a"))) this.buy(this.upgrades[sh.pick].key);
		if (pad.connected && pad.wasPressed("b")) this.nextShopper();
	}

	const endRound = () => {
		this.phase = "roundOver";
		for (const p of this.players) {
			p.forward = false;
			p.turn = 0;
		}
		clearBullets();
	}
	const afterRound = () => {
		roundTimer = null;
		if (checkWin()) return;
		if (this.settings.upgrades) openShop(lastScorers);
		else startRound();
	}

	const hit = (shooter, victim) => {
		victim.dead = true;
		victim.obj.color = assets.tanks.dead;
		victim.obj.loadedImage = null;
		explode(victim.obj.base.pos.x, victim.obj.base.pos.y);
		if (this.winner == 0) {
			this.points[shooter - 1] += this.config.killPoints;
			this.upgradePoints[shooter - 1] += this.config.killUpgradePoints;
			this.upgradePoints[victim.n - 1] += this.config.hitUpgradePoints;
		}
		if (!lastScorers.includes(shooter)) lastScorers.push(shooter);
	}

	//Input: keys, or the left stick (point it where to go, push it to drive)
	const readInput = (p, fs) => {
		if (p.ai) {
			const a = tbAI.think(p, fs);
			p.turn = a.turn;
			p.forward = a.forward;
			return;
		}
		const kb = en.keyBinder;
		p.turn = (kb.isDown("P" + p.n + " Right") ? 1 : 0) - (kb.isDown("P" + p.n + " Left") ? 1 : 0);
		p.forward = kb.isDown("P" + p.n + " Forward");
		const pad = en.gamepads.player(p.n);
		if (pad.connected && pad.left.mag > 0) {
			let d = (pad.left.angle - p.dir) % PI2;
			if (d > Math.PI) d -= PI2;
			if (d < -Math.PI) d += PI2;
			p.turn = clamp(d / Math.max(stat(p, "turn") * fs, 0.001), -1, 1);
			p.forward = pad.left.mag > 0.5 && Math.abs(d) < Math.PI / 2;
		}
	}

	//Every frame
	this.update = () => {
		if (!this.running || en.isPaused) return;
		const fs = f();
		const dt = Math.min(en.dt, 0.1);
		const map = this.map;
		const res = en.screenMg.resolution;
		const size = this.config.tankSize;

		if (map.script != null) map.script(map, fs);
		updateExplosions(dt * 1000);

		for (const p of this.players) {
			const obj = p.obj;
			const pos = obj.base.pos;

			if (this.phase == "play" && !p.dead) {
				readInput(p, fs);
				p.dir += p.turn * stat(p, "turn") * fs;
				if (p.forward) {
					const speed = stat(p, "speed");
					pos.x += Math.cos(p.dir) * speed * fs;
					pos.y += Math.sin(p.dir) * speed * fs;
					p.fireWait -= dt * 1000;
					if (p.fireWait <= 0) {
						shoot(p);
						p.fireWait += stat(p, "fireRate");
					}
				} else {
					p.fireWait = stat(p, "fireRate");
				}

				//Wrap around the screen edges
				if (pos.x < 0) pos.x += res.x;
				if (pos.x > res.x) pos.x -= res.x;
				if (pos.y < 0) pos.y += res.y;
				if (pos.y > res.y) pos.y -= res.y;

				usePortals(p);
				for (const w of map.objects) {
					if (w.base.id.hasTag("Wall") || w.base.id.hasTag("Bounce")) pushOut(obj, w);
				}
				//Tanks push each other apart
				for (const q of this.players) {
					if (q === p || q.dead) continue;
					const c = contact();
					if (!objCollide(obj, q.obj, c)) continue;
					pos.x -= c.normal.x * c.depth / 2;
					pos.y -= c.normal.y * c.depth / 2;
					q.obj.base.pos.x += c.normal.x * c.depth / 2;
					q.obj.base.pos.y += c.normal.y * c.depth / 2;
				}
			}
			obj.base.rot = tankRot(p.dir);
			updateDirt(p, dt);

			//Name and points above the tank, kept on screen
			const labelHalf = p.label.getWidth() / 2;
			p.label.base.pos.set(clamp(pos.x, labelHalf, res.x - labelHalf), Math.max(pos.y - size / 2 - 4, p.label.fSize / 2));
			const pts = this.points[p.n - 1];
			p.label.txt = options.showNames ? profiles.name(p.n) + ": " + pts : pts;
			p.label.color = teams.labelColor(this.teamsOn(), p.n);
		}

		//Bullets: leave the screen, stop at walls, bounce off Bounce walls, destroy tanks
		const c = contact();
		for (let i=bullets.length - 1; i>=0; i--) {
			const b = bullets[i];
			const bp = b.obj.base.pos;
			bp.x += b.vx * fs;
			bp.y += b.vy * fs;
			let gone = bp.x < 0 || bp.x > res.x || bp.y < 0 || bp.y > res.y;
			for (const w of map.objects) {
				if (gone) break;
				const bounce = w.base.id.hasTag("Bounce");
				if (!bounce && !w.base.id.hasTag("Wall")) continue;
				if (!pushOut(b.obj, w, c)) continue;
				if (!bounce) {
					gone = true;
					break;
				}
				const d = b.vx * c.normal.x + b.vy * c.normal.y;
				if (d > 0) {
					b.vx -= 2 * d * c.normal.x;
					b.vy -= 2 * d * c.normal.y;
					b.obj.base.rot = Math.atan2(b.vy, b.vx);
				}
			}
			if (!gone && this.phase == "play") {
				for (const p of this.players) {
					if (p.dead || teams.same(this.teamsOn(), p.n, b.owner) || !objCollide(b.obj, p.obj)) continue;
					hit(b.owner, p);
					gone = true;
					break;
				}
			}
			if (gone) {
				b.obj.base.destroy();
				bullets.splice(i, 1);
			}
		}

		//The round ends when one tank (or one team, or none) is left, once the explosions are done
		const alive = this.players.filter(p => !p.dead);
		if (this.phase == "play" && (alive.length <= 1 || alive.every(p => this.sameTeam(p, alive[0])))) endRound();
		if (this.phase == "roundOver" && explosions.length == 0 && roundTimer == null) roundTimer = timer(this.config.roundDelay, afterRound);
		if (this.phase == "upgrades") shopInput();
		if (teamHud != null) teamHud.update(this.points, this.players);
	}

	en.updater.addUpdate(this.update, id("tankBattle", ["game"]));
}();
