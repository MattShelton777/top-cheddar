# Top Cheddar Hockey
A retro pixel hockey game for phones: play every shift, run the club, win the Cheddar Cup. Plain JavaScript, no libraries, no tracking, works offline.

- `js/match.js` on-ice engine and AI - `js/league.js` franchise mode - `js/view.js`, `js/game.js` match screen - `js/ui.js` menus - `js/art.js` all artwork, drawn in code - `js/audio.js` synthesised sound
- `js/skills.js` All-Star Skills rules, `js/skillview.js` their screens
- Tests: `node test/skills.mjs` (bots play the skills events), `node test/par.mjs 100` (AI balance), `node test/human.mjs 30` (simulated players), `node test/league.mjs 6 15` (many seasons), `node test/rules.mjs` (regressions)
- When you change any file, bump `V` in `sw.js` so phones pick up the update.

All teams and players are invented. Font: Press Start 2P, SIL Open Font License (see `fonts/OFL.txt`).
