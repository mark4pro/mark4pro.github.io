//Required libs
const fs = require("fs");
const path = require("path");
const gui = require("nw.gui");
//Folder of the page (index.html) on disk. File paths resolve from here, the same as the urls the page loads.
//NW runs with the app root as cwd and serves pages from chrome-extension://<id>/<path in the app>
const appDir = path.join(process.cwd(), path.dirname(decodeURIComponent(new URL(document.baseURI).pathname)));

//Globals
const win = gui.Window.get();
const PI2 = Math.PI * 2;
const PIr = (Math.PI / 180) * 180;
let sinLUT = null;
let cosLUT = null;
let lutSize = 0;
let lutMask = 0;

//Utilities
const arraysMatch = (arr1, arr2, strict=false) => {
	if (strict) {
		if (arr1.length !== arr2.length) {
			return false;
		}
		for (let i = 0; i < arr1.length; i++) {
			if (arr1[i] !== arr2[i]) {
				return false;
			}
		}
		return true;
	}
	
	return arr2.every(item => arr1.includes(item));
}
const rtd = r => r * (180 / Math.PI);
const dtr = d => d * (Math.PI / 180);
const average = (nums=[0, 0]) => nums.reduce((a, b) => a + b, 0) / nums.length;
const isEven = (num=0) => (num % 2 == 0) ? true : false;
const clamp = (v=0, min=0, max=1) => Math.min(Math.max(v, min), max);
const Range = (min=0, max=1, precision=1, is_float=true) => {
	let result = 0;
	let factor = Math.pow(10, precision);
	if (is_float) {
		result = Math.random()*(max-min)+min;
	} else {
		result = Math.round(Math.random()*(max-min)+min);
	}
	return Math.round(result*factor)/factor;
}
const rangeInt = (min=0, max=1) => Range(min, max, 0, false);
const rangeFloat = (min=0, max=1, precision=1) => Range(min, max, precision);
const retVal = a => a;
const reload = () => window.location.reload();

//Colors. Any CSS color is parsed by letting a canvas normalise it, then cached
const colorCtx = document.createElement("canvas").getContext("2d");
const colorCache = new Map();
const parseColor = (color="black") => {
	let c = colorCache.get(color);
	if (c) return c;
	colorCtx.fillStyle = "#000000";
	colorCtx.fillStyle = color;
	const norm = colorCtx.fillStyle; //"#rrggbb" or "rgba(r, g, b, a)"
	if (norm[0] == "#") {
		c = [parseInt(norm.slice(1, 3), 16), parseInt(norm.slice(3, 5), 16), parseInt(norm.slice(5, 7), 16), 1];
	} else {
		const v = norm.slice(norm.indexOf("(") + 1, -1).split(",").map(Number);
		c = [v[0], v[1], v[2], (v.length > 3) ? v[3] : 1];
	}
	colorCache.set(color, c);
	return c;
}
const rgba = (r=0, g=0, b=0, a=1) => "rgba(" + Math.round(r) + ", " + Math.round(g) + ", " + Math.round(b) + ", " + a + ")";
//Same color with a different alpha (multiplied with the color's own alpha)
const withAlpha = (color="black", a=1) => {
	const c = parseColor(color);
	return rgba(c[0], c[1], c[2], c[3] * a);
}
//t = 0 gives c1, t = 1 gives c2
const colorBlend = (c1="black", c2="white", t=0) => {
	const a = parseColor(c1);
	const b = parseColor(c2);
	t = clamp(t, 0, 1);
	return rgba(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t);
}

const offTextureCanvas = document.createElement("canvas");
const octx = offTextureCanvas.getContext("2d");

const offScreenMg = function() {
	this.canvas = document.createElement("canvas");
	this.canvas.width = 256;
	this.canvas.height = 256;
	this.ctx = this.canvas.getContext("2d");
	this.entries = {};
	
	const shelves = [{
        y: 0,
        height: 0,
        x: 0
    }];
	
	this.resizeCanvas = (v) => {
        const old = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
        this.canvas.width = v.x;
        this.canvas.height = v.y;
        this.ctx.putImageData(old, 0, 0);
    };
	
	//Shelf packing: items go left to right on the first shelf they fit, new shelves stack downward.
	//The last shelf can still grow taller since nothing is below it. The canvas grows when needed
	this.add = (id="", size=vec2()) => {
		if (this.entries[id]) return this.entries[id];

		const last = shelves[shelves.length - 1];
		let shelf = null;

		for (let s of shelves) {
			const fitsW = s.x + size.x <= this.canvas.width;
			const fitsH = size.y <= s.height || s === last;
			if (fitsW && fitsH) {
				shelf = s;
				break;
			}
		}

		if (shelf == null) {
			shelf = {
				y: last.y + last.height,
				height: 0,
				x: 0
			};
			shelves.push(shelf);
		}

		const neededW = Math.max(this.canvas.width, shelf.x + size.x);
		const neededH = Math.max(this.canvas.height, shelf.y + Math.max(shelf.height, size.y));
		if (neededW != this.canvas.width || neededH != this.canvas.height) this.resizeCanvas(vec2(neededW, neededH));

		const pos = vec2(shelf.x, shelf.y);
		shelf.x += size.x;
		shelf.height = Math.max(shelf.height, size.y);

		this.entries[id] = {
			pos: pos,
			size: size.dup()
		};

		return this.entries[id];
	}

	this.clear = (id="") => {
		const thisEntry = this.entries[id];
		this.ctx.clearRect(thisEntry.pos.x, thisEntry.pos.y, thisEntry.size.x, thisEntry.size.y);
	}
	
	this.makePat = (id="", pos=vec2(), size=vec2(), type="no-repeat") => {
		const thisEntry = this.entries[id];
		
		const off = new OffscreenCanvas(thisEntry.size.x, thisEntry.size.y);
		const offCtx = off.getContext("2d");

		offCtx.drawImage(this.canvas, thisEntry.pos.x + pos.x, thisEntry.pos.y + pos.y, size.x, size.y, 0, 0, thisEntry.size.x, thisEntry.size.y);

		return ctx.createPattern(off, type);
	}
}

//IDs
const id_ = function(name="", tags=[]) {
	this.name = name;
	this.tags = tags;
	this.addTag = i => this.tags.push(i);
	this.hasTag = i => this.tags.includes(i);
	//Removes every copy of a tag, or of each tag in an array
	this.deleteTag = (i="") => {
		const remove = Array.isArray(i) ? i : [i];
		for (let z=this.tags.length-1; z>=0; z--) {
			if (remove.includes(this.tags[z])) this.tags.splice(z, 1);
		}
	}
	/*
		t = type
		0- name, tags
		1- name
		2- tags
	*/
	this.isSame = (thisId=id(), t=0, strict=false) => {
		switch (t) {
			case 0:
				return this.name == thisId.name && arraysMatch(this.tags, thisId.tags, strict);
			break;
			case 1:
				return this.name == thisId.name;
			break;
			case 2:
				return arraysMatch(this.tags, thisId.tags, strict);
			break;
		}
	}
}
const id = (name="", tags=[]) => new id_(name, tags);

const globalAtlasCache = new Map();

//Image loader
const imgData = (filePath, res, atlas=null) => {
    const fullPath = filePath.getPath();
	
	if (!fs.existsSync(fullPath)) {
		c.err("Error loading the image: "+res.id.name);
		
		res.error = true;
		res = resourceLoader(fPath("engine/assets/imgs", "error.png"), id(), 0, res);
		return;
	}
	
	let dupChk = document.getElementById(res.id.name);
	if (dupChk) dupChk.remove();
	
    const img = new Image();
	
	img.src = filePath.getUrl();
	img.id = res.id.name;
	
	//Default
	res.data = {
		size: vec2(),
		img: null
	}
	
    img.onload = () => {
		res.data = {
			size: vec2(img.width, img.height),
			img: img
		}
		res.loaded = true;
		
		if (!res.error) {
			if (atlas) atlas.genAtlas(res);
			c.info(res.id.name+" loaded!");
		} else {
			c.warn("Fallback image used!");
		}
    }
	
	img.onerror = () => {
		c.err("Error loading the image: "+res.id.name);
		
		res.error = true;
		res = resourceLoader(fPath("engine/assets/imgs", "error.png"), res.id, res.type);
	}
	
	const imgElement = document.getElementById("images");
	imgElement.appendChild(img);
	
	res.destroy = () => {
		const thisElement = document.getElementById(res.id.name);
		if (thisElement) thisElement.remove();
	}
};

//Audio loader
let audioCtx = null;
const getAudioCtx = () => {
	if (audioCtx == null) audioCtx = new AudioContext();
	return audioCtx;
}

//Decodes the whole file into memory, so the same sound can play many times at once
const audioData = (filePath, res) => {
	const fullPath = filePath.getPath();

	res.data = {
		buffer: null,
		volume: 1, //multiplies the volume of every play
		playing: new Set()
	}

	//play returns a handle: { source, gain, stop(), setVolume(v) }, or null if not loaded yet
	res.play = (volume=1, loop=false, rate=1) => {
		if (res.data.buffer == null) return null;

		const actx = getAudioCtx();
		if (actx.state == "suspended") actx.resume();

		const source = actx.createBufferSource();
		source.buffer = res.data.buffer;
		source.loop = loop;
		source.playbackRate.value = rate;

		const gain = actx.createGain();
		gain.gain.value = volume * res.data.volume;
		source.connect(gain).connect(actx.destination);

		const handle = {
			source: source,
			gain: gain,
			stop: () => { try { source.stop(); } catch (e) {} },
			setVolume: v => gain.gain.value = v * res.data.volume
		}
		res.data.playing.add(handle);
		source.onended = () => res.data.playing.delete(handle);

		source.start();
		return handle;
	}
	res.stopAll = () => {
		for (const handle of res.data.playing) handle.stop();
	}

	if (!fs.existsSync(fullPath)) {
		c.err("Error loading the audio: "+res.id.name);
		res.error = true;
		return;
	}

	const file = fs.readFileSync(fullPath);
	const arrayBuffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);

	getAudioCtx().decodeAudioData(arrayBuffer).then(buffer => {
		res.data.buffer = buffer;
		res.loaded = true;
		c.info(res.id.name+" loaded!");
	}).catch(err => {
		res.error = true;
		c.s_err("Error decoding the audio: "+res.id.name, err);
	});
}

//IO
const con = function() {
	this.info = (t="") => { console.log("%cInfo: "+t, "color:green; background-color:black;") };
	this.warn = (t="") => { console.log("%cWARNING: "+t, "color:yellow; background-color:black;") };
	this.err = (t="") => { console.log("%cERROR: "+t, "color:red; background-color:black;") };
	this.s_err = (t="", err) => { console.error(t, err) };
}
const c = new con();

const parseVal = (v) => {
	if (!isNaN(v)) {
		return Number(v);
	}
	
	if (v.toLowerCase() === "true") {
		return true;
	}
	if (v.toLowerCase() === "false") {
		return false;
	}
	
	if (v.startsWith("[") || v.startsWith("{")) {
		try {
			return JSON.parse(v);
		} catch (e) {
			console.error("Invalid JSON format:", v);
		}
	}

	if (v.includes("(")) {
		try {
			return eval(v);
		} catch (e) {
			console.error("Invalid function:", v);
		}
	}
	
	return v;
}

const filePath = function(p, f) {
	this.path = p;
	this.file = f;
	this.getPath = () => path.join(appDir, this.path, this.file);
	this.getUrl = () => "./"+this.path+"/"+this.file;
	this.dup = () => new filePath(this.path, this.file);
}
const fPath = (p, f) => new filePath(p, f);

const resourceTypes = {
	0: "Image",
	1: "Audio",
	2: "Script",
	3: "Json",
	4: "Cfg"
}

const resource = function(filePath, id, data, type) {
	this.filePath = filePath;
	this.id = id;
	this.data = data;
	this.type = type;
	this.error = false;
	this.loaded = false;
}

const resourceLoader = (filePath, id=id(), type, useRes=null, extraData=null) => {
	let thisType = resourceTypes[type];
	let newRes = null;
	switch (thisType) {
		case "Image":
			newRes = (useRes == null) ? new resource(filePath, id, null, thisType) : useRes;
			let newImage = imgData(filePath, newRes, extraData);
		break;
		case "Audio":
			newRes = new resource(filePath, id, null, thisType);
			audioData(filePath, newRes);
		break;
		case "Script":
			let check = document.getElementById(id.name);
			if (check == undefined) {
				let script = document.createElement('script');
				script.id = id.name;
				script.src = filePath.getUrl();
				script.async = false; //run scripts in the order they were loaded

				const scriptRes = new resource(filePath, id, script, thisType);
				script.onload = () => {
					scriptRes.loaded = true;
					c.info(id.name+" loaded!");
				}
				script.onerror = () => {
					scriptRes.error = true;
					c.err("Error loading the script: "+id.name);
				}
				document.body.appendChild(script);

				newRes = scriptRes;
			} else {
				c.warn(id.name+" already exists!");
			}
		break;
		case "Json":
			try {
				const data = JSON.parse(fs.readFileSync(filePath.getPath(), 'utf-8'));

				c.info(id.name+" loaded!");

				newRes = new resource(filePath, id, data, thisType);
				newRes.loaded = true;
			} catch (error) {
				c.s_err("Error reading the file: "+id.name, error);
			}
		break;
		case "Cfg":
			try {
				const data = fs.readFileSync(filePath.getPath(), 'utf-8');
				const lines = data.split('\n');
				const config = {};

				lines.forEach(line => {
					if (line.trim() === '' || line.startsWith('#')) {
						return;
					}

					const [key, value] = line.split('=');
					if (key && value) {
						config[key.trim()] = parseVal(value.trim());
					}
				});
				
				c.info(id.name+" loaded!");
				
				newRes = new resource(filePath, id, config, thisType);
				newRes.loaded = true;
			} catch(error) {
				c.s_err("Error reading the file: "+id.name, error);
			}
		break;
	}
	return newRes;
}

//Text input focus. Only one input box has it at a time; keybinds are skipped while one does
let focusedInput = null;
const getFocusedInput = () => {
	//Drop focus if the box stopped being drawn (e.g. its container was hidden)
	if (focusedInput != null && performance.now() - focusedInput.lastDraw > 250) focusedInput = null;
	return focusedInput;
}
document.addEventListener("keydown", (e) => {
	const input = getFocusedInput();
	if (input != null) input.onKey(e);
});

const keyBinder = function() {
	this.init = () => en.updater.addUpdate(update, id("keyBinder", ["engine"]));
	
	this.keys = new Map();
	let key = {};

	const toCodes = code => Array.isArray(code) ? code.slice() : [code];

	/*
		code = one KeyboardEvent.code ("KeyA", "Space") or an array of them (any of them triggers it)
		func runs every update while held, or once per press when single is true.
		Returns the bind, which also has:
			onRelease - called once when the last of its keys is let go
			pausable - true = ignored while en.isPaused
	*/
	this.addKey = (name, code, func=null, single=false) => {
		const n = name.toUpperCase();
		if (!this.keys.has(n)) {
			this.keys.set(n, {codes: toCodes(code), pressed: false, justPressed: false, func: func, single: single, onRelease: null, pausable: false});
		}
		return this.keys.get(n);
	}

	this.delKey = (name) => this.keys.delete(name.toUpperCase());

	this.changeKey = (name, code) => {
		const data = this.keys.get(name.toUpperCase());
		if (data) data.codes = toCodes(code);
	}

	this.getKey = (name) => this.keys.get(name.toUpperCase()) || null;
	this.isDown = (name) => { const d = this.getKey(name); return d != null && d.pressed; };
	this.wasPressed = (name) => { const d = this.getKey(name); return d != null && d.justPressed; };

	//down = held right now, hit = pressed since the last update. hit makes sure a tap that starts
	//and ends between two frames still counts (only checking down missed those)
	document.addEventListener('keydown', function(event) {
		let k = key[event.code];
		if (k == undefined) k = key[event.code] = {down: false, hit: false};
		if (!event.repeat) k.hit = true;
		k.down = true;
	});

	document.addEventListener('keyup', function(event) {
		const k = key[event.code];
		if (k != undefined) k.down = false;
	});

	//Releasing all keys when the window loses focus, otherwise a key held during alt-tab stays down
	window.addEventListener('blur', () => {
		for (const code in key) key[code].down = false;
	});
	
	const update = () => {
		const typing = getFocusedInput() != null; //keys go to the input box instead
		for (const data of this.keys.values()) {
			let down = false;
			let hit = false;
			for (let i=0, l=data.codes.length; i<l; i++) {
				const k = key[data.codes[i]];
				if (k == undefined) continue;
				if (k.down) down = true;
				if (k.hit) hit = true;
			}

			const wasPressed = data.pressed;
			data.pressed = down || hit;
			data.justPressed = hit;
			const blocked = typing || (data.pausable && en.isPaused);

			if (wasPressed && !data.pressed && data.onRelease != null && !blocked) data.onRelease();
			if (!data.pressed || blocked || data.func == null) continue;

			if (!data.single || hit) data.func();
		}
		for (const code in key) key[code].hit = false;
	}
}

/*
	Gamepads. Players 1-4 get pads in the order they connect (en.gamepads.player(n)).
	Buttons use the standard mapping and can be named either way: A/Cross, B/Circle, X/Square, Y/Triangle,
	LB/L1, RB/R1, LT/L2, RT/R2, Back/Select/Share/View/Menu, Start/Options, LS/L3, RS/R3, Up, Down, Left, Right, Home
*/
const padButtons = {
	"a": 0, "cross": 0, "b": 1, "circle": 1, "x": 2, "square": 2, "y": 3, "triangle": 3,
	"lb": 4, "l1": 4, "rb": 5, "r1": 5, "lt": 6, "l2": 6, "rt": 7, "r2": 7,
	"back": 8, "select": 8, "share": 8, "view": 8, "menu": 8, "sel": 8, "start": 9, "options": 9, "sta": 9, "ls": 10, "l3": 10, "rs": 11, "r3": 11,
	"up": 12, "down": 13, "left": 14, "right": 15, "home": 16
};
const padButton = (b) => (typeof b == "number") ? b : padButtons[String(b).toLowerCase()];

//Stick reading with a radial deadzone, rescaled so it still goes 0-1 past the deadzone
const padStick = function() {
	this.x = 0;
	this.y = 0;
	this.mag = 0;
	this.angle = 0; //radians, 0 = right, PI/2 = down (same as object rotation)
	this.set = (x, y, deadzone) => {
		const m = Math.sqrt(x * x + y * y);
		if (m <= deadzone || m == 0) {
			this.x = 0;
			this.y = 0;
			this.mag = 0;
			return this;
		}
		const scaled = Math.min(1, (m - deadzone) / (1 - deadzone));
		this.x = (x / m) * scaled;
		this.y = (y / m) * scaled;
		this.mag = scaled;
		this.angle = Math.atan2(y, x);
		return this;
	}
}

const padState = function(player) {
	this.player = player;
	this.index = -1; //navigator.getGamepads() index, -1 = no pad
	this.pinned = null; //pad index this player always uses (setPad), null = first free pad
	this.connected = false;
	this.id = "";
	this.deadzone = 0.2;
	this.down = [];
	this.pressed = []; //went down this update
	this.released = []; //went up this update
	this.triggers = {"left": 0, "right": 0};
	this.left = new padStick();
	this.right = new padStick();

	this.isDown = b => !!this.down[padButton(b)];
	this.wasPressed = b => !!this.pressed[padButton(b)];
	this.wasReleased = b => !!this.released[padButton(b)];
}

const gamepadMg = function() {
	this.players = [new padState(1), new padState(2), new padState(3), new padState(4)];
	this.binds = [];

	this.init = () => {
		window.addEventListener("gamepadconnected", e => c.info("Gamepad connected: " + e.gamepad.id));
		window.addEventListener("gamepaddisconnected", e => c.info("Gamepad disconnected: " + e.gamepad.id));
		en.updater.addUpdate(update, id("gamepads", ["engine"]));
	}

	this.player = (n=1) => this.players[n - 1] || null;

	//Always give a player a certain pad (taking it from whoever had it), or null to go back to automatic
	this.setPad = (n=1, index=null) => {
		const p = this.player(n);
		if (p == null) return;
		p.pinned = index;
		p.index = -1;
		p.connected = false;
	}
	this.count = () => this.players.filter(p => p.connected).length;

	/*
		Button binds. func runs every update while held, or once per press when single is true.
		Returns the bind (set onRelease and pausable on it like key binds)
	*/
	this.bindButton = (player=1, button="a", func=null, single=true) => {
		const b = {type: "button", player: player, button: padButton(button), func: func, single: single, onRelease: null, pausable: false};
		this.binds.push(b);
		return b;
	}
	//Stick binds: func(stick, state) runs every update while the stick is outside its deadzone. stick = "left" or "right"
	this.bindStick = (player=1, stick="left", func=null) => {
		const b = {type: "stick", player: player, stick: stick, func: func, pausable: false};
		this.binds.push(b);
		return b;
	}
	this.unbind = (b) => {
		const i = this.binds.indexOf(b);
		if (i != -1) this.binds.splice(i, 1);
	}

	//Pinned players get their pad; the rest keep their slot while connected and new pads take the first free slot
	const assign = (pads) => {
		for (const p of this.players) {
			if (p.pinned == null) continue;
			const pad = pads[p.pinned];
			for (const o of this.players) {
				if (o !== p && o.index == p.pinned) {
					o.index = -1;
					o.connected = false;
				}
			}
			p.index = (pad != null && pad.connected) ? p.pinned : -1;
			p.connected = p.index != -1;
			p.id = p.connected ? pad.id : "";
		}
		for (const p of this.players) {
			if (p.pinned == null && p.index != -1 && (pads[p.index] == null || !pads[p.index].connected)) {
				p.index = -1;
				p.connected = false;
			}
		}
		for (let i=0; i<pads.length; i++) {
			const pad = pads[i];
			if (pad == null || !pad.connected) continue;
			if (this.players.some(p => p.index == i)) continue;
			if (this.players.some(p => p.pinned == i)) continue;
			const free = this.players.find(p => p.index == -1 && p.pinned == null);
			if (free == null) break;
			free.index = i;
			free.connected = true;
			free.id = pad.id;
		}
	}

	const update = () => {
		const pads = navigator.getGamepads ? navigator.getGamepads() : [];
		assign(pads);

		for (const p of this.players) {
			const pad = (p.index != -1) ? pads[p.index] : null;
			const n = pad ? pad.buttons.length : p.down.length;
			for (let i=0; i<n; i++) {
				const now = pad ? pad.buttons[i].pressed : false;
				const was = !!p.down[i];
				p.pressed[i] = now && !was;
				p.released[i] = !now && was;
				p.down[i] = now;
			}
			if (pad) {
				p.left.set(pad.axes[0] || 0, pad.axes[1] || 0, p.deadzone);
				p.right.set(pad.axes[2] || 0, pad.axes[3] || 0, p.deadzone);
				p.triggers.left = pad.buttons[6] ? pad.buttons[6].value : 0;
				p.triggers.right = pad.buttons[7] ? pad.buttons[7].value : 0;
			} else {
				p.left.set(0, 0, 1);
				p.right.set(0, 0, 1);
				p.triggers.left = 0;
				p.triggers.right = 0;
			}
		}

		for (let i=0; i<this.binds.length; i++) {
			const b = this.binds[i];
			const p = this.player(b.player);
			if (p == null || !p.connected || (b.pausable && en.isPaused)) continue;

			if (b.type == "button") {
				if (p.released[b.button] && b.onRelease != null) b.onRelease(p);
				if (b.func == null || !p.down[b.button]) continue;
				if (!b.single || p.pressed[b.button]) b.func(p);
			} else {
				const s = (b.stick == "right") ? p.right : p.left;
				if (s.mag > 0 && b.func != null) b.func(s, p);
			}
		}
	}
}

//The UI element currently holding the left mouse button (scroll bars, sliders, input boxes),
//so a draggable container doesn't move along with it. Cleared on mouse up
let mouseOwner = null;

const mouse = {
	"bttn": [false, false, false],
	"pos" : vec2(),
	"wheel": 0,
	"start": vec2(),
	"end": vec2()
}

const getMousePos = e => {
	const rect = screen.getBoundingClientRect();

	const mx = e.clientX - rect.left;
	const my = e.clientY - rect.top;

	const sx = en.screenMg.resolution.x / rect.width;
	const sy = en.screenMg.resolution.y / rect.height;

	return vec2(mx * sx, my * sy);
}

window.addEventListener("mousemove", (e) => {
	const thisPos = getMousePos(e);
	mouse.pos.set(thisPos.x, thisPos.y);
});
window.addEventListener("dblclick", (e) => e.preventDefault());
window.addEventListener("wheel", (e) => mouse.wheel = clamp(e.deltaY, -1, 1));
window.onmousedown = (e) => {
	if (en.screenMg.isFocused) {
		const thisPos = getMousePos(e);
		mouse.start.set(thisPos.x, thisPos.y);
		switch(e.button) {
			case 0:
				mouse.bttn[0] = true;
			break;
			case 1:
				mouse.bttn[1] = true;
				e.preventDefault();
			break;
			case 2:
				mouse.bttn[2] = true;
				e.preventDefault();
			break;
		}
	}
}
window.onmouseup = (e) => {
	if (e.button == 0) mouseOwner = null;
	const thisPos = getMousePos(e);
	mouse.end.set(thisPos.x, thisPos.y);
	switch(e.button) {
		case 0:
			mouse.bttn[0] = false;
		break;
		case 1:
			mouse.bttn[1] = false;
		break;
		case 2:
			mouse.bttn[2] = false;
		break;
	}
}
window.addEventListener("contextmenu", (e) => e.preventDefault(), false);

const screenMg = function() {
	let default_res = vec2(640, 480);
	this.setDRes = res => default_res = res;
	
	this.resolution = vec2();
	this.setRes = res => this.resolution = res;
	
	this.halfRes = vec2();
	
	let deviceRes = vec2(window.innerWidth, window.innerHeight);
	this.getDevRes = () => deviceRes;
	
	let oldDeviceRes = vec2();
	let oldRes = vec2();
	
	let keepAspect = false;
	this.setKeepAspect = (b=false) => keepAspect = b;
	this.getKeepAspect = () => keepAspect;
	
	let scaleFactor = vec2()
	this.getScaleF = () => scaleFactor;

	let crispEdges = false;
	this.setRenderMode = (mode=false) => crispEdges = mode;

	this.screen = document.getElementById("screen");
	this.ctx = this.screen.getContext("2d");
	
	this.isFocused = false;
	let oldFocus = false;
	let focusTime = 0;
	let pausedByUnfocus = false; //only undo a pause this caused, not one the game set
	
	this.setBGColor = (c="black") => this.screen.style.backgroundColor = c;
	this.setBG = (c="black") => this.screen.style.background = c;

	this.init = () => {
		//Set defaults
		this.resolution = default_res;
		this.halfRes = this.resolution.dup();
		this.halfRes.div(fill2(2));

		if (crispEdges) this.screen.style.imageRendering = "crisp-edges";

		en.updater.addUpdate(update, id("screenMg", ["engine"]));
	}
	
	const scale = () => {
		scaleFactor = vec2(deviceRes.x / this.resolution.x, deviceRes.y / this.resolution.y);

		if (!keepAspect) {
			this.screen.style.top = "0px";
			this.screen.style.left = "0px";
			this.screen.width = deviceRes.x;
			this.screen.height = deviceRes.y;
			this.ctx.setTransform(scaleFactor.x, 0, 0, scaleFactor.y, 0, 0);
			en.renderer.baseTransform.set(scaleFactor.x, scaleFactor.y);
		} else {
			let gameAspect = this.resolution.x / this.resolution.y;
			let deviceAspect = deviceRes.x / deviceRes.y;
			let scaledRes = (deviceAspect < gameAspect)
				? vec2(this.resolution.x * scaleFactor.x, this.resolution.y * scaleFactor.x)
				: vec2(this.resolution.x * scaleFactor.y, this.resolution.y * scaleFactor.y);

			this.screen.style.top = (deviceRes.y - scaledRes.y) / 2 + "px";
			this.screen.style.left = (deviceRes.x - scaledRes.x) / 2 + "px";
			this.screen.width = this.resolution.x;
			this.screen.style.width = scaledRes.x + "px";
			this.screen.height = this.resolution.y;
			this.screen.style.height = scaledRes.y + "px";
			this.ctx.setTransform(1, 0, 0, 1, 0, 0);
			en.renderer.baseTransform.set(1, 1);
		}

		//Resizing a canvas resets every ctx property, so the renderer's state cache is stale
		en.renderer.resetState();
	}
	
	const update = () => {
		//Update half res
		if (!oldRes.isSame(this.resolution)) {
			this.halfRes.set(this.resolution.x * 0.5, this.resolution.y * 0.5);
			oldRes.set(this.resolution.x, this.resolution.y);
			oldDeviceRes.set(-1, -1); //force a rescale
		}

		//Update device res
		if (!oldDeviceRes.isSame(deviceRes)) {
			scale();
			oldDeviceRes.set(deviceRes.x, deviceRes.y);
		}
		if (deviceRes.x !== window.innerWidth || deviceRes.y !== window.innerHeight) deviceRes = vec2(window.innerWidth, window.innerHeight);
		
		//Set focus (regaining it waits 10 frames so quick focus flickers are ignored)
		let currentFocus = document.hasFocus();
		if (currentFocus && !oldFocus) {
			focusTime++;
			if (focusTime >= 10) {
				oldFocus = true;
				this.isFocused = true;
				if (pausedByUnfocus) {
					en.isPaused = false;
					pausedByUnfocus = false;
				}
				focusTime = 0;
			}
		}
		if (!currentFocus) {
			if (this.isFocused && en.config.enable_pause_on_unfocus && !en.isPaused) {
				en.isPaused = true;
				pausedByUnfocus = true;
			}
			oldFocus = false;
			this.isFocused = false;
			focusTime = 0;
		}
	}
}

//Updater
const updater = function() {
	this.updateArray = [];
	this.funcs = [];
	this.ids = [];
	this.addUpdate = (func=null, thisId=id("not initialized")) => {
		if (typeof func === "string") func = new Function(func);
		if (func == null) func = () => { console.log(con.warn("No function attached to "+thisId.id.name+"!")); }
		this.funcs.push(func);
		this.ids.push(thisId);
	}
	/*
		t = type
		0- name, tags
		1- name
		2- tags
	*/
	this.deleteUpdate = (thisId=id(), t=0, strict=false) => {
		for (let i=0, l=this.ids.length; i<l;) {
			if (this.ids[i] && this.ids[i].isSame(thisId, t, strict)) {
				let last = this.ids.length - 1;

				this.funcs[i] = this.funcs[last];
				this.ids[i]   = this.ids[last];

				this.funcs.pop();
				this.ids.pop();
			} else {
				i++;
			}
		}
	}
	//Driven by requestAnimationFrame (vsync aligned) and capped to fps
	this.init = (fps=60) => {
		const interval = 1000/fps;
		let last = 0;
		const tick = (now) => {
			requestAnimationFrame(tick);
			//1ms of slack so a 60fps cap doesn't drop frames on a 60hz display
			if (now - last < interval - 1) return;
			last = now;
			for (let i=0, l=this.funcs.length;i<l;i++) this.funcs[i]();
			mouse.wheel = 0;
		}
		requestAnimationFrame(tick);
	}
}

//Timers tick with the engine (after the renderer), so a pausable timer stops while en.isPaused
const timeS = (s=0) => s * 1000; //seconds to ms
const timeM = (m=0) => m * 60000; //minutes to ms

const timerMg = function() {
	const active = new Set();
	this.add = t => active.add(t);
	this.remove = t => active.delete(t);
	this.count = () => active.size;
	this.clear = () => {
		for (const t of active) t.running = false;
		active.clear();
	}

	this.update = () => {
		//A long stall (window hidden) shouldn't fire every timer at once
		const dtMs = Math.min(en.dt * 1000, 250);
		for (const t of Array.from(active)) {
			if (t.pausable && en.isPaused) continue;
			t.tick(dtMs * t.speed);
		}
	}
}

const timer_ = function(ms=1000, func=null, loop=false, autoStart=true) {
	this.ms = ms;
	this.func = func; //called with the timer when it runs out
	this.loop = loop;
	this.pausable = true; //false = keeps running while the engine is paused
	this.speed = 1;
	this.elapsed = 0;
	this.running = false;
	this.done = false;

	this.start = () => {
		if (!this.running) {
			this.running = true;
			en.timers.add(this);
		}
		return this;
	}
	//Stops without clearing the elapsed time, start() continues from there
	this.stop = () => {
		this.running = false;
		en.timers.remove(this);
		return this;
	}
	this.reset = () => {
		this.elapsed = 0;
		this.done = false;
		return this;
	}
	this.restart = () => this.reset().start();
	this.remaining = () => Math.max(0, this.ms - this.elapsed);
	this.progress = () => (this.ms > 0) ? Math.min(1, this.elapsed / this.ms) : 1;

	this.tick = (dtMs) => {
		this.elapsed += dtMs;
		if (this.elapsed < this.ms) return;

		if (this.loop && this.ms > 0) {
			this.elapsed -= this.ms;
		} else {
			this.elapsed = this.ms;
			this.done = true;
			this.stop();
		}
		if (this.func != null) this.func(this);
	}

	if (autoStart) this.start();
}
const timer = (ms=1000, func=null, loop=false, autoStart=true) => new timer_(ms, func, loop, autoStart);

//Engine textures
let resizeIcon = resourceLoader(fPath("engine/assets/imgs", "resize_icon.png"), id("resize_icon", ["engine", "ui"]), 0);
let chkBoxTex = resourceLoader(fPath("engine/assets/imgs", "chk_box.png"), id("chk_box", ["engine", "ui"]), 0);

const renderer = function() {
	this.imgSmoothQlty = {
		0: null,
		1: "low",
		2: "medium",
		3: "high"
	}
	
	let imgSmooth = null;
	this.setImgSmooth = v => imgSmooth = this.imgSmoothQlty[v];
	
	let shadowsEnable = true;
	this.setShadowEnable = v => shadowsEnable = v;
	this.getShadowEnable = () => shadowsEnable;
	
	this.frameCount = 0;
	let lastTime = performance.now();
	let startTime = 0;
	this.frameTime = 0;
	
	let layerAmount = 1;
	this.getLayerAmount = () => { return layerAmount; }
	this.setLayerAmount = (a=0) => layerAmount = a;
	this.layers = {};
	this.objectArray = [];
	this.objectLookup = new Map();
	
	this.showAABB = false;
	this.showColliders = false; //needs debug_collision_poly in the config
	this.enableObjPicking = true;
	
	this.perfContainer = null;
	this.bufferInput = null;
	//How many seconds the perf graphs keep
	this.setGraphBuffer = (n=10) => {
		n = clamp(Math.round(n), 2, 300);
		this.fpsGraph.bLimit = n;
		this.ftGraph.bLimit = n;
		return n;
	}
	this.fpsGraph = null;
	let fpsDetails = null;
	this.ftGraph = null;
	let ftDetails = null;
	
	//Rebuilds are deferred until the array is next needed, so adding many objects at once stays cheap
	let objArrayDirty = false;
	this.initObjArray = () => objArrayDirty = true;
	this.syncObjArray = () => {
		if (!objArrayDirty) return;
		let tempObjs = [];
		for (let i=0;i<layerAmount;i++) {
			const layer = this.layers[i];
			for (let j=0,l=layer.length; j<l; j++) tempObjs.push(layer[j]);
		}
		this.objectArray = tempObjs;
		objArrayDirty = false;
	}
	
	this.init = () => {
		for (let i=0;i<layerAmount;i++) {
			this.layers[i] = [];
		}
		
		if (en.config.engine_grid_cell_size > 0) cellSize = en.config.engine_grid_cell_size;
		
		//init perf UI
		this.perfContainer = container(8, id("perfContainer", ["engine"]), vec2(0, 0), vec2(200, 118), "black", false, true, vec2(100, 50));
		this.perfContainer.base.alpha = 0.4;
		this.fpsGraph = graph("FPS", [0, 60, 25, 30], "Arial", 10, "white", "grey", "lime", vec2(5, 10), vec2(190, 30));
		this.fpsGraph.alpha = 0.5;
		this.fpsGraph.tAlpha = 0.2;
		this.fpsGraph.tMWidth = 30;
		this.perfContainer.add(this.fpsGraph);
		fpsDetails = text("Low: 0 | Avg: 0 | High: 0 | Objs: 0", "Arial", 10, "white", vec2(5, 40), 190, "start", "top");
		fpsDetails.alpha = 0.5;
		this.perfContainer.add(fpsDetails);
		this.ftGraph = graph("FT", [0, 60, 25, 30], "Arial", 10, "white", "grey", "lime", vec2(5, 55), vec2(190, 30));
		this.ftGraph.alpha = 0.5;
		this.ftGraph.tAlpha = 0.2;
		this.ftGraph.tMWidth = 30;
		this.perfContainer.add(this.ftGraph);
		ftDetails = text("Low: 0 | Avg: 0 | High: 0 | DT: 0", "Arial", 10, "white", vec2(5, 85), 190, "start", "top");
		ftDetails.alpha = 0.5;
		this.perfContainer.add(ftDetails);

		//Graph buffer length (seconds of history)
		const bufferLabel = text("Buffer:", "Arial", 10, "white", vec2(5, 101), 40, "start", "top");
		bufferLabel.alpha = 0.5;
		this.perfContainer.add(bufferLabel);
		this.bufferInput = inputBox(String(this.fpsGraph.bLimit), "Arial", 10, "white", vec2(42, 100), vec2(36, 14), "10", null, (txt) => {
			const n = parseInt(txt);
			if (!isNaN(n)) this.setGraphBuffer(n);
		});
		this.bufferInput.allowedChars = /[0-9]/;
		this.bufferInput.maxLength = 3;
		this.bufferInput.alpha = 0.7;
		this.perfContainer.add(this.bufferInput);
		const bufferRange = text("(2 - 300)", "Arial", 10, "white", vec2(82, 101), 60, "start", "top");
		bufferRange.alpha = 0.3;
		this.perfContainer.add(bufferRange);
		
		en.updater.addUpdate(update, id("renderer", ["engine"]));
	}
	
	//Cached ctx state. Raw values are stored instead of reading them back from ctx:
	//ctx getters are slow and normalise colors, so the read-back never matched and was re-set every draw
	this.resetState = () => {
		this.globalAlpha = 1;
		this.globalCompositeOperation = "source-over";
		this.filter = "none";
		this.shadowColor = "rgba(0, 0, 0, 0)";
		this.shadowBlur = 0;
		this.shadowOffsetX = 0;
		this.shadowOffsetY = 0;
		this.linePattern = [];
		this.lineDashOffset = 0;
		this.lineCap = "butt";
		this.lineWidth = 1;
	}
	this.resetState();

	this.setDefaults = (base) => {
		base.rot = (base.rot + PI2) % PI2;
		if (this.globalAlpha !== base.alpha) {
			ctx.globalAlpha = base.alpha;
			this.globalAlpha = base.alpha;
		}
		if (this.globalCompositeOperation !== base.comp) {
			ctx.globalCompositeOperation = base.comp;
			this.globalCompositeOperation = base.comp;
		}
		if (this.filter !== base.filter) {
			ctx.filter = base.filter;
			this.filter = base.filter;
		}

		const useShadow = (base.shadow != null && shadowsEnable);
		const sColor = useShadow ? base.shadow.color : "rgba(0, 0, 0, 0)";
		const sBlur = useShadow ? base.shadow.blur : 0;
		const sOffX = useShadow ? base.shadow.offset.x : 0;
		const sOffY = useShadow ? base.shadow.offset.y : 0;
		if (this.shadowColor !== sColor) {
			ctx.shadowColor = sColor;
			this.shadowColor = sColor;
		}
		if (this.shadowBlur !== sBlur) {
			ctx.shadowBlur = sBlur;
			this.shadowBlur = sBlur;
		}
		if (this.shadowOffsetX !== sOffX) {
			ctx.shadowOffsetX = sOffX;
			this.shadowOffsetX = sOffX;
		}
		if (this.shadowOffsetY !== sOffY) {
			ctx.shadowOffsetY = sOffY;
			this.shadowOffsetY = sOffY;
		}
		if (!arraysMatch(this.linePattern, base.linePattern, true)) {
			ctx.setLineDash(base.linePattern);
			this.linePattern = base.linePattern.slice();
		}
		if (this.lineDashOffset !== base.lineDashOffset) {
			ctx.lineDashOffset = base.lineDashOffset;
			this.lineDashOffset = base.lineDashOffset;
		}
		if (this.lineCap !== base.lineCap) {
			ctx.lineCap = base.lineCap;
			this.lineCap = base.lineCap;
		}
		if (this.lineWidth !== base.lineWidth) {
			ctx.lineWidth = base.lineWidth;
			this.lineWidth = base.lineWidth;
		}
	}
	
	this.grid = new Map();
	//Set from engine_grid_cell_size in init. Works best around the typical query diameter
	let cellSize = 64;
	this.getCellSize = () => cellSize;
	
	//Scale part of the screen transform (set by screenMg), so draws can use setTransform directly
	this.baseTransform = vec2(1, 1);

	this.getCell = (pos) => {
		return {
			x: Math.floor(pos.x / cellSize),
			y: Math.floor(pos.y / cellSize)
		};
	}
	
	//Spatial grid: buckets of objects keyed by cell, so queries only look at nearby cells.
	//Numeric keys avoid building a string per lookup (cells are valid within +-32768, ~4M px)
	const cellKey = (cx, cy) => (cx + 32768) * 65536 + (cy + 32768);
	
	//Bounds of every cell ever used. They only grow, which keeps closestObj's search finite
	let gridMinX = Infinity, gridMaxX = -Infinity, gridMinY = Infinity, gridMaxY = -Infinity;
	
	const gridInsert = (obj, cx, cy) => {
		const key = cellKey(cx, cy);
		let bucket = this.grid.get(key);
		
		if (!bucket) {
			bucket = [];
			this.grid.set(key, bucket);
		}
		
		obj.base.gridCell.x = cx;
		obj.base.gridCell.y = cy;
		obj.base.gridIndex = bucket.length;
		bucket.push(obj);
		
		if (cx < gridMinX) gridMinX = cx;
		if (cx > gridMaxX) gridMaxX = cx;
		if (cy < gridMinY) gridMinY = cy;
		if (cy > gridMaxY) gridMaxY = cy;
	}
	
	//Swap-remove, so removal is O(1) instead of a search + splice
	const gridRemove = (obj) => {
		if (obj.base.gridIndex == -1) return;
		
		const bucket = this.grid.get(cellKey(obj.base.gridCell.x, obj.base.gridCell.y));
		const last = bucket.pop();
		
		if (last !== obj) {
			bucket[obj.base.gridIndex] = last;
			last.base.gridIndex = obj.base.gridIndex;
		}
		obj.base.gridIndex = -1;
	}
	this.gridRemove = gridRemove;
	
	//Moves obj to the right bucket if its position crossed into another cell.
	//Runs for every object at the start of each render pass; call it yourself if you
	//move an object and query the grid before the next frame
	this.updateGridCell = (obj) => {
		const cx = Math.floor(obj.base.pos.x / cellSize);
		const cy = Math.floor(obj.base.pos.y / cellSize);
		
		if (obj.base.gridIndex == -1) return gridInsert(obj, cx, cy);
		if (cx == obj.base.gridCell.x && cy == obj.base.gridCell.y) return;
		
		gridRemove(obj);
		gridInsert(obj, cx, cy);
	}

	/*
		mode
		0- add to the end of the layer
		1- add to the beginning of the layer
		2- add at a certain index of the layer
	*/
	this.addObject = (obj=null, mode=0, index=0) => {
		if (obj != null) {
			switch (mode) {
				default:
				case 0:
					this.layers[obj.base.layer-1].push(obj);
				break;
				case 1:
					this.layers[obj.base.layer-1].unshift(obj);
				break;
				case 2:
					this.layers[obj.base.layer-1].splice(index, 0, obj);
				break;
			}
		}

		this.objectLookup.set(obj.base.uuid, obj);

		this.updateGridCell(obj);

		this.initObjArray();
	}
	
	this.delObject = (id=id(), mode=0) => {
		for (let i=0;i<layerAmount;i++) {
			const thisLayer = this.layers[i];
			for (let j=thisLayer.length-1; j>=0; j--) {
				const obj = thisLayer[j];
				if (obj.base.id.isSame(id, mode)) {
					thisLayer.splice(j, 1);
					this.objectLookup.delete(obj.base.uuid);
					gridRemove(obj);
					obj.base.loaded = false;
				}
			}
		}

		this.initObjArray();
	}

	//Deletes every object with base.mark set, in one pass over the layers. Returns how many were deleted
	//Deletes every object match(obj) is true for, in one pass over the layers. Returns how many were deleted
	this.deleteWhere = (match) => {
		let removed = 0;
		for (let i=0;i<layerAmount;i++) {
			const thisLayer = this.layers[i];
			let keep = 0;
			for (let j=0,l=thisLayer.length; j<l; j++) {
				const obj = thisLayer[j];
				if (match(obj)) {
					this.objectLookup.delete(obj.base.uuid);
					gridRemove(obj);
					obj.base.loaded = false;
					obj.base.mark = false;
					removed++;
				} else {
					thisLayer[keep++] = obj;
				}
			}
			thisLayer.length = keep;
		}

		if (removed > 0) this.initObjArray();
		return removed;
	}

	//Deletes every object with base.mark set
	this.deleteMarked = () => this.deleteWhere(obj => obj.base.mark);
	this.deleteByName = (name="") => this.deleteWhere(obj => obj.base.id.name == name);
	this.deleteByTag = (tag="") => this.deleteWhere(obj => obj.base.id.tags.includes(tag));

	//Object queries. They scan every object, so keep the result instead of calling them for each object every frame
	this.findObjs = (match, result=[]) => {
		this.syncObjArray();
		result.length = 0;
		for (let i=0,l=this.objectArray.length; i<l; i++) {
			if (match(this.objectArray[i])) result.push(this.objectArray[i]);
		}
		return result;
	}
	this.findByName = (name="", result=[]) => this.findObjs(obj => obj.base.id.name == name, result);
	this.findByTag = (tag="", result=[]) => this.findObjs(obj => obj.base.id.tags.includes(tag), result);
	this.firstByName = (name="") => {
		this.syncObjArray();
		for (let i=0,l=this.objectArray.length; i<l; i++) {
			if (this.objectArray[i].base.id.name == name) return this.objectArray[i];
		}
		return null;
	}
	
	//Searches outward ring by ring and stops once no unsearched cell can hold anything closer
	this.closestObj = obj => {
		let best = null;
		let bestDist = Infinity;
		
		const objPos = obj.base.pos;
		const cx = Math.floor(objPos.x / cellSize);
		const cy = Math.floor(objPos.y / cellSize);
		
		//Farthest ring that can still contain any object
		const maxRing = Math.max(cx - gridMinX, gridMaxX - cx, cy - gridMinY, gridMaxY - cy);
		
		for (let ring=0; ring<=maxRing; ring++) {
			for (let gy=cy-ring; gy<=cy+ring; gy++) {
				//Inner rows only need their two edge cells
				const onEdge = (gy == cy-ring || gy == cy+ring);
				const step = (onEdge || ring == 0) ? 1 : ring * 2;
				
				for (let gx=cx-ring; gx<=cx+ring; gx+=step) {
					const bucket = this.grid.get(cellKey(gx, gy));
					if (!bucket) continue;
					
					for (let i=0,l=bucket.length; i<l; i++) {
						const thisObj = bucket[i];
						if (obj == thisObj) continue;
						
						const dx = thisObj.base.pos.x - objPos.x;
						const dy = thisObj.base.pos.y - objPos.y;
						
						const dist = dx*dx + dy*dy;
						
						if (dist < bestDist) {
							bestDist = dist;
							best = thisObj;
						}
					}
				}
			}
			
			//Every cell in the next ring is at least ring*cellSize away
			const reach = ring * cellSize;
			if (best != null && bestDist <= reach * reach) break;
		}
		return best;
	}
	
	this.nearbyObjs = (obj, maxDist, result=[]) => {
		result.length = 0;

		const maxDistSq = maxDist * maxDist;

		const objPos = obj.base.pos;
		
		const minCX = Math.floor((objPos.x - maxDist) / cellSize);
		const maxCX = Math.floor((objPos.x + maxDist) / cellSize);
		const minCY = Math.floor((objPos.y - maxDist) / cellSize);
		const maxCY = Math.floor((objPos.y + maxDist) / cellSize);

		for (let gy=minCY; gy<=maxCY; gy++) {
			for (let gx=minCX; gx<=maxCX; gx++) {
				const bucket = this.grid.get(cellKey(gx, gy));
				if (!bucket) continue;
				
				for (let i=0,l=bucket.length; i<l; i++) {
					const thisObj = bucket[i];
					if (obj == thisObj) continue;

					const dx = thisObj.base.pos.x - objPos.x;
					const dy = thisObj.base.pos.y - objPos.y;

					if (dx*dx + dy*dy <= maxDistSq) result.push(thisObj);
				}
			}
		}

		return result;
	}
	
	const update = () => {
		//Calculate delta time
		let currentTime = performance.now();
		en.dt = (currentTime - lastTime) / 1000;
		lastTime = currentTime;

		//Setup
		ctx.imageSmoothingEnabled = (imgSmooth != null) ? true : false;
		if (imgSmooth != null) ctx.imageSmoothingQuality = imgSmooth;

		//Renderer
		ctx.clearRect(0, 0, en.screenMg.resolution.x, en.screenMg.resolution.y);

		startTime = performance.now();

		this.syncObjArray();
		for (let i=0,l=this.objectArray.length; i<l; i++) {
			this.updateGridCell(this.objectArray[i]);
		}
		for (let i=0,l=this.objectArray.length; i<l; i++) {
			this.objectArray[i].draw();
		}

		//Performance overview
		if (en.config.debug_performance && en.showPerfMenu) {
			if (!this.perfContainer.base.loaded) {
				this.perfContainer.base.pos.set(0, 0);
				this.perfContainer.size.set(this.perfContainer.dSize.x, this.perfContainer.dSize.y);
				this.perfContainer.create();
			}
			fpsDetails.text = "Low: " + this.fpsGraph.min + " | Avg: " + this.fpsGraph.avg + " | High: " + this.fpsGraph.max + " | Objs: " + this.objectArray.length;
			ftDetails.text = "Low: " + this.ftGraph.min + " | Avg: " + this.ftGraph.avg + " | High: " + this.ftGraph.max + " | DT: " + en.dt.toFixed(2);
		} else {
			if (this.perfContainer.base.loaded) this.perfContainer.base.destroy();
		}
		
		this.frameTime = performance.now() - startTime;
		this.frameTime = parseFloat(this.frameTime.toFixed(2));

		//Increment frame count
		this.frameCount++;
	}
}

const shadow_ = function(color="", offset=vec2(), blur=0) {
	this.color = color;
	this.offset = offset;
	this.blur = blur;
	this.dup = () => new shadow_(this.color, this.offset, this.blur);
}
const shadow = (color="", offset=vec2(), blur=0) => new shadow_(color, offset, blur);

//9 patch panel: corners keep their size, edges stretch along one axis and the center stretches both ways.
//slices = {l, t, r, b} border sizes in source px, or one number for all four.
//srcPos/srcSize pick a region of the image (srcSize -1 = the whole image), scale sets how big the borders are drawn
const ninePatch_ = function(img=null, slices=8, srcPos=vec2(), srcSize=fill2(-1), scale=1) {
	this.img = img;
	this.slices = (typeof slices == "number") ? {"l": slices, "t": slices, "r": slices, "b": slices} : slices;
	this.srcPos = srcPos;
	this.srcSize = srcSize;
	this.scale = scale;
	this.fallback = "gray"; //fill color used until the image is loaded (null = draw nothing)
	this.drawCenter = true;

	const sx = [0, 0, 0, 0];
	const sy = [0, 0, 0, 0];
	const dx = [0, 0, 0, 0];
	const dy = [0, 0, 0, 0];

	//Splits the src and dest spans into start, border, middle, border, end
	const split = (out, start, length, a, b, round) => {
		if (round) {
			//Shrink the borders if the panel is smaller than them
			const total = a + b;
			if (total > length && total > 0) {
				a *= length / total;
				b *= length / total;
			}
			out[0] = Math.round(start);
			out[1] = Math.round(start + a);
			out[2] = Math.round(start + length - b);
			out[3] = Math.round(start + length);
		} else {
			out[0] = start;
			out[1] = start + a;
			out[2] = start + length - b;
			out[3] = start + length;
		}
	}

	this.draw = (ctx, x, y, w, h) => {
		const data = (this.img != null) ? this.img.data : null;
		if (data == null || data.img == null) {
			if (this.fallback != null) {
				ctx.fillStyle = this.fallback;
				ctx.fillRect(x, y, w, h);
			}
			return;
		}

		const s = this.slices;
		const srcW = (this.srcSize.x < 0) ? data.size.x : this.srcSize.x;
		const srcH = (this.srcSize.y < 0) ? data.size.y : this.srcSize.y;

		split(sx, this.srcPos.x, srcW, s.l, s.r, false);
		split(sy, this.srcPos.y, srcH, s.t, s.b, false);
		split(dx, x, w, s.l * this.scale, s.r * this.scale, true);
		split(dy, y, h, s.t * this.scale, s.b * this.scale, true);

		for (let r=0; r<3; r++) {
			const sH = sy[r+1] - sy[r];
			const dH = dy[r+1] - dy[r];
			if (sH <= 0 || dH <= 0) continue;
			for (let col=0; col<3; col++) {
				if (r == 1 && col == 1 && !this.drawCenter) continue;
				const sW = sx[col+1] - sx[col];
				const dW = dx[col+1] - dx[col];
				if (sW <= 0 || dW <= 0) continue;
				ctx.drawImage(data.img, sx[col], sy[r], sW, sH, dx[col], dy[r], dW, dH);
			}
		}
	}

	this.dup = () => {
		const n = new ninePatch_(this.img, {...this.slices}, this.srcPos.dup(), this.srcSize.dup(), this.scale);
		n.fallback = this.fallback;
		n.drawCenter = this.drawCenter;
		return n;
	}
}
const ninePatch = (img=null, slices=8, srcPos=vec2(), srcSize=fill2(-1), scale=1) => new ninePatch_(img, slices, srcPos, srcSize, scale);

const atlasAnimator_ = function(clipSize=fill2_mem_safe(), width=4, maxFrames=1, fps=20, imgRepeatMode="no-repeat") {
	this.clipSize = clipSize;
	this.width = width;
	this.maxFrames = maxFrames;
	this.fps = fps;
	this.imgRepeatMode = imgRepeatMode;
	
	this.acc = 0;
	this.currentFrame = 0;
	
	this.dup = () => new atlasAnimator_(this.clipSize, this.width, this.maxFrames, this.fps);
	
	this.genAtlas = (res) => {
		if (!res.error) {
			if (globalAtlasCache.has(res.id.name)) return globalAtlasCache.get(res.id.name);
			
			const cache = [];
			let thisFrame = 0;

			if (this.clipSize.x != offTextureCanvas.width) offTextureCanvas.width = this.clipSize.x;
			if (this.clipSize.y != offTextureCanvas.height) offTextureCanvas.height = this.clipSize.y;

			for (let i=0; i<this.maxFrames; i++) {
				if (thisFrame >= this.maxFrames) break;

				let x = i % this.width;
				let y = Math.floor(i / width);

				octx.clearRect(0, 0, this.clipSize.x, this.clipSize.y);
				octx.drawImage(res.data.img, x * this.clipSize.x, y * this.clipSize.y, this.clipSize.x, this.clipSize.y, 0, 0, this.clipSize.x, this.clipSize.y);

				cache.push(ctx.createPattern(offTextureCanvas, this.imgRepeatMode));

				thisFrame++;
			}
			
			globalAtlasCache.set(res.id.name, cache);
			return cache;
		}
	};
	
	this.update = (obj) => {
		if (!obj.color.error) {
			obj.texSize.x = this.clipSize.x;
			obj.texSize.y = this.clipSize.y;
			
			if (this.maxFrames > 0) {
				if (!globalAtlasCache.has(obj.color.id.name)) this.genAtlas(obj.color, obj.imgRepeatMode);
				
				this.acc += en.dt;
				
				const framesPerAnim = 1 / this.fps;
				
				if (this.acc >= framesPerAnim) {
					this.acc %= framesPerAnim;
					
					this.currentFrame = (this.currentFrame + 1) % this.maxFrames;
					
					const cache = globalAtlasCache.get(obj.color.id.name);
					if (cache && cache[this.currentFrame]) {
						obj.loadedImage = cache[this.currentFrame];
					}
				}
			}
		}
	}
}
const atlasAnimator = (clipSize=vec2(), width=4, maxFrames=1, fps=20) => new atlasAnimator_(clipSize, width, maxFrames, fps);

const base = function(layer=1, id=id(), pos=vec2(), rot=0, origin=null) {
	//Shared data
	this.layer = layer;
	this.id = id;
	this.uuid = uuid.v4();
	
	this.pos = pos;
	this.rot = rot;
	this.origin = origin;
	
	this.rotOffset = 0; //added to rot when drawing (e.g. to fix a sprite that faces the wrong way)
	
	this.alpha = 1;
	this.comp = "source-over";
	this.filter = "none";
	
	this.strokeStyle = null;
	
	this.linePattern = [];
	this.lineDashOffset = 0;
	this.lineCap = "butt";
	this.lineWidth = 1;
	
	this.shadow = null;
	
	this.points = [];
	
	this.gridCell = {"x": 0, "y": 0};
	this.gridIndex = -1; //index in its grid bucket, -1 = not in the grid

	//AABB
	this.aabb = {
		"minX": 0,
		"maxX": 0,
		"minY": 0,
		"maxY": 0,
		"width": 0,
		"height": 0
	}
	
	this.genAABB = () => {
		if (this.points.length > 0) {
			this.aabb.minX =  this.points[0].x;
			this.aabb.maxX = this.points[0].x;
			this.aabb.minY =  this.points[0].y;
			this.aabb.maxY = this.points[0].y;
			for (let i=0; i<this.points.length; i++) {
				let p = this.points[i];
				if (p.x < this.aabb.minX) this.aabb.minX = p.x;
				if (p.x > this.aabb.maxX) this.aabb.maxX = p.x;
				if (p.y < this.aabb.minY) this.aabb.minY = p.y;
				if (p.y > this.aabb.maxY) this.aabb.maxY = p.y;
			}
			this.aabb.width = this.aabb.maxX - this.aabb.minX;
			this.aabb.height = this.aabb.maxY - this.aabb.minY;
		}
	}
	
	this.aabbInside = obj => {
		const otherAABB = obj.base.aabb;
		return (
		otherAABB.minX >= this.aabb.minX &&
		otherAABB.minY >= this.aabb.minY &&
		otherAABB.minX + otherAABB.width <= this.aabb.minX + this.aabb.width &&
		otherAABB.minY + otherAABB.height <= this.aabb.minY + this.aabb.height
		);
	}
	
	this.mark = false; //marked objects get deleted by deleteMarked()
	this.loaded = false;
	
	this.freezeWhenPaused = true;
	this.freezeWhenUnfocused = true;

	//Collision (see engine/scripts/collision.js)
	this.collidable = false;
	this.simpleCollision = true; //without a custom collider: true = use the aabb, false = use the points
	this.collider = null; //custom shape: circleCollider() or polyCollider()
	this.colShape = null; //reused world space shape, filled by getCollisionShape
	this.getShape = () => getCollisionShape({"base": this});
	
	this.destroy = () => {
		let thisLayer = en.renderer.layers[this.layer-1];
		let index = thisLayer.findIndex(o => o.base.uuid == this.uuid);
		if (index != -1) {
			en.renderer.gridRemove(thisLayer[index]);
			thisLayer.splice(index, 1);
		}
		en.renderer.objectLookup.delete(this.uuid);
		en.renderer.initObjArray();
		this.loaded = false;
	}
	
	this.layer = clamp(this.layer, 1, en.renderer.getLayerAmount());
}

//Short ids for images, so cache keys can tell them apart
const imageIds = new WeakMap();
let nextImageId = 0;
const imageKey = (img) => {
	if (!imageIds.has(img)) imageIds.set(img, "img" + (nextImageId++));
	return imageIds.get(img);
}

const quad_ = function(layer=1, id=id(), color="white", pos=vec2(), size=vec2(), rot=0, origin=null) {
	this.base = new base(layer, id, pos, rot, origin);
	this.color = color;
	this.size = size;
	
	let oldImgRepeatMode = "no-repeat";
	this.imgRepeatMode = "no-repeat";
	this.loadedImage = null;
	this.texOffset = vec2();
	this.texSize = fill2(-1);
	this.animator = null;
	this.flipX = false; //mirrors the texture, not the collision shape
	this.flipY = false;

	let closestObjs = [];
	this.getClosest = () => closestObjs;
	this.objPickingDist = 50;
	this.objPicking = false;
	this.aabbCulling = false;
	
	this.hidden = false;
	
	this.updateDraw = true;
	
	this.addShadow = s => this.base.shadow = s;

	//Shadow blur and filters are slow to draw every frame, so a quad with a shadow or filter is drawn once
	//(with them) to a cached canvas that gets reused while its look stays the same.
	//A look is only baked once it holds for two frames, so animated shadows and filters just draw live
	this.cacheShadow = true;
	const shadowBakes = new Map(); //look key -> {canvas, pad}. A few are kept so switching looks doesn't redraw
	let lastLookKey = "";
	
	this.create = () => {
		if (!this.base.loaded) {
			this.base.uuid = uuid.v4();
			en.renderer.addObject(this);
			this.base.loaded = true;
		}
	}
	
	let oldPos = this.base.pos.dup();
	let oldOrigin = vec2();
	let oldSize = this.size.dup();
	let oldRot = null;
	
	const thisDelta = en.getDelta(this.base.rot + this.base.rotOffset);
	let cornersDirty = true;
	
	this.halfSize = this.size.mul(fill2(0.5), true);
	
	const corners = [vec2(), vec2(), vec2(), vec2()];
	
	const updateCorners = () => {
        this.halfSize.x = this.size.x * 0.5;
		this.halfSize.y = this.size.y * 0.5;

		const r_x = this.halfSize.x + this.base.pos.x; //right x
		const l_x = -this.halfSize.x + this.base.pos.x; //left x

		const b_y = this.halfSize.y + this.base.pos.y; //bottom y
		const t_y = -this.halfSize.y + this.base.pos.y; //top y

        corners[0].set(l_x, t_y);
        corners[1].set( r_x, t_y);
        corners[2].set( r_x,  b_y);
        corners[3].set(l_x,  b_y);
    };
	
	updateCorners();
	
	this.base.points = [vec2(), vec2(), vec2(), vec2(), vec2()];

	//Room a filter needs past the quad's edges (blur and drop-shadow spread outwards)
	const filterPad = (filter) => {
		if (filter == "none" || !/blur|drop-shadow/.test(filter)) return 0;
		let px = 0;
		for (const m of filter.matchAll(/(-?[\d.]+)px/g)) px += Math.abs(Number(m[1]));
		return px * 1.5;
	}

	//Draws the quad unrotated with its shadow (sh, can be null) and filter into a canvas padded to fit them.
	//Null while the look is still changing
	const getShadowBake = (sh, filter) => {
		const tex = (typeof this.color == "string") ? this.color : imageKey(this.color.data.img);
		const region = this.texSize.isSame(northWest) ? "all" : this.texOffset.x + "," + this.texOffset.y + "," + this.texSize.x + "," + this.texSize.y;
		const shKey = (sh == null) ? "-" : sh.color + "|" + sh.blur + "|" + sh.offset.x + "," + sh.offset.y;
		const key = tex + "|" + region + "|" + this.size.x + "," + this.size.y + "|" + this.flipX + this.flipY + "|" + shKey + "|" + filter + "|" + ctx.imageSmoothingEnabled;
		let bake = shadowBakes.get(key);
		if (bake) return bake;
		if (key !== lastLookKey) {
			lastLookKey = key;
			return null;
		}

		const shPad = (sh == null) ? 0 : sh.blur * 1.5 + Math.max(Math.abs(sh.offset.x), Math.abs(sh.offset.y));
		const pad = Math.ceil(shPad + filterPad(filter) + 2);
		const canvas = document.createElement("canvas");
		canvas.width = Math.max(1, Math.ceil(this.size.x + pad * 2));
		canvas.height = Math.max(1, Math.ceil(this.size.y + pad * 2));
		const bctx = canvas.getContext("2d");
		bctx.imageSmoothingEnabled = ctx.imageSmoothingEnabled;
		bctx.imageSmoothingQuality = ctx.imageSmoothingQuality;
		bctx.filter = filter;
		if (sh != null) {
			bctx.shadowColor = sh.color;
			bctx.shadowBlur = sh.blur;
			bctx.shadowOffsetX = sh.offset.x;
			bctx.shadowOffsetY = sh.offset.y;
		}
		if (typeof this.color == "string") {
			bctx.fillStyle = this.color;
			bctx.fillRect(pad, pad, this.size.x, this.size.y);
		} else {
			const img = this.color.data.img;
			const whole = this.texSize.isSame(northWest);
			const u = whole ? 0 : this.texOffset.x;
			const v = whole ? 0 : this.texOffset.y;
			const w = whole ? this.color.data.size.x : this.texSize.x;
			const h = whole ? this.color.data.size.y : this.texSize.y;
			bctx.translate(pad + this.size.x * 0.5, pad + this.size.y * 0.5);
			bctx.scale(this.flipX ? -1 : 1, this.flipY ? -1 : 1);
			bctx.drawImage(img, u, v, w, h, -this.size.x * 0.5, -this.size.y * 0.5, this.size.x, this.size.y);
		}

		bake = {"canvas": canvas, "pad": pad};
		shadowBakes.set(key, bake);
		if (shadowBakes.size > 4) shadowBakes.delete(shadowBakes.keys().next().value);
		return bake;
	}
	
	const rotPoints = (points, origin) => {
		let l = points.length;
		for (let i=0; i<l; i++) {
			points[i].rotVecPrecomp(thisDelta.sin, thisDelta.cos, origin, this.base.points[i]);
		}
		this.base.points[l].set(this.base.points[0].x, this.base.points[0].y);
	}
	
	this.draw = () => {
		const tooSmall = (en.config.engine_min_size.x >= this.size.x && en.config.engine_min_size.y >= this.size.y);
		const outOfBounds = (this.base.aabb.minX >= en.screenMg.resolution.x || this.base.aabb.maxX <= 0 || this.base.aabb.minY >= en.screenMg.resolution.y || this.base.aabb.maxY <= 0);
		const thisHide = (tooSmall || outOfBounds || this.hidden);
		
		if ((this.animator == null || this.color.error) && !thisHide) {
			if ((typeof this.color != "string" && this.color.data.img != null && this.loadedImage == null) || oldImgRepeatMode != this.imgRepeatMode) {
				let thisPat = this.color.data.img;
				
				if (!this.texSize.isSame(northWest)) {
					const u = this.texOffset.x;
					const v = this.texOffset.y;
					const w = this.texSize.x;
					const h = this.texSize.y;
					
					if (w != offTextureCanvas.width) offTextureCanvas.width = w;
					if (h != offTextureCanvas.height) offTextureCanvas.height = h;
					
					octx.clearRect(0, 0, w, h);
					octx.drawImage(thisPat, u, v, w, h, 0, 0, w, h);
					
					thisPat = offTextureCanvas;
				}
				
				this.loadedImage = ctx.createPattern(thisPat, this.imgRepeatMode);
				oldImgRepeatMode = this.imgRepeatMode;
			}
		}
		
		this.updateDraw = !(en.isPaused && this.base.freezeWhenPaused) && !(!en.screenMg.isFocused && this.base.freezeWhenUnfocused);
		
		if (this.animator != null && this.updateDraw && !thisHide) this.animator.update(this);
		
		if (this.updateDraw && (!this.size.isSame(oldSize) || !this.base.pos.isSame(oldPos))) {
			updateCorners();
			cornersDirty = true;
		}
		
		let thisOrigin = (this.base.origin == null) ? this.base.pos : this.base.origin;
		const thisRot = this.base.rot + this.base.rotOffset;

		if ((this.updateDraw || oldRot === null) && (cornersDirty || oldRot !== thisRot || !thisOrigin.isSame(oldOrigin))) {
			en.getDelta(thisRot, thisDelta);
			rotPoints(corners, thisOrigin);
			this.base.genAABB();
			cornersDirty = false;
		}
		
		if (this.objPicking && en.config.enable_obj_picking && en.renderer.enableObjPicking) {
			en.renderer.nearbyObjs(this, this.objPickingDist, closestObjs);
			
			if (this.aabbCulling) {
				for (let i=0,l=closestObjs.length; i<l; i++) closestObjs[i].hidden = false;
				
				for (let i=0,l=closestObjs.length; i<l; i++) {
					if (this.base.aabbInside(closestObjs[i])) closestObjs[i].hidden = true;
				}
			}
		}
		
		const shadow = this.base.shadow;
		const filter = this.base.filter;
		const useShadow = shadow != null && en.renderer.getShadowEnable();
		const bakeable = !thisHide && this.cacheShadow && (useShadow || filter != "none") && (typeof this.color == "string" || this.color.data.img != null);
		const bake = bakeable ? getShadowBake(useShadow ? shadow : null, filter) : null;
		if (bake != null) {
			//The shadow and filter are in the bake, so draw without the live ones
			this.base.shadow = null;
			this.base.filter = "none";
			en.renderer.setDefaults(this.base);
			this.base.shadow = shadow;
			this.base.filter = filter;

			const sin = thisDelta.sin;
			const cos = thisDelta.cos;
			const ux = this.base.pos.x - thisOrigin.x - this.size.x * 0.5 - bake.pad;
			const uy = this.base.pos.y - thisOrigin.y - this.size.y * 0.5 - bake.pad;
			const bt = en.renderer.baseTransform;
			ctx.setTransform(cos * bt.x, sin * bt.y, -sin * bt.x, cos * bt.y, (cos * ux - sin * uy + thisOrigin.x) * bt.x, (sin * ux + cos * uy + thisOrigin.y) * bt.y);
			ctx.drawImage(bake.canvas, 0, 0);
			ctx.setTransform(bt.x, 0, 0, bt.y, 0, 0);
		} else if (!thisHide) {
			en.renderer.setDefaults(this.base);
			
			//Textured quads without a stroke never use the path, so skip building it
			if (this.loadedImage == null || this.base.strokeStyle != null) {
				ctx.beginPath();
				ctx.moveTo(this.base.points[0].x, this.base.points[0].y);
				for (let i=1, l=this.base.points.length-1; i<l; i++) {
					ctx.lineTo(this.base.points[i].x, this.base.points[i].y);
				}
				ctx.closePath();
			}
			
			if (this.loadedImage != null) {
				const tileSize = (this.texSize.isSame(northWest)) ? this.color.data.size : this.texSize;
				
				//One setTransform instead of save + 4 transforms + restore.
				//Equivalent to: rotate around origin, translate to pos, scale to size, center the tile
				const sin = thisDelta.sin;
				const cos = thisDelta.cos;
				const kx = (this.flipX ? -this.size.x : this.size.x) / tileSize.x;
				const ky = (this.flipY ? -this.size.y : this.size.y) / tileSize.y;
				const ux = this.base.pos.x - thisOrigin.x - kx * tileSize.x * 0.5;
				const uy = this.base.pos.y - thisOrigin.y - ky * tileSize.y * 0.5;
				const bt = en.renderer.baseTransform;
				
				ctx.setTransform(
					cos * kx * bt.x, sin * kx * bt.y,
					-sin * ky * bt.x, cos * ky * bt.y,
					(cos * ux - sin * uy + thisOrigin.x) * bt.x, (sin * ux + cos * uy + thisOrigin.y) * bt.y
				);
				
				ctx.fillStyle = this.loadedImage;
				ctx.fillRect(0, 0, tileSize.x, tileSize.y);
				ctx.setTransform(bt.x, 0, 0, bt.y, 0, 0);
			} else {
				ctx.fillStyle = this.color;
				ctx.fill();
			}
			
			if (this.base.strokeStyle != null) {
				ctx.strokeStyle = this.base.strokeStyle;
				ctx.stroke();
			}
			
			if (en.config.debug_aabb && en.renderer.showAABB) {
				ctx.save();
				ctx.strokeStyle = "lime";
				ctx.lineWidth =  1;
				ctx.strokeRect(this.base.aabb.minX, this.base.aabb.minY, this.base.aabb.width, this.base.aabb.height);
				ctx.restore();
			}

			if (en.config.debug_collision_poly && en.renderer.showColliders && this.base.collidable) {
				ctx.save();
				ctx.strokeStyle = "orange";
				ctx.lineWidth = 1;
				strokeShape(ctx, getCollisionShape(this));
				ctx.restore();
			}
		} else {
			if (!outOfBounds) {
				if (en.config.debug_aabb && en.renderer.showAABB) {
					ctx.save();
					ctx.strokeStyle = "pink";
					ctx.lineWidth =  1;
					ctx.strokeRect(this.base.aabb.minX, this.base.aabb.minY, this.base.aabb.width, this.base.aabb.height);
					ctx.restore();
				}
			}
		}

		//Only remember the state that was applied, so changes made while frozen show up once it unfreezes
		if (this.updateDraw) {
			oldPos.x = this.base.pos.x;
			oldPos.y = this.base.pos.y;
			oldSize.x = this.size.x;
			oldSize.y = this.size.y;
			oldRot = thisRot;
			oldOrigin.x = thisOrigin.x;
			oldOrigin.y = thisOrigin.y;
		}
	}
}
const quad = (layer=1, id=id(), color="white", pos=vec2(), size=vec2(), rot=0, origin=null) => new quad_(layer, id, color, pos, size, rot, origin);

//Shared by ellipses, lights and world text: where the object's center is after rotating around its origin,
//its rotation, and a setTransform to draw in its local space (scaled by sx, sy)
const objTransform = function() {
	this.cx = 0;
	this.cy = 0;
	this.sin = 0;
	this.cos = 1;
	this.update = (base) => {
		en.getDelta(base.rot + base.rotOffset, this);
		if (base.origin == null) {
			this.cx = base.pos.x;
			this.cy = base.pos.y;
		} else {
			const rx = base.pos.x - base.origin.x;
			const ry = base.pos.y - base.origin.y;
			this.cx = base.origin.x + rx * this.cos - ry * this.sin;
			this.cy = base.origin.y + rx * this.sin + ry * this.cos;
		}
	}
	this.apply = (sx=1, sy=1) => {
		const bt = en.renderer.baseTransform;
		ctx.setTransform(bt.x * this.cos * sx, bt.y * this.sin * sx, -bt.x * this.sin * sy, bt.y * this.cos * sy, this.cx * bt.x, this.cy * bt.y);
	}
	this.reset = () => {
		const bt = en.renderer.baseTransform;
		ctx.setTransform(bt.x, 0, 0, bt.y, 0, 0);
	}
}

const isOffScreen = (aabb) => aabb.minX >= en.screenMg.resolution.x || aabb.maxX <= 0 || aabb.minY >= en.screenMg.resolution.y || aabb.maxY <= 0;

const drawDebugBounds = (obj) => {
	if (en.config.debug_aabb && en.renderer.showAABB) {
		ctx.save();
		ctx.strokeStyle = "lime";
		ctx.lineWidth = 1;
		ctx.strokeRect(obj.base.aabb.minX, obj.base.aabb.minY, obj.base.aabb.width, obj.base.aabb.height);
		ctx.restore();
	}
	if (en.config.debug_collision_poly && en.renderer.showColliders && obj.base.collidable) {
		ctx.save();
		ctx.strokeStyle = "orange";
		ctx.lineWidth = 1;
		strokeShape(ctx, getCollisionShape(obj));
		ctx.restore();
	}
}

//Ellipse, or a circle when size.x == size.y. size is the full width and height.
//autoCollider keeps base.collider matching the shape: a circle collider for circles, a 24 point poly for ellipses
const ellipse_ = function(layer=1, id=id(), color="white", pos=vec2(), size=vec2(), rot=0, origin=null) {
	this.base = new base(layer, id, pos, rot, origin);
	this.color = color; //any fillStyle (color, gradient or pattern)
	this.size = size;
	this.hidden = false;
	this.autoCollider = true;

	this.addShadow = s => this.base.shadow = s;

	this.create = () => {
		if (!this.base.loaded) {
			this.base.uuid = uuid.v4();
			en.renderer.addObject(this);
			this.base.loaded = true;
		}
	}

	const tf = new objTransform();
	const colSize = vec2(-1, -1);

	//Bounding box of the rotated ellipse
	this.updateBounds = () => {
		tf.update(this.base);
		const a = this.size.x * 0.5;
		const b = this.size.y * 0.5;
		const hx = Math.sqrt((a * tf.cos) ** 2 + (b * tf.sin) ** 2);
		const hy = Math.sqrt((a * tf.sin) ** 2 + (b * tf.cos) ** 2);
		const aabb = this.base.aabb;
		aabb.minX = tf.cx - hx;
		aabb.maxX = tf.cx + hx;
		aabb.minY = tf.cy - hy;
		aabb.maxY = tf.cy + hy;
		aabb.width = hx * 2;
		aabb.height = hy * 2;
	}

	this.updateCollider = () => {
		if (!this.autoCollider || (colSize.x == this.size.x && colSize.y == this.size.y)) return;
		colSize.set(this.size.x, this.size.y);
		const a = this.size.x * 0.5;
		const b = this.size.y * 0.5;
		if (a == b) {
			this.base.collider = circleCollider(a);
		} else {
			const pts = [];
			for (let i=0; i<24; i++) {
				const t = (i / 24) * PI2;
				pts.push({"x": a * Math.cos(t), "y": b * Math.sin(t)});
			}
			this.base.collider = polyCollider(pts);
		}
	}

	this.draw = () => {
		this.updateBounds();
		this.updateCollider();

		const tooSmall = (en.config.engine_min_size.x >= this.size.x && en.config.engine_min_size.y >= this.size.y);
		if (tooSmall || this.hidden || isOffScreen(this.base.aabb)) return;

		en.renderer.setDefaults(this.base);
		tf.apply();
		ctx.beginPath();
		ctx.ellipse(0, 0, this.size.x * 0.5, this.size.y * 0.5, 0, 0, PI2);
		ctx.fillStyle = this.color;
		ctx.fill();
		if (this.base.strokeStyle != null) {
			ctx.strokeStyle = this.base.strokeStyle;
			ctx.stroke();
		}
		tf.reset();

		drawDebugBounds(this);
	}
}
const ellipse = (layer=1, id=id(), color="white", pos=vec2(), size=vec2(), rot=0, origin=null) => new ellipse_(layer, id, color, pos, size, rot, origin);
const circle = (layer=1, id=id(), color="white", pos=vec2(), diameter=10) => new ellipse_(layer, id, color, pos, fill2(diameter), 0, null);

//Radial glow: full color in the middle fading out to the edge. inner = radius in px that stays fully lit
const light_ = function(layer=1, id=id(), color="white", pos=vec2(), size=vec2(), inner=0) {
	ellipse_.call(this, layer, id, color, pos, size, 0, null);
	this.inner = inner;
	this.falloff = 0.5; //alpha at the halfway point

	const tf = new objTransform();
	let gradient = null;
	let gradKey = "";

	this.draw = () => {
		this.updateBounds();
		this.updateCollider();

		const tooSmall = (en.config.engine_min_size.x >= this.size.x && en.config.engine_min_size.y >= this.size.y);
		if (tooSmall || this.hidden || isOffScreen(this.base.aabb)) return;

		//The gradient is made once in a unit circle and scaled to the size, so it only changes with the color
		const r = Math.max(this.size.x, this.size.y) * 0.5;
		const innerT = (r > 0) ? clamp(this.inner / r, 0, 0.99) : 0;
		const key = this.color + "|" + innerT + "|" + this.falloff;
		if (key != gradKey) {
			gradient = ctx.createRadialGradient(0, 0, innerT, 0, 0, 1);
			gradient.addColorStop(0, withAlpha(this.color, 1));
			gradient.addColorStop(innerT + (1 - innerT) * 0.5, withAlpha(this.color, this.falloff));
			gradient.addColorStop(1, withAlpha(this.color, 0));
			gradKey = key;
		}

		en.renderer.setDefaults(this.base);
		tf.update(this.base);
		tf.apply(this.size.x * 0.5, this.size.y * 0.5);
		ctx.beginPath();
		ctx.arc(0, 0, 1, 0, PI2);
		ctx.fillStyle = gradient;
		ctx.fill();
		tf.reset();

		drawDebugBounds(this);
	}
}
const light = (layer=1, id=id(), color="white", pos=vec2(), size=vec2(), inner=0) => new light_(layer, id, color, pos, size, inner);

/*
	Trails are drawn as triangle strips with alpha per vertex, which the 2D canvas can't do without
	seams. One shared WebGL canvas draws them and each trail copies its area onto the screen.
	null when WebGL isn't available (trails then draw with the 2D canvas)
*/
let trailGLState;
const trailGL = () => {
	if (trailGLState !== undefined) return (trailGLState && !trailGLState.gl.isContextLost()) ? trailGLState : null;
	trailGLState = null;
	const canvas = document.createElement("canvas");
	const opts = {"premultipliedAlpha": true, "antialias": true, "preserveDrawingBuffer": false};
	let gl = canvas.getContext("webgl2", opts);
	let minMax = (gl != null) ? {"MAX": gl.MAX} : null;
	if (gl == null) {
		gl = canvas.getContext("webgl", opts);
		if (gl != null) {
			const ext = gl.getExtension("EXT_blend_minmax");
			minMax = (ext != null) ? {"MAX": ext.MAX_EXT} : null;
		}
	}
	if (gl == null) return null;

	const shader = (type, src) => {
		const s = gl.createShader(type);
		gl.shaderSource(s, src);
		gl.compileShader(s);
		return s;
	}
	const program = gl.createProgram();
	gl.attachShader(program, shader(gl.VERTEX_SHADER, "attribute vec2 pos; attribute float alpha; uniform vec2 res; varying float a; void main() { a = alpha; gl_Position = vec4(pos.x / res.x * 2.0 - 1.0, 1.0 - pos.y / res.y * 2.0, 0.0, 1.0); }"));
	gl.attachShader(program, shader(gl.FRAGMENT_SHADER, "precision mediump float; uniform vec4 color; varying float a; void main() { float o = a * color.a; gl_FragColor = vec4(color.rgb * o, o); }"));
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
	gl.useProgram(program);

	const buffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	const posLoc = gl.getAttribLocation(program, "pos");
	const alphaLoc = gl.getAttribLocation(program, "alpha");
	gl.enableVertexAttribArray(posLoc);
	gl.enableVertexAttribArray(alphaLoc);
	gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 12, 0);
	gl.vertexAttribPointer(alphaLoc, 1, gl.FLOAT, false, 12, 8);

	gl.enable(gl.BLEND);
	gl.enable(gl.SCISSOR_TEST);
	//Max blending: where a trail crosses itself it keeps the stronger alpha instead of doubling up
	if (minMax != null) {
		gl.blendEquation(minMax.MAX);
		gl.blendFunc(gl.ONE, gl.ONE);
	} else {
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	}

	trailGLState = {"canvas": canvas, "gl": gl, "resLoc": gl.getUniformLocation(program, "res"), "colorLoc": gl.getUniformLocation(program, "color"), "verts": new Float32Array(1024)};
	return trailGLState;
}

/*
	A ribbon that follows something, like a sword swing trail. Points are added as it moves
	(addPoint) and the oldest removed (trim). Each point has its own alpha, so the trail can fade
	smoothly along its length. head is an optional live end point (where the thing is right now).

		const t = trail(4, id("trail"), "cyan", 15);
		t.create();
		t.addPoint(x, y, dir);         //dir = heading in radians, the ribbon is laid across it
		t.points[i].alpha = i / 50;    //fade the tail
		t.head = {x, y, dir};
		t.hitCircle(x, y, r);          //index of the oldest segment a circle touches, or -1

	Points further apart than breakDist (e.g. after wrapping round the screen) aren't joined
*/
const trail_ = function(layer=1, id=id(), color="white", width=10) {
	this.base = new base(layer, id, vec2(), 0, null);
	this.color = color;
	this.width = width;
	this.tailWidth = 1; //width at the oldest point, as a fraction of width (for a tapering trail)
	this.breakDist = Infinity;
	this.points = []; //{x, y, nx, ny, alpha, brk}. brk: not joined to the point before
	this.head = null; //{x, y, dir} or null
	this.hidden = false;

	this.create = () => {
		if (!this.base.loaded) {
			this.base.uuid = uuid.v4();
			en.renderer.addObject(this);
			this.base.loaded = true;
		}
	}

	this.addPoint = (x, y, dir=null, alpha=1) => {
		const last = this.points[this.points.length - 1];
		const brk = last == undefined || Math.hypot(x - last.x, y - last.y) > this.breakDist;
		if (dir == null) dir = (last == undefined || brk) ? 0 : Math.atan2(y - last.y, x - last.x);
		const pt = {"x": x, "y": y, "nx": -Math.sin(dir), "ny": Math.cos(dir), "alpha": alpha, "brk": brk};
		this.points.push(pt);
		return pt;
	}
	//Removes the oldest count points
	this.trim = (count=1) => {
		this.points.splice(0, count);
		if (this.points.length > 0) this.points[0].brk = true;
	}
	this.clear = () => this.points.length = 0;

	//Points with the head on the end (when it joins on)
	const headPt = {"x": 0, "y": 0, "nx": 0, "ny": 1, "alpha": 1, "brk": false};
	const all = [];
	const allPoints = () => {
		all.length = 0;
		for (let i=0; i<this.points.length; i++) all.push(this.points[i]);
		const last = this.points[this.points.length - 1];
		if (this.head != null && last != undefined) {
			headPt.x = this.head.x;
			headPt.y = this.head.y;
			headPt.nx = -Math.sin(this.head.dir);
			headPt.ny = Math.cos(this.head.dir);
			headPt.alpha = (this.head.alpha != undefined) ? this.head.alpha : 1;
			headPt.brk = Math.hypot(headPt.x - last.x, headPt.y - last.y) > this.breakDist;
			all.push(headPt);
		}
		return all;
	}
	const halfWidthAt = (i, count) => this.width * 0.5 * ((count > 1) ? this.tailWidth + (1 - this.tailWidth) * (i / (count - 1)) : 1);

	//Oldest segment (from point i to i + 1, the last one ends at the head) that a circle touches,
	//only counting segments with an alpha (the stronger end) of at least minAlpha. -1 for none
	this.hitCircle = (x, y, r, minAlpha=0) => {
		const pts = allPoints();
		for (let i=0, l=pts.length-1; i<l; i++) {
			const a = pts[i], b = pts[i + 1];
			if (b.brk || Math.max(a.alpha, b.alpha) < minAlpha) continue;
			const reach = r + Math.max(halfWidthAt(i, l + 1), halfWidthAt(i + 1, l + 1));
			if (Math.min(a.x, b.x) - reach > x || Math.max(a.x, b.x) + reach < x || Math.min(a.y, b.y) - reach > y || Math.max(a.y, b.y) + reach < y) continue;
			const dx = b.x - a.x, dy = b.y - a.y;
			const lenSq = dx * dx + dy * dy;
			const t = (lenSq > 0) ? clamp(((x - a.x) * dx + (y - a.y) * dy) / lenSq, 0, 1) : 0;
			const hw = halfWidthAt(i + t, l + 1);
			const ex = a.x + dx * t - x, ey = a.y + dy * t - y;
			if (ex * ex + ey * ey < (r + hw) * (r + hw)) return i;
		}
		return -1;
	}

	const updateBounds = (pts) => {
		const aabb = this.base.aabb;
		if (pts.length == 0) {
			aabb.minX = aabb.maxX = aabb.minY = aabb.maxY = aabb.width = aabb.height = 0;
			return;
		}
		const hw = this.width * 0.5;
		aabb.minX = Infinity; aabb.minY = Infinity; aabb.maxX = -Infinity; aabb.maxY = -Infinity;
		for (let i=0; i<pts.length; i++) {
			const p = pts[i];
			if (p.x < aabb.minX) aabb.minX = p.x;
			if (p.x > aabb.maxX) aabb.maxX = p.x;
			if (p.y < aabb.minY) aabb.minY = p.y;
			if (p.y > aabb.maxY) aabb.maxY = p.y;
		}
		aabb.minX -= hw; aabb.minY -= hw; aabb.maxX += hw; aabb.maxY += hw;
		aabb.width = aabb.maxX - aabb.minX;
		aabb.height = aabb.maxY - aabb.minY;
	}

	//2 triangles per segment as x, y, alpha (in screen pixels). Returns the vertex count
	const buildVerts = (g, pts, sx, sy) => {
		const count = pts.length;
		const needed = (count - 1) * 18;
		if (g.verts.length < needed) g.verts = new Float32Array(needed * 2);
		const v = g.verts;
		let n = 0;
		for (let i=0; i<count-1; i++) {
			const a = pts[i], b = pts[i + 1];
			if (b.brk) continue;
			const ha = halfWidthAt(i, count), hb = halfWidthAt(i + 1, count);
			const alx = (a.x + a.nx * ha) * sx, aly = (a.y + a.ny * ha) * sy;
			const arx = (a.x - a.nx * ha) * sx, ary = (a.y - a.ny * ha) * sy;
			const blx = (b.x + b.nx * hb) * sx, bly = (b.y + b.ny * hb) * sy;
			const brx = (b.x - b.nx * hb) * sx, bry = (b.y - b.ny * hb) * sy;
			v[n++] = alx; v[n++] = aly; v[n++] = a.alpha;
			v[n++] = arx; v[n++] = ary; v[n++] = a.alpha;
			v[n++] = blx; v[n++] = bly; v[n++] = b.alpha;
			v[n++] = arx; v[n++] = ary; v[n++] = a.alpha;
			v[n++] = brx; v[n++] = bry; v[n++] = b.alpha;
			v[n++] = blx; v[n++] = bly; v[n++] = b.alpha;
		}
		return n / 3;
	}

	const draw2D = (pts) => {
		en.renderer.setDefaults(this.base);
		const baseAlpha = this.base.alpha;
		ctx.fillStyle = this.color;
		const count = pts.length;
		for (let i=0; i<count-1; i++) {
			const a = pts[i], b = pts[i + 1];
			if (b.brk) continue;
			const ha = halfWidthAt(i, count), hb = halfWidthAt(i + 1, count);
			ctx.globalAlpha = baseAlpha * (a.alpha + b.alpha) * 0.5;
			ctx.beginPath();
			ctx.moveTo(a.x + a.nx * ha, a.y + a.ny * ha);
			ctx.lineTo(b.x + b.nx * hb, b.y + b.ny * hb);
			ctx.lineTo(b.x - b.nx * hb, b.y - b.ny * hb);
			ctx.lineTo(a.x - a.nx * ha, a.y - a.ny * ha);
			ctx.closePath();
			ctx.fill();
		}
		ctx.globalAlpha = baseAlpha;
	}

	this.draw = () => {
		const pts = allPoints();
		updateBounds(pts);
		if (this.hidden || pts.length < 2 || isOffScreen(this.base.aabb)) return;

		const g = trailGL();
		if (g == null) {
			draw2D(pts);
			drawDebugBounds(this);
			return;
		}

		const gl = g.gl;
		const w = screen.width, h = screen.height;
		if (g.canvas.width != w || g.canvas.height != h) {
			g.canvas.width = w;
			g.canvas.height = h;
		}
		const bt = en.renderer.baseTransform;
		const vertCount = buildVerts(g, pts, bt.x, bt.y);
		if (vertCount == 0) return;

		//Only the trail's area is cleared, drawn and copied
		const aabb = this.base.aabb;
		const x0 = clamp(Math.floor(aabb.minX * bt.x) - 2, 0, w), y0 = clamp(Math.floor(aabb.minY * bt.y) - 2, 0, h);
		const x1 = clamp(Math.ceil(aabb.maxX * bt.x) + 2, 0, w), y1 = clamp(Math.ceil(aabb.maxY * bt.y) + 2, 0, h);
		if (x1 <= x0 || y1 <= y0) return;

		gl.viewport(0, 0, w, h);
		gl.scissor(x0, h - y1, x1 - x0, y1 - y0);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		const c = parseColor(this.color);
		gl.uniform2f(g.resLoc, w, h);
		gl.uniform4f(g.colorLoc, c[0] / 255, c[1] / 255, c[2] / 255, c[3]);
		gl.bufferData(gl.ARRAY_BUFFER, g.verts.subarray(0, vertCount * 3), gl.DYNAMIC_DRAW);
		gl.drawArrays(gl.TRIANGLES, 0, vertCount);

		en.renderer.setDefaults(this.base);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.drawImage(g.canvas, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
		ctx.setTransform(bt.x, 0, 0, bt.y, 0, 0);

		drawDebugBounds(this);
	}
}
const trail = (layer=1, id=id(), color="white", width=10) => new trail_(layer, id, color, width);

//Text in the world (drawn with the other objects, unlike the UI text widgets that live in containers)
const worldText_ = function(layer=1, id=id(), txt="", font="Arial", fSize=10, color="white", pos=vec2(), align="center", baseLine="middle") {
	this.base = new base(layer, id, pos, 0, null);
	this.txt = txt;
	this.font = font; //font family, without the size
	this.fSize = fSize;
	this.weight = ""; //e.g. "bold"
	this.color = color;
	this.align = align;
	this.baseLine = baseLine;
	this.maxWidth = null; //squeezes the text to fit when set
	this.hidden = false;

	this.addShadow = s => this.base.shadow = s;

	this.create = () => {
		if (!this.base.loaded) {
			this.base.uuid = uuid.v4();
			en.renderer.addObject(this);
			this.base.loaded = true;
		}
	}

	const tf = new objTransform();
	let measuredKey = "";
	let width = 0;

	this.getWidth = () => width;

	this.draw = () => {
		const str = String(this.txt);
		const fontStr = (this.weight ? this.weight + " " : "") + this.fSize + "px " + this.font;
		ctx.font = fontStr;

		const key = str + "|" + fontStr;
		if (key != measuredKey) {
			width = ctx.measureText(str).width;
			measuredKey = key;
		}
		const w = (this.maxWidth != null) ? Math.min(width, this.maxWidth) : width;
		const h = this.fSize;

		//Bounds (unrotated), so picking and culling roughly work
		tf.update(this.base);
		const left = (this.align == "center") ? -w * 0.5 : ((this.align == "right" || this.align == "end") ? -w : 0);
		const top = (this.baseLine == "middle") ? -h * 0.5 : ((this.baseLine == "bottom" || this.baseLine == "alphabetic") ? -h : 0);
		const aabb = this.base.aabb;
		aabb.minX = tf.cx + left;
		aabb.minY = tf.cy + top;
		aabb.maxX = aabb.minX + w;
		aabb.maxY = aabb.minY + h;
		aabb.width = w;
		aabb.height = h;

		if (this.hidden || str == "" || isOffScreen(aabb)) return;

		en.renderer.setDefaults(this.base);
		tf.apply();
		ctx.textAlign = this.align;
		ctx.textBaseline = this.baseLine;
		ctx.fillStyle = this.color;
		if (this.maxWidth != null) ctx.fillText(str, 0, 0, this.maxWidth);
		else ctx.fillText(str, 0, 0);
		if (this.base.strokeStyle != null) {
			ctx.strokeStyle = this.base.strokeStyle;
			if (this.maxWidth != null) ctx.strokeText(str, 0, 0, this.maxWidth);
			else ctx.strokeText(str, 0, 0);
		}
		tf.reset();

		drawDebugBounds(this);
	}
}
const worldText = (layer=1, id=id(), txt="", font="Arial", fSize=10, color="white", pos=vec2(), align="center", baseLine="middle") => new worldText_(layer, id, txt, font, fSize, color, pos, align, baseLine);

//UI
const container_ = function(layer=1, id=id(), pos=vec2(), dSize=vec2(), color="gray", fixed=true, resizable=false, minSize=fill2(10)) {
	this.base = new base(layer, id, pos, 0, null);
	this.dSize = dSize; //default size (this will be used to calculate the scale factor)
	this.size = dSize.dup(); //set the start size to the default (scale factor is 1)
	this.color = color; //fill color, or a ninePatch
	this.fixed = fixed;
	this.resizable = resizable;
	this.minSize = minSize;
	
	this.addShadow = s => this.base.shadow = s;
	
	this.debug = false; //Stroke the outline of the container
	
	let cOBJS = []; //stores container objects to resize
	this.add = o => cOBJS.push(o);
	this.remove = o => {
		const i = cOBJS.indexOf(o);
		if (i != -1) cOBJS.splice(i, 1);
	}
	this.getChildren = () => cOBJS;
	
	this.create = () => {
		if (!this.base.loaded) {
			this.base.uuid = uuid.v4();
			en.renderer.addObject(this);
			this.base.loaded = true;
		}
	}
	
	let oldSize = vec2();
	let oldDSize = vec2();
	this.scaleF = vec2();
	
	let sSize = vec2();
	let hSize = vec2();
	
	let startPos = vec2();
	let moveState = false;
	
	let startSize = vec2();
	let touchedIcon = false;
	let resizeState = false;
	
	this.draw = () => {
		if (!oldSize.isSame(this.size) || !oldDSize.isSame(this.dSize)) {
			this.scaleF.set(this.size.x / this.dSize.x, this.size.y / this.dSize.y);
			
			sSize.set(this.size.x * this.scaleF.x, this.size.y * this.scaleF.y);
			hSize.set(sSize.x * 0.5, sSize.y * 0.5);
			
			oldSize.set(this.size.x, this.size.y);
			oldDSize.set(this.dSize.x, this.dSize.y);
		}
		
		if (!this.fixed && !touchedIcon && !resizeState) {
			const touched = (mouse.pos.x >= this.base.pos.x && mouse.pos.x <= this.base.pos.x + this.size.x && mouse.pos.y >= this.base.pos.y && mouse.pos.y <= this.base.pos.y + this.size.y);
				
			if (touched && mouse.bttn[0] && !moveState && mouseOwner == null) {
				moveState = true;
				startPos.set(mouse.start.x - this.base.pos.x, mouse.start.y - this.base.pos.y);
			}
			
			if (moveState) {
				if (!mouse.bttn[0]) moveState = false;
				this.base.pos.set(mouse.pos.x - startPos.x, mouse.pos.y - startPos.y)
			}
		}
		
		en.renderer.setDefaults(this.base);
		
		ctx.save();
		if (this.base.origin != null) {
			ctx.translate(this.base.origin.x, this.base.origin.y);
			ctx.rotate(this.base.rot + this.base.rotOffset);
			ctx.translate(-this.base.origin.x, -this.base.origin.y);
		}
		
		ctx.translate(this.base.pos.x, this.base.pos.y);
		if (this.base.origin == null) ctx.rotate(this.base.rot + this.base.rotOffset);
		
		if (this.color instanceof ninePatch_) {
			this.color.draw(ctx, 0, 0, this.size.x, this.size.y);
		} else if (this.color != null) {
			ctx.fillStyle = this.color;
			ctx.fillRect(0, 0, this.size.x, this.size.y);
		}
		
		if (this.debug) {
			ctx.strokeStyle = "lime";
			ctx.strokeRect(0, 0, this.size.x, this.size.y);
		}
		
		//Resize icon
		if (this.resizable) {
			const iconSize = 10 * Math.min(this.scaleF.x, this.scaleF.y);
			const iconPosX = this.size.x - iconSize;
			const iconPosY = this.size.y - iconSize;
			
			touchedIcon = (mouse.pos.x >= this.base.pos.x + iconPosX && mouse.pos.x <= this.base.pos.x + iconPosX + iconSize && mouse.pos.y >= this.base.pos.y + iconPosY && mouse.pos.y <= this.base.pos.y + iconPosY + iconSize);
			
			const pixelX = (touchedIcon) ? 32 : 0;
			
			if (touchedIcon && mouse.bttn[0] && !resizeState) {
				resizeState = true;
				startSize.set(this.size.x, this.size.y);
			}
			
			if (resizeState) {
				if (!mouse.bttn[0]) resizeState = false;
				
				const resizeX = startSize.x + (mouse.pos.x - mouse.start.x);
				const resizeY = startSize.y + (mouse.pos.y - mouse.start.y);
				const clampedX = (resizeX < this.minSize.x) ? this.minSize.x : resizeX;
				const clampedY = (resizeY < this.minSize.y) ? this.minSize.y : resizeY;
				
				this.size.set(clampedX, clampedY);
			}
			
			ctx.drawImage(resizeIcon.data.img, pixelX, 0, 32, 32, iconPosX, iconPosY, iconSize, iconSize);
		}
		
		for (let i=0,l=cOBJS.length; i<l; i++) cOBJS[i].draw(this.scaleF, this.base.pos);

		//A child grabbed the mouse this frame, so this press wasn't meant to move the container
		if (moveState && mouseOwner != null && mouseOwner !== this) moveState = false;
		ctx.restore();
	}
}
const container = (layer=1, id=id(), pos=vec2(), dSize=vec2(), color="gray", fixed=true, resizable=false, minSize=fill2(10)) => new container_(layer, id, pos, dSize, color, fixed, resizable, minSize);

const text_ = function(thisText="", font="Arial", fontSize=10, color="white", pos=vec2(), maxWidth=100, align="start", baseLine="alphabetic") {
	this.text = thisText;
	this.font = font; //font style without the size
	this.fSize = fontSize; //font size (separate from font for scaling)
	this.color = color;
	this.pos = pos;
	this.mWidth = maxWidth;
	this.align = align;
	this.baseLine = baseLine;
	this.alpha = 1;
	this.rot = 0;
	this.origin = null;
	this.sColor = null;
	this.comp = "source-over";
	this.filter = "none";
	
	let shadow = null;
	this.addShadow = s => shadow = s;
	
	this.draw = (scaleF, cPos) => {
		//set defaults
		this.rot = (this.rot + PI2) % PI2;
		ctx.globalCompositeOperation = this.comp;
		ctx.filter = this.filter;
		ctx.shadowColor = "";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
		if (shadow != null && en.renderer.getShadowEnable()) {
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offset.x;
			ctx.shadowOffsetY = shadow.offset.y;
		}
		ctx.textAlign = this.align;
		ctx.textBaseline = this.baseLine;
		ctx.globalAlpha = this.alpha;
		ctx.font = (this.fSize * Math.min(scaleF.x, scaleF.y)) + "px " + this.font;
		
		ctx.save();
		if (this.origin != null) {
			ctx.translate(this.origin.x * scaleF.x, this.origin.y * scaleF.y);
			ctx.rotate(this.rot);
			ctx.translate(-this.origin.x * scaleF.x, -this.origin.y * scaleF.y);
		}
		
		ctx.translate(this.pos.x * scaleF.x, this.pos.y * scaleF.y);
		if (this.origin == null) ctx.rotate(this.rot);
		
		if (this.color != null) {
			ctx.fillStyle = this.color;
			ctx.fillText(this.text, 0, 0, this.mWidth * Math.min(scaleF.x, scaleF.y));
		}
		
		if (this.sColor != null) {
			ctx.strokeStyle = this.sColor;
			ctx.strokeText(this.text, 0, 0, this.mWidth * Math.min(scaleF.x, scaleF.y));
		}
		ctx.restore();
	}
}
const text = (thisText="", font="Arial", fontSize=10, color="white", pos=vec2(), maxWidth=100, align="start", baseLine="alphabetic") => new text_(thisText, font, fontSize, color, pos, maxWidth, align, baseLine);

const graph_ = function(title="", buffer=[], font="Arial", fSize=10, fcolor="white", bcolor="black", lcolor="lime", pos=vec2(), size=vec2()) {
	this.title = title;
	this.buffer = buffer;
	this.font = font; //font style without the size
	this.fSize = fSize; //font size (separate from font for scaling)
	this.fcolor = fcolor; //font color
	this.bcolor = bcolor; //bg color
	this.lcolor = lcolor; //line color
	this.pos = pos;
	this.size = size;
	this.bLimit = 10;
	this.mWidth = 10;
	this.alpha = 1;
	this.rot = 0;
	this.origin = null;
	this.sColor = null; //stroked bg color
	this.tFSize = this.fSize; //title font size
	this.tMWidth = this.mWidth //title max width
	this.tAlpha = this.alpha; //title alpha
	this.lineWidth = 1;
	this.comp = "source-over";
	this.filter = "none";
	
	let shadow = null;
	this.addShadow = s => shadow = s;
	
	this.avg = 0;
	this.min = 0;
	this.max = 0;
	
	this.draw = (scaleF, cPos) => {
		//set defaults
		if (this.buffer.length > this.bLimit) this.buffer.splice(0, this.buffer.length - this.bLimit);
		this.avg = Math.round(average(this.buffer));
		this.min = Math.min(...this.buffer);
		this.max = Math.max(...this.buffer);
		this.rot = (this.rot + PI2) % PI2;
		ctx.globalCompositeOperation = this.comp;
		ctx.filter = this.filter;
		ctx.shadowColor = "";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
		if (shadow != null && en.renderer.getShadowEnable()) {
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offset.x;
			ctx.shadowOffsetY = shadow.offset.y;
		}
		
		const sSizeX = this.size.x * scaleF.x;
		const sSizeY = this.size.y * scaleF.y;
		const sWidth = Math.min(scaleF.x, scaleF.y);
		
		ctx.save();
		if (this.origin != null) {
			ctx.translate(this.origin.x * scaleF.x, this.origin.y * scaleF.y);
			ctx.rotate(this.rot);
			ctx.translate(-this.origin.x * scaleF.x, -this.origin.y * scaleF.y);
		}
		
		ctx.translate(this.pos.x * scaleF.x, this.pos.y * scaleF.y);
		if (this.origin == null) ctx.rotate(this.rot);
		
		//bg
		ctx.globalAlpha = this.alpha;
		if (this.bcolor != null) {
			ctx.fillStyle = this.bcolor;
			ctx.fillRect(0, 0, sSizeX, sSizeY);
		}
		
		if (this.sColor != null) {
			ctx.strokeStyle = this.sColor;
			ctx.strokeRect(0, 0, sSizeX, sSizeY);
		}
		
		//graph
		let posXCal = v => (v / (this.bLimit - 1)) * sSizeX;
		let posYCal = v => (1 - (this.buffer[v] / this.max)) * sSizeY;
		
		ctx.fillStyle = "white";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = (this.fSize * sWidth) + "px " + this.font;
		//Point labels only fit while the points are far enough apart
		const showLabels = (sSizeX / Math.max(1, this.bLimit - 1)) >= this.mWidth * sWidth;
		if (showLabels) ctx.fillText(this.buffer[0], 0, posYCal(0), this.mWidth * sWidth);
		
		ctx.beginPath();
		ctx.moveTo(0, posYCal(0));
		for (let i=1,l=this.buffer.length; i<l; i++) {
			ctx.lineTo(posXCal(i), posYCal(i));
			
			if (showLabels) ctx.fillText(this.buffer[i], posXCal(i), posYCal(i), this.mWidth * sWidth);
		}
		ctx.lineWidth = this.lineWidth;
		ctx.strokeStyle = this.lcolor;
		ctx.stroke();
		
		//title
		ctx.textAlign = "start";
		ctx.textBaseline = "bottom";
		ctx.font = (this.tFSize * sWidth) + "px " + this.font;
		ctx.globalAlpha = this.tAlpha;
		ctx.fillStyle = this.fcolor;
		ctx.fillText(this.title, 1, sSizeY + 1, this.tMWidth * sWidth);
		ctx.restore();
	}
}
const graph = (title="", buffer=[], font="Arial", fSize=10, fcolor="white", bcolor="black", lcolor="lime", pos=vec2(), size=vec2()) => new graph_(title, buffer, font, fSize, fcolor, bcolor, lcolor, pos, size);

const bttn_ = function(color="gray", hColor="lightgray", thisText="", font="Arial", fSize=10, fColor="white", pos=vec2(), size=vec2(), onPress=null, onHover=null) {
	this.color = color;
	this.hColor = hColor; //hovered color
	this.pColor = hColor; //pressed color
	this.text = thisText;
	this.font = font; //font style without the size
	this.fSize = fSize; //font size (separate from font for scaling)
	this.fColor = fColor; //font color
	this.pos = pos;
	this.size = size;
	this.onPress = onPress;
	this.onHover = onHover;
	this.mWidth = 100;
	this.alpha = 1;
	this.rot = 0;
	this.origin = null;
	this.sColor = null; //stroked bg color
	this.sHColor = null; //stroked hover bg color
	this.sPColor = null; //stroked pressed color
	this.comp = "source-over";
	this.filter = "none";
	
	let shadow = null;
	this.addShadow = s => shadow = s;
	
	let isPressed = false;
	
	this.draw = (scaleF, cPos) => {
		//set defaults
		this.rot = (this.rot + PI2) % PI2;
		ctx.globalCompositeOperation = this.comp;
		ctx.filter = this.filter;
		ctx.shadowColor = "";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
		if (shadow != null && en.renderer.getShadowEnable()) {
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offset.x;
			ctx.shadowOffsetY = shadow.offset.y;
		}
		
		const sPosX = this.pos.x * scaleF.x;
		const sPosY = this.pos.y * scaleF.y;
		const sSizeX = this.size.x * scaleF.x;
		const sSizeY = this.size.y * scaleF.y;
		const sWidth = Math.min(scaleF.x, scaleF.y);
		const touching = (mouse.pos.x >= cPos.x + sPosX && mouse.pos.x <= cPos.x + sPosX + sSizeX && mouse.pos.y >= cPos.y + sPosY && mouse.pos.y <= cPos.y + sPosY + sSizeY);
		
		ctx.save();
		if (this.origin != null) {
			ctx.translate(this.origin.x * scaleF.x, this.origin.y * scaleF.y);
			ctx.rotate(this.rot);
			ctx.translate(-this.origin.x * scaleF.x, -this.origin.y * scaleF.y);
		}
		
		ctx.translate(sPosX, sPosY);
		if (this.origin == null) ctx.rotate(this.rot);
		
		//bg
		ctx.globalAlpha = this.alpha;
		if (this.color != null) {
			ctx.fillStyle = (!touching) ? this.color : this.hColor;
			if (touching && mouse.bttn[0]) ctx.fillStyle = this.pColor;
			ctx.fillRect(0, 0, sSizeX, sSizeY);
		}
		
		if (this.sColor != null) {
			ctx.strokeStyle = (!touching) ? this.sColor : this.sHColor;
			if (touching && mouse.bttn[0]) ctx.fillStyle = this.sPColor;
			ctx.strokeRect(0, 0, sSizeX, sSizeY);
		}
		
		if (touching) {
			if (this.onHover != null) this.onHover();
			if (mouse.bttn[0] && !isPressed) {
				if (this.onPress != null) this.onPress();
				isPressed = true;
			}
		}
		
		if (!mouse.bttn[0]) {
			isPressed = false;
		}
		
		ctx.fillStyle = this.fColor;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = (this.fSize * sWidth) + "px " + this.font;
		ctx.fillText(this.text, sSizeX * 0.5, sSizeY * 0.5, this.mWidth * sWidth);
		
		ctx.restore();
	}
}
const bttn = (color="gray", hColor="lightgray", thisText="", font="Arial", fSize=10, fColor="white", pos=vec2(), size=vec2(), onPress=null, onHover=null) => new bttn_(color, hColor, thisText, font, fSize, fColor, pos, size, onPress, onHover);

const texBttn_ = function(img=null, hovered=vec2(), pressed=vec2(), srcSize=vec2(), pos=vec2(), size=vec2(), onPress=null, onHover=null) {
	this.img = img;
	this.hovered = hovered; //hovered source position
	this.pressed = pressed; //pressed source position
	this.srcSize = srcSize;
	this.pos = pos;
	this.size = size;
	this.onPress = onPress;
	this.onHover = onHover;
	this.alpha = 1;
	this.rot = 0;
	this.origin = null;
	this.comp = "source-over";
	this.filter = "none";
	
	let shadow = null;
	this.addShadow = s => shadow = s;
	
	let isPressed = false;
	let sourcePos = vec2();
	
	this.draw = (scaleF, cPos) => {
		//set defaults
		this.rot = (this.rot + PI2) % PI2;
		ctx.globalCompositeOperation = this.comp;
		ctx.filter = this.filter;
		ctx.shadowColor = "";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
		if (shadow != null && en.renderer.getShadowEnable()) {
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offset.x;
			ctx.shadowOffsetY = shadow.offset.y;
		}
		
		const sPosX = this.pos.x * scaleF.x;
		const sPosY = this.pos.y * scaleF.y;
		const sSizeX = this.size.x * scaleF.x;
		const sSizeY = this.size.y * scaleF.y;
		const touching = (mouse.pos.x >= cPos.x + sPosX && mouse.pos.x <= cPos.x + sPosX + sSizeX && mouse.pos.y >= cPos.y + sPosY && mouse.pos.y <= cPos.y + sPosY + sSizeY);
		
		ctx.save();
		if (this.origin != null) {
			ctx.translate(this.origin.x * scaleF.x, this.origin.y * scaleF.y);
			ctx.rotate(this.rot);
			ctx.translate(-this.origin.x * scaleF.x, -this.origin.y * scaleF.y);
		}
		
		ctx.translate(sPosX, sPosY);
		if (this.origin == null) ctx.rotate(this.rot);
		
		//bg
		ctx.globalAlpha = this.alpha;
		if (this.img != null && this.img.data.img != null) { //nothing to draw until the image has loaded
			if (touching) {
				sourcePos.set(this.hovered.x, this.hovered.y);
				if (mouse.bttn[0]) sourcePos.set(this.pressed.x, this.pressed.y);
			} else {
				sourcePos.set(0, 0);
			}
			ctx.drawImage(this.img.data.img, sourcePos.x, sourcePos.y, this.srcSize.x, this.srcSize.y, 0, 0, sSizeX, sSizeY);
		}
		
		if (touching) {
			if (this.onHover != null) this.onHover();
			if (mouse.bttn[0] && !isPressed) {
				if (this.onPress != null) this.onPress();
				isPressed = true;
			}
		}
		
		if (!mouse.bttn[0]) {
			isPressed = false;
		}
		
		ctx.restore();
	}
}
const texBttn = (img=null, hovered=vec2(), pressed=vec2(), srcSize=vec2(), pos=vec2(), size=vec2(), onPress=null, onHover=null) => new texBttn_(img, hovered, pressed, srcSize, pos, size, onPress, onHover);

const chkBox_ = function(img=null, srcSize=vec2(), pos=vec2(), size=vec2(), onChange=null) {
	this.img = (img == null) ? chkBoxTex : img;
	this.srcSize = (img == null) ? fill2(32) : srcSize;
	this.pos = pos;
	this.size = size;
	this.onChange = onChange;
	this.alpha = 1;
	this.rot = 0;
	this.origin = null;
	this.comp = "source-over";
	this.filter = "none";
	
	let shadow = null;
	this.addShadow = s => shadow = s;
	
	this.chk = false;
	let isPressed = false;
	let sourcePos = vec2();
	
	this.draw = (scaleF, cPos) => {
		//set defaults
		this.rot = (this.rot + PI2) % PI2;
		ctx.globalCompositeOperation = this.comp;
		ctx.filter = this.filter;
		ctx.shadowColor = "";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
		if (shadow != null && en.renderer.getShadowEnable()) {
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offset.x;
			ctx.shadowOffsetY = shadow.offset.y;
		}
		
		const sPosX = this.pos.x * scaleF.x;
		const sPosY = this.pos.y * scaleF.y;
		const sSizeX = this.size.x * scaleF.x;
		const sSizeY = this.size.y * scaleF.y;
		const touching = (mouse.pos.x >= cPos.x + sPosX && mouse.pos.x <= cPos.x + sPosX + sSizeX && mouse.pos.y >= cPos.y + sPosY && mouse.pos.y <= cPos.y + sPosY + sSizeY);
		
		ctx.save();
		if (this.origin != null) {
			ctx.translate(this.origin.x * scaleF.x, this.origin.y * scaleF.y);
			ctx.rotate(this.rot);
			ctx.translate(-this.origin.x * scaleF.x, -this.origin.y * scaleF.y);
		}
		
		ctx.translate(sPosX, sPosY);
		if (this.origin == null) ctx.rotate(this.rot);
		
		//bg
		ctx.globalAlpha = this.alpha;
		sourcePos.x = (this.chk) ? this.srcSize.x : 0;
		sourcePos.y = (touching) ? this.srcSize.y : 0;
		ctx.drawImage(this.img.data.img, sourcePos.x, sourcePos.y, this.srcSize.x, this.srcSize.y, 0, 0, sSizeX, sSizeY);
		
		if (touching && mouse.bttn[0] && !isPressed) {
			this.chk = !this.chk;
			if (this.onChange != null) this.onChange(this.chk);
			isPressed = true;
		}
	
		if (!mouse.bttn[0]) {
			isPressed = false;
		}
		
		ctx.restore();
	}
}
const chkBox = (img=null, srcSize=vec2(), pos=vec2(), size=vec2(), onChange=null) => new chkBox_(img, srcSize, pos, size, onChange);

const rSlider_ = function(val=0, bColor="gray", pColor="lightgray", gColor="teal", hGColor="lightblue", pGColor="blue", pos=vec2(), size=vec2(), onChange=null) {
	this.val = val; //0-100
	this.bColor = bColor; //background color
	this.pColor = pColor; //"progress" color
	this.gColor = gColor; //grabber color (null == no grabber. can be used as progress bar)
	this.hGColor = hGColor; //grabber highlight color
	this.pGColor = pGColor; //pressed grabber color
	this.pos = pos;
	this.size = size;
	this.onChange = onChange;
	this.alpha = 1;
	this.rot = 0;
	this.origin = null;
	this.comp = "source-over";
	this.filter = "none";
	this.perc = 2;
	
	let shadow = null;
	this.addShadow = s => shadow = s;
	
	this.ratio = 0;
	let touching = false;
	let isPressed = false;
	
	this.draw = (scaleF, cPos) => {
		//set defaults
		this.val = clamp(this.val, 0, 100);
		this.ratio = parseFloat((this.val / 100).toFixed(this.perc));
		this.rot = (this.rot + PI2) % PI2;
		ctx.globalCompositeOperation = this.comp;
		ctx.filter = this.filter;
		ctx.shadowColor = "";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
		if (shadow != null && en.renderer.getShadowEnable()) {
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offset.x;
			ctx.shadowOffsetY = shadow.offset.y;
		}
		
		const sPosX = this.pos.x * scaleF.x;
		const sPosY = this.pos.y * scaleF.y;
		const sSizeX = this.size.x * scaleF.x;
		const sSizeY = this.size.y * scaleF.y;
		
		ctx.save();
		if (this.origin != null) {
			ctx.translate(this.origin.x * scaleF.x, this.origin.y * scaleF.y);
			ctx.rotate(this.rot);
			ctx.translate(-this.origin.x * scaleF.x, -this.origin.y * scaleF.y);
		}
		
		ctx.translate(sPosX, sPosY);
		if (this.origin == null) ctx.rotate(this.rot);
		
		
		ctx.globalAlpha = this.alpha;
		
		ctx.fillStyle = this.bColor;
		ctx.fillRect(0, 0, sSizeX, sSizeY);
		
		const posX = (sSizeX - sSizeY) * this.ratio;
		const posY = sSizeY / 2;
		
		if (this.gColor != null) {
			touching = (mouse.pos.x >= cPos.x + sPosX + posX && mouse.pos.x <= cPos.x + sPosX + posX + sSizeY && mouse.pos.y >= cPos.y + sPosY && mouse.pos.y <= cPos.y + sPosY + sSizeY);
			
			if (touching && mouse.bttn[0] && !isPressed) {
				isPressed = true;
				mouseOwner = this;
			}
			
			if (isPressed) {
				if (!mouse.bttn[0]) isPressed = false;
				
				this.val = (mouse.pos.x - (cPos.x + sPosX) - (sSizeY * 0.5)) / (sSizeX - sSizeY) * 100;
				if (this.onChange != null) this.onChange(this.ratio);
			}
		}
		
		ctx.beginPath();
		ctx.moveTo(0, posY);
		ctx.lineTo(sSizeX * this.ratio, posY);
		ctx.lineWidth = sSizeY;
		ctx.strokeStyle = this.pColor;
		ctx.stroke();
		
		if (this.gColor != null) {
			ctx.fillStyle = (touching) ? this.hGColor : this.gColor;
			if (touching && mouse.bttn[0]) ctx.fillStyle = this.pGColor;
			ctx.fillRect(posX, 0, sSizeY, sSizeY);
		}
		ctx.restore();
	}
}
const rSlider = (val=0, bColor="gray", pColor="lightgray", gColor="teal", hGColor="lightblue", pGColor="blue", pos=vec2(), size=vec2(), onChange=null) => new rSlider_(val, bColor, pColor, gColor, hGColor, pGColor, pos, size, onChange);

const txtBox_ = function(txt="", font="Arial", fSize=10, color="white", pos=vec2(), size=vec2(), lineSpacing=2, hideScrollBar=false) {
	this.txt = txt;
	this.font = font;
	this.fSize = fSize;
	this.color = color;
	this.pos = pos;
	this.size = size;
	this.lineSpacing = lineSpacing;
	this.hideScrollBar = hideScrollBar;
	this.alpha = 1;
	this.rot = 0;
	this.origin = null;
	this.sColor = null;
	this.comp = "source-over";
	this.filter = "none";

	this.tabWidth_px = null;
	this.tabWidth_txt = "    ";

	this.debug = false;

	//Scrolling (in unscaled px). Mouse wheel scrolls while hovered, the bar can be dragged
	this.scroll = 0;
	this.scrollSpeed = 3; //lines per wheel tick
	this.barWidth = 6;
	this.barColor = "rgba(255, 255, 255, 0.15)";
	this.thumbColor = "rgba(255, 255, 255, 0.4)";
	this.thumbHColor = "rgba(255, 255, 255, 0.7)"; //hovered/dragged thumb color

	let shadow = null;
	this.addShadow = s => shadow = s;

	let lines = [];
	this.getLines = () => lines;

	this.getLineHeight = () => this.fSize + this.lineSpacing;
	this.getMaxScroll = () => Math.max(0, lines.length * this.getLineHeight() - this.size.y);
	this.scrollTo = (px=0) => this.scroll = clamp(px, 0, this.getMaxScroll());
	this.scrollToEnd = () => this.scroll = this.getMaxScroll();

	this.splitWord = (word, maxWidth) => {
		let left = "";
		let right = word;

		for (let i = 1; i <= word.length; i++) {
			let test = word.slice(0, i) + "-";
			if (ctx.measureText(test).width > maxWidth) {
				left = word.slice(0, i - 1) + "-";
				right = word.slice(i - 1);
				break;
			}
		}

		return { left, right };
	}

	//Wraps txt into lines no wider than maxWidth (measured with the current ctx.font)
	this.genText = (maxWidth=this.size.x) => {
		lines = [];

		let words = this.txt.split(/(\n|\t| )/);
		let wordIndex = 0;

		let tabSize = (this.tabWidth_px != null) ? this.tabWidth_px : ctx.measureText(this.tabWidth_txt).width;

		while (wordIndex < words.length) {
			let line = "";
			const startIndex = wordIndex;
			const startWord = words[wordIndex];

			while (wordIndex < words.length) {
				let word = words[wordIndex];

				if (word === "\n") {
					wordIndex++;
					break;
				}

				if (word === "\t") {
					let lineWidth = ctx.measureText(line).width;
					let nextTab = Math.ceil(lineWidth / tabSize + 1) * tabSize;

					let spaceWidth = ctx.measureText(" ").width;
					let spacesNeeded = Math.max(
						1,
						Math.round((nextTab - lineWidth) / spaceWidth)
					);

					let tabSpaces = " ".repeat(spacesNeeded);
					let testTabLine = line + tabSpaces;

					if (ctx.measureText(testTabLine).width <= maxWidth) {
						line = testTabLine;
						wordIndex++;
						continue;
					}

					break;
				}

				if (word === " " && !line) {
					wordIndex++;
					continue;
				}

				let testLine = line + word;
				let testWidth = ctx.measureText(testLine).width;

				if (testWidth <= maxWidth) {
					line = testLine;
					wordIndex++;
					continue;
				}

				let wordWidth = ctx.measureText(word).width;
				if (line && wordWidth <= maxWidth) break;

				if (word !== " ") {
					let remainingWidth = maxWidth - ctx.measureText(line).width;
					let splitWidth = line ? remainingWidth : maxWidth;

					let { left, right } = this.splitWord(word, splitWidth);
					if (!left) break;

					line += left;
					words[wordIndex] = right;
				}

				break;
			}

			//Nothing fit (box narrower than one character), so force one character to keep going
			if (wordIndex === startIndex && words[wordIndex] === startWord && line === "") {
				line = startWord.charAt(0);
				words[wordIndex] = startWord.slice(1);
				if (words[wordIndex] === "") wordIndex++;
			}

			lines.push(line);
		}
	};

	//Lines are re-wrapped only when something that affects wrapping changes
	let oldTxt = null;
	let oldFont = null;
	let oldFSize = null;
	let oldSizeX = null;
	let oldSizeY = null;
	let oldLineSpacing = null;
	let oldHideBar = null;
	let oldBarWidth = null;
	let oldTabPx = null;
	let oldTabTxt = null;

	const needsWrap = () => (
		this.txt !== oldTxt || this.font !== oldFont || this.fSize !== oldFSize ||
		this.size.x !== oldSizeX || this.size.y !== oldSizeY || this.lineSpacing !== oldLineSpacing ||
		this.hideScrollBar !== oldHideBar || this.barWidth !== oldBarWidth ||
		this.tabWidth_px !== oldTabPx || this.tabWidth_txt !== oldTabTxt
	);

	const wrap = () => {
		this.genText(this.size.x);

		//Leave room for the scroll bar if the text overflows
		if (!this.hideScrollBar && this.getMaxScroll() > 0) this.genText(this.size.x - this.barWidth - 2);

		oldTxt = this.txt;
		oldFont = this.font;
		oldFSize = this.fSize;
		oldSizeX = this.size.x;
		oldSizeY = this.size.y;
		oldLineSpacing = this.lineSpacing;
		oldHideBar = this.hideScrollBar;
		oldBarWidth = this.barWidth;
		oldTabPx = this.tabWidth_px;
		oldTabTxt = this.tabWidth_txt;
	}

	let wasDown = false;
	let dragging = false;
	let grabOffset = 0;

	this.draw = (scaleF, cPos) => {
		//set defaults
		this.rot = (this.rot + PI2) % PI2;
		ctx.globalCompositeOperation = this.comp;
		ctx.filter = this.filter;
		ctx.shadowColor = "";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
		if (shadow != null && en.renderer.getShadowEnable()) {
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offset.x;
			ctx.shadowOffsetY = shadow.offset.y;
		}
		ctx.textAlign = "start";
		ctx.textBaseline = "top";
		ctx.globalAlpha = this.alpha;

		//Everything below is in unscaled units, drawn under ctx.scale(sMin)
		const sMin = Math.min(scaleF.x, scaleF.y);
		ctx.font = this.fSize + "px " + this.font;

		if (needsWrap()) wrap();

		const lineH = this.getLineHeight();
		const maxScroll = this.getMaxScroll();
		const hasBar = (!this.hideScrollBar && maxScroll > 0);

		//Mouse in local (unscaled) coords
		const sPosX = cPos.x + this.pos.x * scaleF.x;
		const sPosY = cPos.y + this.pos.y * scaleF.y;
		const mx = (mouse.pos.x - sPosX) / sMin;
		const my = (mouse.pos.y - sPosY) / sMin;
		const hovered = (mx >= 0 && mx <= this.size.x && my >= 0 && my <= this.size.y);

		if (hovered && mouse.wheel != 0) this.scroll += mouse.wheel * lineH * this.scrollSpeed;

		const thumbH = hasBar ? Math.max(10, this.size.y * this.size.y / (lines.length * lineH)) : 0;
		const trackX = this.size.x - this.barWidth;
		let onThumb = false;

		if (hasBar) {
			const thumbY = (this.scroll / maxScroll) * (this.size.y - thumbH);
			const onBar = (hovered && mx >= trackX);
			onThumb = (onBar && my >= thumbY && my <= thumbY + thumbH);

			//Grab the thumb where it was clicked, or center it on the click if the track was clicked
			if (mouse.bttn[0] && !wasDown && onBar) {
				dragging = true;
				mouseOwner = this;
				grabOffset = onThumb ? my - thumbY : thumbH * 0.5;
			}

			if (dragging) this.scroll = (my - grabOffset) / (this.size.y - thumbH) * maxScroll;
		}
		if (!mouse.bttn[0] || !hasBar) dragging = false;
		wasDown = mouse.bttn[0];

		this.scroll = clamp(this.scroll, 0, maxScroll);

		ctx.save();
		if (this.origin != null) {
			ctx.translate(this.origin.x * scaleF.x, this.origin.y * scaleF.y);
			ctx.rotate(this.rot);
			ctx.translate(-this.origin.x * scaleF.x, -this.origin.y * scaleF.y);
		}

		ctx.translate(this.pos.x * scaleF.x, this.pos.y * scaleF.y);
		if (this.origin == null) ctx.rotate(this.rot);
		ctx.scale(sMin, sMin);

		if (this.debug) {
			ctx.strokeStyle = "lime";
			ctx.strokeRect(0, 0, this.size.x, this.size.y);
		}

		ctx.beginPath();
		ctx.rect(0, 0, this.size.x, this.size.y);
		ctx.clip();

		//Only draw the lines that are in view
		const textW = hasBar ? trackX - 2 : this.size.x;
		const first = Math.max(0, Math.floor(this.scroll / lineH));
		const last = Math.min(lines.length, Math.ceil((this.scroll + this.size.y) / lineH));

		for (let i=first; i<last; i++) {
			const y = i * lineH - this.scroll;

			if (this.color != null) {
				ctx.fillStyle = this.color;
				ctx.fillText(lines[i], 0, y, textW);
			}

			if (this.sColor != null) {
				ctx.strokeStyle = this.sColor;
				ctx.strokeText(lines[i], 0, y, textW);
			}
		}

		if (hasBar) {
			ctx.fillStyle = this.barColor;
			ctx.fillRect(trackX, 0, this.barWidth, this.size.y);

			ctx.fillStyle = (onThumb || dragging) ? this.thumbHColor : this.thumbColor;
			ctx.fillRect(trackX, (this.scroll / maxScroll) * (this.size.y - thumbH), this.barWidth, thumbH);
		}
		ctx.restore();
	}
}
const txtBox = (txt="", font="Arial", fSize=10, color="white", pos=vec2(), size=vec2(), lineSpacing=2, hideScrollBar=false) => new txtBox_(txt, font, fSize, color, pos, size, lineSpacing, hideScrollBar);

//Single line text input. Click to focus, Escape or clicking elsewhere unfocuses.
//Keys: arrows/Home/End move, Backspace/Delete (Ctrl = whole word), Ctrl+V pastes, Enter calls onSubmit
const inputBox_ = function(txt="", font="Arial", fSize=10, color="white", pos=vec2(), size=vec2(), placeholder="", onSubmit=null, onChange=null) {
	this.txt = txt;
	this.font = font;
	this.fSize = fSize;
	this.color = color;
	this.pos = pos;
	this.size = size;
	this.placeholder = placeholder;
	this.onSubmit = onSubmit;
	this.onChange = onChange;
	this.pColor = "gray"; //placeholder color
	this.bgColor = "rgba(0, 0, 0, 0.5)";
	this.bColor = "gray"; //border color
	this.fBColor = "white"; //focused border color
	this.caretColor = "white";
	this.padding = 3;
	this.maxLength = Infinity;
	this.allowedChars = null; //regex a typed/pasted character has to match, e.g. /[0-9]/ (null = anything)
	this.alpha = 1;
	this.rot = 0;
	this.origin = null;
	this.comp = "source-over";
	this.filter = "none";

	let shadow = null;
	this.addShadow = s => shadow = s;

	this.caret = txt.length; //caret index in txt
	this.lastDraw = 0;

	let scrollX = 0;
	let wasDown = false;
	let blinkStart = 0;

	this.isFocused = () => getFocusedInput() === this;
	this.focus = () => {
		focusedInput = this;
		this.lastDraw = performance.now();
		blinkStart = performance.now();
	}
	this.blur = () => {
		if (focusedInput === this) focusedInput = null;
	}

	const changed = () => {
		blinkStart = performance.now();
		if (this.onChange != null) this.onChange(this.txt);
	}

	this.insert = (s="") => {
		s = s.replace(/[\r\n\t]+/g, " ");
		if (this.allowedChars != null) s = [...s].filter(ch => this.allowedChars.test(ch)).join("");
		s = s.slice(0, Math.max(0, this.maxLength - this.txt.length));
		if (s === "") return;

		this.caret = clamp(this.caret, 0, this.txt.length);
		this.txt = this.txt.slice(0, this.caret) + s + this.txt.slice(this.caret);
		this.caret += s.length;
		changed();
	}

	//Index of the start of the word left/right of i (for Ctrl+arrows and Ctrl+Backspace/Delete)
	const wordLeft = (i) => {
		while (i > 0 && this.txt[i-1] === " ") i--;
		while (i > 0 && this.txt[i-1] !== " ") i--;
		return i;
	}
	const wordRight = (i) => {
		while (i < this.txt.length && this.txt[i] !== " ") i++;
		while (i < this.txt.length && this.txt[i] === " ") i++;
		return i;
	}

	this.onKey = (e) => {
		if (e.isComposing) return;

		this.caret = clamp(this.caret, 0, this.txt.length);
		const ctrl = (e.ctrlKey || e.metaKey);

		switch (e.key) {
			case "ArrowLeft":
				this.caret = ctrl ? wordLeft(this.caret) : Math.max(0, this.caret - 1);
			break;
			case "ArrowRight":
				this.caret = ctrl ? wordRight(this.caret) : Math.min(this.txt.length, this.caret + 1);
			break;
			case "Home":
				this.caret = 0;
			break;
			case "End":
				this.caret = this.txt.length;
			break;
			case "Backspace": {
				const from = ctrl ? wordLeft(this.caret) : Math.max(0, this.caret - 1);
				if (from == this.caret) break;
				this.txt = this.txt.slice(0, from) + this.txt.slice(this.caret);
				this.caret = from;
				changed();
			}
			break;
			case "Delete": {
				const to = ctrl ? wordRight(this.caret) : Math.min(this.txt.length, this.caret + 1);
				if (to == this.caret) break;
				this.txt = this.txt.slice(0, this.caret) + this.txt.slice(to);
				changed();
			}
			break;
			case "Enter":
				if (this.onSubmit != null) this.onSubmit(this.txt);
			break;
			case "Escape":
				this.blur();
			break;
			default:
				if (ctrl && !e.altKey && e.key.toLowerCase() == "v") {
					this.insert(gui.Clipboard.get().get("text") || "");
				} else if (e.key.length == 1 && (!ctrl || e.altKey)) {
					//Ctrl+Alt is AltGr on some layouts, which types characters
					this.insert(e.key);
				} else {
					return;
				}
		}

		blinkStart = performance.now();
		e.preventDefault();
	}

	//Caret index closest to x (unscaled px from the text start)
	const indexAt = (x) => {
		let best = 0;
		let bestDist = Infinity;
		for (let i=0; i<=this.txt.length; i++) {
			const dist = Math.abs(ctx.measureText(this.txt.slice(0, i)).width - x);
			if (dist < bestDist) {
				bestDist = dist;
				best = i;
			}
		}
		return best;
	}

	this.draw = (scaleF, cPos) => {
		//set defaults
		this.rot = (this.rot + PI2) % PI2;
		ctx.globalCompositeOperation = this.comp;
		ctx.filter = this.filter;
		ctx.shadowColor = "";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = 0;
		if (shadow != null && en.renderer.getShadowEnable()) {
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offset.x;
			ctx.shadowOffsetY = shadow.offset.y;
		}
		ctx.textAlign = "start";
		ctx.textBaseline = "middle";
		ctx.globalAlpha = this.alpha;

		this.lastDraw = performance.now();

		//Everything below is in unscaled units, drawn under ctx.scale(sMin)
		const sMin = Math.min(scaleF.x, scaleF.y);
		ctx.font = this.fSize + "px " + this.font;

		const sPosX = cPos.x + this.pos.x * scaleF.x;
		const sPosY = cPos.y + this.pos.y * scaleF.y;
		const mx = (mouse.pos.x - sPosX) / sMin;
		const my = (mouse.pos.y - sPosY) / sMin;
		const hovered = (mx >= 0 && mx <= this.size.x && my >= 0 && my <= this.size.y);

		//Focus on click inside (placing the caret), unfocus on click outside
		if (mouse.bttn[0] && !wasDown) {
			if (hovered) {
				this.focus();
				mouseOwner = this;
				this.caret = indexAt(mx - this.padding + scrollX);
			} else {
				this.blur();
			}
		}
		wasDown = mouse.bttn[0];

		const focused = this.isFocused();

		//Scroll horizontally to keep the caret in view
		this.caret = clamp(this.caret, 0, this.txt.length);
		const textW = this.size.x - this.padding * 2;
		const caretX = ctx.measureText(this.txt.slice(0, this.caret)).width;
		const fullW = ctx.measureText(this.txt).width;
		if (caretX - scrollX > textW) scrollX = caretX - textW;
		if (caretX - scrollX < 0) scrollX = caretX;
		scrollX = clamp(scrollX, 0, Math.max(0, fullW - textW));

		ctx.save();
		if (this.origin != null) {
			ctx.translate(this.origin.x * scaleF.x, this.origin.y * scaleF.y);
			ctx.rotate(this.rot);
			ctx.translate(-this.origin.x * scaleF.x, -this.origin.y * scaleF.y);
		}

		ctx.translate(this.pos.x * scaleF.x, this.pos.y * scaleF.y);
		if (this.origin == null) ctx.rotate(this.rot);
		ctx.scale(sMin, sMin);

		if (this.bgColor != null) {
			ctx.fillStyle = this.bgColor;
			ctx.fillRect(0, 0, this.size.x, this.size.y);
		}

		const border = focused ? this.fBColor : this.bColor;
		if (border != null) {
			ctx.strokeStyle = border;
			ctx.lineWidth = 1;
			ctx.strokeRect(0.5, 0.5, this.size.x - 1, this.size.y - 1);
		}

		ctx.beginPath();
		ctx.rect(this.padding, 0, textW, this.size.y);
		ctx.clip();

		const midY = this.size.y * 0.5;

		if (this.txt === "") {
			if (this.placeholder !== "" && this.pColor != null) {
				ctx.fillStyle = this.pColor;
				ctx.fillText(this.placeholder, this.padding, midY);
			}
		} else if (this.color != null) {
			ctx.fillStyle = this.color;
			ctx.fillText(this.txt, this.padding - scrollX, midY);
		}

		//Caret blinks every 500ms, restarting on each key press
		if (focused && ((performance.now() - blinkStart) % 1000) < 500) {
			ctx.fillStyle = this.caretColor;
			ctx.fillRect(this.padding + caretX - scrollX, midY - this.fSize * 0.5, 1, this.fSize);
		}

		ctx.restore();
	}
}
const inputBox = (txt="", font="Arial", fSize=10, color="white", pos=vec2(), size=vec2(), placeholder="", onSubmit=null, onChange=null) => new inputBox_(txt, font, fSize, color, pos, size, placeholder, onSubmit, onChange);

//Engine
const engine = function() {
	const configPath = fPath("engine", "default.cfg");
	this.config = null;
	
	this.isPaused = false;
	this.gs = 0;
	
	this.keyBinder = new keyBinder();
	this.gamepads = new gamepadMg();
	this.screenMg = new screenMg();
	this.renderer = new renderer();
	this.offScreenMg = new offScreenMg();
	this.timers = new timerMg();
	this.updater = new updater();
	
	this.showPerfMenu = false;
	
	this.fps = 0;
	this.dt = 0;
	this.frameTime = 0;
	
	this.init = () => {
		this.config = resourceLoader(configPath, id("default.cfg"), 4).data;
		if (this.config != null) {
			//Setup window
			win.title = this.config.game_name;
			
			this.keyBinder.init();
			this.gamepads.init();
			
			//Setup screen manager
			this.screenMg.setDRes(this.config.default_resolution);
			this.screenMg.setRenderMode(this.config.engine_crisp_edges);
			this.screenMg.setKeepAspect(this.config.engine_keep_aspect);
			this.screenMg.init();
			
			//Setup misc
			document.body.style.userSelect = "none";
			document.body.allow = "clipboard-read; clipboard-write";
			document.documentElement.style.fontFamily = this.config.default_font;

			//Setup renderer
			this.renderer.setImgSmooth(this.config.engine_img_smooth);
			this.renderer.setLayerAmount(this.config.engine_render_layers);
			this.renderer.setShadowEnable(this.config.enable_shadows);
			this.renderer.init();
			this.updater.addUpdate(this.timers.update, id("timers", ["engine"]));
			
			//Load engine plug-ins
			for (let i=0;i<this.config.engine_modules.length;i++) resourceLoader(this.config.engine_modules[i], id(this.config.engine_modules[i].file), 2);
			
			//Generate the sin and cos lookup table
			lutSize = this.config.engine_lut_size;
			lutMask = lutSize - 1;
			sinLUT = new Float32Array(lutSize);
			cosLUT = new Float32Array(lutSize);

			const step = PI2 / lutSize;

			for (let i = 0; i < this.config.engine_lut_size; i++) {
				const a = i * step;
				sinLUT[i] = Math.sin(a);
				cosLUT[i] = Math.cos(a);
			}
			
			//Load main game script
			resourceLoader(this.config.game_path, id(this.config.game_path.file), 2);
			
			//Inits updater
			this.updater.init(this.config.engine_render_fps);
		}
		//FPS updater
		setInterval(() => {
			//Fps tracking
			this.fps = this.renderer.frameCount;
			this.renderer.fpsGraph.buffer.push(this.fps);
			this.renderer.frameCount = 0;
			
			//Frame Time tracking
			this.frameTime = this.renderer.frameTime;
			this.renderer.ftGraph.buffer.push(this.frameTime);
		}, 1000);
	}
	
	//Pass out to reuse an object instead of allocating one per call
	this.getDelta = (rot, out=null) => {
		rot %= PI2;
		if (rot < 0) rot += PI2;

		const index = (rot / PI2) * lutSize;
		const whole = index | 0;
		const t = index - whole;
		//An angle a hair under PI2 can round up to lutSize, so wrap this index too
		const i0 = whole & lutMask;
		const i1 = (i0 + 1) & lutMask;

		if (out == null) out = {"sin": 0, "cos": 0};
		out.sin = sinLUT[i0] + (sinLUT[i1] - sinLUT[i0]) * t;
		out.cos = cosLUT[i0] + (cosLUT[i1] - cosLUT[i0]) * t;
		return out;
	}
}
const en = new engine();
en.init();

//Keybinds
en.keyBinder.addKey("Perf", "Backslash", () => {
	en.showPerfMenu = !en.showPerfMenu;
}, true);

//Surface engine globals
const addUpdate = (func=null, thisId=id("not initialized")) => en.updater.addUpdate(func, thisId);
const delUpdate = (thisId=id(), t=0, strict=false) => en.updater.deleteUpdate(thisId, t, strict);
const screen = en.screenMg.screen;
const ctx =  en.screenMg.ctx;
const addObj = (obj=null, mode=0, index=0) => en.renderer.addObject(obj, mode, index);
const lookupObj = (uid="") => en.renderer.objectLookup.get(uid);
const deleteMarked = () => en.renderer.deleteMarked();
const deleteByName = (name="") => en.renderer.deleteByName(name);
const deleteByTag = (tag="") => en.renderer.deleteByTag(tag);
const findByName = (name="", result=[]) => en.renderer.findByName(name, result);
const findByTag = (tag="", result=[]) => en.renderer.findByTag(tag, result);
const firstByName = (name="") => en.renderer.firstByName(name);












