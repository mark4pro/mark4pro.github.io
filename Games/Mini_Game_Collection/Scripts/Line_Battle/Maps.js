/*
	Line Battle maps (the map system itself is in Scripts/Maps.js)

	lbMap is a gameMap with Line Battle's spawn zones (obstacle, goal, powerup) and a blend mode for lines:
	map.lineComp. Line Battle walls are mapWalls tagged "lineBattle_map"
*/
const lbMap = function(name="", background="black", spawns=[], build=null, zones={}, script=null) {
	gameMap.call(this, name, background, spawns, build, Object.assign({"obstacle": [], "goal": [], "powerup": []}, zones), script);
	this.lineComp = "source-over"; //blend mode for the players' lines
}
const lbWall = (layer, name, tags, w, h, x, y, rotDeg=0, color="grey") => mapWall(layer, name, ["lineBattle_map"].concat(tags), w, h, x, y, rotDeg, color);

const cornerSpawns = [oldSpawn(40, 40, -90), oldSpawn(1240, 680, 90), oldSpawn(40, 680, 90), oldSpawn(1240, 40, -90)];
const fullZone = [zone(1120, 720, 640, 360)];

//Abyss
const map_abyss = new lbMap("Abyss", "black", cornerSpawns, null, {"obstacle": fullZone, "goal": fullZone, "powerup": fullZone});

//Neon: walls cycle through four colors
const neonColors = ["rgb(73, 253, 2)", "rgb(246, 254, 24)", "rgb(0, 252, 252)", "rgb(255, 52, 232)"];
const neon = {"blend": 0, "from": 0, "color": neonColors[0]};
const neonZones = [zone(405, 705, 275, 360), zone(405, 705, 1005, 360), zone(325, 162.5, 640, 88.75), zone(325, 162.5, 640, 631.25)];
const map_neon = new lbMap("Neon", "black", cornerSpawns, () => {
	const w = (name, sw, sh, x, y) => lbWall(1, name, ["Wall", "ChColor"], sw, sh, x, y, 0, neon.color);
	return [
		w("Left_Border_Wall", 10, 720, 5, 360),
		w("Right_Border_Wall", 10, 720, 1275, 360),
		w("Top_Border_Wall", 1280, 10, 640, 5),
		w("Bottom_Border_Wall", 1280, 10, 640, 715),
		w("Left_Top_Side_Wall", 100, 210, 250, 180),
		w("Left_Bottom_Side_Wall", 100, 210, 250, 540),
		w("Right_Top_Side_Wall", 100, 210, 1030, 180),
		w("Right_Bottom_Side_Wall", 100, 210, 1030, 540),
		w("Left_Top_Top_Corner", 100, 25, 540, 180),
		w("Left_Top_Side_Corner", 25, 110, 490, 222.5),
		w("Left_Bottom_Bottom_Corner", 100, 25, 740, 180),
		w("Left_Bottom_Side_Corner", 25, 110, 790, 222.5),
		w("Right_Top_Top_Corner", 100, 25, 540, 540),
		w("Right_Top_Side_Corner", 25, 110, 490, 497.5),
		w("Right_Bottom_Bottom_Corner", 100, 25, 740, 540),
		w("Right_Bottom_Side_Corner", 25, 110, 790, 497.5)
	];
}, {"obstacle": neonZones, "goal": [zone(275, 335, 640, 360)], "powerup": neonZones}, (map, f) => {
	neon.blend += 1.5 * f;
	if (neon.blend > 100) {
		neon.from = (neon.from + 1) % neonColors.length;
		neon.blend = 0;
	}
	neon.color = colorBlend(neonColors[neon.from], neonColors[(neon.from + 1) % neonColors.length], neon.blend / 100);
	for (const o of map.objects) {
		if (o.base.id.hasTag("ChColor")) o.color = neon.color;
	}
});

//Four Colors: glowing bouncy walls, lines blend with "lighten"
const map_fourColors = new lbMap("Four Colors", "black", cornerSpawns, () => {
	const bg = quad(1, id("background", ["lineBattle_map", "Exclude"]), assets.distortionBG, vec2(640, 360), vec2(1280, 720));
	bg.base.alpha = 0.9;
	bg.base.filter = "invert(100%)";
	const glowWall = (name, tags, w, h, x, y, rot, color, comp, glow) => {
		const q = lbWall(2, name, tags, w, h, x, y, rot, color);
		q.base.alpha = 0.75;
		q.base.comp = comp;
		if (glow) q.addShadow(shadow(color, vec2(), 100));
		return q;
	};
	return [
		bg,
		glowWall("left_top_wall", ["Bounce"], 40, 300, 250, 200, -55, "blue", "lighten", true),
		glowWall("left_bottom_wall", ["Bounce"], 40, 300, 250, 520, 55, "yellow", "lighten", true),
		glowWall("right_top_wall", ["Bounce"], 40, 300, 1030, 200, 55, "green", "lighten", true),
		glowWall("right_bottom_wall", ["Bounce"], 40, 300, 1030, 520, -55, "red", "lighten", true),
		glowWall("center_wall", ["Wall"], 150, 150, 640, 360, 45, "white", "difference", false)
	];
}, {"obstacle": fullZone, "goal": [zone(400, 400, 640, 360)], "powerup": fullZone});
map_fourColors.lineComp = "lighten";

//Portals: colored portals teleport players across the map
const portalZones = [zone(255, 200, 640, 110), zone(255, 200, 640, 610), zone(245, 400, 132.5, 360), zone(245, 400, 1147.5, 360), zone(145, 200, 327.5, 110), zone(145, 200, 327.5, 610), zone(145, 200, 952.5, 110), zone(145, 200, 952.5, 610)];
const map_portals = new lbMap("Portals", "rgb(70, 66, 69)", [oldSpawn(40, 110, 180), oldSpawn(1240, 610, 0), oldSpawn(40, 610, 180), oldSpawn(1240, 110, 0)], () => {
	const w = (name, sw, sh, x, y, rot=0) => lbWall(7, name, ["Wall"], sw, sh, x, y, rot, "grey");
	const portal = (name, sw, sh, x, y, rot, color, glow, offX) => {
		const q = lbWall(7, name, ["Portal"], sw, sh, x, y, rot, color);
		q.base.alpha = 0.5;
		q.addShadow(shadow(glow, vec2(offX, 0), 25));
		return q;
	};
	return [
		w("left_wall", 10, 720, 5, 360),
		w("right_wall", 10, 720, 1275, 360),
		w("left_center_1", 150, 100, 80, 360),
		w("right_center_1", 150, 100, 1200, 360),
		w("left_center_2", 200, 300, 355, 360),
		w("right_center_2", 200, 300, 925, 360),
		w("center_top", 372, 30, 640, 225),
		w("center_bottom", 372, 30, 640, 495),
		w("left_top", 75, 225, 455, 112.5),
		w("left_bottom", 75, 225, 455, 607.5),
		w("right_top", 75, 225, 825, 112.5),
		w("right_bottom", 75, 225, 825, 607.5),
		w("top_wall", 1280, 10, 640, 5),
		w("bottom_wall", 1280, 10, 640, 715),
		w("left_center_3", 160, 100, 61.5, 320, 25),
		w("left_center_4", 160, 100, 61.5, 400, -25),
		w("right_center_3", 160, 100, 1218.5, 320, -25),
		w("right_center_4", 160, 100, 1218.5, 400, 25),
		portal("blue_portal_1", 20, 200, 407.5, 110, 0, "blue", "blue", -10),
		portal("blue_portal_2", 20, 200, 502.5, 610, 0, "blue", "blue", 10),
		portal("red_portal_1", 20, 200, 872.5, 610, 0, "red", "red", 10),
		portal("red_portal_2", 20, 200, 777.5, 110, 0, "red", "red", -10),
		portal("yellow_portal_1", 20, 200, 407.5, 610, 0, "yellow", "yellow", -10),
		portal("yellow_portal_2", 20, 200, 502.5, 110, 0, "yellow", "yellow", 10),
		portal("green_portal_1", 20, 200, 872.5, 110, 0, "green", "green", 10),
		portal("green_portal_2", 20, 200, 777.5, 610, 0, "green", "green", -10),
		portal("cyan_portal_1", 20, 20, 640, 110, 0, "cyan", "cyan", 0),
		portal("cyan_portal_1_vis", 20, 20, 640, 110, 45, "lightcyan", "lightcyan", 0),
		portal("cyan_portal_2", 20, 240, 465, 360, 0, "cyan", "lightcyan", 10),
		portal("purple_portal_1", 20, 20, 640, 610, 0, "purple", "purple", 0),
		portal("purple_portal_1_vis", 20, 20, 640, 610, 45, "#CB59EB", "#CB59EB", 0),
		portal("purple_portal_2", 20, 240, 815, 360, 0, "purple", "#CB59EB", -10)
	];
}, {"obstacle": portalZones, "goal": [zone(255, 200, 640, 110), zone(255, 200, 640, 610), zone(330, 240, 640, 360)], "powerup": portalZones}, (map, f) => {
	for (const portal of map.objects) {
		if (!portal.base.id.hasTag("Portal")) continue;
		const name = portal.base.id.name;

		//The small portals spin
		if (name == "cyan_portal_1" || name == "purple_portal_1") portal.base.rot += 0.05 * f;
		if (name == "cyan_portal_1_vis" || name == "purple_portal_1_vis") portal.base.rot -= 0.025 * f;

		const exit = map.portals[name];
		if (exit == undefined) continue;
		for (const p of LB.players) {
			if (!objCollide(p.obj, portal)) continue;
			const pos = p.obj.base.pos;
			const out = exit(pos.x, pos.y, p.dir);
			pos.set(out.x, out.y);
			p.dir = out.dir;
		}
	}
});
{
	const size = () => LB.config.playerSize;
	map_portals.portals = {
		"blue_portal_1": (x, y, dir) => ({"x": 502.5 + size(), "y": y + 500, "dir": dir}),
		"blue_portal_2": (x, y, dir) => ({"x": 407.5 - size(), "y": y - 500, "dir": dir}),
		"red_portal_1": (x, y, dir) => ({"x": 777.5 - size(), "y": y - 500, "dir": dir}),
		"red_portal_2": (x, y, dir) => ({"x": 872.5 + size(), "y": y + 500, "dir": dir}),
		"yellow_portal_1": (x, y, dir) => ({"x": 502.5 + size(), "y": y - 500, "dir": dir}),
		"yellow_portal_2": (x, y, dir) => ({"x": 407.5 - size(), "y": y + 500, "dir": dir}),
		"green_portal_1": (x, y, dir) => ({"x": 777.5 - size(), "y": y + 500, "dir": dir}),
		"green_portal_2": (x, y, dir) => ({"x": 872.5 + size(), "y": y - 500, "dir": dir}),
		//Small portal -> big one in the middle, turning around if they came from the other side
		"cyan_portal_1": (x, y, dir) => ({"x": 465 + size(), "y": 360, "dir": (x > 640) ? dir + Math.PI : dir}),
		"purple_portal_1": (x, y, dir) => ({"x": 815 - size(), "y": 360, "dir": (x < 640) ? dir + Math.PI : dir}),
		//Big portal -> out of the small one, turned around
		"cyan_portal_2": (x, y, dir) => ({"x": 640 + Math.cos(dir + Math.PI) * size(), "y": 110 + Math.sin(dir + Math.PI) * size(), "dir": dir + Math.PI}),
		"purple_portal_2": (x, y, dir) => ({"x": 640 + Math.cos(dir + Math.PI) * size(), "y": 610 + Math.sin(dir + Math.PI) * size(), "dir": dir + Math.PI})
	};
}

//Test
const map_test = new lbMap("Test", "black", cornerSpawns, () => {
	const e = ellipse(1, id("TEST", ["lineBattle_map", "Wall"]), "cyan", vec2(640, 360), vec2(200, 80));
	e.base.collidable = true;
	return [e];
}, {"obstacle": fullZone, "goal": fullZone, "powerup": fullZone});

const lbMaps = [map_abyss, map_neon, map_fourColors, map_portals, map_test];
