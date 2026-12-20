/**Menus
 * Each screen is a container on RPG_UI_LAYER, only the current one is created
 * main- background, Start and Settings
 * slots- 3 save slots, each with an X to delete it (click the X twice, right click cancels)
 * settings- rebind the move and use keys
 */
const RPG_UI_LAYER = 7;
const RPG_FONT = "Consolas, monospace";
const RPG_BTTN_COLOR = "#737373";
const RPG_BTTN_HOVER = "#969696";
const RPG_RES = vec2(800, 600);

const rpgMenuBG = resourceLoader(fPath(RPG_IMG_DIR, "Demo_Main_Menu.png"), id("rpg_menu_bg"), 0);
const rpgCloseImg = resourceLoader(fPath(RPG_IMG_DIR, "Close_UI_Button.png"), id("rpg_close_bttn"), 0);

/*
	A press only counts once the mouse was let go after the last screen change, so the click that opened a screen
	can't also press a button under the cursor on the new one
*/
let rpgClickReady = false;
const rpgClick = (func) => () => { if (rpgClickReady) func(); };

//Container children. Positions are the center, like the original demo's components
const rpgButton = (txt="", center=vec2(), size=vec2(), fSize=30, onPress=null) => {
	const b = bttn(RPG_BTTN_COLOR, RPG_BTTN_HOVER, txt, RPG_FONT, fSize, "white", vec2(center.x - size.x * 0.5, center.y - size.y * 0.5), size, rpgClick(onPress));
	b.mWidth = size.x - 10;
	return b;
}
const rpgLabel = (txt="", center=vec2(), fSize=30, color="white") => text(txt, RPG_FONT, fSize, color, center, RPG_RES.x - 40, "center", "middle");
const rpgCloseButton = (center=vec2(), size=vec2(), onPress=null) => texBttn(rpgCloseImg, vec2(50, 0), vec2(50, 0), fill2(50), vec2(center.x - size.x * 0.5, center.y - size.y * 0.5), size, rpgClick(onPress));
const rpgImage = (res, pos=vec2(), size=vec2()) => ({
	draw: (scaleF) => {
		if (res.data.img == null) return;
		ctx.globalAlpha = 1;
		ctx.shadowColor = "rgba(0, 0, 0, 0)";
		ctx.drawImage(res.data.img, pos.x * scaleF.x, pos.y * scaleF.y, size.x * scaleF.x, size.y * scaleF.y);
	}
});
const rpgScreen = (name="", color=null) => container(RPG_UI_LAYER, id(name, ["rpg", "ui"]), vec2(), RPG_RES.dup(), color, true);
const rpgMouseOver = (center=vec2(), size=vec2()) => Math.abs(mouse.pos.x - center.x) <= size.x * 0.5 && Math.abs(mouse.pos.y - center.y) <= size.y * 0.5;

const rpgMenus = {
	screens: {},
	current: null,
	deleteArmed: 0, //slot whose X was clicked once, 0 = none
	rebinding: null //key name waiting for a new key
};

//Main menu
rpgMenus.screens.main = rpgScreen("rpgMainMenu");
rpgMenus.screens.main.add(rpgImage(rpgMenuBG, vec2(), RPG_RES));
rpgMenus.screens.main.add(rpgButton("Start", vec2(400, 450), vec2(150, 50), 30, () => rpgShowScreen("slots")));
rpgMenus.screens.main.add(rpgButton("Settings", vec2(400, 525), vec2(150, 50), 30, () => rpgShowScreen("settings")));

//Save slots
rpgMenus.screens.slots = rpgScreen("rpgSlotMenu", "darkgrey");
rpgMenus.screens.slots.add(rpgLabel("Pick a save slot:", vec2(400, 30)));
rpgMenus.slotStatus = [];
for (let slot=1; slot<=RPG_SAVE_SLOTS; slot++) {
	const y = slot * 100;
	const xCenter = vec2(500, y - 35);
	const xSize = fill2(20);
	//The X sits on the slot button's corner, a click on it shouldn't also pick the slot
	rpgMenus.screens.slots.add(rpgButton("Slot " + slot, vec2(400, y), vec2(200, 70), 30, () => {
		if (rpgMenus.deleteArmed == 0 && !rpgMouseOver(xCenter, xSize)) rpgStartGame(slot);
	}));
	const status = rpgLabel("", vec2(400, y + 24), 12, "#dddddd");
	rpgMenus.slotStatus.push(status);
	rpgMenus.screens.slots.add(status);
	rpgMenus.screens.slots.add(rpgCloseButton(xCenter, xSize, () => {
		if (rpgMenus.deleteArmed == 0) {
			rpgMenus.deleteArmed = slot;
		} else if (rpgMenus.deleteArmed == slot) {
			rpgSaves.remove(slot);
			rpgMenus.deleteArmed = 0;
			rpgRefreshSlots();
		}
	}));
}
rpgMenus.screens.slots.add(rpgCloseButton(vec2(787.5, 12.5), fill2(25), () => rpgShowScreen("main")));

rpgMenus.deleteWarning = container(RPG_UI_LAYER, id("rpgDeleteWarning", ["rpg", "ui"]), vec2(25, 275), vec2(750, 100), "grey", true);
rpgMenus.deleteWarning.base.alpha = 0.7;
for (const [i, line] of ["Warning this will delete your save data in this slot!", "If you want to delete the data click the X over the slot again.", "If you want to cancel right click anywhere on screen."].entries()) {
	const l = rpgLabel(line, vec2(375, 30 + i * 20), 20, "#ececec");
	l.alpha = 0.7;
	l.addShadow(shadow("red", vec2(), 10));
	rpgMenus.deleteWarning.add(l);
}

const rpgRefreshSlots = () => {
	for (let i=0; i<RPG_SAVE_SLOTS; i++) rpgMenus.slotStatus[i].text = rpgSaves.exists(i + 1) ? "Continue" : "New game";
}

//Settings
rpgMenus.screens.settings = rpgScreen("rpgSettingsMenu", "darkgrey");
rpgMenus.screens.settings.add(rpgLabel("Settings:", vec2(400, 30)));
rpgMenus.keyLabels = {};
for (const [i, name] of Object.keys(rpgKeys).entries()) {
	const y = 100 + i * 135;
	rpgMenus.keyLabels[name] = rpgLabel("", vec2(400, y - 10));
	rpgMenus.screens.settings.add(rpgMenus.keyLabels[name]);
	rpgMenus.screens.settings.add(rpgButton("Change", vec2(400, y + 50), vec2(200, 70), 30, () => rpgMenus.rebinding = name));
}
rpgMenus.screens.settings.add(rpgCloseButton(vec2(787.5, 12.5), fill2(25), () => {
	if (rpgMenus.rebinding == null) rpgShowScreen("main");
}));

//The next key pressed while rebinding becomes the new key, Escape cancels
document.addEventListener("keydown", (e) => {
	if (rpgMenus.rebinding == null) return;
	if (e.code != "Escape") rpgSetKey(rpgMenus.rebinding, e.code);
	rpgMenus.rebinding = null;
});

//null hides every screen
const rpgShowScreen = (name=null) => {
	for (const n in rpgMenus.screens) if (rpgMenus.screens[n].base.loaded) rpgMenus.screens[n].base.destroy();
	if (rpgMenus.deleteWarning.base.loaded) rpgMenus.deleteWarning.base.destroy();
	rpgMenus.current = name;
	rpgMenus.deleteArmed = 0;
	rpgMenus.rebinding = null;
	rpgClickReady = false;

	if (name == null) return;
	if (name == "slots") rpgRefreshSlots();
	rpgMenus.screens[name].create();
}

const rpgUpdateMenus = () => {
	if (!mouse.bttn[0]) rpgClickReady = true;

	if (rpgMenus.current == "slots") {
		if (mouse.bttn[2]) rpgMenus.deleteArmed = 0;
		//Created after the slot screen, so it draws on top of it
		const warn = rpgMenus.deleteArmed != 0;
		if (warn && !rpgMenus.deleteWarning.base.loaded) rpgMenus.deleteWarning.create();
		if (!warn && rpgMenus.deleteWarning.base.loaded) rpgMenus.deleteWarning.base.destroy();
	}

	if (rpgMenus.current == "settings") {
		for (const name in rpgKeys) {
			const k = rpgKeys[name];
			rpgMenus.keyLabels[name].text = (rpgMenus.rebinding == name) ? "Hit Any Key" : k.label + " " + rpgKeyName(k.code);
		}
	}
}

//Yes/No pop-up for picking things up and opening doors
const rpgPopup = {
	box: container(RPG_UI_LAYER, id("rpgPopup", ["rpg", "ui"]), vec2(290, 260), vec2(220, 80), "darkgrey", true),
	label: rpgLabel("", vec2(110, 24), 14),
	onYes: null,
	isOpen: () => rpgPopup.box.base.loaded,
	open: (txt="", onYes=null) => {
		rpgPopup.label.text = txt;
		rpgPopup.onYes = onYes;
		rpgClickReady = false;
		rpgPopup.box.create();
	},
	close: () => {
		if (rpgPopup.isOpen()) rpgPopup.box.base.destroy();
		rpgPopup.onYes = null;
	}
};
rpgPopup.box.add(rpgPopup.label);
rpgPopup.box.add(rpgButton("Yes", vec2(75, 56), vec2(60, 24), 14, () => {
	const yes = rpgPopup.onYes;
	rpgPopup.close();
	if (yes != null) yes();
}));
rpgPopup.box.add(rpgButton("No", vec2(145, 56), vec2(60, 24), 14, () => rpgPopup.close()));
