/**Player, saves and key binds
 * The player lives in world space (the tile map's), its quad is moved to the matching screen spot every frame
 */
const RPG_PLAYER_LAYER = 4;
const RPG_SAVE_SLOTS = 3;

const rpgPlayerDefaults = resourceLoader(fPath("scripts/rpg/data", "player.json"), id("rpg_player_data"), 3).data;
const rpgMoves = resourceLoader(fPath("scripts/rpg/data", "moves.json"), id("rpg_moves_data"), 3).data;

//Saves (localStorage, one per slot)
//{stats: player.json data, pos: {x, y}, removed: [map object indexes]}
const rpgSaves = {
	key: (slot=1) => "rpg_slot_" + slot,
	exists: (slot=1) => localStorage.getItem(rpgSaves.key(slot)) != null,
	load: (slot=1) => {
		try {
			return JSON.parse(localStorage.getItem(rpgSaves.key(slot)));
		} catch (e) {
			c.s_err("Save slot " + slot + " is broken, starting a new game", e);
			return null;
		}
	},
	write: (slot=1, save) => localStorage.setItem(rpgSaves.key(slot), JSON.stringify(save)),
	remove: (slot=1) => localStorage.removeItem(rpgSaves.key(slot)),
	fresh: (spawn=vec2()) => ({stats: structuredClone(rpgPlayerDefaults), pos: {x: spawn.x, y: spawn.y}, removed: []})
};

//Key binds (KeyboardEvent.code), rebindable in the settings menu
const rpgKeys = {
	move: {bind: "RPG_MOVE", label: "Move:", code: "KeyW"},
	use: {bind: "RPG_USE", label: "Use/Interact:", code: "KeyE"}
};
const rpgKeyName = (code="") => code.replace(/^Key|^Digit/, "");
const rpgSetKey = (name="", code="") => {
	const k = rpgKeys[name];
	k.code = code;
	en.keyBinder.changeKey(k.bind, code);
	localStorage.setItem("rpg_key_" + name, code);
}
for (const name in rpgKeys) {
	const k = rpgKeys[name];
	k.code = localStorage.getItem("rpg_key_" + name) ?? k.code;
	en.keyBinder.addKey(k.bind, k.code);
}
en.keyBinder.addKey("RPG_BACK", "Escape");

const rpgPlayer_ = function(save) {
	this.stats = save.stats;
	this.pos = vec2(save.pos.x, save.pos.y);
	this.radius = this.stats.radius;
	this.speed = 0;
	this.facing = 0;

	this.quad = quad(RPG_PLAYER_LAYER, id("rpgPlayer", ["rpg"]), "blue", vec2(), fill2(this.radius * 2), 0, null);
	this.quad.addShadow(shadow("black", vec2(2, 2), 5));

	this.create = () => this.quad.create();
	this.destroy = () => this.quad.base.destroy();

	const toCursor = vec2();
	const solids = [];
	const hit = contact();
	const body = circleShape();

	//Turns to the cursor and, while moving is held, speeds up towards it
	this.update = (dt=0, moving=false, cursor=vec2()) => {
		toCursor.set(cursor.x - this.pos.x, cursor.y - this.pos.y);
		const dist = Math.hypot(toCursor.x, toCursor.y);
		this.facing = Math.atan2(toCursor.y, toCursor.x);

		//The original stopped once the cursor was on the player
		if (moving && dist > this.radius) this.speed = Math.min(this.speed + this.stats.acceleration * dt, this.stats.max_speed);
		else this.speed = Math.max(this.speed - this.stats.acceleration * dt, 0);

		if (this.speed > 0 && dist > 0) {
			this.pos.x += (toCursor.x / dist) * this.speed * dt;
			this.pos.y += (toCursor.y / dist) * this.speed * dt;
		}
		this.collide();
	}

	//Pushes the player out of walls and solid objects
	this.collide = () => {
		rpgSolidsNear(this.pos, solids);
		for (let pass=0; pass<3; pass++) {
			let moved = false;
			for (let i=0; i<solids.length; i++) {
				body.x = this.pos.x;
				body.y = this.pos.y;
				body.r = this.radius;
				if (!shapeVsShape(body, solids[i], hit)) continue;
				this.pos.x -= hit.normal.x * hit.depth;
				this.pos.y -= hit.normal.y * hit.depth;
				moved = true;
			}
			if (!moved) break;
		}
	}

	this.teleport = (pos=vec2()) => {
		this.pos.set(pos.x, pos.y);
		this.speed = 0;
	}

	//Moves the quad to where the player is on screen
	this.sync = () => {
		en.tileMg.worldToScreen(this.pos, this.quad.base.pos);
		this.quad.base.rot = this.facing;
	}

	this.toSave = () => ({stats: this.stats, pos: {x: this.pos.x, y: this.pos.y}, removed: rpgRemovedObjects()});
}
const rpgPlayer = (save) => new rpgPlayer_(save);
