/*
	Ball Bouncers AI
	On its surface it tries jumps (lean and charge) with BB.predict and picks the one that gets to a
	point bubble soonest, worth the most, without flying through someone else's tail. Then it charges
	that jump and lets go. When no jump reaches a bubble it rolls toward the nearest one and tries
	again. A ball heading its way with a tail makes it roll out of the way first. It uses the same
	inputs as a player: roll, hold to charge, aim.
*/
const bbAI = new function() {
	this.aimError = dtr(2.5); //radians of wobble in its aim, so it isn't a perfect shot
	this.chargeError = 0.03;
	this.reaction = [0.15, 0.4]; //seconds it waits after landing before it plans a jump
	const state = new Map(); //player number -> {plan, wait, roll, rollTime, wasGrounded, obj}

	const aimSteps = 19; //leans tried from -maxAim to maxAim
	const chargeStep = 0.05;
	const aimsPerFrame = 4; //the search is spread over a few frames so it never holds one up

	//Shortest sideways offset, the board wraps left to right
	const wrapDx = (a, b) => {
		const w = en.screenMg.resolution.x;
		let d = b - a;
		if (d > w / 2) d -= w;
		if (d < -w / 2) d += w;
		return d;
	}
	const value = (b) => {
		const t = BB.bubbleTypes[b.type];
		return (t.x || 0) + ((t.y != null) ? t.y * 0.75 : 0);
	}

	//Tail points of anyone who can pop this player
	const dangerPoints = (p) => {
		const pts = [];
		for (const q of BB.players) {
			if (BB.sameTeam(p, q)) continue;
			for (const pt of q.tail.points) if (pt.alpha > 0.15) pts.push(pt);
		}
		return pts;
	}

	/*
		Looks for the best jump to a bubble, a few leans per call. Returns undefined while it's still
		looking, then {aim, charge, bubble} or null when nothing reaches one
	*/
	const plan = (p, s) => {
		if (s.search == null) {
			const bubbles = BB.bubbles();
			if (bubbles.length == 0) return null;
			s.search = {"i": 0, "best": null, "score": 0, "bubbles": bubbles, "danger": dangerPoints(p)};
		}
		const search = s.search;
		const pos = p.obj.base.pos;
		const r = BB.config.ballSize / 2;
		const {bubbles, danger} = search;
		const maxAim = BB.config.maxAim;
		let best = search.best, bestScore = search.score;
		const end = Math.min(aimSteps, search.i + aimsPerFrame);
		for (let i=search.i; i<end; i++) {
			const aim = -maxAim + (2 * maxAim) * i / (aimSteps - 1);
			for (let charge=0; charge<=1.0001; charge+=chargeStep) {
				const path = BB.predict(pos.x, pos.y, p.side, aim, charge, 110, 1);
				let hit = null;
				for (const pt of path) {
					if (danger.some(d => Math.hypot(d.x - pt.x, d.y - pt.y) < r + 14)) break;
					hit = bubbles.find(b => Math.hypot(b.x - pt.x, b.y - pt.y) < r + b.r - 4);
					if (hit) {
						//Sooner and worth more is better; charging takes time too
						const score = value(hit) / (pt.f + charge * BB.config.chargeTime * 60 + 20);
						if (score > bestScore) {
							bestScore = score;
							best = {"aim": aim, "charge": charge, "bubble": hit};
						}
						break;
					}
				}
			}
		}
		search.i = end;
		search.best = best;
		search.score = bestScore;
		if (end < aimSteps) return undefined;
		s.search = null;
		return (best != null && best.bubble.obj != null) ? best : null;
	}

	//A ball in the air coming close soon: which way to roll to get clear, or 0
	const threat = (p) => {
		const pos = p.obj.base.pos;
		const g = BB.config.gravity;
		for (const q of BB.opponents(p)) {
			if (q.dead || q.grounded) continue;
			let x = q.obj.base.pos.x, y = q.obj.base.pos.y, vx = q.vx, vy = q.vy;
			for (let k=0; k<24; k++) {
				vy += g * q.side;
				x += vx;
				y += vy;
				if (Math.abs(wrapDx(pos.x, x)) < 70 && Math.abs(y - pos.y) < 70) return (wrapDx(x, pos.x) >= 0) ? 1 : -1;
			}
		}
		return 0;
	}

	this.think = (p) => {
		let s = state.get(p.n);
		if (s == undefined || s.obj !== p.obj) {
			s = {"plan": null, "search": null, "wait": 0, "roll": 0, "rollTime": 0, "wasGrounded": false, "obj": p.obj};
			state.set(p.n, s);
		}
		const dt = Math.min(en.dt, 0.1);
		const pos = p.obj.base.pos;
		const out = {"move": 0, "jump": false, "aim": null, "aimTurn": 0};

		//In the air: drift toward the bubble it went for
		if (!p.grounded) {
			s.wasGrounded = false;
			s.search = null;
			if (s.plan && s.plan.bubble.obj != null) {
				const dx = wrapDx(pos.x, s.plan.bubble.x);
				if (Math.abs(dx) > 15) out.move = Math.sign(dx) * 0.6;
			}
			return out;
		}
		if (!s.wasGrounded) {
			s.wasGrounded = true;
			s.plan = null;
			s.wait = rangeFloat(this.reaction[0], this.reaction[1], 3);
		}

		const away = threat(p);
		if (away != 0 && !(p.charging && s.plan && p.charge >= s.plan.charge - 0.15)) {
			s.plan = null;
			s.search = null;
			out.move = away;
			return out;
		}

		s.wait -= dt;
		if (s.wait > 0) return out;

		//Charging the planned jump: let go once it's charged enough
		if (s.plan) {
			if (s.plan.bubble.obj == null) {
				s.plan = null;
			} else {
				out.aim = s.plan.aim;
				out.jump = !p.charging || p.charge < s.plan.charge; //at least one frame of charging, even for the weakest jump
				return out;
			}
		}

		//Rolling somewhere to try again from
		if (s.rollTime > 0) {
			s.rollTime -= dt;
			out.move = s.roll;
			return out;
		}

		const found = plan(p, s);
		if (found === undefined) return out;
		if (found) {
			found.aim = clamp(found.aim + rangeFloat(-this.aimError, this.aimError, 4), -BB.config.maxAim, BB.config.maxAim);
			found.charge = clamp(found.charge + rangeFloat(-this.chargeError, this.chargeError, 4), 0, 1);
			s.plan = found;
			out.aim = found.aim;
			out.jump = true;
			return out;
		}

		//Nothing in reach: roll toward the nearest bubble for a bit (or anywhere, if it's right overhead)
		let nearest = null, bestD = Infinity;
		for (const b of BB.bubbles()) {
			const d = Math.abs(wrapDx(pos.x, b.x));
			if (d < bestD) {
				bestD = d;
				nearest = b;
			}
		}
		s.roll = (nearest && bestD > 60) ? Math.sign(wrapDx(pos.x, nearest.x)) : (Math.random() < 0.5 ? -1 : 1);
		s.rollTime = 0.4;
		out.move = s.roll;
		return out;
	}
}();
