//Abyss Color Changer: pick the background color of Abyss, Neon and Portals from the Line Battle setup screen
registerMod({
	"id": "Abyss_Color_Changer",
	"name": "Abyss Color Changer",
	"description": "Changes the background color of Abyss, Neon and Portals",

	"load": () => {
		const modId = "Abyss_Color_Changer";
		const allowedMaps = ["Abyss", "Neon", "Portals"];
		const color = save.get("Abyss_Color", [0, 0, 0]);
		let preview = false;
		const originals = new Map(lbMaps.map(m => [m, m.background]));
		const css = () => "rgb(" + color.join(", ") + ")";
		const selectedAllowed = () => allowedMaps.includes(lbMaps[LB.settings.map].name);

		//Setup screen panel
		mods.addSetupWidget(modId, text("Background Color", "Arial", 22, "white", vec2(130, 30), 240, "center", "middle"));
		const valueTexts = [];
		["R", "G", "B"].forEach((name, i) => {
			const y = 80 + i * 50;
			mods.addSetupWidget(modId, text(name, "Arial", 20, "white", vec2(15, y), 30, "start", "middle"));
			mods.addSetupWidget(modId, rSlider(color[i] / 255 * 100, "rgb(60, 60, 60)", ["red", "lime", "deepskyblue"][i], "white", "lightgrey", "grey", vec2(45, y - 8), vec2(150, 16), (ratio) => {
				color[i] = Math.round(ratio * 255);
				save.set("Abyss_Color", color);
			}));
			const v = text("", "Arial", 18, "white", vec2(225, y), 50, "center", "middle");
			valueTexts.push(v);
			mods.addSetupWidget(modId, v);
		});
		const previewBttn = bttn("rgba(30, 30, 30, 0.85)", "rgba(70, 70, 70, 0.9)", "Preview OFF", "Arial", 20, "white", vec2(30, 230), vec2(200, 40), () => preview = !preview);
		previewBttn.mWidth = 190;
		mods.addSetupWidget(modId, previewBttn);
		const note = text("", "Arial", 15, "rgba(255, 255, 255, 0.6)", vec2(130, 290), 240, "center", "middle");
		mods.addSetupWidget(modId, note);

		addUpdate(() => {
			for (const m of lbMaps) {
				if (allowedMaps.includes(m.name)) m.background = css();
			}
			valueTexts.forEach((v, i) => v.text = String(color[i]));
			previewBttn.text = preview ? "Preview ON" : "Preview OFF";
			note.text = selectedAllowed() ? "" : "Pick Abyss, Neon or Portals";
			menus.setPreviewBackground((game.state == "setup" && preview && selectedAllowed()) ? css() : null);
			if (game.state == "lineBattle" && LB.map != null && allowedMaps.includes(LB.map.name)) en.screenMg.setBG(css());
		}, id("colorUpdate", [modId]));

		window.Abyss_Color_Changer_originals = originals;
	},

	"unload": () => {
		const originals = window.Abyss_Color_Changer_originals;
		if (originals) for (const [m, bg] of originals) m.background = bg;
		menus.setPreviewBackground(null);
		if (game.state == "lineBattle" && LB.map != null) en.screenMg.setBG(LB.map.background);
		delete window.Abyss_Color_Changer_originals;
	}
});
