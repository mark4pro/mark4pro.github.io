/**Dungeon map
 * Built from data/map_dungeon.json into a tile map with 3 layers: floor, walls and objects
 * Map objects keep their game data (link ids, collision shapes...) in rpgWorld.objects, the map only draws them
 */
const RPG_IMG_DIR = "assets/imgs/rpg";

const RPG_LAYER_FLOOR = 0;
const RPG_LAYER_WALLS = 1;
const RPG_LAYER_OBJECTS = 2;
const RPG_FIRST_RENDER_LAYER = 1; //map layers go on render layers 1-3

//Same shadow every tile had in the original demo
const RPG_TILE_SHADOW = {color: "black", offset: {x: 2, y: 2}, blur: 5};

/*
	img_size- size of the image file, size- size it's drawn at
	solid- "box" blocks with its drawn rect, "tri" with the upper right half of it (turned with the tile)
	name- shown in pop-ups
*/
const rpgTileTypes = {
	floor:           {file: "Dungeon_Floor.png",                  img_size: [64, 64],   size: [64, 64]},
	wall:            {file: "Dungeon_Wall.png",                   img_size: [64, 64],   size: [64, 64], solid: "box"},
	wall_corner:     {file: "Dungeon_Wall_Corner.png",            img_size: [64, 64],   size: [64, 64], solid: "tri"},
	stairs_entrance: {file: "Dungeon_Stairs_Entrance.png",        img_size: [64, 64],   size: [64, 64]},
	stairs_exit:     {file: "Dungeon_Stairs_Exit.png",            img_size: [128, 64],  size: [128, 64]},
	yellow_door:     {file: "Dungeon_Yellow_Door.png",            img_size: [21, 128],  size: [32, 128], solid: "box", name: "Yellow Door"},
	portal:          {file: "Dungeon_Purple_Portal_Entrance.png", img_size: [128, 128], size: [128, 128], name: "Portal"},
	portal_exit:     {file: "Dungeon_Purple_Portal_Exit.png",     img_size: [64, 64],   size: [64, 64], name: "Portal Exit"},
	yellow_key:      {file: "Dungeon_Yellow_Key.png",             img_size: [12, 21],   size: [64 / 3, 64 / 3], name: "Yellow Key"},
	chest:           {file: "Dungeon_Chest.png",                  img_size: [32, 32],   size: [32, 32], solid: "box", name: "Chest"}
};
const rpgTypeNames = Object.keys(rpgTileTypes);
const rpgTileId = (type="") => rpgTypeNames.indexOf(type) + 1; //0 is an empty cell

const rpgWorld = {
	data: resourceLoader(fPath("scripts/rpg/data", "map_dungeon.json"), id("rpg_map_dungeon"), 3).data,
	map: null,
	objects: [], //{index, type, name, cell, link, pos, size, rot, shape, removed}
	wallShapes: new Map() //cell index -> aabb
};

const rpgSolidShape = (kind="box", pos=vec2(), size=vec2(), rot=0) => {
	const hx = size.x * 0.5;
	const hy = size.y * 0.5;
	if (kind == "box") return aabbShape(pos.x - hx, pos.y - hy, pos.x + hx, pos.y + hy);

	const s = Math.sin(dtr(rot));
	const co = Math.cos(dtr(rot));
	const corners = [[-hx, -hy], [hx, -hy], [hx, hy]];
	return polyShape(corners.map(([x, y]) => ({x: pos.x + x * co - y * s, y: pos.y + x * s + y * co})));
}

//removed = indexes of map objects that are gone in this save (picked up keys, opened doors...)
const rpgBuildMap = (removed=[]) => {
	const d = rpgWorld.data;
	const grid = d.grid_size;
	const size = vec2(d.walls[0].length, d.walls.length);
	const m = tileMap(d.id, size, fill2(grid), 3);

	for (let i=0; i<rpgTypeNames.length; i++) {
		const t = rpgTileTypes[rpgTypeNames[i]];
		m.imageData.push(tileImageData(rpgTypeNames[i], fPath(RPG_IMG_DIR, t.file).getUrl(), vec2_mem_safe(), vec2_mem_safe(t.img_size[0], t.img_size[1])));
		m.tileData.push(tileData(rpgTypeNames[i], vec2_mem_safe(t.size[0] / t.img_size[0], t.size[1] / t.img_size[1])));
	}
	m.layerShadows = [null, RPG_TILE_SHADOW, RPG_TILE_SHADOW];

	//Floor and walls
	rpgWorld.wallShapes.clear();
	const cell = vec2();
	for (let y=0; y<size.y; y++) {
		for (let x=0; x<size.x; x++) {
			cell.set(x, y);
			if (d.walls[y][x] == "#") {
				m.setTile(cell, rpgTileId("wall"), RPG_LAYER_WALLS);
				rpgWorld.wallShapes.set(m.posIndex(cell), aabbShape(x * grid, y * grid, (x + 1) * grid, (y + 1) * grid));
			} else {
				m.setTile(cell, rpgTileId("floor"), RPG_LAYER_FLOOR);
			}
		}
	}

	//Objects
	rpgWorld.objects = d.objects.map((o, i) => {
		const t = rpgTileTypes[o.type];
		const offset = vec2_mem_safe(o.offset?.[0] ?? 0, o.offset?.[1] ?? 0);
		const obj = {
			index: i,
			type: o.type,
			name: t.name ?? o.type,
			cell: vec2(o.cell[0], o.cell[1]),
			link: o.link ?? 0,
			pos: vec2((o.cell[0] + 0.5) * grid + offset.x, (o.cell[1] + 0.5) * grid + offset.y),
			size: vec2(t.size[0], t.size[1]),
			rot: o.rot ?? 0,
			shape: null,
			removed: removed.includes(i)
		};
		if (t.solid) obj.shape = rpgSolidShape(t.solid, obj.pos, obj.size, obj.rot);

		if (!obj.removed) {
			const moved = offset.x != 0 || offset.y != 0 || obj.rot != 0;
			m.setTile(obj.cell, rpgTileId(o.type), RPG_LAYER_OBJECTS, moved ? {pos_offset: offset, rot_offset: obj.rot} : null);
		}
		return obj;
	});

	rpgWorld.map = m;
	return m;
}

const rpgRemoveObject = (obj) => {
	obj.removed = true;
	rpgWorld.map.setTile(obj.cell, 0, RPG_LAYER_OBJECTS);
}

const rpgRemovedObjects = () => rpgWorld.objects.filter(o => o.removed).map(o => o.index);

const rpgFindObject = (type="", link=null) => rpgWorld.objects.find(o => !o.removed && o.type == type && (link == null || o.link == link)) ?? null;

//Solid shapes that can touch a circle at pos (walls from the cells around it, plus solid objects)
const rpgSolidsNear = (pos=vec2(), out=[]) => {
	const m = rpgWorld.map;
	const cx = Math.floor(pos.x / m.gridSize.x);
	const cy = Math.floor(pos.y / m.gridSize.y);
	const cell = vec2();
	out.length = 0;

	for (let y=cy-1; y<=cy+1; y++) {
		for (let x=cx-1; x<=cx+1; x++) {
			cell.set(x, y);
			if (!m.inBounds(cell)) continue;
			const shape = rpgWorld.wallShapes.get(m.posIndex(cell));
			if (shape != undefined) out.push(shape);
		}
	}
	for (const o of rpgWorld.objects) if (!o.removed && o.shape != null) out.push(o.shape);
	return out;
}

const rpgStartMap = (removed=[]) => en.tileMg.setMap(rpgBuildMap(removed), RPG_FIRST_RENDER_LAYER);
const rpgClearMap = () => {
	en.tileMg.clear();
	rpgWorld.map = null;
}
