/*
	Enemy types. There's one of each on the field at a time; when it dies it flies back to a spawn point and comes back.
		waves       - first and last wave it's in
		speed       - [normal, hurt (at half health or less)], slowed is the same while a Hi-Beam slow lasts (slowTicks)
		chase       - "stop" stops on an axis once it's lined up with the player, "past" keeps going and turns around after
		spawns      - where it comes back in from, picked at random (a function of the wave)
		bounty      - money for a kill (a function of the wave), dropChance - chance of each kind of crate dropping
		laser       - the beam it zaps the player with while touching them: color and full width
*/
const enemyTypes = [
	{
		"name": "drone", "img": 0, "size": 25, "frames": 6, "fps": 3, "spin": 0.05,
		"waves": [1, 4], "hp": 100, "damage": 0.1, "chase": "stop",
		"speed": [1, 1.5], "slowed": [0.1, 0.2], "slowTicks": 366,
		"start": [650, 450], "spawns": () => [[760, 450]],
		"bounty": (wave) => (wave < 3) ? randInt(1, 2) : randInt(2, 4), "dropChance": 1 / 3,
		"laser": ["darkred", 4]
	},
	{
		"name": "drone2", "img": 0, "size": 25, "frames": 6, "fps": 3, "spin": 0.05,
		"waves": [2, 6], "hp": 100, "damage": 0.1, "chase": "stop",
		"speed": [1, 1.5], "slowed": [0.1, 0.2], "slowTicks": 366,
		"start": [40, 150], "spawns": (wave) => (wave < 5) ? [[50, 450]] : [[50, 450], [75, -50]],
		"bounty": (wave) => (wave < 6) ? randInt(2, 6) : randInt(5, 10), "dropChance": 1 / 3,
		"laser": ["darkred", 4]
	},
	{
		"name": "square", "img": 1, "size": 25, "frames": 6, "fps": 3, "spin": 0.08,
		"waves": [3, 4], "hp": 120, "damage": 0.1, "chase": "stop",
		"speed": [1.2, 1.6], "slowed": [0.15, 0.25], "slowTicks": 305,
		"start": [450, 60], "spawns": () => [[350, 40]],
		"bounty": (wave) => (wave < 4) ? randInt(3, 8) : randInt(7, 10), "dropChance": 0.4,
		"laser": ["black", 4]
	},
	{
		//Turns to face the player and shoots at them when they're close
		"name": "triangle", "img": 2, "size": 35, "frames": 8, "fps": 4.3, "spin": 0, "faces": true, "shoots": true,
		"waves": [5, 6], "hp": 120, "damage": 0.05, "chase": "past",
		"speed": [1, 1.6], "slowed": [0.3, 0.5], "slowTicks": 183,
		"start": [430, 100], "spawns": () => [[700, -50], [65, 450]],
		"bounty": (wave) => (wave < 6) ? randInt(3, 10) : randInt(12, 15), "dropChance": 0.5,
		"laser": ["purple", 6]
	},
	{
		"name": "x", "img": 3, "size": 31, "frames": 8, "fps": 6, "spin": 0.06,
		"waves": [6, 6], "hp": 100, "damage": 0.02, "chase": "past",
		"speed": [1.6, 2], "slowed": [0.5, 0.7], "slowTicks": 183,
		"start": [450, 60], "spawns": () => [[400, -50], [30, 450]],
		"bounty": () => randInt(12, 15), "dropChance": 0.5,
		"laser": ["yellow", 5]
	}
];

//The enemy's laser fades in while it touches the player and back out when it doesn't
const tickLaser = (laser, touching, maxWidth) => {
	laser.alpha = approach(laser.alpha, touching ? 0.6 : 0, 0.02);
	laser.width = approach(laser.width, touching ? maxWidth : 0, 0.08);
}

const enemy = function(type) {
	this.type = type;
	this.box = box2(type.start[0], type.start[1], type.size, type.size);
	this.vx = 0;
	this.vy = 0;
	this.hp = type.hp;
	this.alive = false;
	this.respawn = 0; //ticks until it comes back
	this.slow = 0; //ticks left of a Hi-Beam slow
	this.side = 0; //which side of the player it's heading for ("past" chasers)
	this.angle = 0;
	this.laser = {"alpha": 0, "width": 0};

	this.inWave = (wave) => wave >= type.waves[0] && wave <= type.waves[1];

	let next = null; //the spawn point it's flying back to
	const pickSpawn = (wave) => {
		const pts = type.spawns(wave);
		return pts[Math.floor(Math.random() * pts.length)];
	}
	//Comes in from a spawn point (the one it flew back to, or a random one)
	this.spawn = (wave) => {
		const p = (next != null) ? next : pickSpawn(wave);
		next = null;
		this.box.x = p[0];
		this.box.y = p[1];
		this.vx = this.vy = 0;
		this.hp = type.hp;
		this.alive = true;
		this.slow = 0;
	}
	//At the start of a run (or the first wave it's in) it starts out dead where the old game left it,
	//so it flies (unseen) to a spawn point and comes in from there
	this.reset = (wave) => {
		this.box.x = type.start[0];
		this.box.y = type.start[1];
		this.vx = this.vy = 0;
		this.slow = 0;
		this.alive = false;
		this.hp = 0;
		this.laser.alpha = this.laser.width = 0;
		next = pickSpawn(wave);
		this.respawn = Math.ceil(Math.max(Math.abs(next[0] - this.box.x), Math.abs(next[1] - this.box.y)) / 5);
	}

	const speed = () => {
		const s = (this.slow > 0) ? type.slowed : type.speed;
		return (this.hp <= 50) ? s[1] : s[0];
	}

	//walls = [{r, push}] (push = null bounces away from the wall's middle)
	this.tick = (wave, walls) => {
		if (!this.alive) {
			if (--this.respawn <= 0) this.spawn(wave);
			return;
		}
		if (this.slow > 0) this.slow--;
		const p = player.box;
		const b = this.box;
		const s = speed();
		this.angle += type.spin;
		if (type.faces) this.angle = Math.atan2(midY(b) - player.midY(), midX(b) - player.midX()) + Math.PI * 0.5;

		//Chase, unless it's against a wall (then the wall decides)
		const touching = walls.filter(w => hits(b, w.r));
		if (touching.length == 0) {
			if (type.chase == "stop") {
				this.vx = (b.x > p.x + b.w) ? -s : ((b.x + b.w < p.x) ? s : 0);
				this.vy = (b.y > p.y + b.h) ? -s : ((b.y + b.h < p.y) ? s : 0);
			} else {
				if (b.x > p.x + b.w) this.side = 0;
				if (b.x + b.w < p.x) this.side = 1;
				if (b.x > p.x + b.w && this.side == 0) this.vx = -s;
				if (b.x + b.w < p.x && this.side == 1) this.vx = s;
				if (b.y > p.y + b.h) this.vy = -s;
				if (b.y + b.h < p.y) this.vy = s;
			}
		}
		//Bounce off walls along whichever axis it's in deeper
		for (const w of touching) {
			if (w.push != null) {
				if (w.push.x != 0) this.vx = w.push.x;
				if (w.push.y != 0) this.vy = w.push.y;
				continue;
			}
			const dx = (midX(b) - midX(w.r)) / (w.r.w * 0.5);
			const dy = (midY(b) - midY(w.r)) / (w.r.h * 0.5);
			if (Math.abs(dx) > Math.abs(dy)) this.vx = (dx < 0) ? -1 : 1;
			else this.vy = (dy < 0) ? -1 : 1;
		}
		b.x += this.vx;
		b.y += this.vy;

		const onPlayer = hits(p, b);
		if (onPlayer) player.hurt(type.damage);
		tickLaser(this.laser, onPlayer, type.laser[1]);

		if (bullet.hits(b)) {
			this.hp -= bullet.weapon().damage;
			if (bullet.weapon().slows && this.slow == 0) this.slow = type.slowTicks;
			bullet.stop();
			if (this.hp <= 0) this.die(wave);
		}
	}

	//Flies back to its spawn point at 5 a tick (unseen), then comes back in
	this.die = (wave) => {
		this.alive = false;
		this.hp = 0;
		this.laser.alpha = this.laser.width = 0;
		next = pickSpawn(wave);
		this.respawn = Math.ceil(Math.max(Math.abs(next[0] - this.box.x), Math.abs(next[1] - this.box.y)) / 5);
		play.enemyKilled(this);
	}
}
const enemies = enemyTypes.map(t => new enemy(t));

//The triangle's shot: charges while the player is close, then homes in on them
const enemyShot = new function() {
	this.box = box2(0, 0, 10, 10);
	this.active = false;
	this.angle = 0;
	let charge = 0;
	const damage = 2;
	const speed = 3;

	this.stop = () => {
		this.active = false;
		charge = 0;
	}
	this.tick = (shooter, blockers) => {
		const b = this.box;
		if (!this.active) {
			this.angle = 0;
			b.x = midX(shooter.box) - 5;
			b.y = midY(shooter.box) - 5;
			if (hits(shooter.box, player.detectBox())) charge += 0.5;
			if (charge >= 5) {
				charge = 0;
				this.active = true;
			}
			return;
		}
		this.angle += 0.08;
		b.x += (b.x - 10 > player.box.x) ? -speed : speed;
		b.y += (b.y - 10 > player.box.y) ? -speed : speed;
		if (hits(b, player.box)) {
			player.hurt(damage);
			this.active = false;
		}
		for (const w of blockers) if (hits(b, w)) this.active = false;
	}
}();

/*
	The wave 7 boss. Its houses blow up first, then it flies a loop of points. Back at its start point it shields itself
	(it can't be hurt) and sends out a guardian, which comes back (giving the player money, health and ammo) every time it's killed while the shield is up
*/
const boss = new function() {
	const start = [400, 200];
	//Where it flies to, and how many ticks it spends on each leg (the last is the shield phase)
	const route = [[100, 100], [700, 100], [100, 300], [700, 300], start];
	const legTicks = [300, 300, 300, 300, 1000];
	const maxHp = 1000;
	const shotEvery = 60;
	const shotDamage = 5;
	const shotSpeed = 5;
	const guardMaxHp = 100;
	const guardDamage = 0.2;

	this.box = box2(start[0], start[1], 35, 35);
	this.hp = maxHp;
	this.leg = 0;
	this.angle = 0;
	this.shielded = false;
	this.spawned = false; //false while the houses are still exploding
	this.explosion = 0; //explosion frame, 0 - 7
	this.shots = []; //{box}
	this.guard = {"box": box2(0, 0, 25, 25), "hp": guardMaxHp, "active": false, "alive": true, "angle": 0, "laser": {"alpha": 0, "width": 0}};
	let legTime = 0;
	let shotTime = 0;
	let explosionTime = 0;
	let guardRespawns = false;

	this.dead = () => this.hp <= 0;
	this.reset = () => {
		this.box.x = start[0];
		this.box.y = start[1];
		this.hp = maxHp;
		this.leg = 0;
		this.angle = 0;
		this.shielded = false;
		this.spawned = false;
		this.explosion = 0;
		this.shots.length = 0;
		legTime = shotTime = explosionTime = 0;
		const g = this.guard;
		g.hp = guardMaxHp;
		g.active = false;
		g.alive = true;
		g.box.x = start[0] + 10;
		g.box.y = start[1] + 10;
		g.laser.alpha = g.laser.width = 0;
		guardRespawns = false;
	}
	this.reset();

	this.tick = () => {
		//The houses blowing up (a frame every 12 ticks)
		if (!this.spawned) {
			if (++explosionTime >= 12) {
				explosionTime = 0;
				this.explosion++;
			}
			if (this.explosion > 7) this.spawned = true;
			return;
		}

		//Flying the route, 2 a tick on each axis
		if (++legTime > legTicks[this.leg]) {
			legTime = 0;
			this.leg = (this.leg + 1) % route.length;
		}
		const to = route[this.leg];
		this.box.x = approach(this.box.x, to[0], 2);
		this.box.y = approach(this.box.y, to[1], 2);
		this.angle += 0.05;
		this.shielded = this.leg == 4 && this.box.x == start[0] && this.box.y == start[1];

		//Shots home in on the player. The player's bullet knocks them out of the air
		if (++shotTime >= shotEvery) {
			shotTime = 0;
			if (!this.shielded) this.shots.push({"box": box2(midX(this.box), midY(this.box), 15, 15)});
		}
		for (let i=this.shots.length - 1; i>=0; i--) {
			const b = this.shots[i].box;
			b.x = approach(b.x, player.midX() - b.w * 0.5, shotSpeed);
			b.y = approach(b.y, player.midY() - b.w * 0.5, shotSpeed);
			if (hits(b, player.box)) {
				player.hurt(shotDamage);
				this.shots.splice(i, 1);
			} else if (bullet.hits(b)) {
				this.shots.splice(i, 1);
			}
		}

		if (bullet.hits(this.box)) {
			if (!this.shielded) this.hp -= bullet.weapon().damage;
			bullet.stop();
		}

		this.tickGuard();
		if (this.dead()) play.bossKilled();
	}

	this.tickGuard = () => {
		const g = this.guard;
		//The shield brings the guardian out (and back, if it was killed)
		if (this.shielded) {
			g.active = true;
			guardRespawns = true;
		} else if (this.leg != 4) {
			guardRespawns = false;
		}
		if (!g.alive && guardRespawns) {
			g.alive = true;
			g.hp = guardMaxHp;
			g.box.x = this.box.x + 10;
			g.box.y = this.box.y + 10;
			play.guardianReturned();
		}
		const onPlayer = g.active && g.alive && hits(g.box, player.box);
		tickLaser(g.laser, onPlayer, 5);
		if (!g.active || !g.alive) return;

		//Chases the player at 2 a tick, spinning faster while it's close
		const p = player.box;
		if (g.box.x + g.box.w < p.x) g.box.x += 2;
		if (g.box.x > p.x + p.w) g.box.x -= 2;
		if (g.box.y + g.box.h < p.y) g.box.y += 2;
		if (g.box.y > p.y + p.h) g.box.y -= 2;
		g.angle += (hits(g.box, player.detectBox()) ? 8 : 5) * Math.PI / 180;
		if (onPlayer) player.hurt(guardDamage);
		//The bullet goes through it, hurting it every tick it's inside
		if (bullet.hits(g.box)) g.hp -= bullet.weapon().damage;
		if (g.hp <= 0) {
			g.hp = 0;
			g.alive = false;
		}
	}
}();
