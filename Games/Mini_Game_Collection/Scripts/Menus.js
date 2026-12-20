//Menus, drawn with the engine's UI widgets. Layout is in the 1280x720 game resolution
const menus = new function() {
	//Buttons fire on mouse down, so after switching screens presses are ignored until the mouse is let go.
	//Otherwise the click that opened a screen would also press whatever is under the cursor on it
	let ready = false;
	const act = (fn) => () => { if (ready) fn(); };
	const refresh = []; //run every frame to keep text in sync with settings

	//Widgets
	const button = (label, x, y, w, h, fn, fSize=26) => {
		const b = bttn("rgba(30, 30, 30, 0.85)", "rgba(70, 70, 70, 0.9)", label, "Arial", fSize, "white", vec2(x, y), vec2(w, h), act(fn));
		b.pColor = "rgba(110, 110, 110, 0.95)";
		b.sColor = "rgba(255, 255, 255, 0.3)";
		b.sHColor = "white";
		b.sPColor = "white";
		b.mWidth = w - 16;
		return b;
	}
	const label = (txt, x, y, fSize, align="start", color="white", maxWidth=600) => text(txt, "Arial", fSize, color, vec2(x, y), maxWidth, align, "middle");
	const panel = (name, x, y, w, h, layer=8) => container(layer, id(name, ["menu"]), vec2(x, y), vec2(w, h), "rgba(0, 0, 0, 0.82)");
	const pct = (v) => (v <= 0) ? "OFF" : Math.round(v * 100) + "%";

	//Width of a label's text, so controls can sit past labels longer than the column
	const measureCtx = document.createElement("canvas").getContext("2d");
	const textWidth = (txt, fSize) => {
		measureCtx.font = fSize + "px Arial";
		return measureCtx.measureText(txt).width;
	}

	//Rows of settings: label on the left, control on the right
	const form = (box, x, labelW) => {
		let y = 0;
		const f = {};
		f.at = (rowY) => { y = rowY; return f; };
		f.y = () => y;
		f.gap = (h) => { y += h; return f; };
		f.heading = (txt) => {
			box.add(label(txt, x, y, 26, "start", "rgb(150, 200, 255)"));
			y += 40;
			return f;
		};
		f.label = (txt) => {
			box.add(label(txt, x, y, 22));
			return y;
		};
		f.checkbox = (txt, get, set) => {
			const ry = f.label(txt);
			const cx = x + Math.max(labelW, textWidth(txt, 22) + 20);
			const c = chkBox(null, vec2(), vec2(cx, ry - 15), vec2(30, 30), act((on) => set(on)));
			c.onChange = (on) => { if (ready) set(on); else c.chk = !on; };
			c.chk = get();
			box.add(c);
			refresh.push(() => c.chk = get());
			y += 42;
			return f;
		};
		f.slider = (txt, min, max, get, set, show=null, width=260) => {
			const ry = f.label(txt);
			const s = rSlider(((get() - min) / (max - min)) * 100, "rgb(60, 60, 60)", "rgb(120, 120, 120)", "teal", "lightblue", "white", vec2(x + labelW, ry - 9), vec2(width, 18), (ratio) => set(min + ratio * (max - min)));
			box.add(s);
			const v = label("", x + labelW + width + 45, ry, 20, "center", "white", 80);
			box.add(v);
			refresh.push(() => v.text = show ? show(get()) : String(Math.round(get())));
			y += 42;
			return f;
		};
		f.stepper = (txt, get, prev, next, width=260) => {
			const ry = f.label(txt);
			box.add(button("<", x + labelW, ry - 17, 40, 34, prev, 22));
			box.add(button(">", x + labelW + width - 40, ry - 17, 40, 34, next, 22));
			const v = label("", x + labelW + width / 2, ry, 22, "center", "white", width - 90);
			box.add(v);
			refresh.push(() => v.text = String(get()));
			y += 42;
			return f;
		};
		f.input = (txt, get, set, width=260, maxLength=Infinity, placeholder="") => {
			const ry = f.label(txt);
			const i = inputBox(get(), "Arial", 20, "white", vec2(x + labelW, ry - 15), vec2(width, 30), placeholder, null, (t) => set(t));
			i.maxLength = maxLength;
			box.add(i);
			refresh.push(() => { if (!i.isFocused()) i.txt = get(); });
			y += 42;
			return f;
		};
		return f;
	}

	//Tabs: one container per tab, only the chosen one is shown
	const tabs = (box, names, x, y, w) => {
		const pages = {};
		let current = names[0];
		const tabButtons = {};
		names.forEach((name, i) => {
			const b = button(name, x + i * (w + 8), y, w, 38, () => t.show(name), 20);
			tabButtons[name] = b;
			box.add(b);
		});
		const t = {
			"page": (name, page) => pages[name] = page,
			"show": (name) => {
				current = name;
				for (const n in pages) {
					if (n == name && box.base.loaded) pages[n].create();
					else if (pages[n].base.loaded) pages[n].base.destroy();
				}
			},
			"hide": () => { for (const n in pages) if (pages[n].base.loaded) pages[n].base.destroy(); },
			"current": () => current
		};
		refresh.push(() => {
			for (const n in tabButtons) tabButtons[n].color = (n == current) ? "rgba(0, 110, 130, 0.9)" : "rgba(30, 30, 30, 0.85)";
		});
		return t;
	}
	//Tab pages sit on top of their panel (one layer up)
	const page = (box, name, x, y, w, h) => {
		const p = container(8, id(name, ["menu"]), vec2(box.base.pos.x + x, box.base.pos.y + y), vec2(w, h), null);
		return p;
	}

	/* ---------------- Main menu ---------------- */
	const mainBG = quad(1, id("main_menu_bg", ["menu"]), assets.mainMenuBG, vec2(640, 360), vec2(1280, 720));
	const main = container(7, id("main_menu", ["menu"]), vec2(0, 0), vec2(1280, 720), null);
	const title = label("Minigame Collection", 640, 150, 72, "center", "white", 1000);
	title.addShadow(shadow("black", vec2(3, 3), 8));
	main.add(title);
	main.add(button("Line Battle", 440, 260, 400, 70, () => this.show("setup"), 28));
	main.add(button("Tank Battle", 440, 350, 400, 70, () => this.show("tbSetup"), 28));
	main.add(button("Ball Bouncers", 440, 440, 400, 70, () => this.show("bbSetup"), 28));
	if (typeof webBuild == "undefined") main.add(button("Quit", 440, 530, 400, 70, () => gui.App.quit(), 28)); //a browser tab can't quit
	main.add(label(version + " (Evil Engine)", 10, 700, 20, "start", "rgba(255, 255, 255, 0.7)", 400));
	//The settings gear stays faint until the mouse is over it
	let gearHovered = false;
	const gear = texBttn(assets.settingsIcon, vec2(), vec2(), vec2(50, 50), vec2(1215, 15), vec2(50, 50), act(() => this.open(settings)), () => gearHovered = true);
	gear.alpha = 0.35;
	main.add(gear);
	refresh.push(() => {
		gear.alpha += ((gearHovered ? 1 : 0.35) - gear.alpha) * 0.35;
		gearHovered = false;
	});
	const loginBttn = button("Login", 1100, 670, 170, 40, () => this.open(login), 20);
	main.add(loginBttn);
	refresh.push(() => loginBttn.text = (gameJolt.user != null) ? "GJ: " + gameJolt.user.username : "GameJolt Login");

	/* ---------------- Line Battle setup ---------------- */
	const setup = panel("lb_setup", 290, 30, 700, 660, 7);
	setup.add(label("Line Battle", 350, 40, 44, "center"));
	const S = LB.settings;
	const wrap = (v, n) => (v + n) % n;
	const saveLB = () => LB.saveSettings();
	const sf = form(setup, 40, 260).at(100);
	sf.stepper("Players", () => S.players, () => { S.players = clamp(S.players - 1, 2, 4); S.aiPlayers = Math.min(S.aiPlayers, S.players); saveLB(); }, () => { S.players = clamp(S.players + 1, 2, 4); saveLB(); });
	sf.stepper("Mode", () => LB.modes[S.mode], () => { S.mode = wrap(S.mode - 1, LB.modes.length); saveLB(); }, () => { S.mode = wrap(S.mode + 1, LB.modes.length); saveLB(); });
	sf.stepper("Map", () => lbMaps[clamp(S.map, 0, lbMaps.length - 1)].name, () => { S.map = wrap(S.map - 1, lbMaps.length); saveLB(); }, () => { S.map = wrap(S.map + 1, lbMaps.length); saveLB(); });
	sf.stepper("Winning Points", () => S.winningPoints, () => { S.winningPoints = clamp(S.winningPoints - 1, 1, 1000); saveLB(); }, () => { S.winningPoints = clamp(S.winningPoints + 1, 1, 1000); saveLB(); });
	sf.slider("Obstacles", 0, 30, () => S.obstacles, v => { S.obstacles = Math.round(v); saveLB(); });
	sf.slider("Invert Time", 1, 30, () => S.invertTime, v => { S.invertTime = Math.round(v); saveLB(); }, v => Math.round(v) + "s");
	sf.checkbox("Power-ups", () => S.powerups, v => { S.powerups = v; saveLB(); });
	sf.checkbox("Teams", () => S.teams, v => { S.teams = v; saveLB(); });
	sf.checkbox("AI Enable", () => S.ai, v => { S.ai = v; saveLB(); });
	sf.stepper("AI Players", () => S.ai ? S.aiPlayers : "OFF", () => { S.aiPlayers = clamp(S.aiPlayers - 1, 0, S.players); saveLB(); }, () => { S.aiPlayers = clamp(S.aiPlayers + 1, 0, S.players); saveLB(); });
	const keyHint = label("", 350, 545, 17, "center", "rgba(255, 255, 255, 0.7)", 660);
	setup.add(keyHint);
	refresh.push(() => {
		const k = (n) => controls.keyName(controls.getKeys(n)[0]);
		keyHint.text = [1, 2, 3, 4].map(n => "P" + n + " " + k("P" + n + " Left") + "/" + k("P" + n + " Right") + ", " + k("P" + n + " Power-up")).join("   ");
	});
	setup.add(label("Turn, use power-up. Change them in Settings > Controls", 350, 568, 17, "center", "rgba(255, 255, 255, 0.7)", 660));
	setup.add(button("Back", 40, 595, 200, 46, () => this.show("menu")));
	setup.add(button("Play", 460, 595, 200, 46, () => this.startLineBattle()));

	/* ---------------- Tank Battle setup ---------------- */
	const tbSetup = panel("tb_setup", 290, 30, 700, 660, 7);
	tbSetup.add(label("Tank Battle", 350, 40, 44, "center"));
	const T = TB.settings;
	const saveTB = () => TB.saveSettings();
	const tf = form(tbSetup, 40, 260).at(100);
	tf.stepper("Players", () => T.players, () => { T.players = clamp(T.players - 1, 2, 4); T.aiPlayers = Math.min(T.aiPlayers, T.players); saveTB(); }, () => { T.players = clamp(T.players + 1, 2, 4); saveTB(); });
	tf.stepper("Map", () => tbMaps[clamp(T.map, 0, tbMaps.length - 1)].name, () => { T.map = wrap(T.map - 1, tbMaps.length); saveTB(); }, () => { T.map = wrap(T.map + 1, tbMaps.length); saveTB(); });
	tf.stepper("Winning Points", () => T.winningPoints, () => { T.winningPoints = clamp(T.winningPoints - 1, 1, 100); saveTB(); }, () => { T.winningPoints = clamp(T.winningPoints + 1, 1, 100); saveTB(); });
	tf.checkbox("Upgrades Between Rounds", () => T.upgrades, v => { T.upgrades = v; saveTB(); });
	tf.checkbox("Teams", () => T.teams, v => { T.teams = v; saveTB(); });
	tf.checkbox("AI Enable", () => T.ai, v => { T.ai = v; saveTB(); });
	tf.stepper("AI Players", () => T.ai ? T.aiPlayers : "OFF", () => { T.aiPlayers = clamp(T.aiPlayers - 1, 0, T.players); saveTB(); }, () => { T.aiPlayers = clamp(T.aiPlayers + 1, 0, T.players); saveTB(); });
	const tbKeyHint = label("", 350, 545, 17, "center", "rgba(255, 255, 255, 0.7)", 660);
	tbSetup.add(tbKeyHint);
	refresh.push(() => {
		const k = (n) => controls.keyName(controls.getKeys(n)[0]);
		tbKeyHint.text = [1, 2, 3, 4].map(n => "P" + n + " " + k("P" + n + " Left") + "/" + k("P" + n + " Right") + ", " + k("P" + n + " Forward")).join("   ");
	});
	tbSetup.add(label("Turn, drive (tanks fire while driving). Change them in Settings > Controls", 350, 568, 17, "center", "rgba(255, 255, 255, 0.7)", 660));
	tbSetup.add(button("Back", 40, 595, 200, 46, () => this.show("menu")));
	tbSetup.add(button("Play", 460, 595, 200, 46, () => this.startTankBattle()));

	/* ---------------- Ball Bouncers setup ---------------- */
	const bbSetup = panel("bb_setup", 290, 30, 700, 660, 7);
	bbSetup.add(label("Ball Bouncers", 350, 40, 44, "center"));
	const B = BB.settings;
	const saveBB = () => BB.saveSettings();
	const bf = form(bbSetup, 40, 260).at(100);
	bf.stepper("Players", () => B.players, () => { B.players = clamp(B.players - 1, 2, 4); B.aiPlayers = Math.min(B.aiPlayers, B.players); saveBB(); }, () => { B.players = clamp(B.players + 1, 2, 4); saveBB(); });
	bf.stepper("Map", () => bbMaps[clamp(B.map, 0, bbMaps.length - 1)].name, () => { B.map = wrap(B.map - 1, bbMaps.length); saveBB(); }, () => { B.map = wrap(B.map + 1, bbMaps.length); saveBB(); });
	bf.stepper("Winning Points", () => B.winningPoints, () => { B.winningPoints = clamp(B.winningPoints - 1, 1, 100); saveBB(); }, () => { B.winningPoints = clamp(B.winningPoints + 1, 1, 100); saveBB(); });
	bf.slider("Point Bubbles", 1, 6, () => B.bubbles, v => { B.bubbles = Math.round(v); saveBB(); });
	bf.checkbox("Teams", () => B.teams, v => { B.teams = v; saveBB(); });
	bf.checkbox("AI Enable", () => B.ai, v => { B.ai = v; saveBB(); });
	bf.stepper("AI Players", () => B.ai ? B.aiPlayers : "OFF", () => { B.aiPlayers = clamp(B.aiPlayers - 1, 0, B.players); saveBB(); }, () => { B.aiPlayers = clamp(B.aiPlayers + 1, 0, B.players); saveBB(); });
	const bbKeyHint = label("", 350, 522, 17, "center", "rgba(255, 255, 255, 0.7)", 660);
	bbSetup.add(bbKeyHint);
	refresh.push(() => {
		const k = (n) => controls.keyName(controls.getKeys(n)[0]);
		bbKeyHint.text = [1, 2, 3, 4].map(n => "P" + n + " " + k("P" + n + " Left") + "/" + k("P" + n + " Right") + ", " + k("P" + n + " Forward")).join("   ");
	});
	bbSetup.add(label("Roll, hold to charge a jump (Left/Right aim it), let go to leap", 350, 545, 17, "center", "rgba(255, 255, 255, 0.7)", 660));
	bbSetup.add(label("Controller: stick rolls and aims, hold A to charge. Tails pop other balls", 350, 568, 17, "center", "rgba(255, 255, 255, 0.7)", 660));
	bbSetup.add(button("Back", 40, 595, 200, 46, () => this.show("menu")));
	bbSetup.add(button("Play", 460, 595, 200, 46, () => this.startBallBouncers()));

	/* ---------------- Tank Battle upgrades (between rounds) ---------------- */
	const tbShop = panel("tb_upgrades", 390, 130, 500, 460, 7);
	tbShop.add(label("Upgrades", 250, 40, 40, "center"));
	const shopTurn = label("", 250, 88, 28, "center", "white", 460);
	shopTurn.addShadow(shadow("black", vec2(2, 2), 4));
	tbShop.add(shopTurn);
	const shopPoints = label("", 250, 122, 20, "center", "white", 460);
	tbShop.add(shopPoints);
	//One button per upgrade, made when the screen first opens so mods can add upgrades before that
	let shopRows = [];
	const buildShop = () => {
		for (const r of shopRows) tbShop.remove(r);
		shopRows = TB.upgrades.map((u, i) => {
			const b = button("", 100, 150 + i * 62, 300, 52, () => {
				if (TB.shop != null) TB.shop.pick = i;
				TB.buy(u.key);
			}, 22);
			tbShop.add(b);
			return b;
		});
	}
	tbShop.add(button("Done", 150, 360, 200, 46, () => TB.nextShopper(), 22));
	const shopHint = label("", 250, 428, 15, "center", "rgba(255, 255, 255, 0.7)", 470);
	tbShop.add(shopHint);
	refresh.push(() => {
		const sh = TB.shop;
		if (sh == null || sh.n == 0) return;
		if (shopRows.length != TB.upgrades.length) buildShop();
		const n = sh.n;
		shopTurn.text = profiles.name(n) + "'s Turn";
		shopTurn.color = TB.playerColor(n);
		shopPoints.text = "Upgrade points: " + TB.upgradePoints[n - 1];
		shopPoints.color = (TB.upgradePoints[n - 1] > 0) ? "white" : "red";
		TB.upgrades.forEach((u, i) => {
			const level = TB.loadouts[n - 1][u.key] || 0;
			const max = u.levels.length - 1;
			const b = shopRows[i];
			if (!b) return;
			b.text = u.name + ((level >= max) ? " [MAX]" : " (" + level + "/" + max + ")");
			b.fColor = (level >= max) ? "grey" : "white";
			b.pColor = (i == sh.pick) ? "rgba(0, 110, 130, 0.9)" : "rgba(30, 30, 30, 0.5)";
			b.color = b.pColor;
		});
		const k = (a) => controls.keyName(controls.getKeys("P" + n + " " + a)[0]);
		shopHint.text = en.gamepads.player(n).connected ? "D-pad / stick: pick   A: buy   B: done" : k("Left") + "/" + k("Right") + ": pick   " + k("Forward") + ": buy   " + controls.keyName(controls.getKeys("Confirm")[0]) + ": done";
	});

	//Mods can add widgets to a panel next to the setup screen
	const modPanel = panel("lb_setup_mods", 1000, 30, 260, 660, 7);
	const modWidgets = [];
	this.addSetupWidget = (modId, w) => {
		modWidgets.push({"modId": modId, "w": w});
		modPanel.add(w);
		if (game.state == "setup" && stack.length == 0) modPanel.create();
	}
	this.removeSetupWidgets = (modId) => {
		for (let i=modWidgets.length - 1; i>=0; i--) {
			if (modWidgets[i].modId != modId) continue;
			modPanel.remove(modWidgets[i].w);
			modWidgets.splice(i, 1);
		}
		if (modWidgets.length == 0 && modPanel.base.loaded) modPanel.base.destroy();
	}
	//A mod can show a color behind the setup screen instead of the title image
	let previewBG = null;
	this.setPreviewBackground = (color) => previewBG = color;

	/* ---------------- Settings ---------------- */
	const settings = panel("settings_menu", 440, 170, 400, 380);
	settings.add(label("Settings", 200, 45, 40, "center"));
	settings.add(button("Controls", 50, 90, 300, 55, () => this.open(controlsMenu)));
	settings.add(button("Options", 50, 160, 300, 55, () => this.open(optionsMenu)));
	settings.add(button("Mods", 50, 230, 300, 55, () => this.open(modsMenu)));
	settings.add(button("Close", 50, 300, 300, 55, () => this.close()));

	/* ---------------- Options ---------------- */
	const optionsMenu = panel("options_menu", 190, 40, 900, 640);
	optionsMenu.add(label("Options", 450, 40, 40, "center"));
	const optTabs = tabs(optionsMenu, ["Graphics", "Line Battle", "Players", "Debug"], 70, 75, 180);
	optionsMenu.add(button("Close", 350, 580, 200, 44, () => this.close()));
	const O = options;

	const gfx = page(optionsMenu, "opt_graphics", 60, 130, 780, 440);
	form(gfx, 0, 330).at(20)
		.checkbox("Image Smoothing", () => O.imageSmoothing, v => O.set("imageSmoothing", v))
		.stepper("Image Smoothing Quality", () => ["Low", "Medium", "High"][Math.round(O.smoothingQuality) - 1], () => O.set("smoothingQuality", clamp(Math.round(O.smoothingQuality) - 1, 1, 3)), () => O.set("smoothingQuality", clamp(Math.round(O.smoothingQuality) + 1, 1, 3)))
		.checkbox("Shadows", () => O.shadows, v => O.set("shadows", v))
		.slider("UI Alpha", 0, 1, () => O.uiAlpha, v => O.set("uiAlpha", Math.round(v * 100) / 100), pct);
	optTabs.page("Graphics", gfx);

	const lbOpts = page(optionsMenu, "opt_lb", 60, 130, 780, 440);
	form(lbOpts, 0, 330).at(20)
		.checkbox("Line Fade", () => O.lineFade, v => O.set("lineFade", v))
		.slider("Line Length", 10, 200, () => O.lineLength, v => O.set("lineLength", Math.round(v)))
		.slider("Line Alpha Cutoff", 0, 1, () => O.lineAlphaCutoff, v => O.set("lineAlphaCutoff", Math.round(v * 100) / 100), pct)
		.checkbox("Show Name With Points", () => O.showNames, v => O.set("showNames", v))
		.checkbox("Show Obstacle Zones", () => O.obstacleZones, v => O.set("obstacleZones", v))
		.checkbox("Show Goal Zones", () => O.goalZones, v => O.set("goalZones", v))
		.checkbox("Show Power-up Zones", () => O.powerupZones, v => O.set("powerupZones", v));
	optTabs.page("Line Battle", lbOpts);

	const playersPage = page(optionsMenu, "opt_players", 60, 120, 780, 450);
	const pf = form(playersPage, 0, 230).at(20);
	for (let n=1; n<=4; n++) {
		pf.input("Player " + n + " Name", () => profiles.names[n - 1], t => profiles.setName(n, t), 200, 8, "Player " + n);
		pf.gap(-42);
		const avatarBox = inputBox(profiles.avatarPaths[n - 1], "Arial", 16, "white", vec2(450, 20 + (n - 1) * 84 - 15), vec2(320, 30), "Avatar image path (.png / .jpg)", null, t => profiles.setAvatar(n, t));
		playersPage.add(avatarBox);
		refresh.push(() => { if (!avatarBox.isFocused()) avatarBox.txt = profiles.avatarPaths[n - 1]; });
		pf.gap(84);
	}
	//Longer labels than the rows above, so these get their own wider column
	const gjf = form(playersPage, 0, 360).at(355);
	gjf.checkbox("Use GameJolt Name for Player 1", () => profiles.useGJName, v => profiles.setUseGJ(v, profiles.useGJAvatar));
	gjf.checkbox("Use GameJolt Avatar for Player 1", () => profiles.useGJAvatar, v => profiles.setUseGJ(profiles.useGJName, v));
	optTabs.page("Players", playersPage);

	const debugPage = page(optionsMenu, "opt_debug", 60, 130, 780, 440);
	form(debugPage, 0, 330).at(20)
		.checkbox("Show FPS", () => O.showFPS, v => O.set("showFPS", v))
		.checkbox("Show Delta", () => O.showDelta, v => O.set("showDelta", v))
		.checkbox("Show Debug Cursor", () => O.debugCursor, v => O.set("debugCursor", v));
	const perfHint = label("", 0, 170, 18, "start", "rgba(255, 255, 255, 0.7)", 760);
	debugPage.add(perfHint);
	refresh.push(() => perfHint.text = "The engine's performance graphs open with " + controls.keyName(controls.getKeys("Perf")[0]) + " (Controls > Keyboard)");
	optTabs.page("Debug", debugPage);
	optionsMenu.onOpen = () => optTabs.show(optTabs.current());
	optionsMenu.onClose = () => optTabs.hide();

	/* ---------------- Controls ---------------- */
	const controlsMenu = panel("controls_menu", 190, 30, 900, 660);
	controlsMenu.add(label("Controls", 450, 35, 40, "center"));
	const ctrlTabs = tabs(controlsMenu, ["Keyboard", "Controllers"], 260, 65, 180);
	controlsMenu.add(button("Close", 350, 605, 200, 44, () => this.close()));

	//Waiting for a key or pad button to bind (Esc cancels)
	let capture = null; //{type: "key" | "pad", ...}
	window.addEventListener("keydown", (e) => {
		if (capture == null) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		if (e.code == "Escape" || capture.type != "key") {
			capture = null;
			ready = false;
			return;
		}
		const codes = controls.getKeys(capture.name).slice();
		codes[capture.slot] = e.code;
		controls.setKeys(capture.name, codes.filter((c, i) => c != null && codes.indexOf(c) == i));
		capture = null;
		ready = false;
	}, true);

	const keysPage = page(controlsMenu, "ctrl_keys", 40, 115, 820, 480);
	const keyRows = Math.ceil(controls.keyActions.length / 2);
	controls.keyActions.forEach((a, i) => {
		const col = (i < keyRows) ? 0 : 410;
		const y = 4 + (i % keyRows) * Math.min(52, Math.floor(410 / keyRows));
		keysPage.add(label(a.label, col, y + 16, 18, "start", "white", 190));
		for (let slot=0; slot<2; slot++) {
			const b = button("", col + 200 + slot * 100, y, 92, 32, () => capture = {"type": "key", "name": a.name, "slot": slot}, 17);
			keysPage.add(b);
			refresh.push(() => {
				const waiting = capture != null && capture.type == "key" && capture.name == a.name && capture.slot == slot;
				b.text = waiting ? "Press..." : controls.keyName(controls.getKeys(a.name)[slot]);
				b.fColor = waiting ? "yellow" : "white";
			});
		}
	});
	keysPage.add(label("Click a key, then press the new one. Esc cancels", 0, 440, 17, "start", "rgba(255, 255, 255, 0.7)", 500));
	keysPage.add(button("Reset Defaults", 620, 422, 190, 36, () => controls.resetKeys(), 18));
	ctrlTabs.page("Keyboard", keysPage);

	const padsPage = page(controlsMenu, "ctrl_pads", 40, 115, 820, 480);
	let padPlayer = 1;
	const pfm = form(padsPage, 120, 260).at(20);
	pfm.stepper("Player", () => padPlayer, () => padPlayer = clamp(padPlayer - 1, 1, 4), () => padPlayer = clamp(padPlayer + 1, 1, 4));
	pfm.stepper("Controller", () => {
		const p = en.gamepads.player(padPlayer);
		return (p.pinned == null) ? "Auto" : "Pad " + (p.pinned + 1);
	}, () => {
		const p = en.gamepads.player(padPlayer);
		const v = (p.pinned == null) ? 3 : p.pinned - 1;
		en.gamepads.setPad(padPlayer, v < 0 ? null : v);
	}, () => {
		const p = en.gamepads.player(padPlayer);
		const v = (p.pinned == null) ? 0 : p.pinned + 1;
		en.gamepads.setPad(padPlayer, v > 3 ? null : v);
	});
	const padStatus = label("", 120, pfm.y(), 20, "start", "white", 600);
	padsPage.add(padStatus);
	refresh.push(() => {
		const p = en.gamepads.player(padPlayer);
		padStatus.text = p.connected ? "Connected: " + p.id.slice(0, 50) : "Connected: no";
		padStatus.color = p.connected ? "lightgreen" : "grey";
	});
	pfm.gap(42);
	pfm.slider("Stick Deadzone", 0, 0.9, () => en.gamepads.player(padPlayer).deadzone, v => controls.setDeadzone(padPlayer, Math.round(v * 100) / 100), pct);
	for (const a of controls.padActions) {
		const ry = pfm.label(a.name);
		const b = button("", 380, ry - 17, 160, 34, () => capture = {"type": "pad", "name": a.name, "player": padPlayer}, 18);
		padsPage.add(b);
		refresh.push(() => {
			const waiting = capture != null && capture.type == "pad" && capture.name == a.name;
			b.text = waiting ? "Press..." : controls.padButtonName(controls.padBinds[padPlayer][a.name].button);
			b.fColor = waiting ? "yellow" : "white";
		});
		pfm.gap(42);
	}
	padsPage.add(label("Click a button, then press the new one on that player's controller. Esc cancels", 120, 440, 17, "start", "rgba(255, 255, 255, 0.7)", 680));
	ctrlTabs.page("Controllers", padsPage);
	controlsMenu.onOpen = () => ctrlTabs.show(ctrlTabs.current());
	controlsMenu.onClose = () => { ctrlTabs.hide(); capture = null; };

	/* ---------------- Mods ---------------- */
	const modsMenu = panel("mods_menu", 290, 60, 700, 600);
	modsMenu.add(label("Mods", 350, 40, 40, "center"));
	modsMenu.add(label("Mod files go in Data/Mods", 350, 80, 18, "center", "rgba(255, 255, 255, 0.7)"));
	const modRows = [];
	for (let i=0; i<8; i++) {
		const y = 110 + i * 52;
		const name = label("", 40, y + 20, 22, "start", "white", 380);
		const state = label("", 450, y + 20, 18, "center", "grey", 140);
		const b = button("", 530, y + 2, 130, 36, () => {
			const m = mods.list[i];
			if (m) mods.toggle(m.id);
		}, 18);
		modsMenu.add(name);
		modsMenu.add(state);
		modRows.push({name, state, b});
	}
	const stateText = {"on": "Loaded", "off": "Off", "loading": "Loading...", "incompatible": "Not compatible", "error": "Error"};
	const stateColor = {"on": "lightgreen", "off": "grey", "loading": "yellow", "incompatible": "orange", "error": "red"};
	refresh.push(() => {
		modRows.forEach((r, i) => {
			const m = mods.list[i];
			r.name.text = m ? (m.def ? m.def.name : m.id.replaceAll("_", " ")) : "";
			r.state.text = m ? stateText[m.state] : "";
			r.state.color = m ? stateColor[m.state] : "grey";
			r.b.text = m ? ((m.state == "on") ? "Unload" : "Load") : "";
			const shown = modsMenu.getChildren().includes(r.b);
			if (m && !shown) modsMenu.add(r.b);
			if (!m && shown) modsMenu.remove(r.b);
		});
	});
	modsMenu.add(label("Mods made for the old version need updating to the new mod API (see Scripts/Mods.js)", 350, 535, 15, "center", "rgba(255, 255, 255, 0.6)", 660));
	modsMenu.add(button("Refresh", 120, 550, 200, 40, () => mods.scan(), 20));
	modsMenu.add(button("Close", 380, 550, 200, 40, () => this.close(), 20));
	modsMenu.onOpen = () => mods.scan();

	/* ---------------- GameJolt login ---------------- */
	const login = panel("gj_login", 440, 190, 400, 340);
	login.add(label("Game Jolt Login", 200, 40, 32, "center"));
	let gjName = "", gjToken = "";
	const nameBox = inputBox("", "Arial", 22, "white", vec2(40, 80), vec2(320, 36), "Username", null, t => gjName = t);
	const tokenBox = inputBox("", "Arial", 22, "white", vec2(40, 130), vec2(320, 36), "Game token", () => gameJolt.login(gjName, gjToken), t => gjToken = t);
	login.add(nameBox);
	login.add(tokenBox);
	const gjStatus = label("", 200, 190, 17, "center", "rgba(255, 255, 255, 0.8)", 360);
	login.add(gjStatus);
	const gjBttn = button("Login", 40, 215, 150, 46, () => {
		if (gameJolt.user != null) gameJolt.logout();
		else gameJolt.login(gjName, gjToken);
	}, 22);
	login.add(gjBttn);
	login.add(button("Close", 210, 215, 150, 46, () => this.close(), 22));
	login.add(label("Your token is on your Game Jolt profile, under Game Token", 200, 290, 15, "center", "rgba(255, 255, 255, 0.6)", 360));
	refresh.push(() => {
		gjStatus.text = gameJolt.status;
		gjBttn.text = (gameJolt.user != null) ? "Logout" : (gameJolt.busy ? "..." : "Login");
	});

	/* ---------------- Pause and win ---------------- */
	const pause = panel("pause_menu", 440, 160, 400, 400);
	pause.add(label("Paused", 200, 50, 44, "center"));
	pause.add(button("Resume", 50, 100, 300, 58, () => this.close()));
	pause.add(button("Restart", 50, 172, 300, 58, () => restart()));
	pause.add(button("Settings", 50, 244, 300, 58, () => this.open(settings)));
	pause.add(button("Main Menu", 50, 316, 300, 58, () => this.show("menu")));
	pause.onOpen = () => en.isPaused = true;
	pause.onClose = () => en.isPaused = false;

	const win = panel("win_screen", 340, 200, 600, 300);
	const winText = label("", 300, 70, 54, "center", "white", 380);
	winText.addShadow(shadow("black", vec2(2, 2), 6));
	win.add(winText);
	const winHint = label("", 300, 130, 18, "center", "rgba(255, 255, 255, 0.7)", 560);
	win.add(winHint);
	win.add(button("Play Again", 80, 190, 210, 60, () => restart()));
	win.add(button("Main Menu", 310, 190, 210, 60, () => this.show("menu")));
	const winIcons = [];
	win.onClose = () => { for (const q of winIcons) q.base.destroy(); winIcons.length = 0; };
	refresh.push(() => winHint.text = controls.keyName(controls.getKeys("Confirm")[0]) + " / " + controls.padButtonName(controls.padBinds[1]["Reset Game"].button) + ": play again   " + controls.keyName(controls.getKeys("Menu")[0]) + ": menu");

	/* ---------------- Debug overlay ---------------- */
	const debugHud = container(8, id("debug_hud", ["menu"]), vec2(0, 0), vec2(1280, 720), null);
	const fpsText = label("", 8, 20, 22, "start", "grey", 300);
	const deltaText = label("", 8, 46, 22, "start", "grey", 300);
	debugHud.add(fpsText);
	debugHud.add(deltaText);
	debugHud.create();
	const cursorH = quad(8, id("debug_cursor_h", ["menu"]), "red", vec2(), vec2(20, 2));
	const cursorV = quad(8, id("debug_cursor_v", ["menu"]), "red", vec2(), vec2(2, 20));
	const cursorText = worldText(8, id("debug_cursor_text", ["menu"]), "", "Arial", 14, "red", vec2(), "left", "top");
	for (const o of [cursorH, cursorV, cursorText]) o.create();

	/* ---------------- Navigation ---------------- */
	//Overlays stack on top of the current screen; only the top one is shown.
	//Any container can be opened as an overlay (mods use this too), so every one ever opened is tracked
	const stack = [];
	const overlays = new Set();
	const setVisible = (box, on) => {
		if (on && !box.base.loaded) {
			box.create();
			if (box.onShow) box.onShow();
		} else if (!on && box.base.loaded) {
			box.base.destroy();
		}
	}
	const updateScreens = () => {
		const top = stack[stack.length - 1];
		setVisible(main, game.state == "menu" && top == undefined);
		setVisible(setup, game.state == "setup" && top == undefined);
		setVisible(tbSetup, game.state == "tbSetup" && top == undefined);
		setVisible(bbSetup, game.state == "bbSetup" && top == undefined);
		setVisible(modPanel, game.state == "setup" && top == undefined && modWidgets.length > 0);
		for (const box of [settings, optionsMenu, controlsMenu, modsMenu, login, pause, win]) overlays.add(box);
		for (const box of overlays) setVisible(box, box === top);
	}

	this.open = (box) => {
		ready = false;
		overlays.add(box);
		const top = stack[stack.length - 1];
		if (top && top.onClose && top !== pause) top.onClose();
		stack.push(box);
		updateScreens();
		if (box.onOpen) box.onOpen();
	}
	this.close = () => {
		ready = false;
		const box = stack.pop();
		if (box && box.onClose) box.onClose();
		updateScreens();
		const top = stack[stack.length - 1];
		if (top && top.onOpen && top !== pause) top.onOpen();
	}
	const closeAll = () => {
		while (stack.length > 0) {
			const box = stack.pop();
			if (box.onClose) box.onClose();
		}
	}

	//Switch screens: "menu", "setup" (Line Battle's), "lineBattle", "tbSetup", "tankBattle", "bbSetup" or "ballBouncers"
	const playing = (state) => state == "lineBattle" || state == "tankBattle" || state == "ballBouncers";
	const setupScreens = {"setup": "lineBattle", "tbSetup": "tankBattle", "bbSetup": "ballBouncers"};
	//The page icon (favicon) follows the game being set up or played, like the old version
	const icons = {"lineBattle": "Line_Battle_Icon.ico", "tankBattle": "Tank_War_Icon.ico", "ballBouncers": "Ball_Bouncers_Icon.ico"};
	const setIcon = (state) => {
		const link = document.querySelector("link[rel=icon]");
		const file = icons[setupScreens[state] || state] || "Main_Icon.ico";
		if (link != null && !link.href.endsWith("/" + file)) link.href = imagePath + "/Icons/" + file;
	}
	this.show = (state) => {
		ready = false;
		closeAll();
		en.isPaused = false;
		if (state != "lineBattle") LB.stop();
		if (state != "tankBattle") TB.stop();
		if (state != "ballBouncers") BB.stop();
		game.state = state;
		setIcon(state);
		profiles.preload();
		updateScreens();
		if (!playing(state)) en.screenMg.setBG("black");
	}

	//The game last started, for Restart and Play Again
	let currentGame = "lineBattle";
	this.startLineBattle = () => {
		currentGame = "lineBattle";
		this.show("lineBattle");
		LB.start();
	}
	this.startTankBattle = () => {
		currentGame = "tankBattle";
		this.show("tankBattle");
		TB.start();
	}
	this.startBallBouncers = () => {
		currentGame = "ballBouncers";
		this.show("ballBouncers");
		BB.start();
	}
	const restart = () => ({"tankBattle": this.startTankBattle, "ballBouncers": this.startBallBouncers}[currentGame] || this.startLineBattle)();

	//Their avatar on both sides of the win text (their tank, in Tank Battle, unless they set an avatar)
	let winPlayer = 0;
	const winIcon = (n) => {
		const icon = profiles.avatar(n);
		if (currentGame == "tankBattle" && Object.values(assets.balls).includes(icon)) return [assets.tanks.blue, assets.tanks.red, assets.tanks.yellow, assets.tanks.green][n - 1];
		return icon;
	}
	//An avatar still downloading when the win screen opened goes in once it arrives
	refresh.push(() => {
		if (winIcons.length == 0) return;
		const icon = winIcon(winPlayer);
		for (const q of winIcons) {
			if (q.color === icon) continue;
			q.color = icon;
			q.loadedImage = null; //rebuild the texture
		}
	});
	//title replaces "<name> Wins!" (Ball Bouncers teams)
	this.showWin = (n, title=null) => {
		winText.text = (title != null) ? title : profiles.name(n) + " Wins!";
		winText.color = ["deepskyblue", "red", "yellow", "lime"][n - 1];
		this.open(win);
		winPlayer = n;
		const icon = winIcon(n);
		for (const x of [400, 880]) {
			const q = quad(8, id("win_icon", ["menu"]), icon, vec2(x, 270), vec2(70, 70));
			q.create();
			winIcons.push(q);
		}
	}

	//Esc / Start
	this.back = () => {
		if (capture != null) {
			capture = null;
			return;
		}
		if (stack.length > 0) {
			if (stack[stack.length - 1] === win) this.show("menu");
			else this.close();
			return;
		}
		if (setupScreens[game.state] != undefined) this.show("menu");
		else if (playing(game.state)) this.open(pause);
	}
	//Enter / play again button (and "done" on the tank upgrade screen)
	this.confirm = () => {
		const top = stack[stack.length - 1];
		if (top === win) restart();
		else if (top != undefined) return;
		else if (game.state == "setup") this.startLineBattle();
		else if (game.state == "tbSetup") this.startTankBattle();
		else if (game.state == "bbSetup") this.startBallBouncers();
		else if (game.state == "tankBattle" && TB.phase == "upgrades") TB.nextShopper();
	}

	//For mods (and tests): is this overlay on top? names: settings, options, controls, mods, login, pause, win
	this.isOpen = (name) => {
		const boxes = {settings, options: optionsMenu, controls: controlsMenu, mods: modsMenu, login, pause, win};
		return stack[stack.length - 1] === boxes[name];
	}
	//The menu panels themselves, for mods that want to add to them (and for tests)
	this.debug = {settings, optionsMenu, controlsMenu, modsMenu, login, pause, win, optTabs, ctrlTabs, tbSetup, tbShop, bbSetup, setCapture: (c) => capture = c};

	en.updater.addUpdate(() => {
		if (!mouse.bttn[0]) ready = true;

		//Binding a gamepad button: first button pressed on that player's pad
		if (capture != null && capture.type == "pad") {
			const p = en.gamepads.player(capture.player);
			const b = p.pressed.findIndex(x => x);
			if (b != -1) {
				controls.setPadButton(capture.player, capture.name, b);
				capture = null;
			}
		}

		//Title image, unless a mod is previewing a background color
		const menuScreen = game.state == "menu" || setupScreens[game.state] != undefined;
		setVisible(mainBG, menuScreen && (previewBG == null || game.state != "setup"));
		if (menuScreen) en.screenMg.setBG((previewBG != null && game.state == "setup") ? previewBG : "black");

		//Debug overlay, kept on top of everything else: anything newer on the top layer draws over it,
		//so it moves back to the end of the layer when that happens
		const top = en.renderer.layers[7];
		if (top[top.length - 1] !== cursorText) {
			for (const o of [debugHud, cursorH, cursorV, cursorText]) {
				o.base.destroy();
				o.create();
			}
		}
		fpsText.text = options.showFPS ? "FPS: " + en.fps : "";
		deltaText.text = options.showDelta ? "Delta: " + (en.dt * 60).toFixed(1) : "";
		cursorH.hidden = cursorV.hidden = cursorText.hidden = !options.debugCursor;
		cursorH.base.pos.set(mouse.pos.x, mouse.pos.y);
		cursorV.base.pos.set(mouse.pos.x, mouse.pos.y);
		cursorText.base.pos.set(mouse.pos.x + 8, mouse.pos.y + 8);
		cursorText.txt = Math.round(mouse.pos.x) + ", " + Math.round(mouse.pos.y);

		setVisible(tbShop, game.state == "tankBattle" && TB.shop != null && TB.shop.n != 0 && stack.length == 0);
		for (const r of refresh) r();
	}, id("menus", ["game"]));
}();

menus.show("menu");
mods.loadEnabled();
