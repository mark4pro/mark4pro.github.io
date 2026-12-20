/**RPG Engine Demo, ported to Evil Engine
 * Needs the tile_map module (engine_modules in default.cfg)
 *
 * world.js- builds the dungeon tile map and its collision shapes
 * player.js- the player, saves and key binds
 * menus.js- main menu, save slots, settings and the pick-up pop-up
 * main.js- game states, interactions and the camera
 */
if (en.tileMg == undefined) c.err("The RPG demo needs the tile_map module, add it to engine_modules in default.cfg");

//Loaded scripts run in order, after this one
const rpgScripts = ["world.js", "player.js", "menus.js", "main.js"];
for (let i=0; i<rpgScripts.length; i++) resourceLoader(fPath("scripts/rpg", rpgScripts[i]), id("rpg_" + rpgScripts[i]), 2);
