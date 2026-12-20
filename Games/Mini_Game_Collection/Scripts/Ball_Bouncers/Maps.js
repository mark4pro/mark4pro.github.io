/*
	Ball Bouncers maps (the map system itself is in Scripts/Maps.js)

	bbMap is a gameMap seen from the side. Odd numbered players (1, 3) fall down and stand on the
	floor, even ones (2, 4) fall up and stand on the ceiling, so spawns[0] and [2] go near the bottom
	and spawns[1] and [3] near the top. Balls land on, roll along and bounce off "Wall" objects (more
	off "Bounce" ones) from either side, so platforms work for both. They wrap round the left and right
	edges. Point bubbles spawn in the "bubble" zones. Add a map with bbMaps.push(map), or
	mods.addMap(modId, map, "ballBouncers")
*/
const bbMap = function(name="", background="black", spawns=[], build=null, zones={}, script=null) {
	gameMap.call(this, name, background, spawns, build, Object.assign({"bubble": []}, zones), script);
}
const bbWall = (layer, name, tags, w, h, x, y, rotDeg=0, color="grey") => mapWall(layer, name, ["ballBouncers_map"].concat(tags), w, h, x, y, rotDeg, color);

//Bottom left and right for the floor players, top right and left for the ceiling ones
const bbSpawns = [mapSpawn(320, 655, 0), mapSpawn(960, 65, 0), mapSpawn(960, 655, 0), mapSpawn(320, 65, 0)];
const bbMiddle = [zone(1240, 440, 640, 360)];

//The glowing floor and ceiling, with a dim glow in the middle of the board
const bbBoard = (floorColor="rgb(150, 185, 255)", ceilingColor="rgb(255, 150, 170)") => {
	const glow = light(1, id("board_glow", ["map", "Exclude"]), "rgb(20, 40, 120)", vec2(640, 360), vec2(900, 900));
	glow.base.alpha = 0.5;
	const floor = bbWall(2, "floor", ["Wall"], 1400, 40, 640, 700, 0, floorColor);
	floor.addShadow(shadow("rgb(70, 110, 255)", vec2(), 30));
	const ceiling = bbWall(2, "ceiling", ["Wall"], 1400, 40, 640, 20, 0, ceilingColor);
	ceiling.addShadow(shadow("rgb(255, 60, 90)", vec2(), 30));
	return [glow, floor, ceiling];
}

//Arena: just the floor and the ceiling
const map_arena = new bbMap("Arena", "black", bbSpawns, () => bbBoard(), {"bubble": bbMiddle});

//Platforms: ledges in the middle to land on, from above or below
const map_platforms = new bbMap("Platforms", "black", bbSpawns, () => {
	const ledge = (name, w, x, y) => {
		const q = bbWall(2, name, ["Wall"], w, 22, x, y, 0, "rgb(190, 200, 230)");
		q.addShadow(shadow("rgb(120, 140, 255)", vec2(), 18));
		return q;
	};
	return bbBoard().concat([
		ledge("ledge_left", 240, 250, 360),
		ledge("ledge_right", 240, 1030, 360),
		ledge("ledge_top", 160, 640, 230),
		ledge("ledge_bottom", 160, 640, 490)
	]);
}, {"bubble": bbMiddle});

//Bumpers: springy plates that throw balls around. The middle one slowly turns
const map_bumpers = new bbMap("Bumpers", "black", bbSpawns, () => {
	const bumper = (name, w, x, y, rot) => {
		const q = bbWall(2, name, ["Bounce"], w, 20, x, y, rot, "rgb(255, 210, 120)");
		q.addShadow(shadow("orange", vec2(), 20));
		return q;
	};
	return bbBoard().concat([
		bumper("bumper_left_top", 160, 300, 250, 30),
		bumper("bumper_left_bottom", 160, 300, 470, -30),
		bumper("bumper_right_top", 160, 980, 250, -30),
		bumper("bumper_right_bottom", 160, 980, 470, 30),
		bumper("bumper_middle", 90, 640, 360, 45)
	]);
}, {"bubble": bbMiddle}, (map, f) => {
	const middle = map.objects.find(o => o.base.id.name == "bumper_middle");
	if (middle) middle.base.rot += dtr(0.4) * f; //24 degrees a second
});

const bbMaps = [map_arena, map_platforms, map_bumpers];
