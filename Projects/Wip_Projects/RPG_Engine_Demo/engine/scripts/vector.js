//Built in, so the engine doesn't need the uuid package
const uuid = {"v4": () => crypto.randomUUID()};

const vec2_mem_safe = (x=0, y=0) => ({"x":x, "y":y}); //The normal vec2 takes too much memory if you only need the data type and not the functions
const fill2_mem_safe = n => ({"x":n, "y":n});

//Methods live on the prototype so each vec2 is just {x, y, uuid} instead of ~40 closures
const vec2_ = function(x=0, y=0) {
	this.x = x;
	this.y = y;
	
	this.uuid = null;
}
const vp = vec2_.prototype;

//Utility
vp.dup = function() { return new vec2_(this.x, this.y); }
vp.toObj = function() { return {x: this.x, y: this.y}; }
vp.toStr = function() { return "(X: "+this.x+", Y:"+this.y+")"; }
vp.toArr = function() { return [this.x, this.y]; }
vp.toAng = function() { return Math.atan2(this.y, this.x); }
vp.set = function(x, y) {
	this.x = x;
	this.y = y;
}
vp.isSame = function(v) { return (this.x == v.x && this.y == v.y); }

//Debug
vp.dEnable = function() {
	this._debug = !this._debug;
	if (this.uuid == null) this.uuid = uuid.v4();
	c.info("Debugging uuid: "+this.uuid+" "+String(this._debug).toUpperCase());
	if (this._debug) {
		const oldVec2 = this.dup();
		const dchk = () => {
			if (oldVec2.x != this.x) {
				c.info("Property X: "+oldVec2.x+" -> "+this.x+" | UUID: "+this.uuid);
				oldVec2.x = this.x;
			}
			if (oldVec2.y != this.y) {
				c.info("Property Y: "+oldVec2.y+" -> "+this.y+" | UUID: "+this.uuid);
				oldVec2.y = this.y;
			}
		}
		addUpdate(dchk, id(this.uuid, ["debug"]));
	} else {
		delUpdate(id(this.uuid, ["debug"]));
	}
}

//Math
vp.avg = function() { return (this.x + this.y) / 2; }
vp.add = function(v, newVec=false) {
	if (!newVec) {
		this.x += v.x;
		this.y += v.y;
	} else return new vec2_(this.x + v.x, this.y + v.y);
}
vp.sub = function(v, newVec=false) {
	if (!newVec) {
		this.x -= v.x;
		this.y -= v.y;
	} else return new vec2_(this.x - v.x, this.y - v.y);
}
vp.mul = function(v, newVec=false) {
	if (!newVec) {
		this.x *= v.x;
		this.y *= v.y;
	} else return new vec2_(this.x * v.x, this.y * v.y);
}
vp.div = function(v, newVec=false) {
	if (!newVec) {
		this.x /= v.x;
		this.y /= v.y;
	} else return new vec2_(this.x / v.x, this.y / v.y);
}
vp.dist2 = function(v) {
	const dx = this.x - v.x;
	const dy = this.y - v.y;
	return dx*dx + dy*dy;
}
vp.dist = function(v) { return Math.sqrt(this.dist2(v)); }
vp.mag = function() { return Math.sqrt(this.x*this.x + this.y*this.y); }
vp.norm = function() {
	let magnitude = this.mag();
	if (magnitude == 0) { return new vec2_(); }
	return new vec2_(this.x / magnitude, this.y / magnitude);
}
vp.dot = function(v) { return this.x * v.x + this.y * v.y; }
vp.cross = function(v) { return this.x * v.y - this.y * v.x; }
vp.scale = function(n) { return new vec2_(this.x * n, this.y * n); }
vp.angle = function(v) { return Math.atan2(this.cross(v), this.dot(v)); }
vp.angleTo = function(v) { return Math.atan2(v.y - this.y, v.x - this.x); }
vp.angleBetween = function(v) {
	let dot = this.dot(v);
	let mag = this.mag() * v.mag();
	if (mag === 0) return 0;
	return Math.acos(dot / mag);
}
vp.move = function(speed, rot, offset, dt) {
	let ts = Math.sin(rot + offset);
	let tc = Math.cos(rot + offset);
	this.x += speed * ts * dt;
	this.y -= speed * tc * dt;
}
vp.movePrecomp = function(speed, ts, tc, dt) {
	this.x += speed * ts * dt;
	this.y -= speed * tc * dt;
}
vp.perp = function() { return new vec2_(-this.y, this.x); }
vp.min = function(v) { return new vec2_(Math.min(this.x, v.x), Math.min(this.y, v.y)); }
vp.max = function(v) { return new vec2_(Math.max(this.x, v.x), Math.max(this.y, v.y)); }
vp.rotVec = function(rot=0, origin=zero, updateVec=null) {
	return this.rotVecPrecomp(Math.sin(rot), Math.cos(rot), origin, updateVec);
}
vp.rotVecPrecomp = function(ts, tc, origin=zero, updateVec=null) {
	let dx = this.x - origin.x;
	let dy = this.y - origin.y;
	let tx = tc * dx - ts * dy + origin.x;
	let ty = ts * dx + tc * dy + origin.y;
	if (updateVec == null) return new vec2_(tx, ty);
	updateVec.x = tx;
	updateVec.y = ty;
}
vp.clamp = function(min, max) {
	this.x = clamp(this.x, min.x, max.x);
	this.y = clamp(this.y, min.y, max.y);
}
vp.interp = function(v, t=0) {
	t = clamp(t, 0, 1);
	return new vec2_(this.x * (1 - t) + v.x * t, this.y * (1 - t) + v.y * t);
}
const vec2 = (x=0, y=0) => new vec2_(x, y);
const fill2 = n => new vec2_(n, n);

//Vector constants
const zero = vec2();
const up = vec2(0, -1);
const north = vec2(0, -1);
const down = vec2(0, 1);
const south = vec2(0, 1);
const left = vec2(-1, 0);
const west = vec2(-1, 0);
const right = vec2(1, 0);
const east = vec2(1, 0);
const leftUp = vec2(-1, -1);
const northWest = vec2(-1, -1);
const leftDown = vec2(-1, 1);
const southWest = vec2(-1, 1);
const rightUp = vec2(1, -1);
const northEast = vec2(1, -1);
const rightDown = vec2(1, 1);
const southEast = vec2(1, 1);
