/*
	The places you fight in, as data. Rectangles are [x, y, w, h] in game units.
		walls      - drawn walls. Bullets stop on them and enemies bounce off them
		solid      - what the player bumps into (the houses' outer walls, with gaps for the doors)
		houses     - inside: where the player counts as indoors (the roof fades), roofs: [x, y, w, h, roof image, fades away fully],
		             door: a strip across the doorway that keeps enemies out while the player is outside
		trees      - fade while the player is under one
		crates     - the two spots each kind of crate can drop at
*/

//The edges of the playfield. Enemies come in from outside it, so these push them inward
const boundaries = [
	{"r": box2(-60, 0, 60, 400), "push": vec2(1, 0)},
	{"r": box2(800, 0, 60, 400), "push": vec2(-1, 0)},
	{"r": box2(0, -60, 800, 60), "push": vec2(0, 1)},
	{"r": box2(0, 390, 800, 60), "push": vec2(0, -1)}
];

const areas = {
	//Waves 1 - 4
	"cabins": {
		"name": "Monty Forest Cabins",
		"background": "cabinsBG",
		"wallColor": "grey",
		"floors": [
			[359, 157, 75, 75, "platform"],
			[80, 80, 120, 120, "floor1"],
			[500, 90, 200, 120, "floor1"]
		],
		"walls": [
			//Left cabin: top, left and right walls (inner and outer), the bottom wall either side of the door and its frame
			[80, 80, 120, 10], [80, 70, 120, 10], [80, 90, 10, 100], [70, 70, 10, 120], [190, 90, 10, 100], [200, 70, 10, 120],
			[90, 180, 15, 10], [70, 190, 35, 10], [70, 180, 40, 20], [100, 187.5, 10, 5],
			[165, 180, 25, 10], [165, 190, 45, 10], [160, 180, 50, 20], [160, 187.5, 10, 5],
			//Right cabin
			[510, 100, 190, 10], [500, 90, 200, 10], [510, 110, 10, 80], [500, 100, 10, 100], [690, 110, 10, 80], [700, 90, 10, 110],
			[510, 190, 45, 10], [500, 200, 55, 10], [500, 190, 60, 20], [550, 197.5, 10, 5],
			[615, 190, 85, 10], [615, 200, 95, 10], [610, 190, 100, 20], [610, 197.5, 10, 5]
		],
		"solid": [
			[80, 80, 120, 10], [80, 70, 120, 10], [80, 90, 10, 100], [70, 70, 10, 120], [200, 70, 10, 120], [190, 90, 10, 100], [70, 180, 40, 20], [160, 180, 50, 20],
			[510, 100, 190, 10], [500, 90, 200, 10], [510, 110, 10, 80], [500, 100, 10, 100], [700, 90, 10, 110], [690, 110, 10, 80], [500, 190, 60, 20], [610, 190, 100, 20]
		],
		"houses": [
			{"inside": [80, 80, 120, 140], "roofs": [[70, 70, 140, 130, 0, false]], "door": [80, 180, 120, 20]},
			{"inside": [510, 100, 190, 130], "roofs": [[500, 90, 210, 120, 0, false]], "door": [510, 190, 190, 20]}
		],
		"plants": [],
		"trees": [[80, 290], [650, 270], [230, 90], [270, 175], [420, 70], [620, 33], [500, 285], [300, 265]],
		"crates": {"ammo": [[90, 90], [374, 184.5]], "health": [[520, 110], [399, 184.5]]},
		"border": true
	},
	//Waves 5 - 7 (the houses get blown up when the boss shows up in wave 7)
	"trailerPark": {
		"name": "Monty Trailer Park",
		"background": "trailerParkBG",
		"wallColor": "#666666",
		"floors": [
			[480, 50, 270, 100, "floor3"],
			[480, 250, 270, 90, "floor2"]
		],
		"walls": [
			//Top trailer
			[480, 50, 270, 10], [490, 60, 250, 10], [480, 55, 10, 90], [490, 60, 10, 80], [740, 55, 10, 90], [730, 60, 10, 80],
			[480, 140, 105, 10], [490, 130, 95, 10], [580, 137.5, 10, 5], [480, 130, 110, 20],
			[645, 140, 105, 10], [645, 130, 95, 10], [640, 137.5, 10, 5], [640, 130, 110, 20],
			//Bottom trailer, with two doors
			[480, 340, 270, 10], [490, 330, 250, 10], [480, 255, 10, 90], [490, 260, 10, 80], [740, 255, 10, 90], [730, 260, 10, 80],
			[480, 250, 45, 10], [490, 260, 35, 10], [520, 257.5, 10, 5], [480, 250, 50, 20],
			[705, 250, 45, 10], [705, 260, 35, 10], [700, 257.5, 10, 5], [700, 250, 50, 20],
			[585, 250, 60, 10], [585, 260, 60, 10], [580, 257.5, 10, 5], [640, 257.5, 10, 5], [580, 250, 70, 20]
		],
		"solid": [
			[480, 50, 270, 10], [490, 60, 250, 10], [480, 55, 10, 90], [490, 60, 10, 80], [740, 55, 10, 90], [730, 60, 10, 80], [480, 130, 110, 20], [640, 130, 110, 20],
			[480, 340, 270, 10], [490, 330, 250, 10], [480, 255, 10, 90], [490, 260, 10, 80], [740, 255, 10, 90], [730, 260, 10, 80], [480, 250, 50, 20], [700, 250, 50, 20], [580, 250, 70, 20]
		],
		"houses": [
			{"inside": [485, 60, 260, 100], "roofs": [[590, 120, 50, 50, 1, true], [480, 50, 270, 100, 1, false]], "door": [480, 140, 270, 10]},
			{"inside": [490, 245, 250, 90], "roofs": [[650, 230, 50, 50, 2, true], [530, 230, 50, 50, 2, true], [480, 250, 270, 100, 2, false]], "door": [480, 250, 270, 10]}
		],
		"plants": [[360, 280], [60, 280], [260, 280], [160, 280]],
		"trees": [[50, 20], [230, 70], [360, 280], [60, 280], [260, 280], [160, 280]],
		"crates": {"ammo": [[90, 90], [500, 270]], "health": [[250, 40], [710, 70]]},
		"border": false,
		//Burnt out trailers left after the wave 7 explosions
		"burnt": [[480, 50, 270, 100], [480, 250, 270, 100]]
	}
};

//Which area a wave is in. 8 is the end screen and 22 the Warp Zone (the old game's numbers)
const areaFor = (wave) => (wave < 5) ? "cabins" : ((wave < 8) ? "trailerPark" : ((wave == 22) ? "warpZone" : "end"));
const locationName = (wave) => (wave == 22) ? "Warp Zone" : ((wave == 8) ? "???" : areas[areaFor(wave)].name);

//The Warp Zone: fly over Earth and press Confirm to pick it
const warpZone = {
	"earth": [329, 124, 142, 142],
	"earthCircle": {"x": 400, "y": 195, "r": 70},
	"yes": box2(325, 235, 50, 50),
	"no": box2(425, 235, 50, 50)
};

const playerStart = {"x": 384.5, "y": 183};
const trailerParkStart = {"x": 30, "y": 30};

//Area rectangles as box2s (the data above is easier to read as arrays)
for (const a of Object.values(areas)) {
	const toBox = (r) => box2(r[0], r[1], r[2], r[3]);
	a.wallBoxes = a.walls.map(toBox);
	a.solidBoxes = a.solid.map(toBox);
	for (const h of a.houses) {
		h.insideBox = toBox(h.inside);
		h.doorBox = toBox(h.door);
		h.playerInside = false;
	}
	a.treeBoxes = a.trees.map(t => box2(t[0], t[1], 50, 50));
}
