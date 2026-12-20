//Collision
/*
	World space shapes the test functions take (circleShape, aabbShape and polyShape make them):
		circle: {type: "circle", x, y, r}
		aabb:   {type: "aabb", minX, minY, maxX, maxY}
		poly:   {type: "poly", points: [{x, y}], convex, minX, minY, maxX, maxY}
	Polys can be convex or concave and either winding.

	Tests that can give contact info take an optional out = contact(). On a hit it gets
	normal (unit vector pointing from a to b) and depth, so moving b by normal * depth
	(or a by -normal * depth) separates them. Shapes only touching don't count as a hit.
*/

const contact = () => ({"normal": {"x": 0, "y": 0}, "depth": 0});

const setContact = (out, nx, ny, depth) => {
	if (out != null) {
		out.normal.x = nx;
		out.normal.y = ny;
		out.depth = depth;
	}
	return true;
}

//Flips a contact so it reads from b to a (used when a test was run with the shapes swapped)
const flipContact = (out) => {
	if (out != null) {
		out.normal.x = -out.normal.x;
		out.normal.y = -out.normal.y;
	}
}

//True if every turn goes the same way. Straight runs (zero cross) are ignored
const isConvex = (points) => {
	const l = points.length;
	if (l < 4) return true;
	let sign = 0;
	for (let i=0; i<l; i++) {
		const a = points[i];
		const b = points[(i + 1) % l];
		const c = points[(i + 2) % l];
		const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
		if (cross != 0) {
			const s = (cross > 0) ? 1 : -1;
			if (sign == 0) sign = s;
			else if (s != sign) return false;
		}
	}
	return true;
}

const polyBounds = (poly) => {
	const pts = poly.points;
	let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
	for (let i=0, l=pts.length; i<l; i++) {
		const p = pts[i];
		if (p.x < minX) minX = p.x;
		if (p.x > maxX) maxX = p.x;
		if (p.y < minY) minY = p.y;
		if (p.y > maxY) maxY = p.y;
	}
	poly.minX = minX;
	poly.minY = minY;
	poly.maxX = maxX;
	poly.maxY = maxY;
	return poly;
}

//World space shape makers
const circleShape = (x=0, y=0, r=1) => ({"type": "circle", "x": x, "y": y, "r": r});
const aabbShape = (minX=0, minY=0, maxX=0, maxY=0) => ({"type": "aabb", "minX": minX, "minY": minY, "maxX": maxX, "maxY": maxY});
const polyShape = (points=[]) => polyBounds({"type": "poly", "points": points, "convex": isConvex(points)});

//Custom colliders for objects (base.collider), in object space: relative to base.pos and rotated with the object
const circleCollider = (r=1, offset=vec2()) => ({"type": "circle", "r": r, "offset": offset});
const polyCollider = (points=[]) => ({"type": "poly", "points": points, "convex": isConvex(points)});

//Closest point to (px, py) on segment a-b, written to out
const closestOnSegment = (px, py, ax, ay, bx, by, out) => {
	const ex = bx - ax;
	const ey = by - ay;
	const lenSq = ex * ex + ey * ey;
	let t = (lenSq > 0) ? ((px - ax) * ex + (py - ay) * ey) / lenSq : 0;
	if (t < 0) t = 0;
	else if (t > 1) t = 1;
	out.x = ax + ex * t;
	out.y = ay + ey * t;
	return out;
}

//Closest point to (px, py) on a poly's outline. Writes it to out and returns the edge index
const closestOnPoly = (px, py, poly, out) => {
	const pts = poly.points;
	const l = pts.length;
	const tmp = closestTmp;
	let bestDistSq = Infinity;
	let bestEdge = 0;
	for (let i=0, j=l-1; i<l; j=i++) {
		closestOnSegment(px, py, pts[j].x, pts[j].y, pts[i].x, pts[i].y, tmp);
		const dx = tmp.x - px;
		const dy = tmp.y - py;
		const distSq = dx * dx + dy * dy;
		if (distSq < bestDistSq) {
			bestDistSq = distSq;
			bestEdge = j;
			out.x = tmp.x;
			out.y = tmp.y;
		}
	}
	return bestEdge;
}
const closestTmp = {"x": 0, "y": 0};

const segmentsCross = (ax, ay, bx, by, cx, cy, dx, dy) => {
	const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
	const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
	const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
	const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
	return ((d1 > 0) != (d2 > 0)) && ((d3 > 0) != (d4 > 0)) && d1 != 0 && d2 != 0 && d3 != 0 && d4 != 0;
}

const boundsOverlap = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

//Point tests. p = {x, y}
const pointVsCircle = (p, c) => {
	const dx = p.x - c.x;
	const dy = p.y - c.y;
	return dx * dx + dy * dy <= c.r * c.r;
}

const pointVsAabb = (p, a) => p.x >= a.minX && p.x <= a.maxX && p.y >= a.minY && p.y <= a.maxY;

//Even-odd ray cast, works for concave polys
const pointVsPoly = (p, poly) => {
	if (poly.minX !== undefined && (p.x < poly.minX || p.x > poly.maxX || p.y < poly.minY || p.y > poly.maxY)) return false;
	const pts = poly.points;
	let inside = false;
	for (let i=0, l=pts.length, j=l-1; i<l; j=i++) {
		const xi = pts[i].x, yi = pts[i].y;
		const xj = pts[j].x, yj = pts[j].y;
		if (((yi > p.y) != (yj > p.y)) && (p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi)) inside = !inside;
	}
	return inside;
}

const circleVsCircle = (a, b, out=null) => {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const r = a.r + b.r;
	const distSq = dx * dx + dy * dy;
	if (!(distSq < r * r)) return false; //written this way so a NaN position never counts as a hit

	const dist = Math.sqrt(distSq);
	if (dist == 0) return setContact(out, 1, 0, r);
	return setContact(out, dx / dist, dy / dist, r - dist);
}

const aabbVsAabb = (a, b, out=null) => {
	const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
	const overlapY = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
	if (overlapX <= 0 || overlapY <= 0) return false;

	//Separate along the axis with the least overlap
	if (overlapX < overlapY) {
		const dir = ((b.minX + b.maxX) >= (a.minX + a.maxX)) ? 1 : -1;
		return setContact(out, dir, 0, overlapX);
	}
	const dir = ((b.minY + b.maxY) >= (a.minY + a.maxY)) ? 1 : -1;
	return setContact(out, 0, dir, overlapY);
}

//normal points from the aabb to the circle
const aabbVsCircle = (a, c, out=null) => {
	const cx = clamp(c.x, a.minX, a.maxX);
	const cy = clamp(c.y, a.minY, a.maxY);
	const dx = c.x - cx;
	const dy = c.y - cy;
	const distSq = dx * dx + dy * dy;

	//Center is inside the box: push out through the nearest face
	if (distSq == 0) {
		const left = c.x - a.minX;
		const right = a.maxX - c.x;
		const top = c.y - a.minY;
		const bottom = a.maxY - c.y;
		const m = Math.min(left, right, top, bottom);
		if (m == left) return setContact(out, -1, 0, left + c.r);
		if (m == right) return setContact(out, 1, 0, right + c.r);
		if (m == top) return setContact(out, 0, -1, top + c.r);
		return setContact(out, 0, 1, bottom + c.r);
	}

	if (distSq >= c.r * c.r) return false;
	const dist = Math.sqrt(distSq);
	return setContact(out, dx / dist, dy / dist, c.r - dist);
}

//normal points from the circle to the poly. The poly can be convex or concave
const circleVsPoly = (c, poly, out=null) => {
	if (c.x + c.r <= poly.minX || c.x - c.r >= poly.maxX || c.y + c.r <= poly.minY || c.y - c.r >= poly.maxY) return false;

	const closest = circlePolyTmp;
	const edge = closestOnPoly(c.x, c.y, poly, closest);
	const dx = closest.x - c.x;
	const dy = closest.y - c.y;
	const distSq = dx * dx + dy * dy;
	const inside = pointVsPoly(c, poly);

	if (!inside && distSq >= c.r * c.r) return false;
	if (out == null) return true;

	const dist = Math.sqrt(distSq);
	if (dist > 1e-9) {
		//Outside: the circle moves away from the closest point. Inside: it has to move out through it
		const s = inside ? -1 : 1;
		return setContact(out, s * dx / dist, s * dy / dist, inside ? c.r + dist : c.r - dist);
	}

	//Center sits exactly on the outline: use the edge normal, pointing into the poly
	const pts = poly.points;
	const a = pts[edge];
	const b = pts[(edge + 1) % pts.length];
	let nx = -(b.y - a.y);
	let ny = b.x - a.x;
	const len = Math.sqrt(nx * nx + ny * ny) || 1;
	nx /= len;
	ny /= len;
	circlePolyTmp.x = c.x + nx * 0.01;
	circlePolyTmp.y = c.y + ny * 0.01;
	if (!pointVsPoly(circlePolyTmp, poly)) {
		nx = -nx;
		ny = -ny;
	}
	return setContact(out, nx, ny, c.r);
}
const circlePolyTmp = {"x": 0, "y": 0};

//Separating axis test for two convex polys
const satAxes = (a, b, best) => {
	const pts = a.points;
	for (let i=0, l=pts.length, j=l-1; i<l; j=i++) {
		let ax = -(pts[i].y - pts[j].y);
		let ay = pts[i].x - pts[j].x;
		const len = Math.sqrt(ax * ax + ay * ay);
		if (len == 0) continue;
		ax /= len;
		ay /= len;

		let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
		for (let k=0, kl=a.points.length; k<kl; k++) {
			const d = a.points[k].x * ax + a.points[k].y * ay;
			if (d < minA) minA = d;
			if (d > maxA) maxA = d;
		}
		for (let k=0, kl=b.points.length; k<kl; k++) {
			const d = b.points[k].x * ax + b.points[k].y * ay;
			if (d < minB) minB = d;
			if (d > maxB) maxB = d;
		}

		const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
		if (overlap <= 0) return false;
		if (overlap < best.depth) {
			best.depth = overlap;
			best.x = ax;
			best.y = ay;
		}
	}
	return true;
}
const satBest = {"x": 0, "y": 0, "depth": 0};

const polyCenter = (poly, out) => {
	const pts = poly.points;
	let x = 0, y = 0;
	for (let i=0, l=pts.length; i<l; i++) {
		x += pts[i].x;
		y += pts[i].y;
	}
	out.x = x / pts.length;
	out.y = y / pts.length;
	return out;
}
const centerA = {"x": 0, "y": 0};
const centerB = {"x": 0, "y": 0};

//Deepest vertex of a inside b, for concave contacts. Writes to best: depth, and x/y = the direction that vertex has to move to get out
const deepestVertex = (a, b, best) => {
	const closest = deepTmp;
	for (let i=0, l=a.points.length; i<l; i++) {
		const p = a.points[i];
		if (!pointVsPoly(p, b)) continue;
		closestOnPoly(p.x, p.y, b, closest);
		const dx = closest.x - p.x;
		const dy = closest.y - p.y;
		const dist = Math.sqrt(dx * dx + dy * dy);
		if (dist > best.depth && dist > 0) {
			best.depth = dist;
			best.x = dx / dist;
			best.y = dy / dist;
		}
	}
}
const deepTmp = {"x": 0, "y": 0};
const deepA = {"x": 0, "y": 0, "depth": 0};
const deepB = {"x": 0, "y": 0, "depth": 0};

const polyVsPoly = (a, b, out=null) => {
	if (!boundsOverlap(a, b)) return false;

	if (a.convex && b.convex) {
		satBest.depth = Infinity;
		if (!satAxes(a, b, satBest) || !satAxes(b, a, satBest)) return false;

		//Make the normal point from a to b
		polyCenter(a, centerA);
		polyCenter(b, centerB);
		let nx = satBest.x;
		let ny = satBest.y;
		if ((centerB.x - centerA.x) * nx + (centerB.y - centerA.y) * ny < 0) {
			nx = -nx;
			ny = -ny;
		}
		return setContact(out, nx, ny, satBest.depth);
	}

	//Concave: overlapping if a vertex of one is inside the other or any edges cross
	deepA.depth = 0;
	deepB.depth = 0;
	deepestVertex(b, a, deepB); //b's vertices inside a
	deepestVertex(a, b, deepA); //a's vertices inside b

	let hit = deepA.depth > 0 || deepB.depth > 0;
	if (!hit) {
		const pa = a.points;
		const pb = b.points;
		outer:
		for (let i=0, l=pa.length, j=l-1; i<l; j=i++) {
			for (let k=0, kl=pb.length, m=kl-1; k<kl; m=k++) {
				if (segmentsCross(pa[j].x, pa[j].y, pa[i].x, pa[i].y, pb[m].x, pb[m].y, pb[k].x, pb[k].y)) {
					hit = true;
					break outer;
				}
			}
		}
		if (!hit) return false;

		//Edges cross but no vertex is inside (like a plus sign): fall back to the line between the centers
		polyCenter(a, centerA);
		polyCenter(b, centerB);
		let nx = centerB.x - centerA.x;
		let ny = centerB.y - centerA.y;
		const len = Math.sqrt(nx * nx + ny * ny);
		if (len == 0) return setContact(out, 1, 0, 0);
		return setContact(out, nx / len, ny / len, 0);
	}

	//b's vertex moving out of a = b moving along the normal. a's vertex moving out of b = a moving against it
	if (deepB.depth >= deepA.depth) return setContact(out, deepB.x, deepB.y, deepB.depth);
	return setContact(out, -deepA.x, -deepA.y, deepA.depth);
}

//The aabb is turned into a 4 point poly
const aabbAsPoly = (a, poly) => {
	const p = poly.points;
	p[0].x = a.minX; p[0].y = a.minY;
	p[1].x = a.maxX; p[1].y = a.minY;
	p[2].x = a.maxX; p[2].y = a.maxY;
	p[3].x = a.minX; p[3].y = a.maxY;
	poly.minX = a.minX;
	poly.minY = a.minY;
	poly.maxX = a.maxX;
	poly.maxY = a.maxY;
	return poly;
}
const aabbPolyTmp = {"type": "poly", "points": [{"x": 0, "y": 0}, {"x": 0, "y": 0}, {"x": 0, "y": 0}, {"x": 0, "y": 0}], "convex": true, "minX": 0, "minY": 0, "maxX": 0, "maxY": 0};

const aabbVsPoly = (a, poly, out=null) => {
	if (!boundsOverlap(a, poly)) return false;
	return polyVsPoly(aabbAsPoly(a, aabbPolyTmp), poly, out);
}

//Runs the right test for any two shapes. normal points from a to b
const shapeVsShape = (a, b, out=null) => {
	switch (a.type) {
		case "circle":
			switch (b.type) {
				case "circle": return circleVsCircle(a, b, out);
				case "aabb": if (aabbVsCircle(b, a, out)) { flipContact(out); return true; } return false;
				case "poly": return circleVsPoly(a, b, out);
			}
		break;
		case "aabb":
			switch (b.type) {
				case "circle": return aabbVsCircle(a, b, out);
				case "aabb": return aabbVsAabb(a, b, out);
				case "poly": return aabbVsPoly(a, b, out);
			}
		break;
		case "poly":
			switch (b.type) {
				case "circle": if (circleVsPoly(b, a, out)) { flipContact(out); return true; } return false;
				case "aabb": if (aabbVsPoly(b, a, out)) { flipContact(out); return true; } return false;
				case "poly": return polyVsPoly(a, b, out);
			}
		break;
	}
	return false;
}

const pointVsShape = (p, s) => {
	switch (s.type) {
		case "circle": return pointVsCircle(p, s);
		case "aabb": return pointVsAabb(p, s);
		case "poly": return pointVsPoly(p, s);
	}
	return false;
}

/*
	An object's world space shape. Without a custom collider: the aabb in simple mode, otherwise its points.
	The returned shape is reused by the object, so copy it if you need to keep it
*/
const colDelta = {"sin": 0, "cos": 0};
const getCollisionShape = (obj) => {
	const b = obj.base;
	if (b.colShape == null) b.colShape = {"type": "", "x": 0, "y": 0, "r": 0, "points": [], "convex": true, "minX": 0, "minY": 0, "maxX": 0, "maxY": 0};
	const s = b.colShape;
	const col = b.collider;

	if (col == null) {
		//quad points repeat the first point at the end to close the outline
		let n = b.points.length;
		if (n > 1 && b.points[n-1].x == b.points[0].x && b.points[n-1].y == b.points[0].y) n--;

		if (b.simpleCollision || n < 3) {
			s.type = "aabb";
			s.minX = b.aabb.minX;
			s.minY = b.aabb.minY;
			s.maxX = b.aabb.maxX;
			s.maxY = b.aabb.maxY;
			return s;
		}

		s.type = "poly";
		s.convex = true;
		const pts = s.points;
		while (pts.length < n) pts.push({"x": 0, "y": 0});
		pts.length = n;
		for (let i=0; i<n; i++) {
			pts[i].x = b.points[i].x;
			pts[i].y = b.points[i].y;
		}
		s.convex = isConvex(pts);
		return polyBounds(s);
	}

	//Same transform as quad corners: offset from pos, rotated around the origin (or pos)
	en.getDelta(b.rot + b.rotOffset, colDelta);
	const sin = colDelta.sin;
	const cos = colDelta.cos;
	const ox = (b.origin == null) ? b.pos.x : b.origin.x;
	const oy = (b.origin == null) ? b.pos.y : b.origin.y;
	const rx = b.pos.x - ox;
	const ry = b.pos.y - oy;

	if (col.type == "circle") {
		const lx = rx + col.offset.x;
		const ly = ry + col.offset.y;
		s.type = "circle";
		s.x = ox + lx * cos - ly * sin;
		s.y = oy + lx * sin + ly * cos;
		s.r = col.r;
		s.minX = s.x - s.r;
		s.minY = s.y - s.r;
		s.maxX = s.x + s.r;
		s.maxY = s.y + s.r;
		return s;
	}

	s.type = "poly";
	s.convex = col.convex;
	const pts = s.points;
	const n = col.points.length;
	while (pts.length < n) pts.push({"x": 0, "y": 0});
	pts.length = n;
	for (let i=0; i<n; i++) {
		const lx = rx + col.points[i].x;
		const ly = ry + col.points[i].y;
		pts[i].x = ox + lx * cos - ly * sin;
		pts[i].y = oy + lx * sin + ly * cos;
	}
	return polyBounds(s);
}

//Object tests. False if either object isn't collidable
const objCollide = (objA, objB, out=null) => {
	if (!objA.base.collidable || !objB.base.collidable) return false;
	const a = getCollisionShape(objA);
	//b's shape is a copy of the same reused slot when testing an object against itself, which is fine
	const b = getCollisionShape(objB);
	return shapeVsShape(a, b, out);
}

const pointInObj = (p, obj) => obj.base.collidable && pointVsShape(p, getCollisionShape(obj));

//Outline of a world space shape (for debug drawing)
const strokeShape = (ctx, s) => {
	ctx.beginPath();
	switch (s.type) {
		case "circle":
			ctx.arc(s.x, s.y, s.r, 0, PI2);
		break;
		case "aabb":
			ctx.rect(s.minX, s.minY, s.maxX - s.minX, s.maxY - s.minY);
		break;
		case "poly":
			for (let i=0, l=s.points.length; i<l; i++) {
				if (i == 0) ctx.moveTo(s.points[i].x, s.points[i].y);
				else ctx.lineTo(s.points[i].x, s.points[i].y);
			}
			ctx.closePath();
		break;
	}
	ctx.stroke();
}

//Moves objA out of objB along the contact normal. Returns true if they were overlapping
const pushTmp = contact();
const pushOut = (objA, objB, out=null) => {
	const c = (out != null) ? out : pushTmp;
	if (!objCollide(objA, objB, c)) return false;
	objA.base.pos.x -= c.normal.x * c.depth;
	objA.base.pos.y -= c.normal.y * c.depth;
	return true;
}
