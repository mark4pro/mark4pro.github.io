/**Tile map module
 * Enable it in default.cfg: engine_modules = retVal([fPath("engine/modules", "tile_map.js")])
 * Game maps load from the page folder's "maps" folder, or set tile_maps_dir in default.cfg
 *
 * Map layout
 * layers = one Uint16Array per map layer, index = (y * size.x) + x
 * 0 = empty, any other id = tileData[id - 1]
 * ext = one Map per layer, cell index -> extra data for that cell
 * tileData = [{image_id:"grass_1", default_scale:{x:1, y:1}, default_rot:0, pivot:{x:0.5, y:0.5}}]
 * imageData = [{id:"grass_1", src:"./assets/atlas.png", dest_pos:{x:16, y:0}, dest_size:{x:16, y:16}}]
 *
 * Ext data
 * pos_offset- position offset in px. Tiles are centered in their cell
 * rot_offset- rotation offset in degrees
 * scale- replaces the tile's default_scale
 * y_sort- tiles in the same layer with this are sorted by their bottom edge and drawn after the rest
 *
 * layerShadows = one entry per layer, null or {color:"rgba(0,0,0,0.5)", offset:{x:6, y:6}, blur:2}
 * Offset and blur are in world units, so the shadow scales with the zoom. The whole layer casts one shadow,
 * so tiles in it don't shade each other (walls next to each other read as one block)
 *
 * props = anything else the game wants to keep in the map file (spawn points, objects...), saved as JSON
 *
 * Rendering
 * Each map layer is drawn by a tileLayer object on an engine render layer, so quads and other objects
 * on the layers between them draw above or below the map. tileMg.camera moves and zooms the map
 */
const zlib = require("zlib");
const { once } = require("events");

const TILE_DEV_MODE = process.versions["nw-flavor"] === "sdk";

const TILE_MAP_KEY = "EVIL";
const TILE_MAP_VERSION = 1;

const tileImageData = (id="", src="", destPos=vec2_mem_safe(), destSize=vec2_mem_safe()) => {
	return {
		id: id,
		src: src,
		dest_pos: destPos,
		dest_size: destSize
	};
}

const tileData = (imageId="", defaultScale=fill2_mem_safe(1), defaultRot=0, pivot=fill2_mem_safe(0.5)) => {
	return {
		image_id: imageId,
		default_scale: defaultScale,
		default_rot: defaultRot,
		pivot: pivot
	};
}

const tileMap_ = function(mapId="", size=vec2_mem_safe(), gridSize=fill2_mem_safe(32), layerCount=1) {
	this.id = mapId;
	this.size = size;
	this.gridSize = gridSize;
	this.layers = [];
	this.ext = [];

	for (let i=0; i<layerCount; i++) {
		this.layers.push(new Uint16Array(size.x * size.y));
		this.ext.push(new Map());
	}
	this.layerShadows = [];

	this.tileData = [];
	this.imageData = [];
	this.props = {};

	this.posIndex = (pos) => (pos.y * this.size.x) + pos.x;
	this.inBounds = (pos) => pos.x >= 0 && pos.y >= 0 && pos.x < this.size.x && pos.y < this.size.y;
	this.getTile = (pos, layerIndex=0) => this.layers[layerIndex][this.posIndex(pos)];
	this.getExt = (pos, layerIndex=0) => this.ext[layerIndex].get(this.posIndex(pos)) ?? null;
	this.setTile = (pos, tileId, layerIndex=0, ext=null) => {
		const i = this.posIndex(pos);

		this.layers[layerIndex][i] = tileId;

		if (ext) this.ext[layerIndex].set(i, ext);
		else this.ext[layerIndex].delete(i);
	}
}
const tileMap = (mapId="", size=vec2_mem_safe(), gridSize=fill2_mem_safe(32), layerCount=1) => new tileMap_(mapId, size, gridSize, layerCount);

//Map files: "EVIL" + uint32LE header length + JSON header + raw layer bytes, all gzipped
const tileGzipSizeMatches = async (file, expectedSize) => {
	const handle = await fs.promises.open(file, "r");
	try {
		const { size } = await handle.stat();
		if (size < 18) return false;
		const trailer = Buffer.alloc(4);
		await handle.read(trailer, 0, 4, size - 4);
		return trailer.readUInt32LE(0) === expectedSize % 2 ** 32;
	} finally {
		await handle.close();
	}
}

const saveTileMap = async (m, file) => {
	const header = {
		version: TILE_MAP_VERSION,
		id: m.id,
		size: m.size,
		grid_size: m.gridSize,
		layer_count: m.layers.length,
		bytes_per_cell: m.layers[0].BYTES_PER_ELEMENT,
		ext: m.ext.map(layerExt => [...layerExt]),
		tile_data: m.tileData,
		image_data: m.imageData,
		layer_shadows: m.layerShadows ?? [],
		props: m.props ?? {}
	};

	const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
	const prefix = Buffer.alloc(8);
	prefix.write(TILE_MAP_KEY, 0, "ascii");
	prefix.writeUInt32LE(headerBytes.length, 4);

	//Write to a temp file first so a failed save can't corrupt the old save
	const tempFile = file + ".tmp";
	const gzip = zlib.createGzip({ level: 6 });
	const out = fs.createWriteStream(tempFile);
	const finished = new Promise((resolve, reject) => {
		out.on("close", resolve);
		out.on("error", reject);
		gzip.on("error", reject);
	});
	gzip.pipe(out);

	const write = async (bytes) => { if (!gzip.write(bytes)) await once(gzip, "drain"); };
	const SLICE_SIZE = 4 * 1024 * 1024;
	let totalSize = prefix.length + headerBytes.length;

	await write(prefix);
	await write(headerBytes);
	for (const layer of m.layers) {
		const bytes = Buffer.from(layer.buffer, layer.byteOffset, layer.byteLength);
		for (let offset=0; offset<bytes.length; offset+=SLICE_SIZE) await write(bytes.subarray(offset, offset + SLICE_SIZE));
		totalSize += bytes.length;
	}
	gzip.end();
	await finished;

	if (!(await tileGzipSizeMatches(tempFile, totalSize))) {
		throw new Error(`Map save is incomplete, kept the old file: ${file}`);
	}
	await fs.promises.rename(tempFile, file);
}

const loadTileMap = async (file) => {
	const fileStream = fs.createReadStream(file);
	const unzipStream = zlib.createGunzip({ chunkSize: 1024 * 1024 });
	fileStream.on("error", (e) => unzipStream.destroy(e));
	fileStream.pipe(unzipStream);

	let pending = Buffer.alloc(0); //collects the prefix + header, which can span chunks
	let header = null;
	let m = null;
	let targets = null; //byte views of each layer, filled in order
	let targetIndex = 0;
	let targetOffset = 0;

	for await (const chunk of unzipStream) {
		let data = chunk;

		if (header === null) {
			pending = Buffer.concat([pending, data]);
			if (pending.length < 8) continue;
			if (pending.toString("ascii", 0, 4) !== TILE_MAP_KEY) throw new Error(`Not a map file: ${file}`);

			const headerLength = pending.readUInt32LE(4);
			if (pending.length < 8 + headerLength) continue;

			header = JSON.parse(pending.toString("utf8", 8, 8 + headerLength));
			m = tileMap(header.id, header.size, header.grid_size, header.layer_count);
			if (m.layers[0].BYTES_PER_ELEMENT !== header.bytes_per_cell) {
				throw new Error(`Map uses ${header.bytes_per_cell} bytes per cell, engine uses ${m.layers[0].BYTES_PER_ELEMENT}`);
			}

			targets = m.layers.map(layer => new Uint8Array(layer.buffer, layer.byteOffset, layer.byteLength));
			data = pending.subarray(8 + headerLength);
			pending = null;
		}

		//Copy straight into the layers so the whole decompressed file is never in memory at once
		while (data.length > 0 && targetIndex < targets.length) {
			const target = targets[targetIndex];
			const count = Math.min(data.length, target.length - targetOffset);

			target.set(data.subarray(0, count), targetOffset);
			targetOffset += count;
			data = data.subarray(count);

			if (targetOffset === target.length) {
				targetIndex++;
				targetOffset = 0;
			}
		}
	}

	if (header === null || targetIndex < targets.length) throw new Error(`Map file is truncated: ${file}`);

	for (let i=0; i<header.layer_count; i++) m.ext[i] = new Map(header.ext[i]);
	m.tileData = header.tile_data;
	m.imageData = header.image_data.map(({ ready, ...rest }) => rest); //old saves stored ready
	m.layerShadows = header.layer_shadows ?? [];
	m.props = header.props ?? {};
	return m;
}

const tileMapFileName = (name="") => name.replace(/[^a-zA-Z0-9_-]/g, "_") + ".map";

//Draws one map layer. Lives on an engine render layer like any other object
const tileLayer_ = function(layer=1, mapLayer=0) {
	this.base = new base(layer, id("tileLayer", ["engine", "tiles"]), vec2());
	this.mapLayer = mapLayer;
	this.visible = true;

	const ySortArr = [];
	const drawPool = []; //reused draw entries, so a frame doesn't allocate one per tile
	let poolUsed = 0;

	const getDraw = (m, tileId, x, y, ext) => {
		const thisTile = m.tileData[tileId - 1];
		if (thisTile == undefined) return null;
		const img = en.tileMg.getImage(thisTile.image_id);
		if (img == null) return null;

		let d = drawPool[poolUsed];
		if (d == undefined) d = drawPool[poolUsed] = {img: null, cx: 0, cy: 0, rot: 0, scale: null, pivot: null, sortY: 0};
		poolUsed++;

		d.img = img;
		d.cx = (x + 0.5) * m.gridSize.x + (ext?.pos_offset?.x ?? 0);
		d.cy = (y + 0.5) * m.gridSize.y + (ext?.pos_offset?.y ?? 0);
		d.rot = (thisTile.default_rot ?? 0) + (ext?.rot_offset ?? 0);
		d.scale = ext?.scale ?? thisTile.default_scale;
		d.pivot = thisTile.pivot ?? fill2_mem_safe(0.5);
		//Bottom edge, so taller tiles sort by where they touch the ground
		d.sortY = d.cy + img.height * d.scale.y * (1 - d.pivot.y);
		return d;
	}

	const drawTile = (g, d) => {
		const w = d.img.width * d.scale.x;
		const h = d.img.height * d.scale.y;
		const px = w * d.pivot.x;
		const py = h * d.pivot.y;

		if (d.rot === 0) {
			g.drawImage(d.img, d.cx - px, d.cy - py, w, h);
			return;
		}

		g.save();
		g.translate(d.cx, d.cy);
		g.rotate(dtr(d.rot));
		g.drawImage(d.img, -px, -py, w, h);
		g.restore();
	}

	/*
		A layer's shadow is blurred once into a cached canvas and reused, since blurring is slow.
		The cache covers the screen plus SHADOW_MARGIN px on each side, so it's only redone when the camera
		moves further than that, the zoom changes, the cells under it change (checked with a hash)
		or an image loads. It's made at SHADOW_RES, a shadow is soft anyway
	*/
	const SHADOW_RES = 0.5;
	const SHADOW_MARGIN = 160;
	const newCanvas = () => {
		const canvas = new OffscreenCanvas(1, 1);
		return {canvas: canvas, ctx: canvas.getContext("2d")};
	}
	let silhouette = null; //the layer's tiles, the shadow is cast from this
	let shadowCache = null; //{canvas, ctx, bitmap, ...what it was made with} the finished shadow
	const fitCanvas = (c, w, h) => {
		if (c.canvas.width !== w || c.canvas.height !== h) {
			c.canvas.width = w;
			c.canvas.height = h;
		} else {
			c.ctx.setTransform(1, 0, 0, 1, 0, 0);
			c.ctx.clearRect(0, 0, w, h);
		}
	}

	const areaHash = (m, x0, y0, x1, y1) => {
		const layer = m.layers[this.mapLayer];
		const w = m.size.x;
		let h = m.ext[this.mapLayer].size;
		for (let y=y0; y<y1; y++) {
			for (let i=y*w+x0, end=y*w+x1; i<end; i++) h = (Math.imul(h, 31) + layer[i]) | 0;
		}
		return h;
	}

	const drawShadow = (m, sh) => {
		const cam = en.tileMg.camera;
		const bt = en.renderer.baseTransform;
		const cv = ctx.canvas;
		const zx = cam.zoom * bt.x, zy = cam.zoom * bt.y; //device px per world unit
		const camX = cam.pos.x * bt.x, camY = cam.pos.y * bt.y;
		const mx = SHADOW_MARGIN * bt.x, my = SHADOW_MARGIN * bt.y;
		const offX = (sh.offset?.x ?? 0) * zx, offY = (sh.offset?.y ?? 0) * zy;
		const blur = (sh.blur ?? 0) * zx;
		let c = shadowCache;

		//Still good?
		let ok = c != null && c.zoom === cam.zoom && c.btx === bt.x && c.bty === bt.y && c.cw === cv.width && c.ch === cv.height &&
			c.version === en.tileMg.version && c.sh === sh && c.offX === offX && c.offY === offY && c.blur === blur && c.color === sh.color &&
			Math.abs(camX - c.camX) <= mx && Math.abs(camY - c.camY) <= my;
		if (ok) ok = areaHash(m, c.x0, c.y0, c.x1, c.y1) === c.hash;

		if (!ok) {
			if (silhouette == null) {
				silhouette = newCanvas();
				shadowCache = newCanvas();
			}
			c = shadowCache;
			const k = SHADOW_RES;
			const w = Math.ceil((cv.width + mx * 2) * k), h = Math.ceil((cv.height + my * 2) * k);

			//Cells that can cast a shadow into the cached area, so it reaches back past the offset and blur
			const {gridSize, size} = m;
			const pad = en.tileMg.cullPadding;
			const spill = Math.abs(offX) + Math.abs(offY) + blur * 2;
			const x0 = Math.max(0, Math.floor((-mx - spill - camX) / zx / gridSize.x) - pad);
			const y0 = Math.max(0, Math.floor((-my - spill - camY) / zy / gridSize.y) - pad);
			const x1 = Math.min(size.x, Math.ceil((cv.width + mx + spill - camX) / zx / gridSize.x) + pad);
			const y1 = Math.min(size.y, Math.ceil((cv.height + my + spill - camY) / zy / gridSize.y) + pad);

			fitCanvas(silhouette, w, h);
			const g = silhouette.ctx;
			g.imageSmoothingEnabled = ctx.imageSmoothingEnabled;
			g.setTransform(zx * k, 0, 0, zy * k, (camX + mx) * k, (camY + my) * k);
			if ((x1 - x0) * (y1 - y0) > en.tileMg.chunkCells) drawChunks(g, m, x0, y0, x1, y1, zx);
			else drawCells(g, m, x0, y0, x1, y1);

			//Only the shadow is wanted, so the image goes off the canvas and the shadow gets offset back on.
			//Canvas shadows ignore the transform, so offset and blur are in canvas px
			fitCanvas(c, w, h);
			const far = w + 100;
			c.ctx.shadowColor = sh.color ?? "rgba(0,0,0,0.5)";
			c.ctx.shadowOffsetX = offX * k + far;
			c.ctx.shadowOffsetY = offY * k;
			c.ctx.shadowBlur = blur * k;
			c.ctx.drawImage(silhouette.canvas, -far, 0);
			c.ctx.shadowColor = "rgba(0, 0, 0, 0)";
			//Drawing a canvas onto the screen every frame was slow, a bitmap of it isn't
			c.bitmap?.close();
			c.bitmap = c.canvas.transferToImageBitmap();

			Object.assign(c, {zoom: cam.zoom, btx: bt.x, bty: bt.y, cw: cv.width, ch: cv.height, version: en.tileMg.version,
				sh: sh, offX: offX, offY: offY, blur: blur, color: sh.color, camX: camX, camY: camY,
				x0: x0, y0: y0, x1: x1, y1: y1, hash: areaHash(m, x0, y0, x1, y1)});
		}

		ctx.save();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		//Just the part on screen
		const k = SHADOW_RES;
		ctx.drawImage(c.bitmap, (mx - (camX - c.camX)) * k, (my - (camY - c.camY)) * k, cv.width * k, cv.height * k, 0, 0, cv.width, cv.height);
		ctx.restore();
	}

	const sortByY = (a, b) => a.sortY - b.sortY;

	//Draws the cells x0-x1, y0-y1 (end exclusive) to g, which is set to world space
	const drawCells = (g, m, x0, y0, x1, y1) => {
		const layer = m.layers[this.mapLayer];
		const layerExt = m.ext[this.mapLayer];
		const w = m.size.x;
		ySortArr.length = 0;
		poolUsed = 0;

		for (let y=y0; y<y1; y++) {
			for (let x=x0; x<x1; x++) {
				const i = (y * w) + x;
				const tileId = layer[i];
				if (tileId === 0) continue;

				const ext = (layerExt.size > 0) ? layerExt.get(i) : undefined;
				const d = getDraw(m, tileId, x, y, ext);
				if (d === null) continue;

				if (ext?.y_sort) {
					ySortArr.push(d);
					continue;
				}

				drawTile(g, d);
				poolUsed--; //drawn already, the entry can be reused
			}
		}

		ySortArr.sort(sortByY);

		for (let i=0; i<ySortArr.length; i++) {
			//Add a branch for entity rendering
			drawTile(g, ySortArr[i]);
		}
	}

	/*
		Zoomed out, a layer has too many tiles to draw one by one, so it's drawn from chunks of CHUNK x CHUNK cells
		baked to canvases. A chunk rebakes when its cells change (checked with a hash), when an image loads
		(tileMg.version) or when the zoom crosses a power of two. Chunks not drawn for a while are dropped
	*/
	const CHUNK = 16;
	const chunks = new Map(); //chunk index -> {canvas, ctx, hash, scale, version, used}
	let frame = 0;

	const chunkHash = (m, cx, cy) => areaHash(m, cx * CHUNK, cy * CHUNK, Math.min((cx + 1) * CHUNK, m.size.x), Math.min((cy + 1) * CHUNK, m.size.y));

	const drawChunks = (g, m, startX, startY, endX, endY, devScale) => {
		const {gridSize} = m;
		const tm = en.tileMg;
		const padX = gridSize.x * tm.cullPadding, padY = gridSize.y * tm.cullPadding; //room for tiles bigger than their cell
		const chunkW = CHUNK * gridSize.x, chunkH = CHUNK * gridSize.y;
		const fullW = chunkW + padX * 2, fullH = chunkH + padY * 2;
		//Baked a bit sharper than the screen, to the next power of two so small zoom steps don't rebake
		const scale = Math.min(2 ** Math.ceil(Math.log2(devScale)), tm.maxChunkPx / Math.max(fullW, fullH));
		const chunksX = Math.ceil(m.size.x / CHUNK);
		frame++;

		for (let cy=Math.floor(startY / CHUNK), cyEnd=Math.ceil(endY / CHUNK); cy<cyEnd; cy++) {
			for (let cx=Math.floor(startX / CHUNK), cxEnd=Math.ceil(endX / CHUNK); cx<cxEnd; cx++) {
				const key = cy * chunksX + cx;
				const hash = chunkHash(m, cx, cy);
				let c = chunks.get(key);
				if (c === undefined) {
					const canvas = document.createElement("canvas");
					c = {canvas: canvas, ctx: canvas.getContext("2d"), hash: 0, scale: 0, version: -1, used: 0};
					chunks.set(key, c);
				}
				if (c.hash !== hash || c.scale !== scale || c.version !== tm.version) {
					const pw = Math.ceil(fullW * scale), ph = Math.ceil(fullH * scale);
					if (c.canvas.width !== pw || c.canvas.height !== ph) {
						c.canvas.width = pw;
						c.canvas.height = ph;
					} else {
						c.ctx.setTransform(1, 0, 0, 1, 0, 0);
						c.ctx.clearRect(0, 0, pw, ph);
					}
					c.ctx.imageSmoothingEnabled = ctx.imageSmoothingEnabled;
					c.ctx.setTransform(scale, 0, 0, scale, (padX - cx * chunkW) * scale, (padY - cy * chunkH) * scale);
					drawCells(c.ctx, m, cx * CHUNK, cy * CHUNK, Math.min((cx + 1) * CHUNK, m.size.x), Math.min((cy + 1) * CHUNK, m.size.y));
					c.hash = hash;
					c.scale = scale;
					c.version = tm.version;
				}
				c.used = frame;
				g.drawImage(c.canvas, cx * chunkW - padX, cy * chunkH - padY, fullW, fullH);
			}
		}

		if (chunks.size > tm.maxChunks) {
			for (const [key, c] of chunks) if (frame - c.used > 60) chunks.delete(key);
		}
	}

	this.create = () => {
		addObj(this);
		this.base.loaded = true;
	}

	this.draw = () => {
		const m = en.tileMg.current;
		if (!this.visible || m == null || this.mapLayer >= m.layers.length) return;

		en.renderer.setDefaults(this.base);

		const {size, gridSize} = m;
		const cam = en.tileMg.camera;
		const res = en.screenMg.resolution;
		const pad = en.tileMg.cullPadding;

		//Visible cells in world space
		const startX = Math.max(0, Math.floor(-cam.pos.x / cam.zoom / gridSize.x) - pad);
		const startY = Math.max(0, Math.floor(-cam.pos.y / cam.zoom / gridSize.y) - pad);
		const endX = Math.min(size.x, Math.ceil((res.x - cam.pos.x) / cam.zoom / gridSize.x) + pad);
		const endY = Math.min(size.y, Math.ceil((res.y - cam.pos.y) / cam.zoom / gridSize.y) + pad);

		const bt = en.renderer.baseTransform;
		const devScale = cam.zoom * bt.x;
		const useChunks = (endX - startX) * (endY - startY) > en.tileMg.chunkCells;

		const sh = en.renderer.getShadowEnable() ? (m.layerShadows?.[this.mapLayer] ?? null) : null;
		if (sh != null) drawShadow(m, sh);
		ctx.setTransform(bt.x * cam.zoom, 0, 0, bt.y * cam.zoom, cam.pos.x * bt.x, cam.pos.y * bt.y);
		if (useChunks) drawChunks(ctx, m, startX, startY, endX, endY, devScale);
		else drawCells(ctx, m, startX, startY, endX, endY);

		ctx.setTransform(bt.x, 0, 0, bt.y, 0, 0);
	}
}
const tileLayer = (layer=1, mapLayer=0) => new tileLayer_(layer, mapLayer);

const tileMg_ = function() {
	//tile_maps_dir in default.cfg, from the page folder
	this.gameMapsDir = path.join(appDir, en.config.tile_maps_dir ?? "maps");
	this.customMapsDir = path.join(nw.App.dataPath, "custom_maps");

	this.current = null;
	this.layerObjs = [];
	this.cullPadding = 1; //extra cells drawn past the screen edge, for tiles bigger than their cell
	this.chunkCells = 1024; //a layer showing more cells than this draws from baked chunks
	this.maxChunkPx = 1024; //largest baked chunk canvas side
	this.maxChunks = 64; //baked chunks kept per layer before unused ones get dropped
	this.version = 0; //goes up when an image loads or the map changes, so baked chunks redraw

	//screen = world * zoom + pos
	this.camera = {
		pos: vec2(),
		zoom: 1,
		minZoom: 0.25,
		maxZoom: 8
	};

	//Zooms while keeping the world point under the screen point (sx, sy) in place
	this.zoomAt = (newZoom=1, sx=en.screenMg.halfRes.x, sy=en.screenMg.halfRes.y) => {
		const cam = this.camera;
		newZoom = clamp(newZoom, cam.minZoom, cam.maxZoom);
		const wx = (sx - cam.pos.x) / cam.zoom;
		const wy = (sy - cam.pos.y) / cam.zoom;
		cam.zoom = newZoom;
		cam.pos.set(sx - wx * newZoom, sy - wy * newZoom);
	}

	this.screenToWorld = (p, out=vec2()) => {
		out.set((p.x - this.camera.pos.x) / this.camera.zoom, (p.y - this.camera.pos.y) / this.camera.zoom);
		return out;
	}
	this.worldToScreen = (p, out=vec2()) => {
		out.set(p.x * this.camera.zoom + this.camera.pos.x, p.y * this.camera.zoom + this.camera.pos.y);
		return out;
	}
	//Cell under a screen point, or null outside the map
	this.cellAt = (p) => {
		const m = this.current;
		if (m == null) return null;
		const w = this.screenToWorld(p);
		const cell = vec2(Math.floor(w.x / m.gridSize.x), Math.floor(w.y / m.gridSize.y));
		return m.inBounds(cell) ? cell : null;
	}

	//Tile images, cropped out of their source image into their own canvas
	const images = new Map();
	this.getImage = (imageId="") => images.get(imageId) ?? null;

	const loadImages = (data) => {
		for (let i=0; i<data.length; i++) {
			const current = data[i];
			const newImage = new Image();

			newImage.onload = () => {
				const imgCanvas = document.createElement("canvas");
				const w = current.dest_size?.x || newImage.width;
				const h = current.dest_size?.y || newImage.height;
				imgCanvas.width = w;
				imgCanvas.height = h;
				imgCanvas.getContext("2d").drawImage(newImage, current.dest_pos?.x ?? 0, current.dest_pos?.y ?? 0, w, h, 0, 0, w, h);
				images.set(current.id, imgCanvas);
				this.version++;
			}
			newImage.onerror = () => {
				c.err("Error loading the tile image: "+current.id+" ("+current.src+")");
				if (current.src != fPath("engine/assets/imgs", "error.png").getUrl()) {
					newImage.src = fPath("engine/assets/imgs", "error.png").getUrl();
				}
			}

			newImage.src = current.src;
		}
	}

	/*
		Makes m the current map and creates one tileLayer per map layer,
		map layer 0 on engine layer firstLayer, map layer 1 on firstLayer + 1, etc
	*/
	this.setMap = (m, firstLayer=1) => {
		this.clear();
		this.current = m;
		loadImages(m.imageData);

		const maxLayer = en.renderer.getLayerAmount();
		for (let i=0; i<m.layers.length; i++) {
			const thisLayer = Math.min(firstLayer + i, maxLayer);
			if (firstLayer + i > maxLayer) c.warn("Map layer "+i+" doesn't fit, drawing it on render layer "+maxLayer);

			const obj = tileLayer(thisLayer, i);
			obj.create();
			this.layerObjs.push(obj);
		}
		c.info("Map "+m.id+" set");
	}

	this.clear = () => {
		for (let i=0; i<this.layerObjs.length; i++) this.layerObjs[i].base.destroy();
		this.layerObjs.length = 0;
		images.clear();
		this.version++;
		this.current = null;
	}

	//Game maps ship with the game and can only be saved in dev mode (the SDK build)
	this.saveGameMap = async (m) => {
		if (!TILE_DEV_MODE) throw new Error("Game maps can only be saved in dev mode");
		await fs.promises.mkdir(this.gameMapsDir, { recursive: true });
		await saveTileMap(m, path.join(this.gameMapsDir, tileMapFileName(m.id)));
	}
	this.loadGameMap = (name="") => loadTileMap(path.join(this.gameMapsDir, tileMapFileName(name)));

	//Custom maps are per user and always writable
	this.saveCustomMap = async (m) => {
		await fs.promises.mkdir(this.customMapsDir, { recursive: true });
		await saveTileMap(m, path.join(this.customMapsDir, tileMapFileName(m.id)));
	}
	this.loadCustomMap = (name="") => loadTileMap(path.join(this.customMapsDir, tileMapFileName(name)));

	this.listCustomMaps = async () => {
		await fs.promises.mkdir(this.customMapsDir, { recursive: true });
		const files = await fs.promises.readdir(this.customMapsDir);
		return files.filter(f => f.endsWith(".map")).map(f => path.basename(f, ".map"));
	}
}

en.tileMg = new tileMg_();
c.info("Tile map module ready" + (TILE_DEV_MODE ? " (dev mode)" : ""));
