/*
	Maps, shared by the games. Each game keeps its own list (lbMaps, tbMaps, bbMaps) and mods can add to
	them with mods.addMap(modId, map, game).

	gameMap(name, background, spawns, build, zones, script)
		background - CSS background behind the canvas
		spawns - 4 spawn points {x, y, dir}, one per player. dir = heading in radians (0 = right, PI/2 = down)
		build(map) - makes the map's objects. It runs on every load so each match gets fresh objects
		zones - {kind: [rects]}: rects {x, y, w, h} (centered) things can spawn in. Which kinds a game
			uses is up to the game (Line Battle: obstacle, goal, powerup; Ball Bouncers: bubble)
		script(map, f) - runs every frame while the map is loaded. f = frame scale (1 at 60 fps)

	map.portals: {portal object name: (x, y, dir) => ({x, y, dir})}, where a player touching that
	"Portal" object comes out. The game teleports with these and the AI plans routes through them

	Object tags:
		"Wall" - players get pushed out (bullets stop)
		"Bounce" - players get pushed out and turned around (bullets bounce off)
		"Portal" - see map.portals
		"Exclude" - ignored when picking spawn spots
*/
const gameMap = function(name="", background="black", spawns=[], build=null, zones={}, script=null) {
	this.name = name;
	this.background = background;
	this.spawns = spawns;
	this.build = build;
	this.zones = Object.assign({}, zones);
	this.script = script;
	this.portals = {};
	this.objects = [];
	this.loaded = false;

	this.load = () => {
		if (this.loaded) return;
		this.objects = (this.build != null) ? this.build(this) : [];
		for (const o of this.objects) o.create();
		en.screenMg.setBG(this.background);
		this.loaded = true;
	}

	this.unload = () => {
		if (!this.loaded) return;
		const objs = new Set(this.objects);
		en.renderer.deleteWhere(o => objs.has(o));
		this.objects = [];
		this.loaded = false;
	}

	this.walls = () => this.objects.filter(o => o.base.id.hasTag("Wall") || o.base.id.hasTag("Bounce"));
}

const zone = (w, h, x, y) => ({"x": x, "y": y, "w": w, "h": h});
const mapSpawn = (x, y, dirDeg) => ({"x": x, "y": y, "dir": dtr(dirDeg)});
//The old maps stored a sprite rotation; the old engine moved things the opposite way it faced, so heading = rotation + 180
const oldSpawn = (x, y, rotDeg) => ({"x": x, "y": y, "dir": dtr(rotDeg) + Math.PI});

//Rotated rectangle wall. Its collider is built from its size, so it works before it has been drawn
const mapWall = (layer, name, tags, w, h, x, y, rotDeg=0, color="grey") => {
	const q = quad(layer, id(name, ["map"].concat(tags)), color, vec2(x, y), vec2(w, h), dtr(rotDeg));
	q.base.collidable = tags.includes("Wall") || tags.includes("Bounce") || tags.includes("Portal");
	q.base.collider = polyCollider([{"x": -w/2, "y": -h/2}, {"x": w/2, "y": -h/2}, {"x": w/2, "y": h/2}, {"x": -w/2, "y": h/2}]);
	return q;
}

//Full screen background picture
const mapBackground = (img, layer=1) => quad(layer, id("background", ["map", "Exclude"]), img, vec2(640, 360), vec2(1280, 720));
