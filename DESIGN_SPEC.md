# Kingdoms Under Siege — Game Design & Technical Specification v1.0

## Product direction
- Genre: single-player strategic fantasy tower defense.
- Presentation: stylized 3D, elevated isometric-style camera.
- Level structure: discrete handcrafted maps and wave sets.
- Enemy routing: fixed waypoint routes; towers never alter routes.
- Building: player may build at any time, including during active waves, anywhere on valid buildable ground.
- Economy: gold from kills and wave-clear rewards, reset every battle. Between battles, each win pays Crowns (more for keeping lives and calling waves early) that buy extra rewards at a market alongside one free reward.
- Failure: finite castle lives; enemy leaks consume lives.
- Upgrades: mutually exclusive specialization branches per tower, with room for additional tiers.

## Core loop
1. Inspect the route and next wave composition.
2. Construct or upgrade defenses.
3. Start a wave.
4. Towers automatically acquire and attack enemies.
5. Earn gold from kills and wave completion.
6. Adjust defenses while the next wave approaches or during combat.
7. Complete the level before castle lives reach zero.

## Initial playable content
### Towers
- Watchtower: economical single-target physical damage.
  - Longbow: longer range and heavier shots.
  - Rapid Fire: shorter firing interval and lighter shots.
- Bombard: slow, heavy projectile tower. Planned next: area-of-effect impact.
  - Siege Shell: larger single-hit damage.
  - Scattershot: faster, lighter attacks.
- Frost Tower: applies a temporary movement slow.
  - Deep Freeze: stronger control and range.
  - Ice Shards: stronger direct damage.

### Enemies
- Goblin: fast, low health, low reward, one life lost on leak.
- Orc: medium speed and health, moderate reward, two lives lost on leak.
- Armored Knight: slow, high health and reward, four lives lost on leak.

### First level
- One entrance, one castle, one fixed winding route.
- Ten authored waves, increasing in composition and difficulty.
- Gold starting balance: 350.
- Castle lives: 20.
- Wave-clear bonus: 45 gold.

## Simulation rules
- Simulation time is delta-time based and independent of rendering.
- Pause stops simulation while the scene continues rendering.
- Speed controls alter simulation time (1x, 2x, 3x).
- Enemy movement uses waypoint progress.
- Towers select the furthest-along valid enemy in range (initial default: First).
- Projectiles travel independently and resolve damage on impact.
- Tower data, enemy data, and level/wave composition are externalized in `src/data/` (`towers.ts`, `enemies.ts`, `level1.ts`).

## Placement rules
- Build on the terrain within map bounds.
- Reject positions within the route-clearance radius.
- Reject positions too close to an existing tower.
- Deduct gold only after all placement validation succeeds.
- The route is immutable and cannot be blocked by construction.

## Technical boundaries
- TypeScript owns authoritative game state and rules.
- Three.js owns rendering, scene objects, and pointer raycasting.
- Rendering meshes are visual representations of game entities, not the source of truth for health/economy/wave state.
- No backend, accounts, multiplayer, physics engine, or asset pipeline in the first prototype.

## Planned milestones
1. Battlefield, route, camera, build validation, and moving enemy.
2. Tower targeting, projectiles, damage, kills, and rewards.
3. Wave lifecycle, lives, economy, pause, and speed controls.
4. Branching upgrade depth, additional towers/enemies, splash damage, and balance.
5. Multiple levels, save/load, sound, effects, animation, and visual polish.
