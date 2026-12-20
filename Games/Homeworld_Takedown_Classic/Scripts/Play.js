/*
	The game itself: waves, money, crates, dying, the Warp Zone, and pausing.
	A run starts in the Warp Zone (wave 22), flying to Earth starts wave 1. Waves 1 - 6 end after enough kills,
	wave 7 is the boss and wave 8 is the end screen
*/
const tips = [
	{"text": "Play in December...", "when": () => !unlocks.christmasShip},
	{"text": "Die and get something special...", "when": () => !unlocks.deathShip},
	{"text": "Beat wave 7 boss...", "when": () => !unlocks.bossShip},
	{"text": "Watch your health..."},
	{"text": "Watch your ammo..."},
	{"text": "Don't let them surround you..."},
	{"text": "Play during September 11th-30th to find a secret...", "when": () => !unlocks.cubeSeason},
	{"text": "Search the trees for a special weapon...", "when": () => unlocks.cubeSeason && !player.hasCube}
];

const play = new function() {
	this.screen = "loading"; //"loading", "title" or "game"
	this.wave = 22;
	this.money = 50;
	this.bank = save.num("totalMoney_", 0); //everything taken to the Warp Zone, ever
	this.kills = 0;
	this.paused = false;
	this.upgradeOpen = false;
	this.cubeAlert = false; //"You Found The Cube!"
	this.tip = tips[3].text;

	//Crates dropped by enemies, and the Cube (wave 3, in September)
	this.crates = {
		"ammo": {"box": box2(0, 0, 20, 20), "active": false},
		"health": {"box": box2(0, 0, 20, 20), "active": false}
	};
	this.cube = box2(640, 50, 10, 10);

	//Warp Zone: the "Press Enter!" over Earth blinks, and the popup fades in and out
	this.warp = {"enterAlpha": 0, "enterFading": false, "popup": false, "popupAlpha": 0, "over": ""};
	//Arriving somewhere: no popup, and the ship's shadow back to normal (it goes green or red over the popup's buttons)
	const resetWarp = () => {
		Object.assign(this.warp, {"enterAlpha": 0, "enterFading": false, "popup": false, "popupAlpha": 0, "over": ""});
		view.resetShadow();
	}

	this.area = () => areaFor(this.wave);
	this.killsNeeded = () => (this.wave < 3) ? 10 : ((this.wave < 5) ? 15 : 20);
	this.reviveCost = () => (this.wave < 4) ? 100 : ((this.wave < 6) ? 150 : 200);
	//The houses stand (and block things) in waves 1 - 6
	this.wallsUp = () => this.wave < 7;
	this.canShoot = () => this.wave != 22 && this.wave != 8;
	this.frozen = () => this.screen != "game" || this.paused || this.upgradeOpen || this.cubeAlert || player.dead() || menus.settingsOpen();

	const clearCrates = () => {
		this.crates.ammo.active = false;
		this.crates.health.active = false;
	}

	/* ---------------- Waves ---------------- */
	this.setWave = (wave, newRun=false) => {
		const old = this.wave;
		this.wave = wave;
		if (areaFor(wave) != areaFor(old)) clearCrates();
		if (wave == 5 && old == 4) player.moveTo(trailerParkStart.x, trailerParkStart.y);
		for (const e of enemies) if (e.inWave(wave) && (newRun || !e.inWave(old))) e.reset(wave);
		enemyShot.stop();
		if (wave == 7) boss.reset();
		//Money to spend opens the upgrade menu between waves
		if (wave > old && wave != 22 && this.upgradeAffordable()) this.upgradeOpen = true;
	}

	//A new run from the Warp Zone (or after dying): back to wave 1 with full health and ammo
	this.startRun = () => {
		if (this.wave == 22) this.money = 50;
		this.kills = 0;
		this.paused = this.upgradeOpen = this.cubeAlert = false;
		player.reset();
		this.setWave(1, true);
		resetWarp();
	}
	this.goToWarp = () => {
		this.bank += this.money;
		save.set("totalMoney_", this.bank);
		this.kills = 0;
		this.paused = false;
		this.setWave(22);
		resetWarp();
	}

	this.enemyKilled = (e) => {
		this.money += e.type.bounty(this.wave);
		this.kills++;
		const r = e.type.dropChance;
		for (const [kind, c] of Object.entries(this.crates)) {
			const wanted = (kind == "health") ? player.health < player.maxHealth() : player.ammo < maxAmmo;
			if (c.active || !wanted || Math.random() >= r) continue;
			const spots = areas[this.area()].crates[kind];
			const spot = spots[Math.floor(Math.random() * spots.length)];
			c.box.x = spot[0];
			c.box.y = spot[1];
			c.active = true;
		}
		if (this.kills >= this.killsNeeded() && this.wave < 7) {
			this.money += randInt(7, 10);
			this.kills = 0;
			this.setWave(this.wave + 1);
		}
	}
	this.bossKilled = () => {
		unlocks.unlock("bossShip");
		this.money += 200;
		this.setWave(8);
	}
	//Killing the guardian while the boss is shielded gives a little back
	this.guardianReturned = () => {
		this.money += 2;
		if (player.health <= player.maxHealth() * 0.85) player.heal(15);
		if (player.ammo <= maxAmmo * 0.85) player.addAmmo(5);
	}

	/* ---------------- Upgrade menu ---------------- */
	this.weaponUpgradeCost = () => (player.upgrades < weaponUpgrades.length) ? weaponUpgrades[player.upgrades].cost : Infinity;
	this.healthCost = () => Math.floor(player.maxHealth() - player.health);
	this.ammoCost = () => Math.floor(maxAmmo - player.ammo);
	this.upgradeAffordable = () => this.money > 0 && (this.weaponUpgradeCost() <= this.money ||
		(this.healthCost() > 0 && this.healthCost() <= this.money) || (this.ammoCost() > 0 && this.ammoCost() <= this.money));
	this.buyWeaponUpgrade = () => {
		if (!this.upgradeOpen || this.weaponUpgradeCost() > this.money) return;
		this.money -= this.weaponUpgradeCost();
		player.upgrades++;
	}
	this.recoverHealth = () => {
		if (!this.upgradeOpen || this.healthCost() <= 0 || this.healthCost() > this.money) return;
		this.money -= this.healthCost();
		player.health = player.maxHealth();
	}
	this.recoverAmmo = () => {
		if (!this.upgradeOpen || this.ammoCost() <= 0 || this.ammoCost() > this.money) return;
		this.money -= this.ammoCost();
		player.ammo = maxAmmo;
	}

	/* ---------------- Buttons ---------------- */
	this.start = () => {
		if (this.screen != "title") return;
		this.screen = "game";
	}
	//Shipyard key: the pause menu with the shipyard
	this.togglePause = () => {
		if (this.screen != "game" || this.upgradeOpen || this.cubeAlert || player.dead()) return;
		this.paused = !this.paused;
		if (this.paused) {
			const ok = tips.filter(t => t.when == null || t.when());
			this.tip = ok[Math.floor(Math.random() * ok.length)].text;
		}
	}
	//Esc / Start (after the settings menus had their turn): closes whatever's open over the game.
	//Returns false when nothing was, so the settings open instead
	this.back = () => {
		if (this.screen != "game") return false;
		if (player.dead()) {
			this.startRun();
		} else if (this.cubeAlert) {
			this.cubeAlert = this.paused = false;
		} else if (this.upgradeOpen) {
			this.upgradeOpen = false;
		} else if (this.paused) {
			this.paused = false;
		} else {
			return false;
		}
		return true;
	}
	//Settings > Main Menu: back to the title, and a fresh start in the Warp Zone from there
	this.toTitle = () => {
		this.paused = this.upgradeOpen = this.cubeAlert = false;
		this.kills = 0;
		this.money = 50;
		player.reset();
		this.setWave(22);
		resetWarp();
		this.screen = "title";
	}
	//Space / Enter / A
	this.confirm = () => {
		if (this.screen == "title") return this.start();
		if (this.wave == 22 && !this.frozen()) this.warpConfirm();
	}
	this.revive = () => {
		if (this.screen != "game" || !player.dead() || menus.settingsOpen()) return;
		if (this.money < this.reviveCost()) return;
		this.money -= this.reviveCost();
		player.health = player.maxHealth();
		if (player.ammo < maxAmmo * 0.5) player.addAmmo(Math.floor(maxAmmo * 0.3));
	}
	//Number keys: buy the weapon upgrade in the upgrade menu, pick a ship while paused, or pick a weapon while playing.
	//1 swaps between the Z-01 and the Cube, or picks Lucky while Special is held
	this.slot = (n) => {
		if (this.screen != "game" || menus.settingsOpen()) return;
		if (this.upgradeOpen) {
			if (n == 1) this.buyWeaponUpgrade();
			return;
		}
		if (this.paused && !this.cubeAlert) {
			this.pickShip(n - 1);
			return;
		}
		if (this.frozen()) return;
		if (n == 1) {
			if (controls.keyDown("Special")) {
				if (player.canUse(4)) player.weapon = 4;
			} else {
				player.weapon = (player.weapon == 0 && player.hasCube) ? 3 : 0;
			}
		}
		if (n == 2 && player.canUse(1)) player.weapon = 1;
		if (n == 3 && player.canUse(2)) player.weapon = 2;
	}
	this.pickShip = (n) => {
		if (n < ships.length && ships[n].unlocked()) player.setShip(n);
	}
	this.cycleWeapon = (dir) => {
		if (!this.frozen()) player.cycleWeapon(dir);
	}
	this.goToWarpFromPause = () => {
		if (this.paused && !this.cubeAlert && this.wave != 22 && !menus.settingsOpen()) this.goToWarp();
	}

	/* ---------------- Warp Zone ---------------- */
	const onEarth = () => {
		const c = warpZone.earthCircle;
		const dx = player.midX() - c.x;
		const dy = player.midY() - c.y;
		const r = player.radius() + c.r;
		return dx * dx + dy * dy <= r * r;
	}
	const over = (b) => circleHits(player.midX(), player.midY(), player.radius(), b);
	this.warpConfirm = () => {
		const w = this.warp;
		if (!w.popup && w.popupAlpha <= 0 && onEarth()) {
			w.popup = true;
		} else if (w.popup && w.popupAlpha >= 1) {
			if (over(warpZone.yes)) this.startRun();
			else if (over(warpZone.no)) w.popup = false;
		}
	}
	const tickWarp = () => {
		const w = this.warp;
		if (onEarth()) {
			w.enterAlpha = approach(w.enterAlpha, w.enterFading ? 0 : 1, 0.02);
			if (w.enterAlpha >= 1) w.enterFading = true;
			if (w.enterAlpha <= 0) w.enterFading = false;
		} else {
			w.enterAlpha = approach(w.enterAlpha, 0, 0.02);
		}
		w.popupAlpha = approach(w.popupAlpha, w.popup ? 1 : 0, 0.02);
		w.over = !w.popup ? "" : (over(warpZone.yes) ? "yes" : (over(warpZone.no) ? "no" : ""));
	}

	/* ---------------- Each tick ---------------- */
	//What the player bumps into, what stops bullets, and what enemies bounce off, for the current wave
	const solids = () => {
		const list = boundaries.map(b => b.r);
		const a = areas[this.area()];
		if (a != null && this.wallsUp()) list.push(...a.solidBoxes);
		return list;
	}
	const blockers = () => {
		const list = boundaries.map(b => b.r);
		const a = areas[this.area()];
		if (a != null && this.wallsUp()) list.push(...a.wallBoxes);
		return list;
	}
	const enemyWalls = () => {
		const list = boundaries.slice();
		const a = areas[this.area()];
		if (a == null || !this.wallsUp()) return list;
		for (const r of a.wallBoxes) list.push({"r": r, "push": null});
		for (const h of a.houses) if (!h.playerInside) list.push({"r": h.doorBox, "push": null});
		return list;
	}

	this.tick = () => {
		if (this.screen != "game") return;
		if (this.wave == 22) {
			player.health = player.maxHealth();
			player.ammo = maxAmmo;
			this.upgradeOpen = false;
			tickWarp();
		}
		const a = areas[this.area()];
		if (a != null) for (const h of a.houses) h.playerInside = this.wallsUp() && hits(player.box, h.insideBox);
		if (this.frozen()) return;

		player.steer(controls.move());
		player.move(solids());
		player.angle += 0.05;
		if (this.canShoot()) {
			const s = controls.shoot();
			for (const dir of ["up", "down", "left", "right"]) if (s[dir] && bullet.fire(dir)) break;
		}
		const stops = blockers();
		bullet.tick(stops);

		const walls = enemyWalls();
		for (const e of enemies) if (e.inWave(this.wave)) e.tick(this.wave, walls);
		const shooter = enemies.find(e => e.type.shoots);
		if (shooter.inWave(this.wave) && shooter.alive) enemyShot.tick(shooter, stops);
		else enemyShot.stop();
		if (this.wave == 7) boss.tick();

		//Pickups
		const am = this.crates.ammo, hp = this.crates.health;
		if (am.active && hits(player.box, am.box) && player.ammo <= maxAmmo * 0.7) {
			am.active = false;
			player.addAmmo(maxAmmo * 0.3);
		}
		if (hp.active && hits(player.box, hp.box) && player.health <= player.maxHealth() * 0.75) {
			hp.active = false;
			player.heal(player.maxHealth() * 0.25);
		}
		if (this.wave == 3 && unlocks.cubeSeason && !player.hasCube && hits(player.box, this.cube)) {
			player.hasCube = true;
			this.cubeAlert = this.paused = true;
		}

		if (player.dead()) {
			unlocks.unlock("deathShip");
			bullet.stop();
		}
	}

	//The song for what's on screen
	this.song = () => {
		if (this.screen == "loading") return "";
		if (this.screen == "title") return "title";
		if (player.dead()) return "death";
		if (this.upgradeOpen) return "upgrade";
		if (this.wave == 22) return "warpZone";
		if (this.wave < 5) return "level1";
		if (this.wave < 7) return "level2";
		return (this.wave == 7) ? "boss" : "";
	}

	//Runs the fixed ticks for this frame (the screen's fades tick along with them), then the music
	let acc = 0;
	this.update = (dt) => {
		if (this.screen == "loading" && assetsLoaded()) this.screen = "title";
		acc = Math.min(acc + dt, 0.25);
		const step = 1 / tickRate;
		while (acc >= step) {
			acc -= step;
			this.tick();
			view.tick();
		}
		audio.music(this.song());
		const playing = this.screen == "game" && !player.dead();
		audio.loop("lowAmmo", playing && player.ammo <= maxAmmo * 0.2, "muteLowAmmo");
		audio.loop("explosion", playing && this.wave == 7 && !boss.spawned && !this.frozen(), "muteExplosion");
	}
}();
