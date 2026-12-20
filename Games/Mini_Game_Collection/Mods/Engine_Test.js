/*
	Engine Test: checks that Evil Engine works, from inside the game.
		F9  - run the self-test (results in a panel, also in the console)
		F10 - collision sandbox: a ball follows the mouse over different shapes. P toggles push-out
	Both are also on the Line Battle setup screen. Run the tests from the menus, not during a match
	(they pause the engine for a moment).
*/
registerMod({
	"id": "Engine_Test",
	"name": "Engine Test",
	"description": "Self-test and collision sandbox for the engine",

	"load": () => {
		const modId = "Engine_Test";
		const tmpTag = "Engine_Test_tmp"; //objects made by a test, removed after each one

		const frames = (n=1) => new Promise(r => { let k = 0; const f = () => { if (++k >= n) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
		const wait = (ms) => new Promise(r => setTimeout(r, ms));
		const near = (a, b, e=1e-6) => Math.abs(a - b) <= e;
		const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
		const keyDown = (code) => document.dispatchEvent(new KeyboardEvent("keydown", {"code": code, "bubbles": true}));
		const keyUp = (code) => document.dispatchEvent(new KeyboardEvent("keyup", {"code": code, "bubbles": true}));
		const tmpId = (name) => id(name, [tmpTag]);

		/* ---------------- Tests ---------------- */
		const tests = [];
		const test = (group, name, fn) => tests.push({group, name, fn});

		//Vectors and math
		test("Math", "vec2 add/sub/mul/div", () => {
			const a = vec2(3, 4);
			expect(a.add(vec2(1, 1), true).isSame(vec2(4, 5)), "add");
			expect(a.sub(vec2(1, 1), true).isSame(vec2(2, 3)), "sub");
			expect(a.mul(vec2(2, 3), true).isSame(vec2(6, 12)), "mul");
			expect(a.div(vec2(3, 4), true).isSame(vec2(1, 1)), "div");
			a.add(vec2(1, 0));
			expect(a.isSame(vec2(4, 4)), "add in place");
		});
		test("Math", "vec2 length, distance, normalize, dot, cross", () => {
			expect(vec2(3, 4).mag() == 5, "mag");
			expect(vec2(0, 0).dist(vec2(3, 4)) == 5, "dist");
			expect(near(vec2(10, 0).norm().x, 1), "norm");
			expect(vec2(1, 2).dot(vec2(3, 4)) == 11, "dot");
			expect(vec2(1, 0).cross(vec2(0, 1)) == 1, "cross");
		});
		test("Math", "vec2 angles and rotation", () => {
			expect(near(vec2(0, 0).angleTo(vec2(0, 5)), Math.PI / 2), "angleTo");
			const r = vec2(10, 0).rotVec(Math.PI / 2, vec2(0, 0));
			expect(near(r.x, 0, 1e-9) && near(r.y, 10, 1e-9), "rotVec " + r.toStr());
			expect(vec2(0, 0).interp(vec2(10, 20), 0.5).isSame(vec2(5, 10)), "interp");
		});
		test("Math", "clamp, dtr, rtd", () => {
			expect(clamp(5, 0, 3) == 3 && clamp(-1, 0, 3) == 0, "clamp");
			expect(near(dtr(180), Math.PI) && near(rtd(Math.PI), 180), "angle units");
		});
		test("Math", "sin/cos lookup table", () => {
			for (const a of [0, 0.5, 1, 2, 3, 4, 5, 6, -1]) {
				const d = en.getDelta(a);
				expect(near(d.sin, Math.sin(a), 1e-3) && near(d.cos, Math.cos(a), 1e-3), "getDelta(" + a + ")");
			}
		});
		test("Math", "random ranges stay in range", () => {
			for (let i=0; i<200; i++) {
				const n = rangeInt(2, 5);
				const f = rangeFloat(1, 2, 2);
				expect(n >= 2 && n <= 5 && Number.isInteger(n), "rangeInt " + n);
				expect(f >= 1 && f <= 2, "rangeFloat " + f);
			}
		});

		//Colors
		test("Colors", "parseColor, withAlpha, colorBlend", () => {
			expect(parseColor("red").join() == "255,0,0,1", "named");
			expect(parseColor("#00ff00").join() == "0,255,0,1", "hex");
			expect(parseColor("rgba(1, 2, 3, 0.5)").join() == "1,2,3,0.5", "rgba");
			expect(withAlpha("blue", 0.5) == "rgba(0, 0, 255, 0.5)", "withAlpha");
			expect(colorBlend("black", "white", 0.5) == "rgba(128, 128, 128, 1)", "blend " + colorBlend("black", "white", 0.5));
			expect(colorBlend("red", "blue", 2) == "rgba(0, 0, 255, 1)", "blend clamps");
		});

		//Collision functions
		const C = contact();
		const hit = (r, nx, ny, d) => r && near(C.normal.x, nx, 1e-3) && near(C.normal.y, ny, 1e-3) && near(C.depth, d, 1e-3);
		const sq = (x, y, w) => polyShape([{"x": x, "y": y}, {"x": x + w, "y": y}, {"x": x + w, "y": y + w}, {"x": x, "y": y + w}]);
		const L = polyShape([{"x": 0, "y": 0}, {"x": 20, "y": 0}, {"x": 20, "y": 10}, {"x": 10, "y": 10}, {"x": 10, "y": 20}, {"x": 0, "y": 20}]);
		test("Collision", "circle vs circle", () => {
			expect(hit(circleVsCircle(circleShape(0, 0, 5), circleShape(8, 0, 5), C), 1, 0, 2), "overlap");
			expect(!circleVsCircle(circleShape(0, 0, 5), circleShape(10, 0, 5)), "touching isn't a hit");
		});
		test("Collision", "aabb vs aabb and aabb vs circle", () => {
			expect(hit(aabbVsAabb(aabbShape(0, 0, 10, 10), aabbShape(8, 2, 18, 12), C), 1, 0, 2), "aabb");
			expect(hit(aabbVsCircle(aabbShape(0, 0, 10, 10), circleShape(13, 5, 5), C), 1, 0, 2), "side");
			expect(hit(aabbVsCircle(aabbShape(0, 0, 10, 10), circleShape(2, 5, 1), C), -1, 0, 3), "center inside");
		});
		test("Collision", "convex and concave polys", () => {
			expect(L.convex === false && sq(0, 0, 1).convex === true, "convex detection");
			expect(hit(polyVsPoly(sq(0, 0, 10), sq(7, 1, 10), C), 1, 0, 3), "SAT");
			expect(!polyVsPoly(L, sq(12, 12, 6)), "concave notch is empty");
			expect(hit(polyVsPoly(L, sq(8, 12, 6), C), 1, 0, 2), "concave hit");
			expect(hit(circleVsPoly(circleShape(14, 15, 5), L, C), -1, 0, 1), "circle in notch");
		});
		test("Collision", "points", () => {
			expect(pointVsPoly({"x": 5, "y": 15}, L) && !pointVsPoly({"x": 15, "y": 15}, L), "point vs concave poly");
			expect(pointVsCircle({"x": 3, "y": 4}, circleShape(0, 0, 5)), "point vs circle");
			expect(pointVsAabb({"x": 10, "y": 0}, aabbShape(0, 0, 10, 10)), "point vs aabb edge");
		});
		test("Collision", "shapeVsShape flips the normal when swapped", () => {
			expect(hit(shapeVsShape(circleShape(13, 5, 5), aabbShape(0, 0, 10, 10), C), -1, 0, 2), "circle/aabb");
			expect(hit(shapeVsShape(L, circleShape(14, 15, 5), C), 1, 0, 1), "poly/circle");
		});
		test("Collision", "a contact separates the shapes", () => {
			const a = circleShape(14, 15, 5);
			circleVsPoly(a, L, C);
			a.x -= C.normal.x * (C.depth + 1e-3);
			a.y -= C.normal.y * (C.depth + 1e-3);
			expect(!circleVsPoly(a, L), "still overlapping after moving out");
		});

		//Objects
		test("Objects", "quad, circle, ellipse, light and text get created and drawn", async () => {
			const objs = [
				quad(2, tmpId("q"), "red", vec2(100, 100), vec2(20, 20)),
				circle(2, tmpId("c"), "blue", vec2(150, 100), 20),
				ellipse(2, tmpId("e"), "green", vec2(200, 100), vec2(40, 20), 0.5),
				light(2, tmpId("l"), "yellow", vec2(250, 100), vec2(40, 40), 5),
				worldText(2, tmpId("t"), "hi", "Arial", 20, "white", vec2(300, 100))
			];
			for (const o of objs) o.create();
			await frames(2);
			for (const o of objs) {
				expect(o.base.loaded && en.renderer.objectArray.includes(o), o.base.id.name + " not in the scene");
				expect(o.base.aabb.width > 0, o.base.id.name + " has no bounds");
			}
		});
		test("Objects", "ellipse bounds when rotated", async () => {
			const e = ellipse(2, tmpId("e2"), "green", vec2(300, 300), vec2(120, 50), Math.PI / 4);
			e.create();
			await frames(2);
			expect(near(e.base.aabb.width / 2, 45.96, 0.2), "half width " + (e.base.aabb.width / 2).toFixed(2));
		});
		test("Objects", "auto colliders follow the size", async () => {
			const c = circle(2, tmpId("c2"), "blue", vec2(100, 300), 30);
			c.create();
			await frames(2);
			expect(c.base.collider.type == "circle" && c.base.collider.r == 15, "circle collider");
			c.size.set(50, 50);
			await frames(2);
			expect(c.base.collider.r == 25, "collider didn't follow the size");
		});
		test("Objects", "find and delete by name and tag", async () => {
			for (let i=0; i<5; i++) quad(2, id("find_me", [tmpTag, "et_group"]), "red", vec2(10 * i, 500), vec2(5, 5)).create();
			await frames(1);
			expect(findByTag("et_group").length == 5, "findByTag " + findByTag("et_group").length);
			expect(findByName("find_me").length == 5 && firstByName("find_me") != null, "findByName");
			expect(deleteByTag("et_group") == 5 && findByTag("et_group").length == 0, "deleteByTag");
		});
		test("Objects", "mark and deleteMarked", async () => {
			const qs = [];
			for (let i=0; i<6; i++) { const q = quad(2, tmpId("m"), "red", vec2(10 * i, 550), vec2(5, 5)); q.create(); qs.push(q); }
			qs[1].base.mark = true;
			qs[4].base.mark = true;
			expect(deleteMarked() == 2, "deleted count");
			expect(!qs[1].base.loaded && qs[0].base.loaded && !qs[1].base.mark, "wrong ones deleted");
			qs[1].create();
			expect(qs[1].base.loaded, "can't be created again");
		});
		test("Objects", "objCollide, pointInObj and pushOut", async () => {
			const a = circle(2, tmpId("pa"), "red", vec2(400, 400), 40);
			const b = quad(2, tmpId("pb"), "blue", vec2(430, 400), vec2(40, 40));
			a.base.collidable = b.base.collidable = true;
			a.create(); b.create();
			await frames(2);
			expect(objCollide(a, b), "should overlap");
			expect(pointInObj({"x": 430, "y": 400}, b), "pointInObj");
			expect(pushOut(a, b) && !objCollide(a, b), "pushOut didn't separate them");
			b.base.collidable = false;
			expect(!objCollide(a, b), "not collidable still collides");
		});
		test("Objects", "custom colliders rotate with the object", async () => {
			const q = quad(2, tmpId("rc"), "red", vec2(300, 300), vec2(10, 10), Math.PI / 2);
			q.base.collidable = true;
			q.base.collider = circleCollider(5, vec2(20, 0));
			q.create();
			await frames(2);
			const s = getCollisionShape(q);
			expect(near(s.x, 300, 0.05) && near(s.y, 320, 0.05), "circle collider at " + s.x.toFixed(2) + "," + s.y.toFixed(2));
		});
		test("Objects", "spatial grid queries", async () => {
			const center = quad(2, tmpId("g0"), "red", vec2(600, 600), vec2(4, 4));
			const nearOne = quad(2, tmpId("g1"), "red", vec2(630, 600), vec2(4, 4));
			const far = quad(2, tmpId("g2"), "red", vec2(900, 600), vec2(4, 4));
			for (const o of [center, nearOne, far]) o.create();
			await frames(2);
			const found = en.renderer.nearbyObjs(center, 50);
			expect(found.includes(nearOne) && !found.includes(far), "nearbyObjs");
		});
		test("Objects", "shadows draw (cached) without errors", async () => {
			const q = quad(2, tmpId("sh"), "white", vec2(500, 200), vec2(30, 30));
			q.addShadow(shadow("cyan", vec2(3, 3), 12));
			q.create();
			await frames(3);
			q.base.shadow.color = "magenta";
			await frames(3);
			expect(q.base.loaded, "quad gone");
		});
		test("Objects", "trail ribbons: points, breaks, hits, trim and drawing", async () => {
			const t = trail(2, tmpId("trail"), "orange", 10);
			t.breakDist = 50;
			t.create();
			for (let x=100; x<=300; x+=20) t.addPoint(x, 400, 0, (x - 100) / 200);
			t.addPoint(600, 400, 0); //too far from the last point: starts a new stretch
			expect(t.points[t.points.length - 1].brk && !t.points[1].brk, "break flags");
			expect(t.hitCircle(205, 407, 3) == 5, "hit segment " + t.hitCircle(205, 407, 3));
			expect(t.hitCircle(205, 420, 3) == -1, "miss beside the ribbon");
			expect(t.hitCircle(450, 400, 3) == -1, "gap across a break counts as a hit");
			expect(t.hitCircle(110, 400, 3, 0.5) == -1 && t.hitCircle(290, 400, 3, 0.5) != -1, "minAlpha skips the faded tail");
			t.head = {"x": 620, "y": 400, "dir": 0};
			expect(t.hitCircle(612, 400, 2) == t.points.length - 1, "head segment");
			t.trim(3);
			expect(t.points.length == 9 && t.points[0].brk, "trim");
			await frames(3);
			expect(t.base.aabb.minX <= 155 && t.base.aabb.maxX >= 625, "bounds " + t.base.aabb.minX + ".." + t.base.aabb.maxX);
			t.clear();
			await frames(2);
			expect(t.points.length == 0 && t.base.loaded, "clear");
		});

		//Timers
		test("Timers", "one-shot and looping timers", async () => {
			let once = 0, loops = 0;
			const t1 = timer(150, () => once++);
			const t2 = timer(60, () => loops++, true);
			await wait(450);
			t2.stop();
			expect(once == 1 && t1.done, "one-shot fired " + once + "x");
			expect(loops >= 4 && loops <= 8, "loop fired " + loops + "x");
		});
		test("Timers", "pausing holds pausable timers", async () => {
			const was = en.isPaused;
			const tp = timer(100, null);
			const tu = timer(100, null);
			tu.pausable = false;
			en.isPaused = true;
			try {
				await wait(250);
				expect(tp.elapsed < 1, "pausable timer ran while paused");
				expect(tu.done, "unpausable timer didn't run");
			} finally {
				en.isPaused = was;
				tp.stop();
			}
		});

		//Input
		test("Input", "key binds: several keys, hold, tap and release", async () => {
			let held = 0, released = 0, taps = 0;
			const b = en.keyBinder.addKey("ET Hold", ["F13", "F14"], () => held++);
			b.onRelease = () => released++;
			en.keyBinder.addKey("ET Tap", "F15", () => taps++, true);
			try {
				keyDown("F13"); await frames(4);
				expect(held >= 3 && en.keyBinder.isDown("ET Hold"), "hold");
				keyDown("F14"); keyUp("F13"); await frames(2);
				expect(en.keyBinder.isDown("ET Hold") && released == 0, "second key keeps it down");
				keyUp("F14"); await frames(2);
				expect(released == 1, "release " + released);
				keyDown("F15"); keyUp("F15"); await frames(2);
				expect(taps == 1, "instant tap " + taps);
			} finally {
				en.keyBinder.delKey("ET Hold");
				en.keyBinder.delKey("ET Tap");
			}
		});
		test("Input", "gamepads (simulated)", async () => {
			const mk = () => ({"index": 0, "id": "Engine Test Pad", "connected": true, "axes": [0, 0, 0, 0], "buttons": Array.from({"length": 17}, () => ({"pressed": false, "value": 0}))});
			const pads = [mk(), null, null, null];
			const realGet = navigator.getGamepads;
			let presses = 0, angle = null;
			navigator.getGamepads = () => pads;
			const b = en.gamepads.bindButton(1, "Home", () => presses++);
			const s = en.gamepads.bindStick(1, "right", (st) => angle = st.angle);
			try {
				await frames(2);
				expect(en.gamepads.player(1).connected, "pad not assigned to player 1");
				expect(padButton("Cross") == 0 && padButton("lb") == 4 && padButton("Menu") == 8, "button names");
				pads[0].buttons[16].pressed = true; await frames(3);
				pads[0].buttons[16].pressed = false; await frames(2);
				expect(presses == 1, "button pressed " + presses + "x");
				pads[0].axes[2] = 0; pads[0].axes[3] = 1; await frames(2);
				expect(angle != null && near(angle, Math.PI / 2, 1e-6), "stick angle " + angle);
				pads[0].axes[3] = 0.1; angle = null; await frames(2);
				expect(angle == null, "deadzone ignored");
			} finally {
				en.gamepads.unbind(b);
				en.gamepads.unbind(s);
				navigator.getGamepads = realGet;
				await frames(2);
			}
		});

		//UI and saving
		test("UI", "container widgets draw and remove", async () => {
			const box = container(8, tmpId("ui"), vec2(900, 500), vec2(300, 200), "rgba(0, 0, 0, 0.8)");
			const widgets = [
				text("Text", "Arial", 20, "white", vec2(10, 20), 200),
				bttn("gray", "lightgray", "Button", "Arial", 16, "white", vec2(10, 40), vec2(100, 30)),
				rSlider(50, "gray", "lightgray", "teal", "lightblue", "blue", vec2(10, 80), vec2(150, 16)),
				chkBox(null, vec2(), vec2(10, 110), vec2(24, 24)),
				inputBox("abc", "Arial", 16, "white", vec2(10, 140), vec2(150, 26)),
				txtBox("line\nline\nline", "Arial", 14, "white", vec2(170, 20), vec2(120, 60))
			];
			for (const w of widgets) box.add(w);
			box.create();
			await frames(3);
			box.remove(widgets[0]);
			expect(!box.getChildren().includes(widgets[0]) && box.getChildren().length == 5, "remove");
		});
		test("UI", "ninePatch draws", async () => {
			const box = container(8, tmpId("np"), vec2(900, 100), vec2(200, 100), ninePatch(assets.powerups, 8));
			box.create();
			await frames(2);
			expect(box.base.loaded, "container gone");
		});
		test("Save", "localStorage round trip", () => {
			save.set("Engine_Test_Key", {"a": 1, "b": [2, 3]});
			const v = save.get("Engine_Test_Key");
			localStorage.removeItem("Engine_Test_Key");
			expect(v && v.a == 1 && v.b[1] == 3, "value didn't come back");
			expect(save.get("Engine_Test_Missing", "def") == "def", "default");
		});
		test("Engine", "frame time and object count are sane", () => {
			expect(en.renderer.frameTime < 50, "frame time " + en.renderer.frameTime + "ms");
			expect(en.renderer.objectArray.length < 5000, "objects " + en.renderer.objectArray.length);
		});

		/* ---------------- Results panel ---------------- */
		const panel = container(8, id("engine_test_panel", [modId]), vec2(340, 60), vec2(600, 600), "rgba(0, 0, 0, 0.9)");
		const title = text("Engine Test", "Arial", 34, "white", vec2(300, 35), 560, "center", "middle");
		const summary = text("", "Arial", 20, "white", vec2(300, 75), 560, "center", "middle");
		const results = txtBox("", "Arial", 16, "white", vec2(20, 100), vec2(560, 430), 4);
		panel.add(title);
		panel.add(summary);
		panel.add(results);
		panel.add(bttn("rgba(30, 30, 30, 0.9)", "rgba(70, 70, 70, 0.9)", "Run Again", "Arial", 20, "white", vec2(80, 545), vec2(200, 40), () => run()));
		panel.add(bttn("rgba(30, 30, 30, 0.9)", "rgba(70, 70, 70, 0.9)", "Close (F9)", "Arial", 20, "white", vec2(320, 545), vec2(200, 40), () => panel.base.destroy()));

		let running = false;
		const run = async () => {
			if (running) return;
			if (game.state == "lineBattle") {
				c.warn("Engine Test: run it from the menus, not during a match");
				return;
			}
			running = true;
			if (!panel.base.loaded) panel.create();
			summary.text = "Running...";
			summary.color = "white";
			const lines = [];
			let passed = 0;
			const t0 = performance.now();
			for (const t of tests) {
				const start = performance.now();
				let error = null;
				try {
					await t.fn();
				} catch (e) {
					error = e;
				}
				deleteByTag(tmpTag);
				const ms = (performance.now() - start).toFixed(0);
				if (error == null) passed++;
				lines.push((error == null ? "PASS  " : "FAIL  ") + "[" + t.group + "] " + t.name + "  (" + ms + "ms)" + (error ? "\n        " + error.message : ""));
				results.txt = lines.join("\n");
				results.scrollToEnd();
			}
			const allOk = passed == tests.length;
			summary.text = passed + " / " + tests.length + " passed in " + ((performance.now() - t0) / 1000).toFixed(1) + "s";
			summary.color = allOk ? "lightgreen" : "salmon";
			(allOk ? c.info : c.warn)("Engine Test: " + summary.text);
			for (const l of lines) if (l.startsWith("FAIL")) c.warn(l);
			running = false;
			window.Engine_Test_last = {"passed": passed, "total": tests.length, "lines": lines};
		};

		/* ---------------- Sandbox ---------------- */
		let sandbox = [];
		let pushMode = false;
		let oldShowColliders = false;
		const sandboxOn = () => sandbox.length > 0;
		const probeSize = 60;
		const probe = circle(8, id("et_probe", [modId]), "rgba(80, 255, 120, 0.7)", vec2(640, 360), probeSize);
		probe.base.collidable = true;
		const normalLine = quad(8, id("et_normal", [modId]), "yellow", vec2(), vec2(40, 3));
		const info = worldText(8, id("et_info", [modId]), "", "Arial", 18, "white", vec2(640, 690));

		//Opened as a menu overlay, so the menu underneath is hidden and Esc closes it
		const sandboxPanel = container(8, id("et_sandbox_panel", [modId]), vec2(0, 0), vec2(1280, 720), null);
		sandboxPanel.onClose = () => cleanupSandbox();

		const openSandbox = () => {
			if (sandboxOn() || game.state == "lineBattle") return;
			if (panel.base.loaded) panel.base.destroy();
			const tag = [modId, "et_sandbox"];
			const shape = (o) => { o.base.collidable = true; o.create(); sandbox.push(o); return o; };
			const dim = quad(8, id("et_dim", tag), "black", vec2(640, 360), vec2(1280, 720));
			dim.base.alpha = 0.8;
			dim.create();
			sandbox.push(dim);
			const help = worldText(8, id("et_help", tag), "", "Arial", 22, "white", vec2(640, 30));
			help.create();
			sandbox.push(help);

			const spin = shape(quad(8, id("Rotating quad", tag), "tomato", vec2(250, 200), vec2(160, 60), 0.3));
			spin.base.simpleCollision = false;
			spin.addShadow(shadow("tomato", vec2(), 20));
			const box = shape(quad(8, id("AABB quad", tag), "royalblue", vec2(640, 200), vec2(140, 140), 0.5));
			box.addShadow(shadow("black", vec2(8, 8), 10));
			shape(circle(8, id("Circle", tag), "orchid", vec2(1030, 200), 150));
			const egg = shape(ellipse(8, id("Ellipse", tag), "gold", vec2(250, 480), vec2(220, 90), -0.4));
			const lPiece = shape(quad(8, id("Concave L", tag), "rgba(0, 0, 0, 0)", vec2(640, 480), vec2(10, 10)));
			lPiece.base.collider = polyCollider([{"x": -90, "y": -90}, {"x": 90, "y": -90}, {"x": 90, "y": -30}, {"x": -30, "y": -30}, {"x": -30, "y": 90}, {"x": -90, "y": 90}]);
			for (const [w, h, x, y] of [[180, 60, 640, 420], [60, 120, 580, 510]]) {
				const part = quad(8, id("et_l_draw", tag), "seagreen", vec2(x, y), vec2(w, h));
				part.create();
				sandbox.push(part);
			}
			shape(light(8, id("Light", tag), "deepskyblue", vec2(1030, 480), vec2(180, 180), 20));

			sandbox.spin = spin;
			sandbox.egg = egg;
			sandbox.help = help;
			probe.create();
			normalLine.create();
			info.create();
			oldShowColliders = en.renderer.showColliders;
			en.renderer.showColliders = true;
			menus.open(sandboxPanel);
		}
		const cleanupSandbox = () => {
			if (!sandboxOn()) return;
			for (const o of sandbox) o.base.destroy();
			sandbox = [];
			for (const o of [probe, normalLine, info]) if (o.base.loaded) o.base.destroy();
			en.renderer.showColliders = oldShowColliders;
		}
		const closeSandbox = () => {
			if (sandboxPanel.base.loaded) menus.close(); //runs cleanupSandbox through onClose
			else cleanupSandbox();
		}

		const contactInfo = contact();
		addUpdate(() => {
			if (!sandboxOn()) return;
			if (game.state == "lineBattle") return closeSandbox();
			sandbox.spin.base.rot += 0.01;
			sandbox.egg.base.rot -= 0.006;
			sandbox.help.txt = "Engine Sandbox: move the mouse.  P = push-out (" + (pushMode ? "on" : "off") + ")   F10 / Esc = close";

			probe.base.pos.set(mouse.pos.x, mouse.pos.y);
			const hits = [];
			let shown = false;
			for (const o of sandbox) {
				if (!o.base.collidable || o === probe) continue;
				if (pushMode) {
					if (pushOut(probe, o, contactInfo)) hits.push(o.base.id.name);
				} else if (objCollide(probe, o, contactInfo)) {
					hits.push(o.base.id.name + " (depth " + contactInfo.depth.toFixed(1) + ")");
					if (!shown) {
						//Contact normal from the ball toward the shape
						const nx = contactInfo.normal.x, ny = contactInfo.normal.y;
						normalLine.base.pos.set(probe.base.pos.x + nx * (probeSize / 2 + 20), probe.base.pos.y + ny * (probeSize / 2 + 20));
						normalLine.base.rot = Math.atan2(ny, nx);
						shown = true;
					}
				}
			}
			normalLine.hidden = !shown;
			probe.color = hits.length ? "rgba(255, 80, 80, 0.75)" : "rgba(80, 255, 120, 0.7)";
			info.txt = hits.length ? "Touching: " + hits.join(", ") : "Touching nothing";
		}, id("sandbox", [modId]));

		//Keys and setup screen buttons
		en.keyBinder.addKey("ET Run", "F9", () => panel.base.loaded ? panel.base.destroy() : run(), true);
		en.keyBinder.addKey("ET Sandbox", "F10", () => sandboxOn() ? closeSandbox() : openSandbox(), true);
		en.keyBinder.addKey("ET Push", "KeyP", () => { if (sandboxOn()) pushMode = !pushMode; }, true);
		mods.addSetupWidget(modId, text("Engine Test", "Arial", 22, "white", vec2(130, 380), 240, "center", "middle"));
		mods.addSetupWidget(modId, bttn("rgba(30, 30, 30, 0.85)", "rgba(70, 70, 70, 0.9)", "Run Tests (F9)", "Arial", 18, "white", vec2(30, 410), vec2(200, 40), () => run()));
		mods.addSetupWidget(modId, bttn("rgba(30, 30, 30, 0.85)", "rgba(70, 70, 70, 0.9)", "Sandbox (F10)", "Arial", 18, "white", vec2(30, 460), vec2(200, 40), () => { menus.show("menu"); openSandbox(); }));

		window.Engine_Test = {"run": run, "openSandbox": openSandbox, "closeSandbox": closeSandbox, "tests": tests, "setPushMode": (v) => pushMode = v};
		window.Engine_Test_close = closeSandbox;
	},

	"unload": () => {
		if (window.Engine_Test_close) window.Engine_Test_close();
		for (const k of ["ET Run", "ET Sandbox", "ET Push"]) en.keyBinder.delKey(k);
		deleteByTag("Engine_Test_tmp");
		delete window.Engine_Test;
		delete window.Engine_Test_close;
		delete window.Engine_Test_last;
	}
});
