/*
	Web build: stands in for the NW.js / Node parts the engine and game use, so they run in a browser.
	tools/build.mjs puts this first in the web build's index.html, after a list of the build's files:
		webFiles = {"path from index.html": text contents (small text files) or null}

	fs - existsSync and readdirSync answer from that list, readFileSync returns the embedded text or
	     fetches the file (synchronously, like the real one)
	path, process.cwd - enough for the engine's paths
	nw.gui - window title, App.quit (closes nothing in a browser), clipboard (empty)
	nw - the global, for nw.App.dataPath (the tile_map module reads it when it loads)
	zlib, events - only so the tile_map module loads; saving and loading .map files doesn't work in a browser
	webBuild - true, for code that does things differently in a browser
*/
(() => {
	const files = window.webFiles || {};
	const dirs = new Set([""]);
	for (const f of Object.keys(files)) {
		const parts = f.split("/");
		for (let i=1; i<parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
	}

	//POSIX paths, all the engine needs
	const normalize = (p) => {
		const abs = p.startsWith("/");
		const out = [];
		for (const part of p.split("/")) {
			if (part == "" || part == ".") continue;
			if (part == "..") out.pop();
			else out.push(part);
		}
		return (abs ? "/" : "") + out.join("/");
	}
	const path = {
		"sep": "/",
		"join": (...parts) => normalize(parts.filter(p => p != "").join("/")) || ".",
		"normalize": normalize,
		"dirname": (p) => {
			const i = p.replace(/\/+$/, "").lastIndexOf("/");
			return (i < 0) ? "." : (i == 0 ? "/" : p.slice(0, i));
		},
		"basename": (p, ext="") => {
			const b = p.replace(/\/+$/, "").split("/").pop();
			return (ext && b.endsWith(ext)) ? b.slice(0, -ext.length) : b;
		},
		"extname": (p) => {
			const b = path.basename(p);
			const i = b.lastIndexOf(".");
			return (i <= 0) ? "" : b.slice(i);
		}
	};

	const process = {"cwd": () => "/", "platform": "web", "env": {}, "versions": {}};
	//Where index.html is, the same way the engine works it out (main.js: appDir)
	const pageDir = path.join(process.cwd(), path.dirname(decodeURIComponent(new URL(document.baseURI).pathname)));
	//A path the engine made (absolute, under pageDir, or relative) as a key of webFiles
	const key = (p) => {
		p = normalize(String(p));
		if (p == pageDir) return "";
		if (p.startsWith(pageDir + "/")) return p.slice(pageDir.length + 1);
		return p.replace(/^\/+/, "");
	}
	const notFound = (p) => {
		const e = new Error("ENOENT: no such file or directory, '" + p + "'");
		e.code = "ENOENT";
		return e;
	}

	const fs = {
		"existsSync": (p) => {
			const k = key(p);
			return Object.prototype.hasOwnProperty.call(files, k) || dirs.has(k);
		},
		"readdirSync": (p) => {
			const k = key(p);
			if (!dirs.has(k)) throw notFound(p);
			const prefix = (k == "") ? "" : k + "/";
			const names = new Set();
			for (const f of Object.keys(files).concat([...dirs])) {
				if (f.startsWith(prefix) && f.length > prefix.length) names.add(f.slice(prefix.length).split("/")[0]);
			}
			return [...names];
		},
		"readFileSync": (p, enc=null) => {
			const k = key(p);
			if (!Object.prototype.hasOwnProperty.call(files, k)) throw notFound(p);
			const text = (typeof enc == "string") || (enc != null && enc.encoding);
			if (files[k] != null && text) return files[k];
			//Not embedded: fetch it. Binary comes through as one byte per character
			const req = new XMLHttpRequest();
			req.open("GET", k.split("/").map(encodeURIComponent).join("/"), false);
			if (!text) req.overrideMimeType("text/plain; charset=x-user-defined");
			req.send();
			if (req.status != 200 && req.status != 0) throw notFound(p);
			if (text) return req.responseText;
			const s = req.responseText;
			const bytes = new Uint8Array(s.length);
			for (let i=0; i<s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff;
			return bytes;
		}
	};

	const gui = {
		"Window": {"get": () => ({"title": document.title, "on": () => {}, "setBadgeLabel": () => {}})},
		"App": {"quit": () => {}},
		"Clipboard": {"get": () => ({"get": () => "", "set": () => {}})}
	};
	//The engine sets the window title through gui.Window; in a browser that's the page title
	const winObj = {};
	Object.defineProperty(winObj, "title", {"get": () => document.title, "set": (t) => document.title = t});
	gui.Window.get = () => winObj;

	//Map files are gzipped through streams, there's nothing to back that in a browser
	const noMapFiles = () => { throw new Error("Map files can't be saved or loaded in the web build"); };
	const zlib = {"createGzip": noMapFiles, "createGunzip": noMapFiles};
	const events = {"once": noMapFiles};

	const modules = {"fs": fs, "path": path, "nw.gui": gui, "zlib": zlib, "events": events};
	window.require = (name) => {
		if (modules[name] == undefined) throw new Error("Not available in the web build: " + name);
		return modules[name];
	}
	window.process = process;
	window.nw = {"App": {"dataPath": "/user-data", "quit": gui.App.quit}, "Window": gui.Window, "Clipboard": gui.Clipboard};
	window.webBuild = true;
})();
