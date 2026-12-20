/*
	Drawing helpers. Positions and sizes are in game units (the old 800x500 screen) and top-left based like the old game.
	Everything is made once and shown or hidden, so the draw order is the order things are made in (per layer):
		1 - floors and backgrounds    2 - pickups, bullets and enemies    3 - the player
		4 - walls, roofs, trees, explosions    5 - HUD    6 - pause and upgrade menus
		7 - menu sprites, money box, title / end / death screens    8 - settings menus and debug text
*/
const gfxId = (name) => id(name, ["htd"]);

//Moves a quad so its top-left corner is at x, y
const place = (q, x, y) => q.base.pos.set(x * S + q.size.x * 0.5, y * S + q.size.y * 0.5);
const resize = (q, w, h) => q.size.set(w * S, h * S);
const show = (o, on=true) => o.hidden = !on;

//A filled rectangle, or an image when color is an image resource
const rect = (layer, color, x, y, w, h, name="rect") => {
	const q = quad(layer, gfxId(name), color, vec2(), vec2(w * S, h * S));
	place(q, x, y);
	q.create();
	return q;
}

/*
	A sprite sheet. sheet = {"w", "h"} frame size, "cols" frames per row, "frames" in all and "fps".
	The old animations ran their sheets at 100 / (speed / 10) ticks a frame, so speed 30 = 3 fps, 60 = 6 fps, 120 = 11 fps
*/
const setFrame = (q, f) => {
	q.frame = f;
	q.texOffset.set((f % q.sheet.cols) * q.sheet.w, Math.floor(f / q.sheet.cols) * q.sheet.h);
	q.texSize.set(q.sheet.w, q.sheet.h);
	q.loadedImage = null; //rebuild the texture from the new frame
}
const sprite = (layer, res, x, y, w, h, sheet=null, name="sprite") => {
	const q = rect(layer, res, x, y, w, h, name);
	q.sheet = sheet;
	q.frameTime = 0;
	if (sheet != null) setFrame(q, 0);
	return q;
}
//Steps a sprite's animation by dt seconds. With Animated Sprites off they stay on their first frame
const animate = (q, dt) => {
	if (q.sheet == null) return;
	if (!options.animatedSprites) {
		if (q.frame != 0) setFrame(q, 0);
		return;
	}
	q.frameTime += dt;
	const step = 1 / q.sheet.fps;
	if (q.frameTime < step) return;
	q.frameTime %= step;
	setFrame(q, (q.frame + 1) % q.sheet.frames);
}

//A line (the enemies' lasers): a thin quad stretched between two points
const beam = (layer, color, name="beam") => rect(layer, color, 0, 0, 0, 0, name);
const setBeam = (q, x1, y1, x2, y2, width) => {
	const dx = x2 - x1;
	const dy = y2 - y1;
	q.base.pos.set((x1 + x2) * 0.5 * S, (y1 + y2) * 0.5 * S);
	q.size.set(Math.max(Math.sqrt(dx * dx + dy * dy), 0.01) * S, width * S);
	q.base.rot = Math.atan2(dy, dx);
}

//Text. y is the baseline like the old canvas text
const label = (layer, txt, x, y, size, color="white", align="left", name="label") => {
	const t = worldText(layer, gfxId(name), txt, "Arial", size * S, color, vec2(x * S, y * S), align, "alphabetic");
	t.create();
	return t;
}

//Shadows, used when their option is on (setShadow keeps the old drop shadows: 1px for text, 3px for things)
const shadows = {
	"text": shadow("black", vec2(S, S), 2 * S),
	"thing": shadow("black", vec2(3 * S, 3 * S), 3 * S)
};
const setShadow = (o, on, s=shadows.thing) => o.base.shadow = on ? s : null;

/*
	A blurred, single colored copy of a sprite's first frame, for shadows that move separately from the thing casting them.
	Live canvas shadows on something that spins every frame are very slow, so this is drawn once and used as a texture.
	Returns an image resource (like resourceLoader's) of a canvas, or null until the sprite's image has loaded
*/
const silhouette = (res, sheet, w, h, color, blur) => {
	if (!res.loaded || res.data.img == null) return null;
	const pad = Math.ceil(blur * 3);
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(w * S) + pad * 2;
	canvas.height = Math.ceil(h * S) + pad * 2;
	const c = canvas.getContext("2d");
	c.filter = "blur(" + blur + "px)";
	c.drawImage(res.data.img, 0, 0, sheet.w, sheet.h, pad, pad, w * S, h * S);
	c.filter = "none";
	c.globalCompositeOperation = "source-in";
	c.fillStyle = color;
	c.fillRect(0, 0, canvas.width, canvas.height);
	return {"type": "Image", "id": gfxId("silhouette"), "data": {"img": canvas, "size": vec2(canvas.width, canvas.height)}, "loaded": true, "error": false};
}

//Rectangles: {x, y, w, h}. Touching counts as hitting, like the old crashWith
const box2 = (x, y, w, h) => ({"x": x, "y": y, "w": w, "h": h});
const hits = (a, b) => !(a.y + a.h < b.y || a.y > b.y + b.h || a.x + a.w < b.x || a.x > b.x + b.w);
const midX = (r) => r.x + r.w * 0.5;
const midY = (r) => r.y + r.h * 0.5;
//Circle (center x, y, radius r) against a rectangle
const circleHits = (cx, cy, r, b) => {
	const dx = Math.abs(cx - midX(b));
	const dy = Math.abs(cy - midY(b));
	if (dx > b.w * 0.5 + r || dy > b.h * 0.5 + r) return false;
	if (dx <= b.w * 0.5 || dy <= b.h * 0.5) return true;
	const ex = dx - b.w * 0.5;
	const ey = dy - b.h * 0.5;
	return ex * ex + ey * ey <= r * r;
}

//Fades a value toward a target by step
const approach = (v, target, step) => (v < target) ? Math.min(target, v + step) : Math.max(target, v - step);
//Random whole number from min to max
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
