# Kingdoms Under Siege

A browser tower-defense game in TypeScript and Three.js. See `DESIGN_SPEC.md` for the design.

**Play it:** https://duaneshaffer.github.io/kingdoms-under-siege/ (desktop, tablet or phone)

## Run

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev      # play at the printed URL
npm test         # simulation and balance tests
npm run build    # type-check and production build into dist/
```

Pushing to `main` runs the tests, builds, and deploys `dist/` to GitHub Pages (`.github/workflows/pages.yml`).

## Controls

| Action | Input |
| --- | --- |
| Pick a tower to build | Click it in the bottom bar, or press its number |
| Place it | Left-click open ground (hold Shift to keep placing) |
| Cancel or deselect | Right-click or Esc |
| Pause menu (resume, save and quit, abandon the run, sound, ambience, brighter nights) | Esc with nothing selected |
| Inspect, upgrade, sell | Left-click a tower |
| Upgrade the selected tower | Z (first branch) / X (second branch) |
| Start the next wave, or call it early | Space |
| King's Mark (every tower in reach shoots that enemy first) | R, then click an enemy; R with the pointer on an enemy marks it at once |
| Volley (aim, then click) | Q |
| Winter's Breath | E |
| Spend Crowns: levy gold / ready every ability | G / T |
| Place your Veteran | V, then left-click open ground |
| Pause / change speed | P / F (cycles 1×, 2×, 3×, ½×), or the buttons in the wave panel |
| Mute | M |
| Look around | Right-drag, middle-drag, or WASD / arrow keys; scroll to zoom |

On a phone or tablet:

| Action | Touch |
| --- | --- |
| Build | Tap a tower card, tap the field to preview the spot, tap it again to build |
| King's Mark | Tap the crown shield, then tap an enemy |
| Volley | Tap the ability, tap the field to aim, tap inside the circle to fire |
| Spend Crowns | Tap the crown beside the abilities |
| Cancel | The Cancel button, or press and hold on the field |
| Inspect, upgrade, sell | Tap a tower |
| Look around | Drag with one finger; pinch to zoom |

You can build and upgrade during a wave. Any click, tap or key skips the opening sweep along the road. Screen shake can be turned off, and Auto-start (the next wave marches 4 seconds after the field clears) turned on, under Settings on the title screen or in the pause menu. Graphics detail adjusts itself to your device; you can set it to High or Low under Settings on the title screen or in the pause menu. The game pauses itself if you switch away from the tab.

## How it plays

- **Runs.** A run is five battles in a row. You start with the Watchtower and the Bombard, no abilities, and 20 lives. Lives lost in one battle stay lost for the rest of the run; gold resets every battle. Losing a battle ends the run.
- **The opening pick.** Before the first battle you choose one of three boons to carry through the whole run, so no two runs open alike. Only boons that work with your starting Watchtower and Bombard are offered, and the run's seed decides which three.
- **Rewards.** After each win, take one of three rewards for free: a new tower (your first one each battle is free), a new ability, or a boon. The free pick offers a tower you don't own yet before any ability. Boons boost one tower, a whole category of towers (arrow, siege, frost, support) or the kingdom (gold, lives, ability recharge).
- **Crowns and the market.** Each win also pays Crowns: 3 for the victory, +2 if no lives were lost (+1 for losing 1–3), and +1 for every 3 waves called early (up to +3). Spend them at the market on the same screen, which stocks four more rewards: a tower costs 8, an ability 5, most boons 4 or 5, and Mended Walls 3. Buy as many as you can afford. Restocking the market costs 1 Crown, then 2, then 3 on the same screen. Unspent Crowns carry over to the next battle.
- **Arms, Vows and Veterans.** Some boons change a rule rather than a number: Bell-Ringers sound the alarm when an enemy reaches the castle and every tower shoots faster for a while, Royal Engineers refund sales between waves in full, Second Quiver gives Volley two charges. Every boon adds a charge to your coat of arms, shown beside the field and on the end screens with its written blazon; hold enough boons of one category and you earn that category's Honour, a medal under the shield with a rule of its own. After each win you can swear a Vow, a harder goal that pays Crowns if you keep it and costs Crowns if you break it, and enlist your hardest-hitting tower as a Veteran, placed free in the next battle with its kills carried over. In battle, Crowns buy a Levy of gold or a Muster that readies every ability. The title screen keeps a Roll of Arms of your recent runs.
- **The day and the wind.** Each battle runs from morning to night; at night towers far from a light lose reach, and the wind carries arrows.
- **The keep.** The keep shows the siege: shields fall from the walls, the bell tolls lower, wounds open, and once a run the garrison sallies.
- **Battlefields.** The run opens at Ashford Meadow (one road), then visits Twin Fords (two gates whose roads merge) and Riverbend (a road that crosses a river three times; nothing can be built on water), then two harder repeats. Every battle brings more enemies with more health. The next battlefield is shown when you choose a reward.
- **Seeds.** Every run has a three-word seed, such as Amber-Heron-Ford, that fixes its battles and rewards. The end screens show it with a Copy summary link. The title offers a **daily muster**, the same seed for everyone that day (UTC). A link ending in `?seed=Amber-Heron-Ford` (or a number, or `?seed=daily`) opens the title ready to start that run.
- **Saving.** The run is saved in the browser between battles. "Save and quit" or closing the tab keeps it; continuing restarts the current battle from its first wave with the lives you had going in.
- **Watchtower**: cheap single-target arrows. Branches into **Longbow** (range, heavy hits that get through armor) or **Rapid Fire**.
- **Bombard**: slow shells that land where the enemy is going to be and hit everything in the blast. **Siege Shell** or **Scattershot**. Can't hit flyers.
- **Frost Tower**: slows whatever it hits. **Deep Freeze** (stronger slows that eventually hit a whole area) or **Ice Shards** (damage).
- **War Banner**: doesn't attack. Towers in its radius hit harder and faster. **War Drums** widens and strengthens the aura; **Tithe Hall** pays gold after every wave.
- Each tower has two ranks per branch. Picking a branch closes the other one.
- **Enemies**: goblins, wolves (fast packs), orcs, shamans (heal the enemies around them), harpies (fly straight at the castle, ignoring the road) and armored knights. Armor takes a flat amount off every hit, down to a floor of 20% of the hit.
- **Calling a wave early** sends it while the last one is still on the road, for bonus gold that grows with how many enemies are still out. The gates that the next wave uses are marked with red chevrons.
- **The King's Mark** is free from the first battle: mark one enemy and every tower that can reach it shoots it first, whatever its targeting. It recharges in 8 seconds and stays on the enemy until it dies or reaches the castle. Use it on shamans and knights.
- **Abilities**: Volley rains arrows on a circle you pick; Winter's Breath slows everything on the field. Both recharge over time.
- A small gold diamond over a tower means you can afford its next rank.
- Each tower can target First, Last, Strong or Close. Selling refunds 70% of everything spent on the tower.
- The end screen shows damage and kills per tower, lives lost per wave, and where the gold went.

## Layout

```
src/
  data/      towers, enemies, abilities, boons, levels, shared types
  sim/       the game rules: no Three.js, runs headless, covered by tests
  render/    Three.js scene and lighting, camera, world, models, entity views, effects
  ui/        DOM HUD and the dev debug panel
  audio.ts   synthesized sound effects and ambience (WebAudio, no asset files)
  run.ts     run rules: battle order, threat, rewards (pure, tested)
  runStore.ts saved run and records (localStorage)
  main.ts    wires sim, rendering, HUD, audio and input together
```

The simulation owns all game state and steps at a fixed 60 Hz, independent of frame rate. It reports what happened as events (hits, kills, leaks and so on), and the renderer, HUD and audio react to those. Meshes only reflect the simulation; they never hold game state.

`src/sim/balance.test.ts` plays every level with scripted strategies, then plays 16 whole runs per reward strategy (prefer new towers, prefer boons). The bots take the opening boon they like best and buy what they can afford at the market, but never call waves early or use abilities. The test fails if either strategy wins fewer than 4 or more than 12 of its 16 runs; `strategies.balance.test.ts` and `honours.balance.test.ts` hold six more strategies to the same band. Today the boon bot wins 8 of its 16 runs and the tower bot 7. Threat per battle is `THREAT_BY_BATTLE` in `src/run.ts`; it starts above zero because the opening boon makes the first battle easier, and climbs steeply because the market makes later battles easier. Run it with `DEBUG_BALANCE=1` to see a per-wave log when you tune numbers.

In dev builds, press the backtick key (`` ` ``) for a debug panel (gold, jump to a wave, invulnerable castle, kill everything, refresh abilities, 6× speed, win the battle, unlock every tower and ability). `window.kus` exposes the live game, stage and camera for poking at from the console.
