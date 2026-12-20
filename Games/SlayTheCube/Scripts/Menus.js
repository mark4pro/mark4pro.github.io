//Settings menu and controls binder, drawn with the engine's UI widgets. Layout is in the 1000x600 screen.
//Works with the mouse, or with the keys/controller: move to pick, Continue to press, Back to go back
const menus = new function() {
	//Buttons fire on mouse down, so after switching screens presses are ignored until the mouse is let go.
	//Otherwise the click that opened a screen would also press whatever is under the cursor on it
	let ready = false;
	const act = (fn) => () => { if (ready) fn(); };
	const refresh = []; //run every frame to keep text in sync with settings
	let frame = 0;

	const ui = {
		"bg": "rgba(30, 30, 30, 0.85)",
		"hover": "rgba(70, 70, 70, 0.9)",
		"pressed": "rgba(110, 110, 110, 0.95)",
		"tab": "rgba(0, 110, 130, 0.9)",
		"outline": "rgba(255, 255, 255, 0.3)",
		"focus": "yellow",
		"faint": "rgba(255, 255, 255, 0.7)"
	};

	//Widgets
	const button = (txt, x, y, w, h, fn, fSize=24) => {
		const b = bttn(ui.bg, ui.hover, txt, "Arial", fSize, "white", vec2(x, y), vec2(w, h), act(fn));
		b.pColor = ui.pressed;
		b.sColor = ui.outline;
		b.sHColor = "white";
		b.sPColor = "white";
		b.mWidth = w - 16;
		return b;
	}
	const label = (txt, x, y, fSize, align="start", color="white", maxWidth=600) => text(txt, "Arial", fSize, color, vec2(x, y), maxWidth, align, "middle");
	const panel = (name, x, y, w, h) => container(8, id(name, ["menu"]), vec2(x, y), vec2(w, h), "rgba(0, 0, 0, 0.85)");
	//Tab pages sit on top of their panel
	const page = (box, name, x, y, w, h) => container(8, id(name, ["menu"]), vec2(box.base.pos.x + x, box.base.pos.y + y), vec2(w, h), null);
	const pct = (v) => (v <= 0) ? "OFF" : Math.round(v * 100) + "%";

	/*
		Keyboard / controller navigation. Each menu lists its rows of cells, and the focused one is outlined.
			cell = {b: its button, press: what Continue does, adjust: what left/right do (null = move between cells)}
	*/
	const navButtons = new Set();
	const cell = (b, press, adjust=null) => {
		navButtons.add(b);
		return {"b": b, "press": press, "adjust": adjust};
	}
	//A "<  value  >" button: left/right (or clicking either half) change it
	const stepper = (box, x, y, w, h, get, change) => {
		const b = button("", x, y, w, h, () => change((mouse.pos.x < box.base.pos.x + x + w * 0.5) ? -1 : 1), 20);
		box.add(b);
		refresh.push(() => b.text = "<   " + get() + "   >");
		return cell(b, () => change(1), change);
	}

	//Tabs: one container per tab, only the chosen one is shown
	const tabs = (box, names, x, y, w) => {
		const pages = {};
		let current = names[0];
		const cells = names.map((name, i) => {
			const b = button(name, x + i * (w + 8), y, w, 38, () => t.show(name), 20);
			box.add(b);
			return cell(b, () => t.show(name));
		});
		const t = {
			"cells": cells,
			"page": (name, p) => pages[name] = p,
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
		refresh.push(() => names.forEach((n, i) => cells[i].b.color = (n == current) ? ui.tab : ui.bg));
		return t;
	}

	/* ---------------- Settings ---------------- */
	const canQuit = typeof webBuild == "undefined"; //a browser tab can't quit
	const settings = panel("settings_menu", 300, canQuit ? 110 : 140, 400, canQuit ? 380 : 320);
	settings.add(label("Settings", 200, 40, 36, "center"));
	const settingsCells = [
		cell(button("Resume", 50, 80, 300, 50, () => this.closeAll()), () => this.closeAll()),
		cell(button("Restart Level", 50, 145, 300, 50, () => restartLevel()), () => restartLevel()),
		cell(button("Controls", 50, 210, 300, 50, () => this.open(controlsMenu)), () => this.open(controlsMenu))
	];
	if (canQuit) settingsCells.push(cell(button("Quit", 50, 275, 300, 50, () => gui.App.quit()), () => gui.App.quit()));
	for (const c of settingsCells) settings.add(c.b);
	settings.add(label(version + " (Evil Engine)", 390, canQuit ? 355 : 295, 14, "end", "grey", 300));
	settings.rows = () => settingsCells.map(c => [c]);

	const restartLevel = () => {
		this.closeAll();
		loadLevel(game.level);
	}

	/* ---------------- Controls ---------------- */
	const controlsMenu = panel("controls_menu", 100, 30, 800, 540);
	controlsMenu.add(label("Controls", 400, 35, 36, "center"));
	const ctrlTabs = tabs(controlsMenu, ["Keyboard", "Controller"], 226, 65, 170);
	const closeCell = cell(button("Close", 300, 480, 200, 44, () => this.close()), () => this.close());
	controlsMenu.add(closeCell.b);

	//Waiting for a key or controller button to bind (Esc cancels)
	let capture = null; //{type: "key" | "pad", name, slot (keys), frame it started}
	const startCapture = (c) => {
		c.frame = frame;
		capture = c;
	}
	window.addEventListener("keydown", (e) => {
		if (capture == null) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		if (e.repeat) return; //still holding the key that started it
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
	const waitingFor = (type, name, slot=0) => capture != null && capture.type == type && capture.name == name && (type != "key" || capture.slot == slot);

	const keysPage = page(controlsMenu, "ctrl_keys", 40, 115, 720, 360);
	const keyRows = controls.keyActions.map((a, i) => {
		const y = 4 + i * 44;
		keysPage.add(label(a.label, 20, y + 16, 20, "start", "white", 280));
		return [0, 1].map(slot => {
			const bind = () => startCapture({"type": "key", "name": a.name, "slot": slot});
			const b = button("", 330 + slot * 130, y, 120, 32, bind, 18);
			keysPage.add(b);
			refresh.push(() => {
				const waiting = waitingFor("key", a.name, slot);
				b.text = waiting ? "Press..." : controls.keyName(controls.getKeys(a.name)[slot]);
				b.fColor = waiting ? "yellow" : "white";
			});
			return cell(b, bind);
		});
	});
	const keyReset = cell(button("Reset Defaults", 530, 316, 190, 36, () => controls.resetKeys(), 18), () => controls.resetKeys());
	keysPage.add(keyReset.b);
	keysPage.add(label("Pick a key, then press the new one. Esc cancels", 20, 334, 16, "start", ui.faint, 490));
	ctrlTabs.page("Keyboard", keysPage);

	const padPage = page(controlsMenu, "ctrl_pad", 40, 115, 720, 360);
	padPage.add(label("Controller", 20, 20, 20));
	const pickPad = stepper(padPage, 330, 4, 250, 32, () => {
		const p = controls.padPlayer();
		return (p.pinned == null) ? "Auto" : "Pad " + (p.pinned + 1);
	}, (dir) => {
		//Auto, Pad 1, ..., Pad 4 and around
		const p = controls.padPlayer();
		const i = ((p.pinned == null ? -1 : p.pinned) + 1 + dir + 5) % 5 - 1;
		controls.setPadIndex(i < 0 ? null : i);
	});
	const padStatus = label("", 20, 60, 17, "start", "grey", 680);
	padPage.add(padStatus);
	refresh.push(() => {
		const p = controls.padPlayer();
		padStatus.text = p.connected ? "Connected: " + p.id.slice(0, 60) : "Connected: no";
		padStatus.color = p.connected ? "lightgreen" : "grey";
	});
	padPage.add(label("Stick Deadzone", 20, 104, 20));
	const deadzone = stepper(padPage, 330, 88, 250, 32, () => pct(controls.padPlayer().deadzone), (dir) => {
		controls.setDeadzone(clamp(Math.round(controls.padPlayer().deadzone * 20 + dir) / 20, 0, 0.9));
	});
	padPage.add(label("Move", 20, 148, 20));
	padPage.add(label("D-pad / Left Stick", 330, 148, 20, "start", ui.faint, 300));
	const padRows = controls.padActions.map((a, i) => {
		const y = 176 + i * 44;
		padPage.add(label(a.label, 20, y + 16, 20, "start", "white", 280));
		const bind = () => startCapture({"type": "pad", "name": a.name});
		const b = button("", 330, y, 160, 32, bind, 18);
		padPage.add(b);
		refresh.push(() => {
			const waiting = waitingFor("pad", a.name);
			b.text = waiting ? "Press..." : controls.padButtonName(controls.pad[a.name]);
			b.fColor = waiting ? "yellow" : "white";
		});
		return [cell(b, bind)];
	});
	const padReset = cell(button("Reset Defaults", 530, 316, 190, 36, () => controls.resetPad(), 18), () => controls.resetPad());
	padPage.add(padReset.b);
	padPage.add(label("Pick a button, then press the new one on the controller. Esc cancels", 20, 334, 16, "start", ui.faint, 490));
	ctrlTabs.page("Controller", padPage);

	controlsMenu.rows = () => {
		const rows = (ctrlTabs.current() == "Keyboard") ? keyRows.concat([[keyReset]]) : [[pickPad], [deadzone]].concat(padRows, [[padReset]]);
		return [ctrlTabs.cells].concat(rows, [[closeCell]]);
	}
	controlsMenu.onOpen = () => ctrlTabs.show(ctrlTabs.current());
	controlsMenu.onClose = () => { ctrlTabs.hide(); capture = null; };

	/* ---------------- Navigation ---------------- */
	//Menus stack on top of the game, which is paused while any is open; only the top one is shown
	const stack = [];
	const boxes = [settings, controlsMenu];
	const updateScreens = () => {
		const top = stack[stack.length - 1];
		for (const box of boxes) {
			if (box === top && !box.base.loaded) box.create();
			else if (box !== top && box.base.loaded) box.base.destroy();
		}
		game.menuOpen = stack.length > 0;
		en.isPaused = game.menuOpen;
	}
	this.open = (box) => {
		ready = false;
		const top = stack[stack.length - 1];
		if (top && top.onClose) top.onClose();
		stack.push(box);
		box.focus = {"r": 0, "c": 0};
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
	this.isOpen = () => stack.length > 0;
	this.back = () => {
		if (capture != null) capture = null;
		else if (stack.length > 0) this.close();
	}

	//Presses this frame from the keys and controller (the stick counts once each time it's pushed)
	let stickX = 0, stickY = 0;
	const navInput = () => {
		const n = {"x": 0, "y": 0, "select": false, "back": false};
		if (controls.keyPressed("Up")) n.y = -1;
		if (controls.keyPressed("Down")) n.y = 1;
		if (controls.keyPressed("Left")) n.x = -1;
		if (controls.keyPressed("Right")) n.x = 1;
		const p = controls.padPlayer();
		if (p.connected) {
			if (p.wasPressed("up")) n.y = -1;
			if (p.wasPressed("down")) n.y = 1;
			if (p.wasPressed("left")) n.x = -1;
			if (p.wasPressed("right")) n.x = 1;
			const sx = Math.round(p.left.x), sy = Math.round(p.left.y);
			if (sx != 0 && sx != stickX) n.x = sx;
			if (sy != 0 && sy != stickY) n.y = sy;
			stickX = sx;
			stickY = sy;
		}
		n.select = controls.keyPressed("Continue") || controls.padPressed("Continue");
		n.back = controls.keyPressed("Settings") || controls.padPressed("Settings") || controls.padPressed("Back");
		return n;
	}

	const navigate = (box, n) => {
		const rows = box.rows();
		const f = box.focus;
		f.r = clamp(f.r, 0, rows.length - 1);
		f.c = clamp(f.c, 0, rows[f.r].length - 1);
		if (n.y != 0) {
			f.r = (f.r + n.y + rows.length) % rows.length;
			f.c = Math.min(f.c, rows[f.r].length - 1);
		} else if (n.x != 0) {
			const c = rows[f.r][f.c];
			if (c.adjust != null) c.adjust(n.x);
			else f.c = clamp(f.c + n.x, 0, rows[f.r].length - 1);
		}
		if (n.select) rows[f.r][f.c].press();
		else if (n.back) this.back();
	}

	//Outline the focused cell of the menu on top
	const showFocus = () => {
		for (const b of navButtons) {
			b.sColor = ui.outline;
			b.sHColor = "white";
		}
		const top = stack[stack.length - 1];
		if (top == undefined) return;
		const rows = top.rows();
		const row = rows[clamp(top.focus.r, 0, rows.length - 1)];
		const c = row[clamp(top.focus.c, 0, row.length - 1)];
		c.b.sColor = c.b.sHColor = ui.focus;
	}

	en.updater.addUpdate(() => {
		frame++;
		if (!mouse.bttn[0]) ready = true;

		if (capture != null) {
			//Binding a controller button: the first one pressed after the bind started
			if (capture.type == "pad" && frame > capture.frame) {
				const p = controls.padPlayer();
				const b = p.pressed.findIndex(x => x);
				if (b != -1) {
					controls.setPadButton(capture.name, b);
					capture = null;
				}
			}
		} else if (stack.length > 0) {
			navigate(stack[stack.length - 1], navInput());
		} else {
			const n = navInput();
			if (n.select) ok();
			else if (controls.keyPressed("Settings") || controls.padPressed("Settings")) this.open(settings);
		}

		showFocus();
		for (const r of refresh) r();
	}, id("menus", ["game"]));
}();
