/*
	Line Battle AI (it used to be the AI_TEST_FOR_LB mod)
	It plans a route to its target on a grid of the map (around walls, through portals and across
	the screen edges), then steers at the furthest point of that route it can see. A few times a
	second it tries five headings around its current one, looking ahead along each for lines, walls
	and obstacles, and picks the safest one that points closest to where it wants to go.
	It turns at the same speed a player can.

	Targets: in Normal mode it heads in front of the closest opponent to cut them off.
	In Point Collector it goes for whichever of the goal and power-up is the shortest trip.
*/
const lbAI = new function() {
	this.thinkEvery = 100; //ms between decisions
	this.lookAhead = [30, 60, 90, 120]; //px along each heading that get checked
	const offsets = [-0.7, -0.35, 0, 0.35, 0.7];
	const state = new Map(); //player number -> {wait, heading, obj}
	const probe = circleShape(0, 0, 0);

	//Angle from a to b wrapped to -PI..PI
	const angleDiff = (a, b) => {
		let d = (b - a) % PI2;
		if (d > Math.PI) d -= PI2;
		if (d < -Math.PI) d += PI2;
		return d;
	}
	const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
	const pointCollector = () => LB.settings.mode == 1;

	/*
		Navigation grid. A cell is blocked when the ball can't sit in it without touching a wall.
		Cells on a portal jump to where that portal sends you. Rows and columns wrap round like the screen
		(maps with border walls just have their edge cells blocked)
	*/
	const cell = 20;
	const clearance = 18; //how far a cell's center has to be from walls (a bit under the ball's radius)
	let nav = null;

	const buildNav = (map) => {
		const res = en.screenMg.resolution;
		const cols = Math.ceil(res.x / cell), rows = Math.ceil(res.y / cell);
		const n = cols * rows;
		const blocked = new Uint8Array(n);
		const portalAt = new Int16Array(n).fill(-1);
		const walls = map.objects.filter(o => o.base.collidable && (o.base.id.hasTag("Wall") || o.base.id.hasTag("Bounce")));
		const portals = map.objects.filter(o => o.base.id.hasTag("Portal") && map.portals[o.base.id.name] != undefined);
		const shape = circleShape(0, 0, 0);
		for (let i=0; i<n; i++) {
			shape.x = (i % cols) * cell + cell / 2;
			shape.y = Math.floor(i / cols) * cell + cell / 2;
			//Portals first: they're often right against a wall, and stepping on one jumps you away anyway
			shape.r = cell * 0.75;
			for (let k=0; k<portals.length; k++) {
				if (shapeVsShape(shape, getCollisionShape(portals[k]))) {
					portalAt[i] = k;
					break;
				}
			}
			if (portalAt[i] != -1) continue;
			shape.r = clearance;
			for (const w of walls) {
				if (shapeVsShape(shape, getCollisionShape(w))) {
					blocked[i] = 1;
					break;
				}
			}
		}
		return {"map": map, "objects": map.objects, "cols": cols, "rows": rows, "blocked": blocked, "portalAt": portalAt, "portals": portals,
			"cost": new Float64Array(n), "prev": new Int32Array(n), "via": new Int32Array(n), "extra": new Float64Array(n), "heap": []};
	}
	const getNav = () => {
		const map = LB.map;
		if (nav == null || nav.map !== map || nav.objects !== map.objects) nav = buildNav(map);
		return nav;
	}

	const cellOf = (g, x, y) => {
		const c = ((Math.floor(x / cell) % g.cols) + g.cols) % g.cols;
		const r = ((Math.floor(y / cell) % g.rows) + g.rows) % g.rows;
		return r * g.cols + c;
	}
	//Nearest open cell to a spot (for targets or exits right by a wall)
	const openCellNear = (g, x, y) => {
		const start = cellOf(g, x, y);
		if (!g.blocked[start]) return start;
		const c0 = start % g.cols, r0 = Math.floor(start / g.cols);
		for (let ring=1; ring<=4; ring++) {
			for (let dr=-ring; dr<=ring; dr++) {
				for (let dc=-ring; dc<=ring; dc++) {
					if (Math.max(Math.abs(dr), Math.abs(dc)) != ring) continue;
					const c = (c0 + dc + g.cols) % g.cols, r = (r0 + dr + g.rows) % g.rows;
					if (!g.blocked[r * g.cols + c]) return r * g.cols + c;
				}
			}
		}
		return -1;
	}

	//Extra cost for cells near things to stay away from: obstacles (lose points), and in Normal mode
	//other players' lines that can still kill
	const markDangers = (g, p) => {
		g.extra.fill(0);
		const stamp = (x, y, radius, amount) => {
			const reach = Math.ceil(radius / cell);
			const c0 = Math.floor(x / cell), r0 = Math.floor(y / cell);
			for (let dr=-reach; dr<=reach; dr++) {
				for (let dc=-reach; dc<=reach; dc++) {
					if (Math.hypot(dc, dr) * cell > radius + cell * 0.5) continue;
					const c = (c0 + dc + g.cols) % g.cols, r = (r0 + dr + g.rows) % g.rows;
					const i = r * g.cols + c;
					if (g.extra[i] < amount) g.extra[i] = amount;
				}
			}
		}
		if (!p.invincible) {
			for (const o of LB.pickups().obstacles) if (o != null) stamp(o.base.pos.x, o.base.pos.y, 40, cell * 6);
		}
		if (!pointCollector() && !p.invincible) {
			for (const q of LB.players) {
				if (LB.sameTeam(p, q)) continue;
				for (const pt of q.line.points) {
					if (pt.alpha >= options.lineAlphaCutoff) stamp(pt.x, pt.y, 30, cell * 10);
				}
				//Where they're about to draw their line: meeting them nose to nose kills you both
				if (!q.dead) {
					const qp = q.obj.base.pos;
					for (let d=0; d<=100; d+=25) stamp(qp.x + Math.cos(q.dir) * d, qp.y + Math.sin(q.dir) * d, 45, cell * 10);
				}
			}
		}
	}

	//Cheapest route from (x, y) to every cell (Dijkstra). heading = which way the ball is going,
	//used for the first step through a portal
	const search = (g, x, y, heading) => {
		const {cols, rows, blocked, portalAt, cost, prev, via, extra} = g;
		cost.fill(Infinity);
		prev.fill(-1);
		via.fill(-1);
		const heap = g.heap;
		heap.length = 0;
		const push = (i, c) => {
			heap.push([c, i]);
			let k = heap.length - 1;
			while (k > 0) {
				const parent = (k - 1) >> 1;
				if (heap[parent][0] <= heap[k][0]) break;
				[heap[parent], heap[k]] = [heap[k], heap[parent]];
				k = parent;
			}
		}
		const pop = () => {
			const top = heap[0];
			const last = heap.pop();
			if (heap.length > 0) {
				heap[0] = last;
				let k = 0;
				for (;;) {
					const l = k * 2 + 1, r = l + 1;
					let m = k;
					if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
					if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
					if (m == k) break;
					[heap[m], heap[k]] = [heap[k], heap[m]];
					k = m;
				}
			}
			return top;
		}

		const start = openCellNear(g, x, y);
		if (start == -1) return -1;
		cost[start] = 0;
		push(start, 0);
		while (heap.length > 0) {
			const [c, i] = pop();
			if (c > cost[i]) continue;
			const ci = i % cols, ri = Math.floor(i / cols);
			for (let dr=-1; dr<=1; dr++) {
				for (let dc=-1; dc<=1; dc++) {
					if (dr == 0 && dc == 0) continue;
					const nc = (ci + dc + cols) % cols, nr = (ri + dr + rows) % rows;
					const ni = nr * cols + nc;
					if (blocked[ni]) continue;
					//No cutting corners past a wall
					if (dr != 0 && dc != 0 && (blocked[ri * cols + nc] || blocked[nr * cols + ci])) continue;
					const step = (dr != 0 && dc != 0) ? cell * 1.414 : cell;
					let to = ni, through = -1;
					if (portalAt[ni] != -1) {
						const portal = g.portals[portalAt[ni]];
						const dir = (i == start) ? heading : Math.atan2(dr, dc);
						const out = g.map.portals[portal.base.id.name](nc * cell + cell / 2, nr * cell + cell / 2, dir);
						to = openCellNear(g, out.x, out.y);
						if (to == -1 || portalAt[to] != -1) continue;
						through = ni;
					}
					const nCost = c + step + extra[to];
					if (nCost < cost[to]) {
						cost[to] = nCost;
						prev[to] = i;
						via[to] = through;
						push(to, nCost);
					}
				}
			}
		}
		return start;
	}

	//Cell centers along the route to a cell, from the start. Portal jumps are marked by {portal: cell}
	const route = (g, start, goal) => {
		const out = [];
		for (let i=goal; i!=-1 && out.length<g.cols*g.rows; i=g.prev[i]) {
			out.push(i);
			if (g.via[i] != -1) out.push({"portal": g.via[i]});
			if (i == start) break;
		}
		return out.reverse();
	}

	const blockedAt = (g, x, y) => g.blocked[cellOf(g, x, y)] == 1;
	const canSee = (g, x0, y0, x1, y1) => {
		const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (cell / 2));
		for (let s=1; s<=steps; s++) {
			const t = s / steps;
			if (blockedAt(g, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
		}
		return true;
	}

	//Where to steer to follow the route: the furthest point along it in a straight line, or the
	//portal it goes through. Positions are unwrapped, so a route across a screen edge points off it
	const waypoint = (g, path, from, target) => {
		const cx = (i) => (i % g.cols) * cell + cell / 2;
		const cy = (i) => Math.floor(i / g.cols) * cell + cell / 2;
		const res = en.screenMg.resolution;
		const unwrap = (v, ref, size) => v + Math.round((ref - v) / size) * size;
		let best = null;
		let ux = from.x, uy = from.y;
		for (let k=1; k<path.length && k<=14; k++) {
			const step = path[k];
			if (step.portal != undefined) {
				const px = unwrap(cx(step.portal), ux, res.x), py = unwrap(cy(step.portal), uy, res.y);
				return {"x": px, "y": py, "final": false, "portal": true};
			}
			ux = unwrap(cx(step), ux, res.x);
			uy = unwrap(cy(step), uy, res.y);
			if (!canSee(g, from.x, from.y, ux, uy)) break;
			best = {"x": ux, "y": uy, "final": false};
			if (k == path.length - 1) {
				//Last cell: aim at the target itself
				const tx = unwrap(target.x, ux, res.x), ty = unwrap(target.y, uy, res.y);
				return {"x": tx, "y": ty, "final": true};
			}
		}
		if (best == null && path.length > 1 && path[1].portal == undefined) {
			best = {"x": unwrap(cx(path[1]), from.x, res.x), "y": unwrap(cy(path[1]), from.y, res.y), "final": false};
		}
		return best;
	}

	//Distance across the screen, the short way round
	const wrapDist = (x0, y0, x1, y1) => {
		const res = en.screenMg.resolution;
		let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
		dx = Math.min(dx, res.x - dx);
		dy = Math.min(dy, res.y - dy);
		return Math.hypot(dx, dy);
	}

	/*
		Normal mode target. Cutting someone off only works if you get in front of them first, so it
		picks a point ahead of an opponent that it can reach clearly sooner than they can. Otherwise it
		heads for open space: the reachable spot furthest from opponents and their lines.
		The longer a round goes on the bolder it gets (age = seconds this round), so two AIs don't
		just keep out of each other's way forever. Needs search() to have run from the player
	*/
	const normalTarget = (g, p, age) => {
		const boldness = clamp((age - 5) / 10, 0, 1) * 150;
		const opponents = LB.opponents(p).filter(q => !q.dead);
		if (opponents.length == 0) return null;
		for (const q of opponents) {
			const qp = q.obj.base.pos;
			for (const ahead of [120, 180, 240]) {
				const x = qp.x + Math.cos(q.dir) * ahead, y = qp.y + Math.sin(q.dir) * ahead;
				const c = openCellNear(g, x, y);
				if (c == -1 || g.cost[c] == Infinity) continue;
				if (g.cost[c] + 30 < ahead + boldness) return {"x": x, "y": y};
			}
		}

		//Open space: score spots on a coarse lattice by how far they are from danger, minus the trip
		const dangers = [];
		for (const q of opponents) {
			const qp = q.obj.base.pos;
			dangers.push(qp.x, qp.y, qp.x + Math.cos(q.dir) * 80, qp.y + Math.sin(q.dir) * 80);
		}
		for (const q of opponents) {
			const pts = q.line.points;
			for (let i=0; i<pts.length; i+=3) if (pts[i].alpha >= options.lineAlphaCutoff) dangers.push(pts[i].x, pts[i].y);
		}
		let best = null, bestScore = -Infinity;
		for (let r=1; r<g.rows; r+=3) {
			for (let c=1; c<g.cols; c+=3) {
				const i = r * g.cols + c;
				if (g.blocked[i] || g.portalAt[i] != -1 || g.cost[i] == Infinity) continue;
				const x = c * cell + cell / 2, y = r * cell + cell / 2;
				let near = Infinity;
				for (let k=0; k<dangers.length; k+=2) near = Math.min(near, wrapDist(x, y, dangers[k], dangers[k + 1]));
				const score = Math.min(near, 300) - g.cost[i] * 0.3;
				if (score > bestScore) {
					bestScore = score;
					best = {"x": x, "y": y};
				}
			}
		}
		return best;
	}

	//Picks the target and returns a point to steer at (null to keep going)
	const plan = (p, age=0) => {
		const g = getNav();
		const pos = p.obj.base.pos;
		markDangers(g, p);
		const start = search(g, pos.x, pos.y, p.dir);

		let targets = [];
		if (pointCollector()) {
			const field = LB.pickups();
			if (field.goal != null) targets.push(field.goal.base.pos);
			if (field.powerup != null && LB.settings.powerups && p.powerup == null) targets.push(field.powerup.base.pos);
		} else if (start != -1) {
			const t = normalTarget(g, p, age);
			if (t != null) targets.push(t);
		}
		if (targets.length == 0) return null;
		if (start == -1) return {"x": targets[0].x, "y": targets[0].y, "final": true};

		//Shortest trip
		let target = null, goalCell = -1, bestCost = Infinity;
		for (const t of targets) {
			const c = openCellNear(g, t.x, t.y);
			const tc = (c == -1) ? Infinity : g.cost[c];
			if (target == null || tc < bestCost) {
				target = t;
				goalCell = c;
				bestCost = tc;
			}
		}
		if (goalCell == -1 || bestCost == Infinity) return {"x": target.x, "y": target.y, "final": true};
		return waypoint(g, route(g, start, goalCell), pos, target) || {"x": target.x, "y": target.y, "final": true};
	}

	//How bad a spot is: 1 for something solid right there, less the further it is.
	//Portals count too, unless it's taking one on purpose
	const danger = (x, y, p, radius, avoidPortals) => {
		probe.x = x;
		probe.y = y;
		probe.r = radius;
		const deadly = !pointCollector() && !p.invincible;
		for (const q of LB.players) {
			if (q === p) continue;
			//Bumping someone only bounces you off in Point Collector (and a teammate's line can't kill)
			const mate = LB.sameTeam(p, q);
			if (dist(q.obj.base.pos, probe) < radius + 25) return (deadly && !mate) ? 1 : 0.6;
			if (!deadly || mate) continue;
			if (q.line.hitCircle(x, y, radius + 10 - q.line.width / 2, options.lineAlphaCutoff) != -1) return 1;
		}
		for (const o of LB.map.objects) {
			const solid = o.base.id.hasTag("Wall") || o.base.id.hasTag("Bounce");
			const portal = avoidPortals && o.base.id.hasTag("Portal") && LB.map.portals[o.base.id.name] != undefined;
			if ((solid || portal) && shapeVsShape(probe, getCollisionShape(o))) return 0.8;
		}
		if (!p.invincible) {
			for (const o of LB.pickups().obstacles) {
				if (o != null && dist(o.base.pos, probe) < radius + 8) return 0.5;
			}
		}
		return 0;
	}

	const decide = (p, age) => {
		const pos = p.obj.base.pos;
		const aimAt = plan(p, age);
		let want = (aimAt != null) ? Math.atan2(aimAt.y - pos.y, aimAt.x - pos.x) : p.dir;
		const avoidPortals = !(aimAt != null && aimAt.portal);

		//A target inside the circle it turns in can't be reached by turning, only circled.
		//Go straight to make room, then come back round
		if (aimAt != null && aimAt.final) {
			const r = p.speed / LB.config.turnSpeed;
			const side = Math.PI / 2;
			for (const s of [side, -side]) {
				const cx = pos.x + Math.cos(p.dir + s) * r, cy = pos.y + Math.sin(p.dir + s) * r;
				if (Math.hypot(aimAt.x - cx, aimAt.y - cy) < r * 0.9) want = p.dir;
			}
		}

		let bestHeading = p.dir;
		let bestScore = -Infinity;
		for (const off of offsets) {
			const h = p.dir + off;
			let risk = 0;
			for (let i=0; i<this.lookAhead.length; i++) {
				const d = this.lookAhead[i];
				//Closer hits count for more
				risk = Math.max(risk, danger(pos.x + Math.cos(h) * d, pos.y + Math.sin(h) * d, p, 20, avoidPortals) * (1 - i / (this.lookAhead.length + 1)));
			}
			const aim = 1 - Math.abs(angleDiff(h, want)) / Math.PI;
			const score = aim - risk * 3;
			if (score > bestScore) {
				bestScore = score;
				bestHeading = h;
			}
		}
		return bestHeading;
	}

	//Returns a turn amount for this frame, -1 (left) to 1 (right), like holding the keys
	this.think = (p, fs) => {
		let s = state.get(p.n);
		if (s == undefined || s.obj !== p.obj) {
			s = {"wait": 0, "heading": p.dir, "obj": p.obj, "age": 0};
			state.set(p.n, s);
		}
		s.age += en.dt;
		s.wait = Math.min(s.wait - en.dt * 1000, this.thinkEvery);
		if (s.wait <= 0) {
			s.heading = decide(p, s.age);
			s.wait = this.thinkEvery;
		}
		const turnStep = LB.config.turnSpeed * Math.max(fs, 0.01);
		//Inverted controls flip this afterwards, the same as for a player
		return clamp(angleDiff(p.dir, s.heading) / turnStep, -1, 1);
	}

	//Where a player's AI wants to steer right now, for debugging
	this.debugPlan = (p) => plan(p);
	this.debugNav = () => ({"nav": getNav(), "search": search, "cellOf": cellOf, "openCellNear": openCellNear});

	//The navigation grid and planned route, for debugging. Draws on the given 2D context
	this.drawNav = (c, p=null) => {
		const g = getNav();
		c.save();
		c.fillStyle = "rgba(255, 0, 0, 0.25)";
		for (let i=0; i<g.blocked.length; i++) if (g.blocked[i]) c.fillRect((i % g.cols) * cell, Math.floor(i / g.cols) * cell, cell, cell);
		c.fillStyle = "rgba(0, 200, 255, 0.4)";
		for (let i=0; i<g.portalAt.length; i++) if (g.portalAt[i] != -1) c.fillRect((i % g.cols) * cell, Math.floor(i / g.cols) * cell, cell, cell);
		if (p != null) {
			const w = plan(p);
			if (w != null) {
				c.strokeStyle = "white";
				c.lineWidth = 2;
				c.beginPath();
				c.moveTo(p.obj.base.pos.x, p.obj.base.pos.y);
				c.lineTo(w.x, w.y);
				c.stroke();
			}
		}
		c.restore();
	}
}();
