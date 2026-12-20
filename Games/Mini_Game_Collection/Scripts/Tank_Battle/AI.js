/*
	Tank Battle AI
	It picks the closest tank, aims where that tank will be when a
	bullet gets there and drives (which fires) once it's lined up. Bullets about to hit it make it
	swerve out of the way, and it steers around walls, including ones between it and its target.
	It turns and drives at the same speeds a player can, with its upgrades.
*/
const tbAI = new function() {
	this.aimError = 0.08; //radians of wobble in its aim, so it isn't a perfect shot
	this.lineUp = 0.2; //how close (radians) its aim has to be before it drives and fires
	this.restless = 2.5; //seconds without driving before it moves somewhere else, so two tanks can't stall
	const state = new Map(); //player number -> {wobble, wobbleWait, still, wander, wanderDir, obj}
	const probe = circleShape(0, 0, 0);

	const angleDiff = (a, b) => {
		let d = (b - a) % PI2;
		if (d > Math.PI) d -= PI2;
		if (d < -Math.PI) d += PI2;
		return d;
	}
	//Offset from a to b. Straight across the screen: tanks wrap round the edges but bullets don't
	const delta = (a, b) => ({"x": b.x - a.x, "y": b.y - a.y});

	const solidAt = (x, y, r) => {
		probe.x = x;
		probe.y = y;
		probe.r = r;
		for (const o of TB.map.objects) {
			if (!o.base.collidable || !(o.base.id.hasTag("Wall") || o.base.id.hasTag("Bounce"))) continue;
			if (shapeVsShape(probe, getCollisionShape(o))) return true;
		}
		return false;
	}
	//Can a bullet get from a to a + d without hitting a wall?
	const clearShot = (a, d) => {
		const len = Math.hypot(d.x, d.y);
		const steps = Math.ceil(len / 15);
		for (let i=1; i<steps; i++) {
			if (solidAt(a.x + d.x * i / steps, a.y + d.y * i / steps, 4)) return false;
		}
		return true;
	}

	//A bullet that will pass close by soon: the heading that gets out of its way, or null
	const dodge = (p) => {
		const pos = p.obj.base.pos;
		const danger = TB.config.hitRadius + 12;
		let worst = null, soonest = Infinity;
		for (const b of TB.bullets()) {
			if (teams.same(TB.teamsOn(), p.n, b.owner)) continue; //teammates' bullets pass through
			const rx = pos.x - b.obj.base.pos.x, ry = pos.y - b.obj.base.pos.y;
			const v2 = b.vx * b.vx + b.vy * b.vy;
			if (v2 == 0) continue;
			const t = (rx * b.vx + ry * b.vy) / v2; //frames until it's closest
			if (t < 0 || t > 40) continue;
			const cx = rx - b.vx * t, cy = ry - b.vy * t;
			if (Math.hypot(cx, cy) > danger || t >= soonest) continue;
			soonest = t;
			worst = {"b": b, "cx": cx, "cy": cy};
		}
		if (worst == null) return null;
		//Move away from the bullet's path, to whichever side it's already on
		const side = (Math.abs(worst.cx) + Math.abs(worst.cy) < 0.01) ? {"x": -worst.b.vy, "y": worst.b.vx} : {"x": worst.cx, "y": worst.cy};
		return Math.atan2(side.y, side.x);
	}

	//Returns {turn: -1..1, forward}, like holding the keys
	this.think = (p, fs) => {
		let s = state.get(p.n);
		if (s == undefined || s.obj !== p.obj) {
			s = {"wobble": 0, "wobbleWait": 0, "still": 0, "wander": 0, "wanderDir": 0, "obj": p.obj};
			state.set(p.n, s);
		}
		const out = decide(p, fs, s);
		//Sitting still too long: drive off somewhere open for a second
		s.still = out.forward ? 0 : s.still + en.dt;
		if (s.still > this.restless) {
			s.still = 0;
			s.wander = 1;
			const open = [0, 1, -1, 2, -2, 3].map(k => p.dir + k * 0.8).filter(h => !solidAt(p.obj.base.pos.x + Math.cos(h) * 60, p.obj.base.pos.y + Math.sin(h) * 60, 22));
			s.wanderDir = (open.length > 0) ? open[rangeInt(0, open.length - 1)] : p.dir + Math.PI;
		}
		if (s.wander > 0) {
			s.wander -= en.dt;
			const turnRate = Math.max(TB.stat(p, "turn") * fs, 0.001);
			return {"turn": clamp(angleDiff(p.dir, s.wanderDir) / turnRate, -1, 1), "forward": Math.abs(angleDiff(p.dir, s.wanderDir)) < 0.6};
		}
		return out;
	}

	const decide = (p, fs, s) => {
		s.wobbleWait -= en.dt * 1000;
		if (s.wobbleWait <= 0) {
			s.wobble = rangeFloat(-this.aimError, this.aimError, 3);
			s.wobbleWait = 400;
		}

		const pos = p.obj.base.pos;
		const turnRate = Math.max(TB.stat(p, "turn") * fs, 0.001);
		const steer = (want) => clamp(angleDiff(p.dir, want) / turnRate, -1, 1);

		const away = dodge(p);
		if (away != null) {
			//Straight away from the bullet's path (the other way would cross it)
			return {"turn": steer(away), "forward": Math.abs(angleDiff(p.dir, away)) < Math.PI / 2};
		}

		//Closest enemy
		let target = null, best = Infinity;
		for (const q of TB.opponents(p)) {
			if (q.dead) continue;
			const d = delta(pos, q.obj.base.pos);
			const dist = Math.hypot(d.x, d.y);
			if (dist < best) {
				best = dist;
				target = q;
			}
		}
		if (target == null) return {"turn": 0, "forward": false};

		//Lead the shot: where it'll be when a bullet gets there
		const bulletSpeed = TB.stat(p, "speed") * TB.config.bulletSpeed;
		const tv = target.forward ? TB.stat(target, "speed") : 0;
		let d = delta(pos, target.obj.base.pos);
		for (let k=0; k<2; k++) {
			const t = Math.hypot(d.x, d.y) / bulletSpeed;
			const base = delta(pos, target.obj.base.pos);
			d = {"x": base.x + Math.cos(target.dir) * tv * t, "y": base.y + Math.sin(target.dir) * tv * t};
		}
		let want = Math.atan2(d.y, d.x) + s.wobble;

		//A wall in the way: go round it instead of shooting at it
		if (!clearShot(pos, d)) {
			const around = [0.9, -0.9, 1.6, -1.6].map(o => want + o).find(h => !solidAt(pos.x + Math.cos(h) * 60, pos.y + Math.sin(h) * 60, 22));
			if (around != undefined) want = around;
			return {"turn": steer(want), "forward": Math.abs(angleDiff(p.dir, want)) < 0.5};
		}

		//Lined up with a clear shot: drive, which fires (a wall in front just stops the tank)
		return {"turn": steer(want), "forward": Math.abs(angleDiff(p.dir, want)) < this.lineUp};
	}
}();
