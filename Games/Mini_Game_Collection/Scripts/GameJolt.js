/*
	GameJolt login (uses APIs/gj-js-api.js). On gamejolt.com the API logs players in by itself;
	otherwise they log in from the main menu with their username and game token.
	The token isn't saved, the same as before.
*/
const gameJolt = new function() {
	this.user = null; //GameJolt user object once logged in ({username, avatar_url, ...})
	this.status = ""; //last message for the login panel
	this.busy = false;

	const api = () => (typeof GJAPI != "undefined") ? GJAPI : null;

	this.fetchUser = () => {
		const gj = api();
		if (gj == null || !gj.bLoggedIn) return;
		gj.UserFetchCurrent((res) => {
			if (!res || !res.users) return;
			this.user = res.users[0];
			c.info("GameJolt user: " + this.user.username);
			profiles.preload(); //their avatar, for player 1
		});
	}

	//done(success) is called when GameJolt answers
	this.login = (username="", token="", done=null) => {
		const gj = api();
		if (gj == null) {
			this.status = "GameJolt API not loaded";
			if (done) done(false);
			return;
		}
		if (username == "" || token == "") {
			this.status = "Enter your username and token";
			if (done) done(false);
			return;
		}
		this.busy = true;
		this.status = "Logging in...";
		let answered = false;
		//No answer (offline, GameJolt down): give up instead of waiting forever
		setTimeout(() => {
			if (answered) return;
			answered = true;
			this.busy = false;
			this.status = "No answer from Game Jolt, check your connection";
			if (done) done(false);
		}, 15000);
		gj.UserLoginManual(username, token, (res) => {
			if (answered) return;
			answered = true;
			this.busy = false;
			if (res && res.success) {
				this.status = "Logged in as " + username;
				c.info("Username " + username + " logged in!");
				this.fetchUser();
			} else {
				this.status = "Login failed, check your username and token";
				c.warn("Username " + username + " failed to login!");
			}
			if (done) done(res && res.success);
		});
	}

	this.logout = () => {
		const gj = api();
		if (gj != null && gj.bLoggedIn) gj.UserLogout();
		this.user = null;
		this.status = "Logged out";
	}

	//Logged in automatically (game opened from gamejolt.com)
	this.fetchUser();
}();
