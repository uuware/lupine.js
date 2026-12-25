# lupine.native.components/game/world

An engine for games in which one walks through a large land seen from above: hunt or fight, take things apart, gather, craft better gear, beat bosses that open the next region. It knows nothing of any game: a `Theme` (only data) makes one of it. `scrapyard.example.ts` is a whole second theme in 100 lines (broken robots in a scrapyard); the tests play it to its end.

## Rules (`lupine.native.components/game/world`)

```ts
import { createWorld, freshState, createBot, SKILLS } from 'lupine.native.components/game/world';

const world = createWorld(theme, freshState(theme, seed)); // or a state that was stored (JSON)
const happened = world.step([{ x: 1, y: 0, hit: false }]); // thirty times a second, one command per player
```

- They import nothing that draws, use no clock and no `Math.random`, and run in Node. The same seed and the same commands give the same state on every device (`fingerprint(state)`); so two players only need to exchange commands. `world.test.ts` shows it over a network with delay and loss.
- The land is made from the seed, chunk by chunk, when somebody comes near. Stored are only the changes: what was taken, built, broken, opened.
- `state` is plain JSON and is everything there is to save.

| File | What |
| --- | --- |
| `types.ts` | the theme and the state |
| `land.ts` | regions, heights, water, roads, places, what grows |
| `sim.ts` | a step: moving, blows, parts that break, drops, states, bosses, camps, raids, riding |
| `bodies.ts` | bodies made of circles with parts, shapes of blows |
| `minds.ts` | what an animal wants (hunger, fear, sleep, anger, its herd), chosen by weight and not by a list of orders |
| `paths.ts` | finding a way, a few steps at a time |
| `items.ts` | bags, recipes, gear, what one lacks |
| `walker.ts` | walks the player to a place by himself, for a tap on what is next; it only gives directions like a thumb |
| `bots.ts` | players for tests: new, normal, good; they do the goals by the same commands as a thumb |

A theme has the plan of the land (grounds, props, zones), items, recipes, classes of weapons with their moves, states (poison …), beasts (parts, blows, mind), herds, bosses, buildings, goals. Lengths: 32 units are a tile, 30 steps a second.

What a button does: `hit` that is held strikes on and on; when it is let go nothing more comes, and for a second (`EASE`) the player does nothing by himself; he picks things by himself only after he has walked again. Beside an animal he strikes by himself (`self`). A `heavy` blow with its full charge goes through half of the armour. What the goal asks for (`needed`) fits into a bag that is full.

What holds everywhere: animals start and rest only on land that is joined to the rest (`openLand`), and the middle of a body never enters a wall, however large it is. The leader of a herd keeps his wounds for a day, so nobody has to begin again after a fall. A part that the goal asks for comes loose a little with every blow at the body, and at once with blows at the part.

## View (`lupine.native.components/game/world/view3`)

`createScene3({ … })` draws such a world with three.js (a peer dependency) from a fixed direction, with zoom. A `Look` (data and a few functions) says what grounds, plants, light, weapons and bodies look like.

- Animals that move by loops are drawn as one batch per kind: the loops are baked into a texture of bone matrices, JavaScript only writes where each one is and how far its loop has come. Live bones are only for the player and what is in the middle of a fight.
- The ground is one mesh that reads heights and kinds from textures; plants are batches.
- Grass (`cover.ts`) stands in cells of 3.2 m. What stands where, and whether it is there, comes from the cell alone and never from the place of the player: `scene.cover.clumps()` gives the same list from everywhere. Only what is near him moves. How much of it grows is one number for the whole picture, by the grade (`DETAILS`).
- `scene.lacks()` counts what is in the picture and has not been made: it must stay at zero while one walks. What stands between the eye and the player gets see-through (`things.reveal`).
- `targets` says what the player is looking for: it is lit up over everything else. `soft` holds down large bright places for a dark theme; it can be anything between 0 and 1.
- Everything that takes time (new land, hides, loops) is done in slices of a few milliseconds ahead of the player. All shaders are made while loading: `scene.madeLate` must stay empty.
- `scene.jump(told)` opens a land: ground, plants, bodies, shaders, hides and the first pictures, in pieces of about 16 ms, and tells how much of it is done (it only grows). Run the view (`running` of `ThreeView`) and the rules only when it has answered `true`. `scene.opened` has the times of the parts. What was made stays: a land that is opened again takes a tenth of the time.
- At the lowest grade, where pictures come irregularly all the same, the view draws 30 of them in a second in an even beat (`scene.rest`, `scene.even`).
- Three levels (shadows, grass, effects) and the size of the picture make ten small steps (`GRADES`), chosen by the measured time of the pictures: down when they are late, up again only after a longer good time. The interface keeps its own size.
- Night is a colour and not darkness (`TONES` in `shaders.ts`); the player carries a lantern (`lantern`), and gets a ring and some light of his own. `scene.probe()` measures how bright a picture is and how well the player and the animals stand out: put limits for it into the tests of a game.
- Colours are worked out with half numbers (`halve`): a uniform that both shaders have must say `highp`, and so must places and what is derived from them.
- Android shrinks pictures above 4096 px while decoding: keep sheets below that on both sides.
- `createChart` draws the map of what was seen; `scene.memory()` tells what is on the graphics card.

`theme.calm`, `alone`, `quiet` and similar switches are explained where they are declared.
