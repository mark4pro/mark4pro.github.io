/*
	Tank Battle maps (the map system itself is in Scripts/Maps.js)

	tbMap is a gameMap. Tanks drive off one edge of the screen and come back on the other unless
	walls are in the way; bullets leave the screen. On "Wall" objects bullets stop, on "Bounce"
	ones they ricochet. Add a map with tbMaps.push(map), or mods.addMap(modId, map, "tankBattle")
*/
const tbMap = function(name="", background="black", spawns=[], build=null, script=null) {
	gameMap.call(this, name, background, spawns, build, {}, script);
}
const tbWall = (layer, name, tags, w, h, x, y, rotDeg=0, color="grey") => mapWall(layer, name, ["tankBattle_map"].concat(tags), w, h, x, y, rotDeg, color);

//The spots the old game used: blue top left facing down, red bottom right facing up
const tbCornerSpawns = [mapSpawn(50, 120, 90), mapSpawn(1230, 600, -90), mapSpawn(50, 600, -90), mapSpawn(1230, 120, 90)];

//Grassland: the original open field
const map_grassland = new tbMap("Grassland", "black", tbCornerSpawns, () => [mapBackground(assets.tanks.background)]);

//Bunkers: cover to hide behind, and steel plates in the middle that bullets bounce off
const map_bunkers = new tbMap("Bunkers", "black", tbCornerSpawns, () => {
	const bg = mapBackground(assets.tanks.background);
	bg.base.filter = "brightness(80%)";
	const sandbags = (name, w, h, x, y, rot=0) => {
		const q = tbWall(2, name, ["Wall"], w, h, x, y, rot, "rgb(150, 125, 85)");
		q.addShadow(shadow("rgba(0, 0, 0, 0.6)", vec2(4, 4), 6));
		return q;
	};
	const steel = (name, w, h, x, y, rot=0) => {
		const q = tbWall(2, name, ["Bounce"], w, h, x, y, rot, "rgb(150, 160, 170)");
		q.addShadow(shadow("rgba(0, 0, 0, 0.6)", vec2(4, 4), 6));
		return q;
	};
	return [
		bg,
		sandbags("bunker_top_left", 160, 40, 300, 200),
		sandbags("bunker_top_left_side", 40, 120, 240, 260),
		sandbags("bunker_bottom_right", 160, 40, 980, 520),
		sandbags("bunker_bottom_right_side", 40, 120, 1040, 460),
		sandbags("bunker_top_right", 160, 40, 980, 200),
		sandbags("bunker_bottom_left", 160, 40, 300, 520),
		steel("plate_top", 30, 150, 640, 190, 30),
		steel("plate_bottom", 30, 150, 640, 530, -30),
		sandbags("center", 80, 80, 640, 360, 45)
	];
});

//Bunkers is left out for now, until it gets cleaned up
const tbMaps = [map_grassland];
