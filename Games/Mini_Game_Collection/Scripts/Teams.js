/*
	Teams, for 4 player matches (Line Battle and Tank Battle; Ball Bouncers has floor against ceiling,
	which is the same split). Team 1 is players 1 and 3, team 2 is players 2 and 4. A team's score is
	its players' points added up, and the first team to the winning points wins.
	A game turns teams on with its own "teams" setting: teams.on(settings, playerCount)
*/
const teams = new function() {
	this.names = ["Team 1", "Team 2"];
	this.colors = ["deepskyblue", "rgb(255, 70, 70)"];
	//Name labels in team matches use the team's color, so you can tell who's with who
	this.labelColor = (on, n) => on ? this.colors[this.of(n) - 1] : "white";

	this.of = (n) => (n % 2 == 1) ? 1 : 2;
	this.on = (settings, count) => !!settings.teams && count == 4;
	//Are players a and b (numbers) on the same side? Without teams only a player is on their own side
	this.same = (on, a, b) => a == b || (on && this.of(a) == this.of(b));
	this.total = (points, players, team) => players.filter(p => this.of(p.n) == team).reduce((a, p) => a + points[p.n - 1], 0);

	//The winning team's best scorer (it stands for the team on the win screen) and the title, or null
	this.winner = (points, players, goal) => {
		const t1 = this.total(points, players, 1), t2 = this.total(points, players, 2);
		if (Math.max(t1, t2) < goal || t1 == t2) return null;
		const team = (t1 > t2) ? 1 : 2;
		const best = players.filter(p => this.of(p.n) == team).sort((a, b) => points[b.n - 1] - points[a.n - 1])[0];
		return {"n": best.n, "title": this.names[team - 1] + " Wins!"};
	}

	//Team scores at the top of the screen while a match is on: hud.update(points, players), hud.destroy()
	this.hud = (tag) => {
		const back = quad(8, id("team_score_back", [tag]), "rgba(0, 0, 0, 0.55)", vec2(640, 24), vec2(460, 40));
		back.create();
		const texts = [1, 2].map(team => {
			const q = worldText(8, id("team_score", [tag]), "", "Arial", 28, this.colors[team - 1], vec2(640 + (team == 1 ? -115 : 115), 25));
			q.addShadow(shadow("black", vec2(1, 1), 4));
			q.create();
			return q;
		});
		return {
			"update": (points, players) => {
				texts.forEach((q, i) => {
					q.txt = this.names[i] + ": " + this.total(points, players, i + 1);
					q.base.alpha = Math.max(options.uiAlpha, 0.7);
				});
			},
			"destroy": () => { for (const q of texts.concat([back])) q.base.destroy(); }
		};
	}
}();
