//Homeworld Takedown Classic, running on Evil Engine
const version = "V0.7.0"; //keep in step with package.json

/*
	The old game was made for an 800x500 screen. The game still works in those units (the playfield is 800x390,
	the HUD is below it) and everything is drawn S times bigger, so text and menus stay sharp
*/
const S = 2;
//The game runs at a fixed 100 ticks a second like the old version, so every speed below is per tick
const tickRate = 100;

/*
	Saved data. Values are JSON in localStorage, using the old version's keys where there was one
*/
const save = {
	"get": (key, def=null) => {
		try {
			const raw = localStorage.getItem(key);
			return (raw == null) ? def : JSON.parse(raw);
		} catch (e) {
			return def;
		}
	},
	"set": (key, val) => {
		try {
			localStorage.setItem(key, JSON.stringify(val));
		} catch (e) {}
	},
	"num": (key, def=0, min=-Infinity, max=Infinity) => {
		const v = Number(save.get(key, def));
		return isNaN(v) ? def : clamp(v, min, max);
	},
	"bool": (key, def=false) => {
		const v = save.get(key, def);
		return (typeof v == "boolean") ? v : def;
	}
};

//Options (Settings > Options). Each one is saved under its old key and applied right away
const options = new function() {
	const defs = {
		"musicVolume": {"key": "MusicVol", "def": 15, "min": 0, "max": 100},
		"sfxVolume": {"key": "SoundFXVol", "def": 50, "min": 0, "max": 100},
		"muted": {"key": "Muted", "def": false},
		"muteShooting": {"key": "MuteShooting_", "def": false},
		"muteLowAmmo": {"key": "MuteLAmmo_", "def": false},
		"muteExplosion": {"key": "MuteExplosion_", "def": false},
		"imageSmoothing": {"key": "ImageSmoothing", "def": false},
		"playerShadows": {"key": "PlayerShadows", "def": true},
		"levelShadows": {"key": "LevelShadows", "def": true},
		"uiShadows": {"key": "UserInterfaceShadows", "def": true},
		"animatedSprites": {"key": "AnimatedSprites_", "def": true},
		"healthBars": {"key": "HealthBars", "def": true},
		"showFPS": {"key": "ShowFPSCounter_", "def": false}
	};
	for (const [name, d] of Object.entries(defs)) {
		this[name] = (typeof d.def == "boolean") ? save.bool(d.key, d.def) : save.num(d.key, d.def, d.min, d.max);
	}

	this.set = (name, val) => {
		this[name] = val;
		save.set(defs[name].key, val);
		this.apply();
	}

	this.apply = () => en.renderer.setImgSmooth(this.imageSmoothing ? 3 : 0);
}();
options.apply();

/*
	Unlockable ships and weapons, saved under the old keys.
	The Saint Patrick's Day event that gave ship #6 and its Lucky weapon is gone, so those only come from old saves
*/
const unlocks = new function() {
	const today = new Date();
	const keys = {"christmasShip": "Cs", "bossShip": "Ms", "deathShip": "Es", "luckyShip": "Ps", "luckyWeapon": "Pw"};
	for (const [name, key] of Object.entries(keys)) this[name] = save.num(key, 0) == 1;

	this.unlock = (name) => {
		if (this[name]) return;
		this[name] = true;
		save.set(keys[name], 1);
	}
	//Ship #3 unlocks by playing in December
	if (today.getMonth() == 11) this.unlock("christmasShip");
	//The Cube weapon can only be found from September 11th to the 29th
	this.cubeSeason = today.getMonth() == 8 && today.getDate() >= 11 && today.getDate() < 30;
}();

//Assets
const imagePath = "Images";
const loadImg = (file, name) => resourceLoader(fPath(imagePath, file), id(name, ["htd", "image"]), 0);
const loadSound = (dir, file, name) => resourceLoader(fPath("Audio/" + dir, file), id(name, ["htd", "audio"]), 1);
const assets = {
	"ships": [1, 2, 3, 4, 5, 6].map(n => loadImg("Player_Ship_" + n + "_Sprite_Sheet.png", "ship_" + n)),
	"bullets": [1, 2, 3, 4, 5].map(n => loadImg("Bullet_" + n + ".png", "bullet_" + n)),
	"enemies": [1, 2, 3, 4, 5].map(n => loadImg("Enemy_" + n + "_Sprite_Sheet.png", "enemy_" + n)),
	"enemyBullet": loadImg("Enemy_Bullet_1.png", "enemy_bullet"),
	"boss": loadImg("Boss_1_Sprite_Sheet.png", "boss_1"),
	"bossShielded": loadImg("Boss_1_Sheilded_Sprite_Sheet.png", "boss_1_shielded"),
	"bossBullet": loadImg("Boss_Bullet_1.png", "boss_1_bullet"),
	"titleScreen": loadImg("Title_Card.png", "title_screen"),
	"deathScreen": loadImg("Death_Screen.png", "death_screen"),
	"endScreen": loadImg("End_Screen.png", "end_screen"),
	"lowHealth": loadImg("Low_Health_Border.png", "low_health"),
	"warpZone": loadImg("Warp_Zone_Background.png", "warp_zone"),
	"earth": loadImg("Earth.png", "earth"),
	"cabinsBG": loadImg("Wave_1-4_Background.png", "cabins_background"),
	"cabinsBorder": loadImg("Wave_1-4_Border.png", "cabins_border"),
	"platform": loadImg("Platform.png", "platform"),
	"trailerParkBG": loadImg("Wave_5-7_Background.png", "trailer_park_background"),
	"ammoCrate": loadImg("Ammo_Crate_1.png", "ammo_crate"),
	"healthCrate": loadImg("Health_Crate_1.png", "health_crate"),
	"floors": [1, 2, 3].map(n => loadImg("Floor_" + n + ".png", "house_floor_" + n)),
	"roofs": [1, 2, 3].map(n => loadImg("Roof_" + n + ".png", "house_roof_" + n)),
	"burntHouse": loadImg("Burnt_House.png", "burnt_house"),
	"tree": loadImg("Tree_1.png", "tree"),
	"plantBox": loadImg("Plant_Box.png", "plant_box"),
	"muteIcon": loadImg("Sound_ON_OFF_UI.png", "mute_icon"),
	"explosion": [1, 2, 3, 4, 5, 6, 7].map(n => loadImg("Explosion_Frame_" + n + ".png", "explosion_frame_" + n)),
	"hiddenShip": loadImg("Hidden_Ship.png", "hidden_ship"),
	"highlight": loadImg("Highlight.png", "highlight")
};
const sounds = {
	"music": {
		"title": loadSound("Music", "HT_Title_Screen.wav", "music_title"),
		"warpZone": loadSound("Music", "HT_Warp_Zone.wav", "music_warp_zone"),
		"level1": loadSound("Music", "HT_LEVEL_1.wav", "music_level_1"),
		"level2": loadSound("Music", "HT_LEVEL_2.wav", "music_level_2"),
		"boss": loadSound("Music", "HT_BOSS_1.wav", "music_boss_1"),
		"upgrade": loadSound("Music", "HT_Upgrade_Menu.wav", "music_upgrade_menu"),
		"death": loadSound("Music", "HT_Death_Screen.wav", "music_death")
	},
	"fire": loadSound("Sound Effects", "Primary_Weapon.wav", "sfx_fire"),
	"lowAmmo": loadSound("Sound Effects", "Low_Ammo_Sound.wav", "sfx_low_ammo"),
	"explosion": loadSound("Sound Effects", "Explosion.wav", "sfx_explosion")
};
//Images still loading (sounds can finish later, they start once they're ready)
const assetsLoaded = () => {
	const all = [];
	const walk = (v) => {
		if (Array.isArray(v)) v.forEach(walk);
		else if (v.type == "Image") all.push(v);
		else for (const k in v) walk(v[k]);
	};
	walk(assets);
	return all.every(r => r.loaded || r.error);
}

/*
	Music and sound effects. One song plays at a time (it loops); the old game restarted a song whenever it came back
*/
const audio = new function() {
	let song = "";
	let songHandle = null;
	const loops = {}; //sound name -> handle, for looping sound effects
	let lastFire = null;

	//Browsers (the web build) keep audio suspended until the player presses something; the title song starts before that
	for (const e of ["keydown", "mousedown", "touchstart"]) window.addEventListener(e, () => {
		if (getAudioCtx().state == "suspended") getAudioCtx().resume();
	});

	const musicVolume = () => options.muted ? 0 : options.musicVolume / 100;
	//The old sliders went to 1/3 volume for sound effects
	const sfxVolume = (muteOption) => (options.muted || options[muteOption]) ? 0 : options.sfxVolume / 300;

	//Call every frame with the song that should be playing ("" for none)
	this.music = (name) => {
		if (name != song) {
			if (songHandle != null) songHandle.stop();
			songHandle = null;
			song = name;
		}
		if (song != "" && songHandle == null) songHandle = sounds.music[song].play(musicVolume(), true);
		if (songHandle != null) songHandle.setVolume(musicVolume());
	}
	//A new shot cuts off the last one's sound, like before
	this.fire = () => {
		if (lastFire != null) lastFire.stop();
		lastFire = sounds.fire.play(sfxVolume("muteShooting"));
	}
	//Looping sound effects: call every frame with whether it should be playing
	this.loop = (name, on, muteOption) => {
		let h = loops[name];
		if (on && h == null) h = loops[name] = sounds[name].play(sfxVolume(muteOption), true);
		if (!on && h != null) {
			h.stop();
			h = loops[name] = null;
		}
		if (h != null) h.setVolume(sfxVolume(muteOption));
	}
}();

/*
	Controls (Settings > Controls). Keyboard codes are KeyboardEvent.code values, saved as "Keybind_<name>".
	Controller buttons are saved as "Pad_<name>", and so is the stick deadzone.
	Held actions (moving, shooting, the special weapon modifier) are read every tick by the game, the rest run once per press
*/
const controls = new function() {
	this.keyActions = [];
	const addAction = (name, label, def, func=null) => {
		const codes = save.get("Keybind_" + name, def);
		en.keyBinder.addKey(name, Array.isArray(codes) ? codes : def, func, true);
		this.keyActions.push({"name": name, "label": label, "def": def});
	}
	addAction("Move Up", "Move Up", ["KeyW"]);
	addAction("Move Down", "Move Down", ["KeyS"]);
	addAction("Move Left", "Move Left", ["KeyA"]);
	addAction("Move Right", "Move Right", ["KeyD"]);
	addAction("Shoot Up", "Shoot Up", ["ArrowUp"]);
	addAction("Shoot Down", "Shoot Down", ["ArrowDown"]);
	addAction("Shoot Left", "Shoot Left", ["ArrowLeft"]);
	addAction("Shoot Right", "Shoot Right", ["ArrowRight"]);
	addAction("Back", "Settings / Back", ["Escape"], () => menus.back());
	addAction("Confirm", "Start / Enter", ["Space", "Enter", "NumpadEnter"], () => menus.confirm());
	addAction("Revive", "Revive", ["KeyR"], () => play.revive());
	addAction("Mute", "Mute / Unmute", ["KeyM"], () => options.set("muted", !options.muted));
	addAction("Shipyard", "Shipyard (pause)", ["KeyQ"], () => menus.shipyard());
	addAction("Special", "Special Weapon (hold + 1)", ["KeyE"]);
	addAction("Slot 1", "Weapon / Ship / Upgrade #1", ["Digit1", "Numpad1"], () => play.slot(1));
	addAction("Slot 2", "Weapon / Ship #2", ["Digit2", "Numpad2"], () => play.slot(2));
	addAction("Slot 3", "Weapon / Ship #3", ["Digit3", "Numpad3"], () => play.slot(3));
	addAction("Slot 4", "Ship #4", ["Digit4", "Numpad4"], () => play.slot(4));
	addAction("Slot 5", "Ship #5", ["Digit5", "Numpad5"], () => play.slot(5));
	addAction("Slot 6", "Ship #6", ["Digit6", "Numpad6"], () => play.slot(6));
	addAction("Recover Health", "Recover Health", ["KeyH"], () => play.recoverHealth());
	addAction("Recover Ammo", "Recover Ammo", ["KeyA"], () => play.recoverAmmo());
	addAction("Go To Warp", "Go To Warp (paused)", ["KeyW"], () => play.goToWarpFromPause());
	//The engine's own perf menu bind
	this.keyActions.push({"name": "Perf", "label": "Performance Graphs", "def": ["Backslash"]});
	const savedPerf = save.get("Keybind_Perf", null);
	if (Array.isArray(savedPerf)) en.keyBinder.changeKey("Perf", savedPerf);

	this.getKeys = (name) => en.keyBinder.getKey(name).codes;
	this.setKeys = (name, codes) => {
		en.keyBinder.changeKey(name, codes);
		save.set("Keybind_" + name, codes);
	}
	this.resetKeys = () => {
		for (const a of this.keyActions) this.setKeys(a.name, a.def.slice());
	}
	this.keyDown = (name) => en.keyBinder.isDown(name);

	//Controller buttons. Shooting is held, the rest run once per press. The left stick / d-pad moves, the right stick also shoots
	const pad = () => en.gamepads.player(1);
	this.padActions = [
		{"name": "Settings / Back", "def": "Start", "func": () => menus.back()},
		{"name": "Shipyard", "def": "Select", "func": () => menus.shipyard()},
		{"name": "Confirm", "def": "A", "func": () => menus.confirm()},
		{"name": "Revive", "def": "Y", "func": () => play.revive()},
		{"name": "Go To Warp", "def": "X", "func": () => play.goToWarpFromPause()},
		{"name": "Previous Weapon", "def": "LB", "func": () => play.cycleWeapon(-1)},
		{"name": "Next Weapon", "def": "RB", "func": () => play.cycleWeapon(1)},
		{"name": "Mute", "def": "R3", "func": () => options.set("muted", !options.muted)},
		{"name": "Shoot Up", "def": "Y", "held": true},
		{"name": "Shoot Down", "def": "A", "held": true},
		{"name": "Shoot Left", "def": "X", "held": true},
		{"name": "Shoot Right", "def": "B", "held": true}
	];
	this.padBinds = {};
	for (const a of this.padActions) {
		const saved = padButton(save.get("Pad_" + a.name, a.def));
		const func = (a.func == null) ? null : () => { if (!menus.capturing()) a.func(); };
		this.padBinds[a.name] = en.gamepads.bindButton(1, (saved != undefined) ? saved : a.def, func);
	}
	pad().deadzone = save.num("Pad_Deadzone", 0.2, 0, 0.9);

	this.setPadButton = (name, button) => {
		this.padBinds[name].button = padButton(button);
		save.set("Pad_" + name, padButton(button));
	}
	this.resetPad = () => {
		for (const a of this.padActions) this.setPadButton(a.name, a.def);
	}
	this.setDeadzone = (dz) => {
		pad().deadzone = dz;
		save.set("Pad_Deadzone", dz);
	}
	this.padDown = (name) => pad().connected && pad().isDown(this.padBinds[name].button);
	this.padConnected = () => pad().connected;

	//Where the player wants to go and shoot, from the keyboard and controller together. Each is {up, down, left, right}
	this.move = () => {
		const p = pad();
		const s = p.left;
		return {
			"up": this.keyDown("Move Up") || (p.connected && (s.y < -0.35 || p.isDown("up"))),
			"down": this.keyDown("Move Down") || (p.connected && (s.y > 0.35 || p.isDown("down"))),
			"left": this.keyDown("Move Left") || (p.connected && (s.x < -0.35 || p.isDown("left"))),
			"right": this.keyDown("Move Right") || (p.connected && (s.x > 0.35 || p.isDown("right")))
		};
	}
	this.shoot = () => {
		const s = pad().right;
		//The right stick shoots along whichever axis it's pushed furthest
		const stick = (pad().connected && s.mag > 0.5) ? ((Math.abs(s.x) > Math.abs(s.y)) ? (s.x < 0 ? "left" : "right") : (s.y < 0 ? "up" : "down")) : "";
		return {
			"up": this.keyDown("Shoot Up") || this.padDown("Shoot Up") || stick == "up",
			"down": this.keyDown("Shoot Down") || this.padDown("Shoot Down") || stick == "down",
			"left": this.keyDown("Shoot Left") || this.padDown("Shoot Left") || stick == "left",
			"right": this.keyDown("Shoot Right") || this.padDown("Shoot Right") || stick == "right"
		};
	}

	//Readable names for the menus and hints
	const padNames = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Select", "Start", "L3", "R3", "Up", "Down", "Left", "Right", "Home"];
	this.padButtonName = (b) => padNames[b] || ("Button " + b);
	this.keyName = (code) => {
		if (code == null) return "-";
		return code.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Arrow/, "").replace(/^Numpad/, "Num ");
	}
	//What to press for an action: the controller button while one is connected, otherwise the first key
	this.hint = (keyAction, padAction=null) => {
		if (padAction != null && this.padConnected()) return this.padButtonName(this.padBinds[padAction].button);
		return this.keyName(this.getKeys(keyAction)[0]);
	}
}();

//The rest of the game, run in this order once this file finishes
const gameScripts = [
	fPath("Scripts", "Draw.js"),
	fPath("Scripts", "Levels.js"),
	fPath("Scripts", "Player.js"),
	fPath("Scripts", "Enemies.js"),
	fPath("Scripts", "Play.js"),
	fPath("Scripts", "Hud.js"),
	fPath("Scripts", "Menus.js")
];
for (const f of gameScripts) resourceLoader(f, id(f.path + "/" + f.file), 2);
