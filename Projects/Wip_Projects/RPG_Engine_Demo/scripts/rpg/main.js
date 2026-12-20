/**Game states and the main loop
 * menu- one of the menu screens is up, no map
 * game- the map is set, the player moves and the camera follows
 */
const RPG_TEXT_LAYER = 5;
const RPG_CAM_MARGIN = vec2(200, 150); //the camera scrolls once the player gets this close to the screen edge
const RPG_AUTOSAVE_TIME = 5; //seconds

en.screenMg.setRes(RPG_RES.dup());

const rpg = {
	state: "menu",
	slot: 0,
	player: null,
	saveTime: 0,
	//"Press E!" and "You don't have a Yellow Key!", above the player
	prompt: worldText(RPG_TEXT_LAYER, id("rpgPrompt", ["rpg"]), "", RPG_FONT, 12, "white", vec2())
};
rpg.prompt.addShadow(shadow("black", vec2(2, 2), 5));

const rpgSave = () => {
	if (rpg.player != null) rpgSaves.write(rpg.slot, rpg.player.toSave());
	rpg.saveTime = 0;
}

const rpgStartGame = (slot=1) => {
	rpgShowScreen(null);
	rpg.slot = slot;

	const loaded = rpgSaves.load(slot);
	rpgStartMap(loaded?.removed ?? []);
	const save = loaded ?? rpgSaves.fresh(rpgFindObject("stairs_entrance").pos);

	rpg.player = rpgPlayer(save);
	rpg.player.create();
	rpg.prompt.create();

	en.tileMg.camera.pos.set(0, 0);
	rpgFollowCamera();
	rpg.state = "game";
	rpgSave();
}

const rpgExitToMenu = () => {
	rpgSave();
	rpgPopup.close();
	rpg.player.destroy();
	rpg.player = null;
	rpg.prompt.base.destroy();
	rpgClearMap();
	rpg.state = "menu";
	rpgShowScreen("main");
}

//Keeps the player out of the screen edges and the map filling the screen (centered when it's smaller)
const rpgFollowCamera = () => {
	const cam = en.tileMg.camera;
	const res = en.screenMg.resolution;
	const m = rpgWorld.map;
	const p = en.tileMg.worldToScreen(rpg.player.pos);

	if (p.x < RPG_CAM_MARGIN.x) cam.pos.x += RPG_CAM_MARGIN.x - p.x;
	else if (p.x > res.x - RPG_CAM_MARGIN.x) cam.pos.x -= p.x - (res.x - RPG_CAM_MARGIN.x);
	if (p.y < RPG_CAM_MARGIN.y) cam.pos.y += RPG_CAM_MARGIN.y - p.y;
	else if (p.y > res.y - RPG_CAM_MARGIN.y) cam.pos.y -= p.y - (res.y - RPG_CAM_MARGIN.y);

	const mapW = m.size.x * m.gridSize.x * cam.zoom;
	const mapH = m.size.y * m.gridSize.y * cam.zoom;
	cam.pos.x = (mapW > res.x) ? clamp(cam.pos.x, res.x - mapW, 0) : (res.x - mapW) * 0.5;
	cam.pos.y = (mapH > res.y) ? clamp(cam.pos.y, res.y - mapH, 0) : (res.y - mapH) * 0.5;
}

const rpgUseText = (extra="") => "Press " + rpgKeyName(rpgKeys.use.code) + extra + "!";

//Keys, doors and portals. Only the first thing the player is at gets handled
const rpgBody = circleShape();
const rpgTouch = circleShape();
const rpgObjCircle = circleShape();
const rpgInteract = (use=false) => {
	const p = rpg.player;
	const inv = p.stats.inventory;
	rpgBody.x = rpgTouch.x = p.pos.x;
	rpgBody.y = rpgTouch.y = p.pos.y;
	rpgBody.r = p.radius;
	rpgTouch.r = p.radius + 2; //solid things can only be touched, never overlapped

	for (const o of rpgWorld.objects) {
		if (o.removed) continue;
		rpgObjCircle.x = o.pos.x;
		rpgObjCircle.y = o.pos.y;
		rpgObjCircle.r = Math.max(o.size.x, o.size.y) * 0.5;

		switch (o.type) {
			case "yellow_key":
				if (!circleVsCircle(rpgBody, rpgObjCircle)) continue;
				if (use) rpgPopup.open("Pick up a " + o.name + "?", () => {
					inv.keys.push(o.link);
					rpgRemoveObject(o);
					rpgSave();
				});
				return rpgUseText();

			case "yellow_door":
				if (!shapeVsShape(rpgTouch, o.shape)) continue;
				if (!inv.keys.includes(o.link)) return "You don't have a Yellow Key!";
				if (use) rpgPopup.open("Open " + o.name + "?", () => {
					inv.keys.splice(inv.keys.indexOf(o.link), 1);
					rpgRemoveObject(o);
					rpgSave();
				});
				return rpgUseText();

			case "portal":
			case "portal_exit":
				if (!circleVsCircle(rpgBody, rpgObjCircle)) continue;
				if (use) {
					const other = rpgFindObject((o.type == "portal") ? "portal_exit" : "portal", o.link);
					if (other != null) {
						p.teleport(other.pos);
						rpgSave();
					}
				}
				return rpgUseText(" to enter Portal");
		}
	}
	return "";
}

const rpgCursorWorld = vec2();
const rpgUpdateGame = () => {
	const p = rpg.player;
	const dt = Math.min(en.dt, 0.1); //a stall (window hidden) shouldn't throw the player through walls

	if (en.keyBinder.wasPressed("RPG_BACK")) {
		if (rpgPopup.isOpen()) rpgPopup.close();
		else return rpgExitToMenu();
	}

	let promptText = "";
	if (!rpgPopup.isOpen() && !en.isPaused) {
		en.tileMg.screenToWorld(mouse.pos, rpgCursorWorld);
		p.update(dt, en.keyBinder.isDown(rpgKeys.move.bind), rpgCursorWorld);
		promptText = rpgInteract(en.keyBinder.wasPressed(rpgKeys.use.bind));
	}

	rpgFollowCamera();
	p.sync();

	rpg.prompt.txt = promptText;
	rpg.prompt.hidden = promptText == "";
	en.tileMg.worldToScreen(p.pos, rpg.prompt.base.pos);
	rpg.prompt.base.pos.y -= p.radius + 8;

	rpg.saveTime += dt;
	if (rpg.saveTime >= RPG_AUTOSAVE_TIME) rpgSave();
}

const rpgMainLoop = () => {
	rpgUpdateMenus();
	if (rpg.state == "game") rpgUpdateGame();
}

rpgShowScreen("main");
addUpdate(rpgMainLoop, id("rpgMainLoop", ["rpg"]));
