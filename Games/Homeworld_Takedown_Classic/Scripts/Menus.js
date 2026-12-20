/*
	Menus, drawn with the engine's UI widgets. The game's own screens (the shipyard, upgrades, the Cube) are laid out in game units
	like the old ones; the settings menus are laid out in screen pixels (1600x1000).
	Every button, checkbox and slider can also be reached with the d-pad / left stick or the movement and shooting keys,
	and pressed with Confirm (A / Enter / Space)
*/
const menus = new function() {
	//Buttons fire on mouse down, so after switching screens presses are ignored until the mouse is let go.
	//Otherwise the click that opened a screen would also press whatever is under the cursor on it
	let ready = false;
	const act = (fn) => () => { if (ready) fn(); };
	const refresh = []; //run every frame to keep text in sync with the game and settings
	const U = (v) => v * S; //game units to screen pixels

	/* ---------------- Focus (controller and keyboard navigation) ---------------- */
	//Everything that can be focused: its container, where it is inside it (screen pixels), and what pressing or adjusting does
	const items = [];
	const focusable = (box, x, y, w, h, press, adjust=null, enabled=null) => {
		const item = {"box": box, "x": x, "y": y, "w": w, "h": h, "press": press, "adjust": adjust, "enabled": enabled};
		items.push(item);
		return item;
	}
	let focus = null;
	let focusShown = false; //only after the controller or keys were used to move, so mouse players don't see it
	const lastMouse = vec2();
	//What can be focused right now: the items on the topmost layer that has any
	const activeItems = () => {
		const live = items.filter(i => i.box.base.loaded && (i.enabled == null || i.enabled()));
		let top = 0;
		for (const i of live) top = Math.max(top, i.box.base.layer);
		return live.filter(i => i.box.base.layer == top);
	}
	const center = (i) => ({"x": i.box.base.pos.x + i.x + i.w * 0.5, "y": i.box.base.pos.y + i.y + i.h * 0.5});
	const moveFocus = (dx, dy) => {
		const list = activeItems();
		if (list.length == 0) return;
		focusShown = true;
		if (!list.includes(focus)) {
			focus = list[0]; //focus starts on the first item made
			return;
		}
		if (dx != 0 && focus.adjust != null) {
			focus.adjust(dx);
			return;
		}
		//The nearest item that way, preferring ones that line up with this one (across = the gap between their edges sideways)
		const c = center(focus);
		let best = null, bestScore = Infinity;
		for (const i of list) {
			if (i === focus) continue;
			const p = center(i);
			const along = (p.x - c.x) * dx + (p.y - c.y) * dy;
			if (along <= 1) continue;
			const across = (dx != 0) ? Math.max(0, Math.abs(p.y - c.y) - (i.h + focus.h) * 0.5) : Math.max(0, Math.abs(p.x - c.x) - (i.w + focus.w) * 0.5);
			const score = along + across * 3;
			if (score < bestScore) {
				bestScore = score;
				best = i;
			}
		}
		if (best != null) focus = best;
	}
	//Outline around the focused item, kept on top of everything
	const ring = quad(8, id("focus_ring", ["menu"]), "rgba(0, 0, 0, 0)", vec2(), vec2());
	ring.base.strokeStyle = "yellow";
	ring.base.lineWidth = 3;
	ring.create();

	/* ---------------- Widgets ---------------- */
	const styles = {
		"menu": {"color": "#812bb3", "hover": "#9a45cc", "press": "#63218a", "stroke": null},
		"dark": {"color": "rgba(30, 10, 45, 0.85)", "hover": "rgba(129, 43, 179, 0.9)", "press": "rgba(99, 33, 138, 0.95)", "stroke": "rgba(255, 255, 255, 0.3)"},
		"clear": {"color": null, "hover": null, "press": null, "stroke": null}
	};
	//Buttons are added to box and can be focused (enabled: when it can be used, null = always)
	const button = (box, txt, x, y, w, h, fn, fSize=26, style=styles.dark, enabled=null) => {
		const b = bttn(style.color, style.hover, txt, "Arial", fSize, "white", vec2(x, y), vec2(w, h), act(() => { if (enabled == null || enabled()) fn(); }));
		b.pColor = style.press;
		b.sColor = style.stroke;
		b.sHColor = (style.stroke == null) ? null : "white";
		b.sPColor = b.sHColor;
		b.mWidth = w - 16;
		box.add(b);
		focusable(box, x, y, w, h, fn, null, enabled);
		return b;
	}
	//A plain colored rectangle inside a container
	const fill = (box, color, x, y, w, h) => {
		const b = bttn(color, color, "", "Arial", 10, "white", vec2(x, y), vec2(w, h), null);
		b.pColor = color;
		box.add(b);
		return b;
	}
	const label = (box, txt, x, y, fSize, align="start", color="white", maxWidth=1200, baseLine="middle") => {
		const t = text(txt, "Arial", fSize, color, vec2(x, y), maxWidth, align, baseLine);
		if (box != null) box.add(t);
		return t;
	}
	//Game unit versions for the game's own screens (y is the text baseline, like the old canvas text)
	const gButton = (box, txt, x, y, w, h, fn, fSize, style=styles.menu, enabled=null) => button(box, txt, U(x), U(y), U(w), U(h), fn, U(fSize), style, enabled);
	const gFill = (box, color, x, y, w, h) => fill(box, color, U(x), U(y), U(w), U(h));
	const gLabel = (box, txt, x, y, fSize, align="start", color="white") => label(box, txt, U(x), U(y), U(fSize), align, color, 1600, "alphabetic");
	const screenBox = (name, layer, color) => container(layer, id(name, ["menu"]), vec2(0, 0), vec2(1600, 1000), color);
	const panel = (name, x, y, w, h, layer=8) => {
		const p = container(layer, id(name, ["menu"]), vec2(x, y), vec2(w, h), "rgb(25, 8, 40)");
		p.debug = false;
		return p;
	}
	const pct = (v) => (v <= 0) ? "OFF" : Math.round(v) + "%";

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
			label(box, txt, x, y, 26, "start", "rgb(200, 150, 255)");
			y += 40;
			return f;
		};
		f.label = (txt) => {
			label(box, txt, x, y, 22);
			return y;
		};
		f.checkbox = (txt, get, set) => {
			const ry = f.label(txt);
			const cx = x + Math.max(labelW, textWidth(txt, 22) + 20);
			const c = chkBox(null, vec2(), vec2(cx, ry - 15), vec2(30, 30), act((on) => set(on)));
			c.onChange = (on) => { if (ready) set(on); else c.chk = !on; };
			c.chk = get();
			box.add(c);
			focusable(box, cx, ry - 15, 30, 30, () => set(!get()));
			refresh.push(() => c.chk = get());
			y += 42;
			return f;
		};
		f.slider = (txt, min, max, get, set, show=null, width=260, step=null) => {
			const ry = f.label(txt);
			const s = rSlider(0, "rgb(60, 40, 75)", "rgb(140, 90, 170)", "#812bb3", "#bc8dd3", "white", vec2(x + labelW, ry - 9), vec2(width, 18), null);
			//The engine passes the ratio from before this drag step, so read the new position from val instead
			s.onChange = () => set(min + (clamp(s.val, 0, 100) / 100) * (max - min));
			box.add(s);
			const by = (step != null) ? step : (max - min) / 20;
			focusable(box, x + labelW, ry - 9, width, 18, () => {}, (d) => set(clamp(get() + d * by, min, max)));
			const v = label(box, "", x + labelW + width + 45, ry, 20, "center", "white", 80);
			refresh.push(() => {
				s.val = ((get() - min) / (max - min)) * 100;
				v.text = show ? show(get()) : String(Math.round(get()));
			});
			y += 42;
			return f;
		};
		f.stepper = (txt, get, prev, next, width=260) => {
			const ry = f.label(txt);
			button(box, "<", x + labelW, ry - 17, 40, 34, prev, 22);
			button(box, ">", x + labelW + width - 40, ry - 17, 40, 34, next, 22);
			const v = label(box, "", x + labelW + width / 2, ry, 22, "center", "white", width - 90);
			refresh.push(() => v.text = String(get()));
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
		names.forEach((name, i) => tabButtons[name] = button(box, name, x + i * (w + 8), y, w, 38, () => t.show(name), 20));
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
			for (const n in tabButtons) tabButtons[n].color = (n == current) ? "#812bb3" : styles.dark.color;
		});
		return t;
	}
	//Tab pages sit on top of their panel
	const page = (box, name, x, y, w, h) => container(8, id(name, ["menu"]), vec2(box.base.pos.x + x, box.base.pos.y + y), vec2(w, h), null);

	/* ---------------- Pause menu ("Collection", with the shipyard) ---------------- */
	const pause = screenBox("pause_menu", 6, "#451661");
	gLabel(pause, "Collection", 400, 30, 20, "center");
	gFill(pause, "grey", 300, 40, 200, 200);
	gLabel(pause, "Shipyard", 400, 55, 15, "center");
	ships.forEach((s, i) => {
		const [x, y] = view.yardSpots[i];
		gButton(pause, "", x - 4, y - 4, s.size + 8, s.size + 8, () => play.pickShip(i), 10, styles.clear);
		gLabel(pause, "#" + (i + 1), x + s.size / 2, (i < 5) ? 105 : 155, 15, "center");
	});
	const warpButton = gButton(pause, "", 297.5, 450, 205, 50, () => play.goToWarpFromPause(), 20, styles.menu, () => play.wave != 22);
	const tipText = gLabel(pause, "", 10, 482.5, 16);
	const weaponStats = [50, 65, 80, 95, 110, 125].map(y => gLabel(pause, "", 45, y, 15));
	const shipStats = [50, 65, 80, 95, 110].map(y => gLabel(pause, "", 555, y, 15));
	refresh.push(() => {
		const w = weapons[player.weapon];
		const lines = ["Weapon Stats:", "Name: " + w.name, "Damage: " + w.damage, "Range: " + w.range, "Cool Down: " + w.cooldown, "Special: " + w.special];
		weaponStats.forEach((t, i) => t.text = lines[i]);
		const shipLines = ["Ship Stats:", "Number: #" + (player.ship + 1), "Max Health: " + player.maxHealth(), "Starting Speed: " + startSpeed, "Max Speed: " + maxSpeed];
		shipStats.forEach((t, i) => t.text = shipLines[i]);
		tipText.text = "Tip: " + play.tip;
		warpButton.text = "(" + controls.hint("Go To Warp", "Go To Warp") + ") Goto Warp";
		warpButton.alpha = (play.wave != 22) ? 1 : 0;
	});

	/* ---------------- Upgrade menu (between waves) ---------------- */
	const upgrade = screenBox("upgrade_menu", 6, "#451661");
	gFill(upgrade, "black", 0, 0, 310, 500);
	gFill(upgrade, "#63218a", 0, 0, 300, 500);
	gLabel(upgrade, "Upgrade Menu", 345, 30, 20);
	gLabel(upgrade, "You Finished A Wave!", 45, 30, 20);
	const upgradeButton = gButton(upgrade, "", 330, 50, 205, 50, () => play.buyWeaponUpgrade(), 15);
	const healthButton = gButton(upgrade, "", 565, 50, 205, 50, () => play.recoverHealth(), 15);
	const ammoButton = gButton(upgrade, "", 565, 120, 205, 50, () => play.recoverAmmo(), 15);
	const exitButton = gButton(upgrade, "", 330, 450, 160, 50, () => play.back(), 15);
	gLabel(upgrade, "Exits the upgrade menu. ->", 45, 480, 15);
	const upgradeInfo = [80, 95, 110, 125, 140, 155, 170].map(y => gLabel(upgrade, "", 45, y, 15));
	const healthCost = gLabel(upgrade, "", 45, 450, 15);
	const ammoCost = gLabel(upgrade, "", 45, 465, 15);
	refresh.push(() => {
		const n = player.upgrades;
		const key = (k) => controls.keyName(controls.getKeys(k)[0]);
		const next = weaponUpgrades[n];
		upgradeButton.text = (next != null) ? "#" + key("Slot 1") + " Weapon Upgrade (" + (n + 1) + "/2)" : "MAXED";
		upgradeButton.fColor = (next != null && play.money >= next.cost) ? "white" : "#bc8dd3";
		const info = (next != null) ? ["Weapon Upgrade (" + (n + 1) + "/2) ->", ...next.lines] : [];
		upgradeInfo.forEach((t, i) => t.text = info[i] || "");
		const hFull = play.healthCost() <= 0;
		const aFull = play.ammoCost() <= 0;
		healthButton.text = hFull ? "Health Full!" : "(" + key("Recover Health") + ") Recover Health";
		ammoButton.text = aFull ? "Ammo Full!" : "(" + key("Recover Ammo") + ") Recover Ammo";
		healthCost.text = hFull ? "" : "Health Recovery Cost: $" + play.healthCost();
		ammoCost.text = aFull ? "" : "Ammo Recovery Cost: $" + play.ammoCost();
		exitButton.text = "Press " + controls.hint("Back", "Settings / Back") + " To Exit";
	});

	/* ---------------- The Cube pickup ---------------- */
	const cubeAlert = screenBox("cube_alert", 7, "#451661");
	gLabel(cubeAlert, "You Found The Cube!", 400, 60, 20, "center");
	const cubeHint = gLabel(cubeAlert, "", 400, 80, 20, "center");
	gButton(cubeAlert, "OK", 350, 120, 100, 40, () => play.back(), 18);
	refresh.push(() => cubeHint.text = controls.padConnected()
		? "Press " + controls.hint("Slot 1", "Next Weapon") + " to cycle between this weapon!"
		: "Press " + controls.keyName(controls.getKeys("Slot 1")[0]) + " on top of the keyboard to cycle between this weapon!");

	/* ---------------- Settings (Esc) ---------------- */
	const inGame = () => play.screen == "game";
	const settings = panel("settings_menu", 600, 230, 400, 540);
	label(settings, "Settings", 200, 45, 40, "center");
	button(settings, "Resume", 50, 90, 300, 55, () => this.closeAll());
	button(settings, "Controls", 50, 160, 300, 55, () => this.open(controlsMenu));
	button(settings, "Options", 50, 230, 300, 55, () => this.open(optionsMenu));
	const mainMenuButton = button(settings, "Main Menu", 50, 300, 300, 55, () => {
		this.closeAll();
		play.toTitle();
	}, 26, styles.dark, inGame);
	if (typeof webBuild == "undefined") button(settings, "Quit Game", 50, 370, 300, 55, () => gui.App.quit());
	label(settings, version + " (Evil Engine)", 200, 510, 16, "center", "rgba(255, 255, 255, 0.5)");
	refresh.push(() => mainMenuButton.alpha = inGame() ? 1 : 0.3);

	/* ---------------- Options ---------------- */
	const optionsMenu = panel("options_menu", 350, 180, 900, 640);
	label(optionsMenu, "Options", 450, 40, 40, "center");
	const optTabs = tabs(optionsMenu, ["Audio", "Graphics", "Debug"], 170, 75, 180);
	button(optionsMenu, "Close", 350, 580, 200, 44, () => this.close());
	const O = options;

	const audioPage = page(optionsMenu, "opt_audio", 60, 130, 780, 440);
	form(audioPage, 0, 330).at(20)
		.slider("Music Volume", 0, 100, () => O.musicVolume, v => O.set("musicVolume", Math.round(v)), pct, 260, 5)
		.slider("Sound Effects Volume", 0, 100, () => O.sfxVolume, v => O.set("sfxVolume", Math.round(v)), pct, 260, 5)
		.checkbox("Mute Everything", () => O.muted, v => O.set("muted", v))
		.checkbox("Mute \"Shooting\" Sound Effect", () => O.muteShooting, v => O.set("muteShooting", v))
		.checkbox("Mute \"Low Ammo\" Sound Effect", () => O.muteLowAmmo, v => O.set("muteLowAmmo", v))
		.checkbox("Mute \"Explosion\" Sound Effect", () => O.muteExplosion, v => O.set("muteExplosion", v));
	optTabs.page("Audio", audioPage);

	const gfxPage = page(optionsMenu, "opt_graphics", 60, 130, 780, 440);
	form(gfxPage, 0, 330).at(20)
		.checkbox("Image Smoothing", () => O.imageSmoothing, v => O.set("imageSmoothing", v))
		.checkbox("Player Shadows", () => O.playerShadows, v => O.set("playerShadows", v))
		.checkbox("Level Shadows", () => O.levelShadows, v => O.set("levelShadows", v))
		.checkbox("UI Shadows", () => O.uiShadows, v => O.set("uiShadows", v))
		.checkbox("Animated Sprites", () => O.animatedSprites, v => O.set("animatedSprites", v))
		.checkbox("Enemy Health Bars", () => O.healthBars, v => O.set("healthBars", v));
	optTabs.page("Graphics", gfxPage);

	const debugPage = page(optionsMenu, "opt_debug", 60, 130, 780, 440);
	form(debugPage, 0, 330).at(20).checkbox("Show FPS", () => O.showFPS, v => O.set("showFPS", v));
	const perfHint = label(debugPage, "", 0, 90, 18, "start", "rgba(255, 255, 255, 0.7)", 760);
	refresh.push(() => perfHint.text = "The engine's performance graphs open with " + controls.keyName(controls.getKeys("Perf")[0]) + " (Controls > Keyboard)");
	optTabs.page("Debug", debugPage);
	optionsMenu.onOpen = () => optTabs.show(optTabs.current());
	optionsMenu.onClose = () => optTabs.hide();

	/* ---------------- Controls ---------------- */
	const controlsMenu = panel("controls_menu", 350, 170, 900, 660);
	label(controlsMenu, "Controls", 450, 35, 40, "center");
	const ctrlTabs = tabs(controlsMenu, ["Keyboard", "Controller"], 260, 65, 180);
	button(controlsMenu, "Close", 350, 605, 200, 44, () => this.close());

	//Waiting for a key or pad button to bind (Esc cancels)
	let capture = null; //{type: "key" | "pad", ...}
	this.capturing = () => capture != null;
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
	const rowH = Math.min(52, Math.floor(410 / keyRows));
	controls.keyActions.forEach((a, i) => {
		const col = (i < keyRows) ? 0 : 410;
		const y = 4 + (i % keyRows) * rowH;
		label(keysPage, a.label, col, y + 15, 16, "start", "white", 190);
		for (let slot=0; slot<2; slot++) {
			const b = button(keysPage, "", col + 200 + slot * 100, y, 92, rowH - 4, () => capture = {"type": "key", "name": a.name, "slot": slot}, 16);
			refresh.push(() => {
				const waiting = capture != null && capture.type == "key" && capture.name == a.name && capture.slot == slot;
				b.text = waiting ? "Press..." : controls.keyName(controls.getKeys(a.name)[slot]);
				b.fColor = waiting ? "yellow" : "white";
			});
		}
	});
	label(keysPage, "Click a key, then press the new one. Esc cancels", 0, 440, 17, "start", "rgba(255, 255, 255, 0.7)", 500);
	button(keysPage, "Reset Defaults", 620, 422, 190, 36, () => controls.resetKeys(), 18);
	ctrlTabs.page("Keyboard", keysPage);

	const padPage = page(controlsMenu, "ctrl_pad", 40, 115, 820, 480);
	const pad = () => en.gamepads.player(1);
	const pfm = form(padPage, 60, 260).at(20);
	pfm.stepper("Controller", () => (pad().pinned == null) ? "Auto" : "Pad " + (pad().pinned + 1), () => {
		const v = (pad().pinned == null) ? 3 : pad().pinned - 1;
		en.gamepads.setPad(1, v < 0 ? null : v);
	}, () => {
		const v = (pad().pinned == null) ? 0 : pad().pinned + 1;
		en.gamepads.setPad(1, v > 3 ? null : v);
	});
	const padStatus = label(padPage, "", 60, pfm.y(), 20, "start", "white", 700);
	refresh.push(() => {
		padStatus.text = pad().connected ? "Connected: " + pad().id.slice(0, 60) : "Connected: no";
		padStatus.color = pad().connected ? "lightgreen" : "grey";
	});
	pfm.gap(42);
	pfm.slider("Stick Deadzone", 0, 0.9, () => pad().deadzone, v => controls.setDeadzone(Math.round(v * 100) / 100), v => Math.round(v * 100) + "%", 260, 0.05);
	//Button binds in two columns
	const padRows = Math.ceil(controls.padActions.length / 2);
	controls.padActions.forEach((a, i) => {
		const col = (i < padRows) ? 0 : 410;
		const y = pfm.y() + 8 + (i % padRows) * 40;
		label(padPage, a.name, col + 60, y + 17, 18, "start", "white", 170);
		const b = button(padPage, "", col + 240, y, 120, 34, () => capture = {"type": "pad", "name": a.name}, 18);
		refresh.push(() => {
			const waiting = capture != null && capture.type == "pad" && capture.name == a.name;
			b.text = waiting ? "Press..." : controls.padButtonName(controls.padBinds[a.name].button);
			b.fColor = waiting ? "yellow" : "white";
		});
	});
	label(padPage, "Left stick / d-pad moves, the right stick shoots too. Click a button, then press the new one. Esc cancels", 0, 440, 15, "start", "rgba(255, 255, 255, 0.7)", 600);
	button(padPage, "Reset Defaults", 620, 422, 190, 36, () => controls.resetPad(), 18);
	ctrlTabs.page("Controller", padPage);
	controlsMenu.onOpen = () => ctrlTabs.show(ctrlTabs.current());
	controlsMenu.onClose = () => { ctrlTabs.hide(); capture = null; };

	/* ---------------- Navigation ---------------- */
	//Settings menus stack on top of whatever screen is showing; only the top one is shown
	const stack = [];
	const overlays = [settings, optionsMenu, controlsMenu];
	const setVisible = (box, on) => {
		if (on && !box.base.loaded) box.create();
		else if (!on && box.base.loaded) box.base.destroy();
	}
	const updateScreens = () => {
		const top = stack[stack.length - 1];
		for (const box of overlays) setVisible(box, box === top);
		const inGame = play.screen == "game";
		setVisible(pause, inGame && play.paused && !play.cubeAlert);
		setVisible(upgrade, inGame && play.upgradeOpen);
		setVisible(cubeAlert, inGame && play.cubeAlert);
	}

	this.settingsOpen = () => stack.length > 0;
	this.open = (box) => {
		ready = false;
		const top = stack[stack.length - 1];
		if (top && top.onClose) top.onClose();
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
		if (top && top.onOpen) top.onOpen();
	}
	this.closeAll = () => {
		while (stack.length > 0) this.close();
	}
	//Esc / Start: cancel a rebind, close a settings menu, close what's open over the game, or open the settings
	this.back = () => {
		if (capture != null) {
			capture = null;
			ready = false;
			return;
		}
		if (stack.length > 0) return this.close();
		if (play.screen != "loading" && !play.back()) this.open(settings);
	}
	//Q / Select: opens or closes the shipyard
	this.shipyard = () => {
		if (stack.length == 0 && capture == null) play.togglePause();
	}
	//Enter / Space / A: press the focused item if a menu is up, otherwise the game's own confirm
	this.confirm = () => {
		if (capture != null) return;
		const list = activeItems();
		if (list.length > 0) {
			if (!list.includes(focus)) focus = list[0]; //focus starts on the first item made
			focus.press();
			ready = false;
			return;
		}
		play.confirm();
	}

	//Menu directions from the keys, d-pad and left stick (holding the stick repeats)
	let stickDir = "";
	let stickHold = 0;
	const dirs = {"up": [0, -1], "down": [0, 1], "left": [-1, 0], "right": [1, 0]};
	const navDirection = (dt) => {
		const k = (name) => en.keyBinder.wasPressed(name);
		for (const d in dirs) {
			const cap = d[0].toUpperCase() + d.slice(1);
			if (k("Move " + cap) || k("Shoot " + cap)) return d;
		}
		const p = pad();
		if (!p.connected) return "";
		for (const d in dirs) if (p.wasPressed(d)) return d;
		const s = p.left;
		const now = (s.mag < 0.5) ? "" : ((Math.abs(s.x) > Math.abs(s.y)) ? (s.x < 0 ? "left" : "right") : (s.y < 0 ? "up" : "down"));
		if (now != stickDir) {
			stickDir = now;
			stickHold = 0;
			return now;
		}
		if (now != "" && (stickHold += dt) > 0.4) {
			stickHold = 0.28;
			return now;
		}
		return "";
	}

	//For tests and debugging
	this.debug = {settings, optionsMenu, controlsMenu, pause, upgrade, cubeAlert, optTabs, ctrlTabs, "activeItems": activeItems, "focus": () => focus, "setCapture": (c) => capture = c};

	en.updater.addUpdate(() => {
		if (!mouse.bttn[0]) ready = true;
		updateScreens();

		//Binding a controller button: the first one pressed
		if (capture != null && capture.type == "pad") {
			const b = pad().pressed.findIndex(x => x);
			if (b != -1) {
				controls.setPadButton(capture.name, b);
				capture = null;
			}
		}

		//Focus
		const list = activeItems();
		if (capture == null && list.length > 0) {
			const d = navDirection(en.dt);
			if (d != "") moveFocus(dirs[d][0], dirs[d][1]);
			//B backs out of menus (unless it's already the back button)
			if (pad().connected && pad().wasPressed("b") && controls.padBinds["Settings / Back"].button != padButton("b")) this.back();
		}
		if (!list.includes(focus)) focus = null;
		if (mouse.pos.x != lastMouse.x || mouse.pos.y != lastMouse.y) focusShown = false;
		lastMouse.set(mouse.pos.x, mouse.pos.y);
		show(ring, focus != null && focusShown);
		if (focus != null) {
			const c = center(focus);
			ring.size.set(focus.w + 8, focus.h + 8);
			ring.base.pos.set(c.x, c.y);
		}
		//Keep the ring on top: anything newer on the top layer draws over it
		const top = en.renderer.layers[7];
		if (top[top.length - 1] !== ring) {
			ring.base.destroy();
			ring.create();
		}

		for (const r of refresh) r();
	}, id("menus", ["game"]));
}();

//Main loop: the game's fixed ticks, then everything on screen follows it
en.updater.addUpdate(() => {
	play.update(en.dt);
	view.sync(en.dt);
}, id("main", ["game"]));
en.screenMg.setBG("black");
