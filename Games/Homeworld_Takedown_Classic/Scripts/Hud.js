/*
	Everything on screen except the menus. It's all made here once (in draw order, see Draw.js),
	then sync() moves and shows things to match the game every frame, and tick() runs the fades at the game's tick rate
*/
const view = new function() {
	const floorImg = (name) => (name == "platform") ? assets.platform : assets.floors[Number(name.slice(5)) - 1];
	const healthColor = (frac) => (frac > 0.75) ? "darkgreen" : ((frac > 0.5) ? "green" : ((frac > 0.25) ? "yellow" : ((frac > 0.1) ? "orange" : "red")));
	//Enemy health bars go yellow at 75, orange at 50 and red at 25
	const barColor = (hp) => (hp > 75) ? "green" : ((hp > 50) ? "yellow" : ((hp > 25) ? "orange" : "red"));
	const sheet = (size, cols, frames, fps) => ({"w": size, "h": size, "cols": cols, "frames": frames, "fps": fps});

	/* ---------------- Layer 1: backgrounds, floors and the Warp Zone ---------------- */
	const backgrounds = {
		"cabins": rect(1, assets.cabinsBG, 0, 0, 800, 390, "cabins_bg"),
		"trailerPark": rect(1, assets.trailerParkBG, 0, 0, 800, 390, "trailer_park_bg"),
		"warpZone": rect(1, assets.warpZone, 0, 0, 800, 390, "warp_zone_bg")
	};
	const area = {};
	for (const [name, a] of Object.entries(areas)) {
		area[name] = {
			"burnt": (a.burnt || []).map(r => rect(1, assets.burntHouse, r[0], r[1], r[2], r[3], "burnt_house")),
			"floors": a.floors.map(f => rect(1, floorImg(f[4]), f[0], f[1], f[2], f[3], "floor")),
			"plants": a.plants.map(p => rect(1, assets.plantBox, p[0], p[1], 50, 50, "plant_box"))
		};
	}
	const earth = rect(1, assets.earth, ...warpZone.earth, "earth");
	const enterText = label(1, "Press Enter!", 400, 126, 20, "white", "center", "earth_enter");
	const popup = [
		rect(1, "black", 295, 90, 210, 210, "popup_border"),
		rect(1, "#63218a", 300, 95, 200, 200, "popup"),
		label(1, "Warp to Earth?", 400, 120, 30, "white", "center"),
		label(1, "Type: Wave Based", 400, 145, 20, "white", "center"),
		label(1, "Number of Waves: 7", 400, 170, 20, "white", "center"),
		label(1, "Number of Bosses: 1", 400, 195, 20, "white", "center"),
		label(1, "", 400, 220, 20, "white", "center", "popup_completed"),
		rect(1, "black", warpZone.yes.x, warpZone.yes.y, 50, 50, "popup_yes"),
		label(1, "YES", 350, 265, 20, "white", "center"),
		rect(1, "black", warpZone.no.x, warpZone.no.y, 50, 50, "popup_no"),
		label(1, "NO", 451, 265, 20, "white", "center")
	];
	const popupCompleted = popup[6];
	const warpObjs = [backgrounds.warpZone, earth, enterText, ...popup];

	/* ---------------- Layer 2: pickups, bullets and enemies ---------------- */
	const ammoCrate = rect(2, assets.ammoCrate, 0, 0, 20, 20, "ammo_crate");
	const healthCrate = rect(2, assets.healthCrate, 0, 0, 20, 20, "health_crate");
	const cube = rect(2, assets.bullets[3], play.cube.x, play.cube.y, 10, 10, "cube_pickup");
	const bulletSprites = assets.bullets.map(b => rect(2, b, 0, 0, 10, 10, "bullet"));
	const enemyFrame = (t) => sheet(t.size, 4, t.frames, t.fps);
	const enemyViews = enemies.map(e => ({
		"laser": beam(2, e.type.laser[0], "laser"),
		"sprite": sprite(2, assets.enemies[e.type.img], 0, 0, e.type.size, e.type.size, enemyFrame(e.type), e.type.name),
		"bar": rect(2, "green", 0, 0, 0, 5, "health_bar")
	}));
	const shotSprite = rect(2, assets.enemyBullet, 0, 0, 10, 10, "enemy_shot");
	const guard = {
		"laser": beam(2, "#650014", "laser"),
		"sprite": sprite(2, assets.enemies[4], 0, 0, 25, 25, sheet(25, 3, 6, 4.3), "guardian"),
		"bar": rect(2, "green", 0, 0, 0, 5, "health_bar")
	};
	const bossShots = [];
	for (let i=0; i<40; i++) bossShots.push(rect(2, assets.bossBullet, 0, 0, 15, 15, "boss_shot"));
	const bossSprite = sprite(2, assets.boss, 0, 0, 35, 35, sheet(35, 4, 8, 6), "boss");
	const bossShieldSprite = sprite(2, assets.bossShielded, 0, 0, 35, 35, sheet(35, 4, 8, 6), "boss_shielded");

	/* ---------------- Layer 3: the player ---------------- */
	//The ship's shadow is its own sprite (see silhouette in Draw.js), one per ship in each color it can be
	const shadowOffset = {"x": 0, "y": 0};
	const shadowColors = ["black", "green", "red"];
	const shipShadows = ships.map(() => {
		const q = rect(3, "black", 0, 0, 0, 0, "ship_shadow");
		q.looks = null;
		q.look = "";
		return q;
	});
	const shipSprites = ships.map((s, i) => sprite(3, assets.ships[i], 0, 0, s.size, s.size, sheet(s.size, 4, 8, s.fps), "ship"));

	/* ---------------- Layer 4: walls, roofs, trees, explosions and the boss bar ---------------- */
	for (const [name, a] of Object.entries(areas)) {
		const v = area[name];
		v.walls = a.walls.map(w => rect(4, a.wallColor, w[0], w[1], w[2], w[3], "wall"));
		v.roofs = a.houses.map(h => h.roofs.map(r => {
			const q = rect(4, assets.roofs[r[4]], r[0], r[1], r[2], r[3], "roof");
			q.fadesAway = r[5];
			return q;
		}));
		v.trees = a.trees.map(t => {
			const q = rect(4, assets.tree, t[0], t[1], 50, 50, "tree");
			q.base.rot = Math.random() * Math.PI * 2;
			return q;
		});
	}
	//Five explosions: one over the whole field and one on each corner of the trailers, drawn at the field's size
	const explosions = [[-215, 105], [-215, -95], [215, 105], [215, -95], [0, 0]].map(p => rect(4, assets.explosion[0], p[0], p[1], 800, 390, "explosion"));
	let explosionFrame = 0;
	const bossLabel = label(4, "BOSS:", 150, 15, 15, "white", "left", "boss_label");
	const bossBar = rect(4, "green", 150, 20, 500, 10, "boss_bar");

	/* ---------------- Layer 5: HUD ---------------- */
	const hudBar = rect(5, "#451661", 0, 390, 800, 110, "hud");
	const cabinsBorder = rect(5, assets.cabinsBorder, 0, 0, 800, 390, "cabins_border");
	const lowHealth = [rect(5, assets.lowHealth, 0, 0, 800, 390, "low_health"), label(5, "Low Health!", 30, 35, 35, "orange")];
	const lowAmmo = label(5, "Low Ammo!", 30, 380, 35, "yellow");
	//Health box
	rect(5, "black", 25, 428, 113, 56.5, "health_box");
	rect(5, "#812bb3", 30, 433, 103, 30, "health_box");
	const healthText = label(5, "", 32, 448, 18, "red", "left", "health_text");
	rect(5, "#63218a", 30, 450, 103, 30, "health_box");
	const healthBar = rect(5, "darkgreen", 31.5, 452.5, 100, 25, "health_bar");
	//Ammo, weapon and wave in the middle
	rect(5, "black", 350, 430, 100, 80, "middle_ui");
	rect(5, "#63218a", 355, 435, 90, 80, "middle_ui");
	for (const y of [438, 458, 478]) rect(5, "#812bb3", 358, y, 83, 15, "middle_ui");
	const ammoText = label(5, "", 360, 450, 12, "orange", "left", "ammo_text");
	const weaponText = label(5, "", 360, 470, 12, "white", "left", "weapon_text");
	const waveText = label(5, "", 360, 490, 12, "white", "left", "wave_text");
	for (const t of [ammoText, weaponText, waveText]) t.maxWidth = 79 * S;
	const muteIcon = sprite(5, assets.muteIcon, 470, 420, 80, 80, {"w": 80, "h": 76, "cols": 2, "frames": 2, "fps": 1}, "mute_icon");

	/* ---------------- Layer 7: shipyard sprites (over the pause menu), money, and full screens ---------------- */
	//Shipyard spots: [x, y] of each ship in the pause menu
	const yardSpots = [[305, 60], [350, 63.5], [387.5, 63.5], [425, 63.5], [463, 60], [308.5, 113.5]];
	const yard = ships.map((s, i) => {
		const [x, y] = yardSpots[i];
		const hl = s.size + 8;
		const highlight = rect(7, assets.highlight, x - 4, y - 4, hl, hl, "ship_highlight");
		highlight.base.alpha = 0;
		return {
			"highlight": highlight,
			"ship": sprite(7, assets.ships[i], x, y, s.size, s.size, sheet(s.size, 4, 8, s.fps), "yard_ship"),
			"locked": rect(7, assets.hiddenShip, x, y, s.size, s.size, "yard_locked")
		};
	});
	this.yardSpots = yardSpots;
	let yardAngle = 0;
	//Money and location sit on top of the pause and upgrade menus too
	const moneyBox = [rect(7, "black", 570, 450, 300, 100, "money_box"), rect(7, "#63218a", 575, 455, 300, 100, "money_box")];
	const moneyText = label(7, "", 580, 480, 30, "green", "left", "money_text");
	const locationText = label(7, "", 580, 495, 12, "white", "left", "location_text");
	const endCard = rect(7, assets.endScreen, 0, 0, 800, 390, "end_screen");
	const title = rect(7, assets.titleScreen, 0, 0, 800, 500, "title_screen");
	const titlePrompt = label(7, "", 400, 280, 30, "#bc8dd3", "center", "title_prompt");
	titlePrompt.base.alpha = 0;
	let titleTime = 0;
	const death = rect(7, assets.deathScreen, 0, 0, 800, 500, "death_screen");
	//The keys along the bottom
	const deathHint = label(7, "", 400, 490, 20, "white", "center", "death_hint");
	const loading = [rect(7, "black", 0, 0, 800, 500, "loading"), label(7, "Loading...", 400, 260, 30, "white", "center", "loading")];

	/* ---------------- Layer 8: debug ---------------- */
	const fpsText = label(8, "", 10, 20, 20, "green", "left", "fps");

	this.resetShadow = () => shadowOffset.x = shadowOffset.y = 0;

	/* ---------------- Fades, at the game's tick rate ---------------- */
	this.tick = () => {
		const now = play.area();
		for (const [name, a] of Object.entries(areas)) {
			if (name != now) continue;
			a.houses.forEach((h, i) => {
				for (const q of area[name].roofs[i]) {
					const target = h.playerInside ? (q.fadesAway ? 0 : 0.5) : 1;
					q.base.alpha = approach(q.base.alpha, target, q.fadesAway ? 0.02 : 0.01);
				}
			});
			area[name].trees.forEach((q, i) => q.base.alpha = approach(q.base.alpha, hits(player.box, a.treeBoxes[i]) ? 0.5 : 1, 0.01));
		}
		yard.forEach((y, i) => y.highlight.base.alpha = approach(y.highlight.base.alpha, (player.ship == i) ? 1 : 0, 0.05));
		if (play.paused) yardAngle += 0.05;
		//"Press Space To Start!" fades in for half a second, then out
		titleTime = (titleTime + 1) % 101;
		titlePrompt.base.alpha = approach(titlePrompt.base.alpha, (titleTime <= 50) ? 1 : 0, 0.05);
		//The ship's shadow leans away from where it's going
		const input = player.input();
		const tx = (input.left && !input.right) ? 3 : ((input.right && !input.left) ? -3 : 0);
		const ty = (input.up && !input.down) ? 3 : ((input.down && !input.up) ? -3 : 0);
		shadowOffset.x = approach(shadowOffset.x, tx, 0.05);
		shadowOffset.y = approach(shadowOffset.y, ty, 0.05);
	}

	/* ---------------- Every frame ---------------- */
	const placeSprite = (q, b, angle=0) => {
		place(q, b.x, b.y);
		q.base.rot = angle;
	}
	const placeBar = (q, b, hp, maxHp) => {
		resize(q, hp / 2, 5);
		place(q, midX(b) - maxHp / 4, b.y - 8);
		q.color = barColor(hp);
	}
	const placeLaser = (q, b, laser) => {
		show(q, laser.alpha > 0 && laser.width > 0);
		q.base.alpha = laser.alpha;
		setBeam(q, midX(b), midY(b), player.midX(), player.midY(), laser.width);
	}

	this.sync = (dt) => {
		const inGame = play.screen == "game";
		const wave = play.wave;
		const now = inGame ? play.area() : "";
		const alive = !player.dead();
		const frozen = play.frozen();
		const step = frozen ? 0 : dt;

		//Areas
		for (const name in backgrounds) show(backgrounds[name], now == name);
		const trailerStanding = wave < 7 || (wave == 7 && !boss.spawned && boss.explosion <= 4);
		for (const [name, v] of Object.entries(area)) {
			const here = now == name;
			const standing = here && (name != "trailerPark" || trailerStanding);
			for (const q of v.walls) show(q, standing);
			for (const r of v.roofs) for (const q of r) show(q, standing);
			for (const q of v.floors) show(q, standing && (name != "trailerPark" || wave < 7 || boss.explosion <= 3));
			for (const q of v.burnt) show(q, here && wave == 7);
			for (const q of v.plants) show(q, here);
			for (const q of v.trees) show(q, here);
		}

		//Warp Zone
		const w = play.warp;
		for (const o of warpObjs) show(o, now == "warpZone");
		setShadow(earth, options.levelShadows);
		enterText.base.alpha = w.enterAlpha;
		for (const o of popup) o.base.alpha = w.popupAlpha;
		popupCompleted.txt = "Completed: " + (unlocks.bossShip ? "Yes" : "No");
		for (const o of [enterText, ...popup]) setShadow(o, options.uiShadows, (o instanceof worldText_) ? shadows.text : shadows.thing);
		enterText.txt = "Press " + controls.hint("Confirm", "Confirm") + "!";

		//Pickups and the player's bullet
		show(ammoCrate, inGame && play.crates.ammo.active);
		show(healthCrate, inGame && play.crates.health.active);
		placeSprite(ammoCrate, play.crates.ammo.box);
		placeSprite(healthCrate, play.crates.health.box);
		show(cube, inGame && wave == 3 && unlocks.cubeSeason && !player.hasCube);
		bulletSprites.forEach((q, i) => {
			show(q, inGame && bullet.active && player.weapon == i);
			placeSprite(q, bullet.box, weapons[i].spin ? bullet.angle : 0);
		});

		//Enemies
		enemies.forEach((e, i) => {
			const v = enemyViews[i];
			const on = inGame && alive && e.inWave(wave) && e.alive;
			show(v.sprite, on);
			show(v.bar, on && options.healthBars);
			placeSprite(v.sprite, e.box, e.angle);
			animate(v.sprite, step);
			placeBar(v.bar, e.box, e.hp, e.type.hp);
			placeLaser(v.laser, e.box, e.laser);
			if (!on) show(v.laser, false);
		});
		show(shotSprite, inGame && alive && enemyShot.active);
		placeSprite(shotSprite, enemyShot.box, enemyShot.angle);

		//Boss and guardian
		const bossWave = inGame && wave == 7;
		const g = boss.guard;
		const guardOn = bossWave && alive && g.active && g.alive;
		show(guard.sprite, guardOn);
		show(guard.bar, guardOn && options.healthBars);
		placeSprite(guard.sprite, g.box, g.angle);
		animate(guard.sprite, step);
		placeBar(guard.bar, g.box, g.hp, 100);
		placeLaser(guard.laser, g.box, g.laser);
		if (!guardOn) show(guard.laser, false);
		const bossOn = bossWave && boss.spawned && !boss.dead();
		show(bossSprite, bossOn && !boss.shielded);
		show(bossShieldSprite, bossOn && boss.shielded);
		for (const q of [bossSprite, bossShieldSprite]) {
			placeSprite(q, boss.box, boss.angle);
			animate(q, step);
		}
		bossShots.forEach((q, i) => {
			const s = boss.shots[i];
			show(q, bossOn && s != null);
			if (s != null) placeSprite(q, s.box);
		});
		show(bossLabel, bossOn);
		show(bossBar, bossOn);
		bossLabel.txt = boss.shielded ? "BOSS: Shielded" : "BOSS:";
		resize(bossBar, boss.hp / 2, 10);
		place(bossBar, 150, 20);
		bossBar.color = boss.shielded ? "lightblue" : barColor(boss.hp / 10);

		//Explosions (the frame only changes every few ticks, so the texture is only rebuilt then)
		const exploding = bossWave && !boss.spawned && boss.explosion <= 7;
		const frame = Math.min(boss.explosion, 6);
		for (const q of explosions) {
			show(q, exploding);
			if (frame != explosionFrame) {
				q.color = assets.explosion[frame];
				q.loadedImage = null;
			}
		}
		explosionFrame = frame;

		//Player
		const shadowColor = (now != "warpZone") ? "black" : ((w.over == "yes") ? "green" : ((w.over == "no") ? "red" : "black"));
		shipSprites.forEach((q, i) => {
			const mine = inGame && alive && player.ship == i;
			show(q, mine);
			placeSprite(q, player.box, player.angle);
			if (player.ship == i) animate(q, step);

			const sh = shipShadows[i];
			if (sh.looks == null) {
				const s = ships[i].size;
				const looks = shadowColors.map(c => silhouette(assets.ships[i], q.sheet, s, s, c, 5));
				if (!looks.includes(null)) sh.looks = Object.fromEntries(shadowColors.map((c, j) => [c, looks[j]]));
			}
			show(sh, mine && options.playerShadows && sh.looks != null);
			if (sh.looks == null) return;
			if (sh.look != shadowColor) {
				sh.look = shadowColor;
				sh.color = sh.looks[shadowColor];
				sh.size.set(sh.color.data.size.x, sh.color.data.size.y);
				sh.loadedImage = null;
			}
			sh.base.pos.set(midX(player.box) * S + shadowOffset.x * S, midY(player.box) * S + shadowOffset.y * S);
			sh.base.rot = player.angle;
		});

		//HUD
		const hp = player.health / player.maxHealth();
		show(cabinsBorder, now == "cabins");
		for (const o of lowHealth) show(o, inGame && hp <= 0.35);
		show(lowAmmo, inGame && player.ammo <= maxAmmo * 0.2);
		healthText.txt = "Health:" + Math.round(player.health);
		resize(healthBar, 100 * hp, 25);
		place(healthBar, 31.5, 452.5);
		healthBar.color = healthColor(hp);
		ammoText.txt = "Ammo: " + Math.floor(player.ammo);
		weaponText.txt = "Weapon: " + weapons[player.weapon].name;
		waveText.txt = "Wave: " + ((wave == 22) ? "Space" : ((wave == 8) ? "End" : wave));
		if (muteIcon.frame != (options.muted ? 1 : 0)) setFrame(muteIcon, options.muted ? 1 : 0);

		//Shipyard (while paused)
		const yardOn = inGame && play.paused && !play.cubeAlert;
		yard.forEach((y, i) => {
			const open = ships[i].unlocked();
			show(y.highlight, yardOn);
			show(y.ship, yardOn && open);
			show(y.locked, yardOn && !open);
			y.ship.base.rot = yardAngle;
			animate(y.ship, yardOn ? dt : 0);
		});

		//Money, end card and full screens
		const moneyOn = inGame && !play.cubeAlert;
		for (const o of moneyBox) show(o, moneyOn);
		show(moneyText, moneyOn);
		show(locationText, moneyOn);
		moneyText.txt = "$" + Math.round((wave == 22) ? play.bank : play.money);
		locationText.txt = "Location: " + locationName(wave);
		show(endCard, inGame && wave == 8 && !play.paused && !play.upgradeOpen);
		show(title, play.screen == "title");
		show(titlePrompt, play.screen == "title");
		titlePrompt.txt = "Press " + controls.hint("Confirm", "Confirm") + " To Start!";
		setShadow(titlePrompt, options.uiShadows, shadows.text);
		const dead = inGame && !alive;
		show(death, dead);
		show(deathHint, dead);
		deathHint.txt = controls.hint("Revive", "Revive") + ": Revive ($" + play.reviveCost() + ")     " + controls.hint("Back", "Settings / Back") + ": Back To The Start";
		setShadow(deathHint, options.uiShadows, shadows.text);
		for (const o of loading) show(o, play.screen == "loading");

		show(fpsText, options.showFPS);
		fpsText.txt = "FPS: " + en.fps;
		setShadow(fpsText, options.uiShadows, shadows.text);
	}
}();
