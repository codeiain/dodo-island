# Dodo island

A 3D island of five biomes, each with its own colony of dodos that learn and evolve. Each dodo has genes and its own neural network. It gets hungry and tired, explores, learns about its world in its life, and (if it stays fed long enough) mates and lays eggs. Chicks inherit a mutated mix of their parents' genes and brains, so over generations the colony evolves. Static site, no build step; three.js r128 loads from cdnjs.

## The island: biomes and colonies

The island (radius 60) has five biomes (`js/world.js`), each about the size of the original island, with its own climate on top of the island-wide weather:

| Biome | Climate | Resources |
| --- | --- | --- |
| Grassland (centre) | mild | balanced |
| Forest | shady: trees soften sun and wind, but you see less far | many trees (lots of sticks), good berries |
| Desert | always hot: moving and sun are tiring, thirst ×1.8 | many rocks and stones, cactus fruit, one oasis |
| Tundra | always chilly, berries regrow slowly | pines, icy ponds |
| Wetland | always damp (dodos get wet unless under cover), thirst ×0.6 | many ponds, reeds give extra fibre, many bushes |

- **One colony per biome**, each starting with 5 founders in its own colour family near the heart of its biome. Chicks join the colony of the parent who courted. Dodos can mate across colonies, so genes flow between them.
- **Colony loyalty:** dodos care about their own colony (not others), know whether another dodo is from their colony (a network input), and each colony has its own hall of fame and newcomers.
- **Thirst:** a water need that drains steadily (faster in heat, in the desert and when running). Dodos drink at ponds they've found (a learned option), catch rain when out in it, and get some water from coconuts and berries. Thirst hurts below 30; 40 seconds with no water kills.
- **What happened in 2-hour test runs:** it runs fast (about 0.6 s of computing per simulated minute with 25 dodos and 176 landmarks), but survival is poor. Every colony hovered at 2–3 dodos and needed hundreds of newcomers, mostly to cold and starvation.

## Running it

The code is split into ES modules, which browsers won't load from `file://`, so serve the folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page markup; loads three.js, then `js/main.js` |
| `css/style.css` | Styles |
| `js/main.js` | Entry point: simulation step and frame loop |
| `js/state.js` | Shared state: clock, settings, the colony, colony news, constants |
| `js/colony.js` | Colonies (one per biome), creating dodos, eggs and hatching, deaths, hall of fame, newcomers |
| `js/genes.js` | Genome, crossover and mutation |
| `js/scene.js` | Renderer, camera, lights, mesh helper |
| `js/world.js` | Island, biomes and their climates, landmarks, spatial index, berry regrowth, walkability |
| `js/fruit.js` | Fruit the player drops |
| `js/crafts.js` | Items as properties, combining rules, tool powers, fire, tiered huts |
| `js/daynight.js` | Day length, daylight, day count and time-of-day labels |
| `js/weather.js` | Weather kinds, their effects on dodos, rain/snow/lightning visuals |
| `js/dodo-model.js` | 3D model per dodo (coloured by genes) and animation pose |
| `js/memory.js` | What each dodo knows and perception |
| `js/brain.js` | Decision-making: lists options, values them with the dodo's network, picks one |
| `js/nn.js` | A tiny neural network (one hidden layer, any size) with size-aware crossover and mutation, no libraries |
| `js/learner.js` | Reinforcement learning: rewards, experience replay, learning by watching |
| `js/behaviour.js` | Carries out actions, needs, warmth and wetness, skills and teaching, fights, death |
| `js/ui.js` | The Colony panel (roster, evolution chart, news) and the selected dodo's mind panel and map |
| `js/controls.js` | Camera orbit, taps and buttons |
| `js/util.js` | Small helpers |

## Evolution (genetic algorithm)

- **Genome** (`js/genes.js`): six traits, each with a trade-off, plus colour and a brain.
  - Speed: moves faster, but moving costs more energy
  - Sight: sees further, but burns more food
  - Metabolism: recovers faster asleep, but gets hungry faster
  - Size: survives starving longer, but needs more food
  - Beak skill: better at fine beak work, but costs extra food
  - Brain size: learns more from each experience, but burns more food
- **Mating:** adults (90 s+) who are reasonably fed and rested and not recently parents can court a willing partner (mating calls carry across the whole island). They lay an egg that hatches after 20 s. Mating costs 10 food and has a 2-minute cooldown. There's no limit on colony size: food is the only limit.
- **Crossover and mutation:** each child trait is a random blend of the parents' values, with a 40% chance of a mutation. The child's brain takes each hidden neuron whole from one parent's current network (so what the parents learned in life is passed on), then 10% of weights are nudged slightly.
- **Selection is natural:** there's no fitness score. Food is scarce (see Competition), so dodos starve when the colony outgrows its food, and those that survive long enough to mate pass on their genes. Dodos also die of old age (9–13 minutes). Colonies start with 6 founders.
- **Memories aren't inherited:** every chick starts out knowing nothing about the island.
- **Learning from parents:** a chick inherits its parents' brains and also a sample of their remembered experiences (600 between them), which its network keeps training on. That lets each generation start from what the last one lived through.
- **Newcomers:** if fewer than two dodos (and eggs) are left, a newcomer washes ashore with random traits and a copy of the brain and experiences of the most successful dodo so far (a hall of fame: chicks count most, then days lived).
- 

## Weather

Each biome has its own weather, always automatic: it changes to a random kind after a random spell (usually a minute or two, sometimes half a minute, at most six), with odds that suit the biome. Dodos feel the weather where they stand, and the sky and the label next to the clock show the weather where you're looking.

| Biome | Most likely weather |
| --- | --- |
| Grassland | mixed, mostly sunny |
| Forest | frequent rain |
| Desert | sun and heatwaves; rare rain |
| Tundra | cold snaps and blizzards (storms); never a heatwave |
| Wetland | rain and storms |

Each kind favours different genes and behaviour:

| Weather | Effect | Under a palm |
| --- | --- | --- |
| Sunny | normal | – |
| Rain | berries regrow 1.6× faster; sight ×0.75; moving costs a bit more; naps in the open restore less | naps normal |
| Storm | sight halved; moving and standing about tiring; open naps barely work; berries get knocked off | most penalties lifted |
| Heatwave | moving and standing in the sun drain energy; berries regrow slower | cooler, naps better |
| Cold snap | drains warmth fast (big dodos cope better), and being cold burns food; berries regrow at 60% speed | a little warmer |

Dodos get the weather and whether they're under a palm as network inputs, and have a **shelter** option (go to the nearest known palm and wait). Nobody tells them when to use it: they learn from what the weather does to their food and energy.

## Competition

Food and materials are scarce on purpose, so dodos compete like real animals.

- **Food:** about 60% of bushes fruit, each holding up to 3 berries (22 food each) and regrowing one every 22–40 s, plus coconuts from palms. Only 8 stones exist, and sticks and leaves trickle in slowly (8 and 6 on the ground at most), so only some dodos can have a tool or build a hut.
- **One dodo per bush:** a dodo can't join another that is already eating at a bush.
- **Fights:** a dodo can challenge a grown rival it can see that is eating at a bush or carrying a stick, leaf or stone.
  - Strength is mostly size, then energy (less if still hurt), plus luck. That gives size a real advantage.
  - The winner takes the bush or the item and loses a little energy. The loser loses more energy, is slowed for 30 s, is driven off, and remembers who beat it.
  - Fighting is just another network option. Its inputs are the rival's relative size, the rival's energy, whether that rival has beaten it before, and whether the fight is over food. Dodos learn when a fight is worth it.
- **What happened in 3-hour test runs:** 12–34 fights per run, plenty of starvation, 32–42 generations. Colonies hovered at 2–5 dodos and needed 5–19 newcomers. It's a hard island; the berry numbers in `world.js` are the main dial.

## Tools, fire and shelters (open-ended)

There are no recipes. Every item is five numbers: **hard, sharp, long, heavy, bind** (`js/crafts.js`).

- **Raw materials:** sticks and leaves drop under palms and bushes, stones lie near rocks, coconuts fall from palms, cracking a coconut leaves a hard shell, and fibre comes from bushes. Dodos carry one item at a time in their beaks.
- **Combining** (hold one item, use it on another nearby) follows general rules:
  - **strike:** two hard things; the one being hit gets sharper (knapping), and can shatter
  - **bind:** something that binds (fibre) joins another part into a composite that keeps the best of both and can bind again
  - **twist:** two light, binding things make stronger cord
  - anything else does nothing
- **What a tool is good for comes from its numbers:** crack (hard, heavy), chop (sharp, heavy, long), cut (sharp), fight (sharp or heavy, with reach). Names like "fine axe" are labels from the numbers. Tools wear out and break.
- **Getting more materials:** harvest branches from palms (much better with a chopping tool) and strip fibre from bushes (needs something sharp).
- **Shelters have unlimited tiers.** A tier-1 hut is 2 sticks and 1 leaf. When a dodo starts one, its whole colony learns where it is, so they build in one place. Each tier above needs more sticks, leaves and fibre, then a dodo working it with a tool whose chopping power meets a rising bar (0.20, 0.36, 0.49, 0.59, …). Dodos nearby help (each adds to the odds). Better huts protect more, restore more sleep and last longer.
- **Fire supplies heat:** striking two very hard things (stone on stone) in dry weather can throw sparks that light tinder (a leaf, fibre or stick) close by. Lightning and heatwaves start fires too. Fires strongly warm and dry everyone within 4.5 m (enough to beat a cold snap), burn through their fuel (faster in rain) and can be fed sticks, leaves or fibre.

## Day and night

- A day is 2 simulated minutes, starting at sunrise (`js/daynight.js`). The clock under the title shows the day and time of day. Ages, lifespans (about 4.5–6.5 days) and colony news are in days.
- The sun arcs across the sky, and at night the sky turns navy and the light dims. Fires glow.
- **Night matters:** dodos see about half as far (unless by a fire), nights are chilly even in fine weather, and sleep restores more at night. Daylight and whether the sun is rising or setting are network inputs, so dodos can learn a daily rhythm.

## Warmth, wetness and cooperation

- **Warmth** drains in cold, wind and rain (faster when wet, slower for big bodies), and a little on any night. It recovers whenever the weather itself isn't cold or wet (nights included), and a dry hut warms in any weather. Below a quarter warmth for a minute, a dodo freezes to death. Being cold also burns food and saps energy (this is the only food cost of cold, so it isn't counted twice).
- **Wetness** comes from rain and storms unless under cover, and dries in shelter, sun or by a fire.
- **Water is cold:** next to a pond, the air off the water chills a dodo, except in the heat (a heatwave or a hot biome), where the pond takes most of the edge off the heat instead.
- **Ways to keep warm, all learned:** shelter, **huddling** close to other dodos (each one nearby slows heat loss), and sitting by a **fire**.
- **Family:** dodos know their parents, children and siblings (a network input for fights, mating, huddling and teaching).
- **Self, then family, then colony:** each dodo feels how others are doing, weighted by closeness: family at half its own weight, the rest of the colony at a tenth. A family member eating or getting warm feels good, their hunger or cold feels bad, and an untimely death brings grief (strong for family, slight for others). Family can share a bush; strangers can't.

## Culture: skills and teaching

- **Skills:** when a dodo pulls something off (cracks a coconut with a tool, chops, cuts fibre, makes a better tool, makes or feeds a fire, builds or improves a hut, or gets warmer or drier by huddling or sheltering in bad weather or at night), it becomes a skill it remembers, with the real experiences behind it: what it chose, the reward that actually followed, and what it could do next.
- **Watching:** dodos who see it happen get a copy of that real experience.
- **Teaching:** a dodo with a skill can teach a nearby dodo that lacks it. The student takes in the teacher's real experiences of that skill (so it learns what the skill is actually worth, not an inflated value), gets some practice, and gains the skill, so it can teach others in turn. Skills can spread through the colony and down generations. There's a small innate reward for teaching, doubled for family.

## Brains

- **Brain size is a gene** (founders 10–18 hidden neurons, range 6–64). A bigger brain learns more from each round of practice but burns more food. Children's brains are built neuron by neuron from their parents'; extra neurons start small so they don't scramble what was inherited.
- **What happened in 2.5-hour test runs:** dodos invented clubs, bound sticks, blades and axes (best around 0.90) with no recipes; fed natural fires; built a few huts; taught each other up to 9 lessons per run. Brain size drifted down in a sunny colony (smaller brains were cheaper and good enough there). Sunny colonies sustain themselves (7 dodos, 32 generations); under Auto weather colonies still rely on newcomers. Nobody has struck their own fire yet.

## Each dodo's AI

- **The network is the whole brain.** There are no hand-written instincts. Each option (eat fruit, forage at a bush, explore, sleep, shelter, court, pick up, crack, build, …) is valued by the dodo's own neural network (65 inputs → a hidden layer whose size is a gene → 1), and it picks the highest, or a random one now and then (35% when newly hatched, settling to 8%; a random try picks a kind of action first) so it keeps learning. It trains in life by Q-learning with experience replay.
- **Innate signals** (what it feels, not what to do): a small reward for every second alive (otherwise a life of hunger and tiredness penalties makes dying look almost as good as living), wellbeing from food and energy (hunger weighs double), a taste reward per bite, hunger pain growing below 30 food, tiredness pain below 20 energy, pain from losing a fight, +5 for mating (a strong urge, bigger than what an egg costs), a longing to breed that builds over a day once grown and is eased by mating, −1.5 for collapsing from exhaustion, −12 for starving or freezing to death, cold pain, wet misery, a tinkering urge (making something better than what it started with), the warmth of making fire, and a teaching urge. The network also trains between decisions, every 2 s.
- **Physical limits:** too hungry to sleep below 10 food; mating needs a willing partner in sight or within earshot of a mating call (30 m).
- Inputs per option: its type, food, energy, distance, expected berries, whether the bush has been checked, run or walk, nap-by-palm, trust in thuds, how much has been explored, the weather, whether it's sheltered, what's in its beak, which item an option is about, its beak-skill gene, its practice, how far along a hut is, a hut's tier and whether its tool is up to the next one, the full properties of what it holds and of the item an option is about, what its held item is good for, its warmth and wetness, whether the other dodo is family, how lively a fire is, daylight and time of day, and for fights the rival's size, energy and record. New inputs go in `features()` in `brain.js`, with `N_FEATURES` in `learner.js` raised to match.
- **Memory and perception:** each dodo only knows what it has seen (within its sight, less in rain and storms). It learns which bushes grow berries and how fast, where naps are restful, and that a thud from the sky means fruit.
- **How well it works:** without instincts, founders start with random brains and many starve before they learn. In 2-hour test runs a sunny colony recovered from 2 to 9 dodos by generation 21, and under rotating weather newcomers stopped being needed after about 80 minutes. Under auto weather the colony was still relying on newcomers after 3 hours.

## Controls

- **W/A/S/D** or the arrow keys move around the island (Shift for faster), **Q/E** turn. Moving stops following a dodo.
- Tap a dodo (or pick one in the Colony panel) to follow it and see its mind; tap the ground to drop fruit; drag to orbit, scroll or pinch to zoom.
- **Call dodo** calls the one you're following, **Speed ×1/×3/×8/×20** to watch evolution faster, **Add dodo** adds a dodo where you're looking (random traits, a brain and some experiences copied from a random colony member, no memories or skills), **New colony** to start again with six random founders.
