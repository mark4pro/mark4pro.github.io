/*
	Ships (picked in the pause menu's shipyard). size is the hitbox and sprite size, fps how fast its sheet animates
*/
const ships = [
	{"size": 32, "radius": 16.5, "maxHealth": 100, "fps": 6, "unlocked": () => true},
	{"size": 25, "radius": 14, "maxHealth": 100, "fps": 11, "unlocked": () => true},
	{"size": 25, "radius": 14, "maxHealth": 100, "fps": 6, "unlocked": () => unlocks.christmasShip, "hint": "Play in December..."},
	{"size": 25, "radius": 14, "maxHealth": 300, "fps": 6, "unlocked": () => unlocks.bossShip, "hint": "Beat the wave 7 boss..."},
	{"size": 32, "radius": 16.5, "maxHealth": 200, "fps": 6, "unlocked": () => unlocks.deathShip, "hint": "Die and get something special..."},
	{"size": 25, "radius": 14, "maxHealth": 200, "fps": 6, "unlocked": () => unlocks.luckyShip}
];

/*
	Weapons. cooldown is in ticks, range is how much the bullet speeds up each tick (it flies for 10 ticks),
	ammo is what a shot costs
*/
const weapons = [
	{"name": "Z-01", "damage": 20, "cooldown": 30, "range": 3, "ammo": 1, "special": "Nothing", "spin": true},
	{"name": "Hi-Beam", "damage": 25, "cooldown": 20, "range": 2, "ammo": 1, "special": "Slows Enemies", "spin": true, "slows": true},
	{"name": "Zapper", "damage": 35, "cooldown": 20, "range": 4, "ammo": 1, "special": "Nothing", "spin": true},
	{"name": "Cube", "damage": 45, "cooldown": 25, "range": 1, "ammo": 0.5, "special": "Uses Less Ammo", "spin": false},
	{"name": "Lucky", "damage": 40, "cooldown": 20, "range": 3, "ammo": 1, "special": "Nothing", "spin": true}
];
//The two weapon upgrades sold in the upgrade menu
const weaponUpgrades = [
	{"weapon": 1, "cost": 100, "lines": ["Name: Hi-Beam", "Cost: $100", "Damage: 25(+5)", "Range: 2(-1)", "Cool Down: 20(-10)", "Special: Slows Enemies"]},
	{"weapon": 2, "cost": 200, "lines": ["Name: Zapper", "Cost: $200", "Damage: 35(+10)", "Range: 4(+1)", "Cool Down: 20(-0)"]}
];

const maxAmmo = 160;
//Speeds: how much a key adds each tick, top speed in a straight line and on a diagonal, and how fast it slows when let go
const startSpeed = 0.05;
const maxSpeed = 3;
const diagonalMaxSpeed = 1.8;
const stopSpeed = startSpeed + 0.03;

const player = new function() {
	this.box = box2(playerStart.x, playerStart.y, 32, 32);
	this.vx = 0;
	this.vy = 0;
	this.ship = 0;
	this.health = 100;
	this.ammo = maxAmmo;
	this.weapon = 0;
	this.upgrades = 0; //weapon upgrades bought this run (0 - 2)
	this.hasCube = false;
	this.angle = 0;
	//Which way it's still coasting after a key was let go
	const coast = {"up": false, "down": false, "left": false, "right": false};
	let input = {"up": false, "down": false, "left": false, "right": false};

	this.maxHealth = () => ships[this.ship].maxHealth;
	this.dead = () => this.health <= 0;
	this.radius = () => ships[this.ship].radius;
	this.midX = () => midX(this.box);
	this.midY = () => midY(this.box);
	//The area the triangle enemies notice the player in
	this.detectBox = () => box2(this.box.x - 35, this.box.y - 35, 100, 100);

	this.setShip = (n) => {
		this.ship = n;
		this.box.w = this.box.h = ships[n].size;
		this.health = Math.min(this.health, this.maxHealth());
		if (this.weapon == 4 && !this.canUse(4)) this.weapon = 0;
	}
	this.moveTo = (x, y) => {
		this.box.x = x;
		this.box.y = y;
		this.vx = this.vy = 0;
		for (const k in coast) coast[k] = false;
	}
	//A fresh run: full health and ammo, no upgrades
	this.reset = () => {
		this.moveTo(playerStart.x, playerStart.y);
		this.health = this.maxHealth();
		this.ammo = maxAmmo;
		this.upgrades = 0;
		this.weapon = 0;
		bullet.stop();
	}

	this.canUse = (w) => {
		switch (w) {
			case 0: return true;
			case 1: return this.upgrades > 0;
			case 2: return this.upgrades > 1;
			case 3: return this.hasCube;
			case 4: return this.ship == 5 && unlocks.luckyWeapon;
		}
		return false;
	}
	this.cycleWeapon = (dir) => {
		for (let i=1; i<=weapons.length; i++) {
			const w = (this.weapon + dir * i + weapons.length * 2) % weapons.length;
			if (this.canUse(w)) {
				this.weapon = w;
				return;
			}
		}
	}

	/*
		Movement, the same as the old game: holding one direction speeds up to maxSpeed, holding two to diagonalMaxSpeed,
		and letting go slows that axis back to 0. Each tick, input = {up, down, left, right}
	*/
	const speedUp = (v, dir, max) => (dir < 0) ? ((v >= -max) ? v - startSpeed : -max) : ((v <= max) ? v + startSpeed : max);
	this.steer = (keys) => {
		input = keys;
		const {up, down, left, right} = keys;
		for (const k in coast) if (keys[k]) coast[k] = true;

		if (up && !down) {
			if (!left && !right) this.vy = speedUp(this.vy, -1, maxSpeed);
			else if (left != right) {
				this.vy = speedUp(this.vy, -1, diagonalMaxSpeed);
				this.vx = speedUp(this.vx, left ? -1 : 1, diagonalMaxSpeed);
			}
		}
		if (down && !up) {
			if (!left && !right) this.vy = speedUp(this.vy, 1, maxSpeed);
			else if (left != right) {
				this.vy = speedUp(this.vy, 1, diagonalMaxSpeed);
				this.vx = speedUp(this.vx, left ? -1 : 1, diagonalMaxSpeed);
			}
		}
		if (left && !right && !up && !down) this.vx = Math.max(this.vx - startSpeed, -maxSpeed);
		if (right && !left && !up && !down) this.vx = Math.min(this.vx + startSpeed, maxSpeed);

		//Coasting to a stop
		if (coast.up && !up) {
			this.vy += stopSpeed;
			if (this.vy >= 0) this.vy = coast.up = 0;
		}
		if (coast.down && !down) {
			this.vy -= stopSpeed;
			if (this.vy <= 0) this.vy = coast.down = 0;
		}
		if (coast.left && !left && !right) {
			this.vx += stopSpeed;
			if (this.vx >= 0) this.vx = coast.left = 0;
		}
		if (coast.right && !right && !left) {
			this.vx -= stopSpeed;
			if (this.vx <= 0) this.vx = coast.right = 0;
		}
	}
	this.input = () => input;

	//Moves, then pushes out of anything solid along whichever axis it's in deeper (relative to the wall's size)
	this.move = (solids) => {
		this.box.x += this.vx;
		this.box.y += this.vy;
		for (const w of solids) {
			if (!hits(this.box, w)) continue;
			const dx = (midX(w) - this.midX()) / (w.w * 0.5);
			const dy = (midY(w) - this.midY()) / (w.h * 0.5);
			if (Math.abs(dx) > Math.abs(dy)) {
				this.box.x = (dx < 0) ? w.x + w.w + 0.5 : w.x - this.box.w - 0.5;
				this.vx = 0;
			} else {
				this.box.y = (dy < 0) ? w.y + w.h + 0.5 : w.y - this.box.h - 0.5;
				this.vy = 0;
			}
		}
	}

	this.hurt = (dmg) => {
		if (this.health > 0) this.health = Math.max(0, this.health - dmg);
	}
	this.heal = (amount) => this.health = Math.min(this.maxHealth(), this.health + amount);
	this.addAmmo = (amount) => this.ammo = Math.min(maxAmmo, this.ammo + amount);
}();

/*
	The player's bullet. There's only ever one: it flies for 10 ticks, speeding up by the weapon's range each tick,
	and the next shot waits for it to end and for the weapon's cooldown
*/
const bullet = new function() {
	this.box = box2(0, 0, 10, 10);
	this.active = false;
	this.angle = 0;
	let vx = 0, vy = 0, dirX = 0, dirY = 0;
	let life = 0;
	let cooldown = 0;

	this.weapon = () => weapons[player.weapon];
	this.stop = () => this.active = false;

	//dir = "up", "down", "left" or "right". Returns whether it fired
	this.fire = (dir) => {
		if (this.active || cooldown > 0 || player.ammo <= 0 || player.dead()) return false;
		dirX = (dir == "left") ? -1 : ((dir == "right") ? 1 : 0);
		dirY = (dir == "up") ? -1 : ((dir == "down") ? 1 : 0);
		vx = vy = 0;
		life = 0;
		this.active = true;
		cooldown = this.weapon().cooldown;
		player.ammo = Math.max(0, player.ammo - this.weapon().ammo);
		audio.fire();
		return true;
	}

	this.tick = (blockers) => {
		if (cooldown > 0) cooldown--;
		if (this.active) {
			const r = this.weapon().range;
			vx += dirX * r;
			vy += dirY * r;
			this.box.x += vx;
			this.box.y += vy;
			this.angle += 0.08;
			if (++life >= 10) this.active = false;
			for (const b of blockers) if (hits(this.box, b)) this.active = false;
		}
		//Waiting bullets sit in the middle of the ship
		if (!this.active) {
			this.box.x = player.midX() - 5;
			this.box.y = player.midY() - 5;
		}
	}
	this.hits = (r) => this.active && hits(this.box, r);
}();
