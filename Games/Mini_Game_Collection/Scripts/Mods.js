/*
	Mods: .js files in Data/Mods, turned on and off in the Mods menu (remembered between sessions).

	A mod registers itself when its file runs:
		registerMod({
			"id": "My_Mod",               //must match the file name (My_Mod.js)
			"name": "My Mod",
			"description": "What it does",
			"load": () => {...},          //add your things here
			"unload": () => {...}         //optional: undo anything the automatic cleanup doesn't
		});

	When a mod is unloaded these are removed for it automatically:
		- update functions tagged with its id: addUpdate(fn, id("name", ["My_Mod"]))
		- objects tagged with its id: quad(1, id("name", ["My_Mod"]), ...)
		- maps added with mods.addMap("My_Mod", map) (Line Battle) or mods.addMap("My_Mod", map, "tankBattle") / "ballBouncers"
		- setup screen widgets added with mods.addSetupWidget("My_Mod", widget)
*/
const mods = new function() {
	this.list = []; //{id, file, state: "off" | "loading" | "on" | "incompatible" | "error", def}
	let enabled = save.get("Enabled_Mods", []);
	if (!Array.isArray(enabled)) enabled = [];

	const dir = () => path.join(appDir, modPath);
	const entry = (modId) => this.list.find(m => m.id == modId);
	const scriptId = (modId) => "mod_" + modId;

	//Finds the mod files (call again to pick up new files)
	this.scan = () => {
		let files = [];
		try {
			files = fs.readdirSync(dir()).filter(f => f.toLowerCase().endsWith(".js"));
		} catch (e) {
			c.warn("No mods folder at " + dir());
		}
		for (const f of files) {
			const modId = f.slice(0, -3);
			if (!entry(modId)) this.list.push({"id": modId, "file": f, "state": "off", "def": null, "res": null});
		}
		this.list = this.list.filter(m => files.includes(m.file) || m.state == "on");
		return this.list;
	}

	this.register = (def) => {
		const m = entry(def.id);
		if (m == undefined || m.state != "loading") {
			c.warn("Mod " + def.id + " registered without being loaded from the Mods menu");
			return;
		}
		m.def = def;
		try {
			if (def.load) def.load();
			m.state = "on";
			c.info("Mod loaded: " + def.id);
		} catch (e) {
			m.state = "error";
			c.s_err("Mod " + def.id + " failed to load", e);
		}
	}

	this.load = (modId) => {
		const m = entry(modId);
		if (m == undefined || m.state == "on" || m.state == "loading") return;
		m.state = "loading";
		const old = document.getElementById(scriptId(modId));
		if (old) old.remove();
		m.res = resourceLoader(fPath(modPath, m.file), id(scriptId(modId)), 2);
		if (!enabled.includes(modId)) {
			enabled.push(modId);
			save.set("Enabled_Mods", enabled);
		}
	}

	this.unload = (modId, forget=true) => {
		const m = entry(modId);
		if (m == undefined) return;
		if (m.state == "on" && m.def && m.def.unload) {
			try {
				m.def.unload();
			} catch (e) {
				c.s_err("Mod " + modId + " failed to unload cleanly", e);
			}
		}
		en.updater.deleteUpdate(id("", [modId]), 2);
		en.renderer.deleteByTag(modId);
		for (const list of Object.values(mapLists())) {
			for (let i=list.length - 1; i>=0; i--) {
				if (list[i].modId == modId) list.splice(i, 1);
			}
		}
		LB.settings.map = clamp(LB.settings.map, 0, lbMaps.length - 1);
		TB.settings.map = clamp(TB.settings.map, 0, tbMaps.length - 1);
		BB.settings.map = clamp(BB.settings.map, 0, bbMaps.length - 1);
		menus.removeSetupWidgets(modId);
		const script = document.getElementById(scriptId(modId));
		if (script) script.remove();
		m.state = "off";
		m.def = null;
		if (forget) {
			enabled = enabled.filter(e => e != modId);
			save.set("Enabled_Mods", enabled);
		}
		c.info("Mod unloaded: " + modId);
	}

	this.toggle = (modId) => {
		const m = entry(modId);
		if (m == undefined) return;
		if (m.state == "on") {
			this.unload(modId);
		} else {
			this.unload(modId); //clears a failed attempt before trying again
			this.load(modId);
		}
	}

	//Each game's map list. Make maps with lbMap / tbMap / bbMap (see Scripts/Maps.js)
	const mapLists = () => ({"lineBattle": lbMaps, "tankBattle": tbMaps, "ballBouncers": bbMaps});
	this.addMap = (modId, map, game="lineBattle") => {
		const list = mapLists()[game];
		if (list == undefined) {
			c.warn("Mod " + modId + " added a map to an unknown game: " + game);
			return;
		}
		map.modId = modId;
		list.push(map);
	}
	this.addSetupWidget = (modId, widget) => menus.addSetupWidget(modId, widget);

	//Loads the mods that were on last time
	this.loadEnabled = () => {
		this.scan();
		for (const modId of enabled.slice()) {
			if (entry(modId)) this.load(modId);
		}
	}

	//A mod file that ran without registering was made for the old version (or crashed).
	//It's taken off the list of mods to load at startup so it doesn't fail every launch
	en.updater.addUpdate(() => {
		for (const m of this.list) {
			if (m.state != "loading" || m.res == null) continue;
			if (m.res.error) m.state = "error";
			else if (m.res.loaded) m.state = "incompatible";
			else continue;
			enabled = enabled.filter(e => e != m.id);
			save.set("Enabled_Mods", enabled);
		}
	}, id("mods", ["game"]));
}();
const registerMod = (def) => mods.register(def);
