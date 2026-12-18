# Dodo island

A 3D island of five biomes, each with its own colony of dodos that learn and evolve. Each dodo has genes and its own neural network. It gets hungry and tired, explores, learns about its world in its life, and (if it stays fed long enough) mates and lays eggs. Chicks inherit a mutated mix of their parents' genes and brains, so over generations the colony evolves. Static site, no build step; three.js r128 loads from cdnjs.

## The island: biomes and colonies

The island (radius 100, up from 60) has five biomes (`js/world.js`), each with its own climate on top of the island-wide weather. Trees, bushes, rocks, ponds and loose materials were scaled up with the area (×2.75), so each biome is as rich as before, just bigger:

| Biome | Climate | Resources |
| --- | --- | --- |
| Grassland (centre) | mild | balanced |
| Forest | shady: trees soften sun and wind, but you see less far | many trees (lots of sticks), good berries |
| Desert | always hot: moving and sun are tiring, thirst ×1.8 | many rocks and stones, cactus fruit, one oasis |
| Tundra | always chilly, berries regrow slowly | pines, icy ponds |
| Wetland | always damp (dodos get wet unless under cover), thirst ×0.6 | many ponds, reeds give extra fibre, many bushes |

- **One colony per biome**, each starting with 5 founders in its own colour family near the heart of its biome. Chicks join the colony of the parent who courted.
- **Colonies live apart:** the biome hearts are 70 m from the centre, so colonies start roughly 70–110 m apart (they were 40–57 m). Dodos keep to a **home range**, their colony's biome plus 15 m around its heart. Exploring stays inside it, a stroll goes at most about 20 m and heads home if they've strayed, and the network senses whether an option would take them out of it. They're also **territorial**: they forage, drink, gather, build and plant only inside their range, unless desperate (food or water below 25). Without this, exploring drew every colony to the grassland in the middle (it borders every biome), and a struggling colony drifted bush by bush into a richer neighbour's land (in one test the whole desert colony ended up in the grassland). In two 1-hour tests with it, 38 of 40 and 23 of 23 dodos were in their own range. The cost is smaller colonies that need more newcomers, since they can't raid a neighbour's food. Mating calls carry 60 m (they used to carry across the whole island). Dodos still meet and interbreed now and then, when exploring takes them towards a neighbour, so some genes flow, but each colony mostly evolves on its own, which lets them grow apart. The headless runner reports cross-colony eggs as `mixed`: in two 1-hour test runs on the bigger island, 2% and 6% of eggs had parents from two colonies.
- **What happened in those runs (1 hour):** colonies grew to 130–140 dodos in total over 22–23 generations. 117–123 dodos knew how to farm, and 25–36 planted bushes had fruited. A new body type spread: in one run, 18 dodos were "humped dodos" (fat hump up to 0.51), and webbed dodos had appeared. Climate traits had not clearly diverged by biome yet; that probably needs longer runs. Big colonies slow the simulation down.
- **Colony loyalty:** dodos care about their own colony (not others), know whether another dodo is from their colony (a network input), and each colony has its own hall of fame and newcomers.
- **Thirst:** a water need that drains steadily (faster in heat, in the desert and when running). Dodos drink at ponds they've found (a learned option), catch rain when out in it, and get some water from coconuts and berries. Thirst hurts below 30; 40 seconds with no water kills.
- **Difficulty:** the main dials are together in `BALANCE` in `js/state.js`: berry regrowth, how fast the cold bites, and how long a dodo lasts freezing or starving. You can try other values from the browser console (`__dodo.BALANCE.regrow = 1.5`) or with the headless runner (below). The old settings (1, 1, 60 s, 30 s) kept every colony at 2–3 dodos, constantly topped up by newcomers, so nothing could adapt. The current ones (2, 0.8, 90 s, 45 s) keep most colonies going on their own. In one 26-minute test only 9 newcomers were needed (about 40 before), with colonies at 23, 7, 13, 2 and 7. The tundra is still the hardest place to live.

## Farming

Dodos can learn to grow food.

- **Seeds:** when a dodo eats a berry, a seed sometimes drops by the bush (12% of berries). Seeds from poisonous bushes grow poisonous bushes.
- **Planting** is a network option once a dodo has a seed in its beak. It plants it in open ground: around its colony's best hut if it knows one (so farms grow up around home), otherwise near where it is. Planting feels good (a small gardening urge, like the nesting urge), because the real payoff comes much later.
- **Growing:** a planted bush grows for about 4 minutes (3 near water), then fruits and regrows a little faster than wild bushes. The planter remembers where it planted.
- **Learning it:** when a planted bush first fruits, its planter is rewarded and gains the skill "grow berry bushes from seeds". Like any skill, other dodos can pick it up by watching or being taught. In a test, 7 dodos had the skill after 10 minutes.
- At most 120 planted bushes stand on the island at once. New colony clears them.

## Species

Dodos split into species on their own (`js/species.js`). Nothing assigns them:

- **Distant relatives breed badly.** The more two dodos' genomes differ (traits and what their body parts do), the less likely their egg is to hatch: close relatives almost always, distant ones rarely. Dodos also prefer mates that look like them.
- **Colonies live apart in different climates,** so they drift and adapt in different directions. Together with the above, one species can split into two that can no longer breed together.
- **Species are detected:** every half day the living dodos are grouped by genetic distance. A species keeps its name as it changes. When its members fall into two separate groups, the bigger keeps the name and the other becomes a new species branching off it, and the news says so. A species with no living members is extinct.
- **Names:** everyone starts as *Raphus cucullatus*, the real dodo's name. New species are named for what's most striking about them or where they live: *Raphus gigas* (giant), *gibbosus* (humped), *erectus* (upright), *palmatus* (webbed), *glacialis* (tundra), *arenarius* (desert), and so on.
- **The Colony panel shows the family tree** of every species that has lived, with how many are alive and where; the mind panel shows a dodo's species. Stats count new species and eggs that didn't hatch because the parents were too distantly related.
- **Calibration:** after 20 game days, dodos in a colony differ by about 0.08 on average and colonies by about 0.10–0.12. A split needs a gap of 0.28 between groups, so it takes many generations of drifting apart. In a test with an island evolved much further (the earlier time-skip giants), the detection split it into four species straight away.

## Evolving new body parts

Besides traits and body features, each genome has a list of **body parts** (up to 8). Founders have none.

- **A part** has a kind (limb, covering, organ, sense), a place (head, beak, feet, back, body) and four properties: size, length, hardness and flexibility. Mutation sprouts tiny new parts, copies existing ones (sometimes to a new place), changes them a little in every chick, and loses parts that shrink away. Parts cost food to grow and carry.
- **What a part does comes only from its properties and where it is,** like tools. Nobody designed horns or flippers:

  | Part | Works as | What it does |
  | --- | --- | --- |
  | hard, long limb on the head | horn | wins fights |
  | hard limb on the feet or beak | claws | digs up roots |
  | flexible limb on the feet or body | gripping limb (feet, or little arms) | climbs trees for food |
  | flat, flexible, soft limb on the feet or body | flippers or fins | catches fish, moves easily in wet places |
  | hard covering | armour | wins fights, keeps a little cold out |
  | soft covering | fur | keeps cold out (and heat in) |
  | sense on the head | big eyes | sees in the dark |
  | sense on the beak | a keen nose | smells berry bushes beyond sight |
  | organ in the body | food store | lasts longer starving |

- **New ways of living:** three new actions, **dig** for roots, **climb** trees and **fish** in ponds. Anyone can try them, but without the right part they almost never work, so a lineage that evolves claws, grip or flippers opens up a new food source its dodos can learn, teach and come to depend on. The brain also senses what its body parts make it good at.
- **They show:** horns, claws, arms, flippers, fins, armour plates, fur, big eyes and noses are drawn from the parts, and body-type names include them ("horned clawed dodo", "furry big-eyed giant"). The mind panel lists a dodo's evolved parts.
- **Tested:** after 20 game days, 13 of 85 dodos had evolved parts (a keen nose, armour, big eyes, horns, grip, flippers had all appeared), and the new actions had been used (14 roots dug, 4 trees climbed, 4 fish caught). Saved islands from before upgrade automatically: brains get the new actions' inputs, and genomes start with no parts.

## Body features level off

Every body feature's benefit levels off as it grows, while its cost keeps growing, so natural selection finds where each one stops instead of growing forever. (An early test showed the fat hump and upright stance growing without limit.) What a body costs to run is one shared formula, `upkeep()` in `js/genes.js`.

## Speed and performance

- **Life pace and Colony cap** (footer controls). **Life pace** ×1/×1.5/×2/×3 speeds up the whole island together: days, weather, berry regrowth, hunger, walking, growing up and lives all go that much faster, as if time ran faster (long steps are split into pieces of at most 0.3 s, so nothing gets coarser). Every life is the same as at ×1, just quicker. It's for watching evolution go faster in real time; a computer that's already flat out (a server at `--speed max`) can't go faster this way, because the work per game second is the same. **Colony cap** (no limit, 20, 30, 50, 80) stops a full colony laying until some die, which keeps long runs fast. Both are saved with the island. On a server the footer shows the speed it's really reaching ("Running on the server at ×55"). (The browser still has a fast mode for `sim.speed` ≥ 100, set from the console: drawing pauses.)
- **How fast evolution goes** in real time comes from how fast the computer can simulate (multi-core helps, about 1.6×) and from the colony cap, which keeps the work per game second down. Movement is done in pieces of at most half a metre and never past its target, so bigger steps stay safe.
- **Faster learning:** the value of the best next option is cached for 15 simulated seconds per network (a DQN "target network"). Dodos look around 4 times a second instead of every step. Together that roughly halved the computing time.
- **Optimised for long runs** (measured with `tools/bench.mjs`, which seeds all randomness so the same island and events repeat): brain passes skip zero inputs (most of the 86 are zero for any one option; the results are identical), biomes come from a half-metre grid worked out once instead of trigonometry, choosing where to explore searches outwards in rings instead of checking every map cell, and "who's next to me" uses a grid of dodos rebuilt each step instead of checking everyone. From 83 to 34 ms per dodo per game day with ~19 dodos, and about 2× faster with 80–100 dodos. On a desktop PC that's about 0.65 s per game day for a small colony and about 5 s with 85 dodos. About half of what's left is the dodos' learning itself.
- **Benchmark:** `node tools/bench.mjs [days] [warmup days] [seed]`, e.g. `node tools/bench.mjs 2 20` for a big population.
- **Headless runner:** `node tools/sim.mjs [minutes] [reportEvery] [key=value…]` runs the real simulation without a browser (three.js and the page are stubbed). It prints colony sizes, deaths by cause, farming, each colony's climate traits, and the body types alive. For example, `node tools/sim.mjs 180 20 regrow=1.5` tries a different difficulty, and `DT=0.1` uses the ×100 step size. It runs at about ×30 real time.

## Running it

The code is split into ES modules, which browsers won't load from `file://`, so serve the folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The island then runs in your browser, and only while the page is open.

## Running it on a server (e.g. a Raspberry Pi), and watching from anywhere

`server/server.mjs` runs the island around the clock with nothing drawn, and serves the page, so any device on your network can watch it live. It needs only Node.js 18 or later (no packages).

```bash
node server/server.mjs --port 8080 --speed max
```

Then open `http://<the server's address>:8080` on a phone, tablet or computer.

- **The server runs the simulation; the page just shows it.** The page builds the same island (from the server's seed) and draws what the server streams: where every dodo is and what it's doing (10 times a second), their details, the land and the colonies (once a second), and the mind of the dodo you're looking at (twice a second). Several devices can watch at once. The 3D drawing happens on the viewing device, not the server.
- **The buttons work on the server:** tapping the ground drops fruit, tapping a dodo pats it and shows its mind, Call dodo, Add dodo, Life pace, Colony cap and New colony are sent to the server and apply for everyone watching. How fast the server runs is set when it starts (`--speed max`, the default and best for long runs). New colony restarts the island for everyone.
- **It keeps going:** the server saves a checkpoint to `data/island.save` every 5 minutes (`--save-every`) and when it's stopped, keeping the one before as `island.save.bak`. When it starts, it carries on from the last checkpoint. `data/seed` holds the island's layout. A hard power cut loses at most the minutes since the last checkpoint.
- **For the fastest evolution** (every life still lived in full): `node server/server.mjs --speed max --life-pace 2 --max-per-colony 30`. Life pace speeds up the whole island (days, weather and lives together); at `--speed max` the server is already flat out, so it's the colony cap and multi-core that make the difference there. The population cap keeps the run fast (the work grows faster than the number of dodos): a full colony stops laying until some die. With nobody watching, the server also takes bigger time steps (`--fast-step`, default 0.25 s; it goes back to 0.1 s while someone is watching).
- **Options:** `--port` (default 8080), `--life-pace <n>` (default 1), `--max-per-colony <n>` (default 0, no limit), `--fast-step <seconds>` (default 0.25, 0 to turn off), `--speed max` or a multiple of real time (`--speed 20`), `--data <folder>` (default `data/`), `--save-every <minutes>` (default 5), `--threads <n>` (helper threads for brain training; default: one fewer than the CPU's cores, so 3 on a Pi 4; `0` turns it off).
- **Multi-core:** the simulation runs on one core and hands the dodos' brain training (working out what each remembered experience should teach, and the training itself: about half of all the work) to helper threads on the other cores (`server/trainer.mjs`, `server/train-worker.mjs`). Brains live in shared memory, so a helper trains the very weights the simulation decides with and nothing is copied back. Each brain always goes to the same helper, so two never train one at once. A dodo may decide with weights from just before its latest practice landed, a usual and harmless effect of training in parallel. If the helpers fall behind, the simulation does that batch itself rather than let work pile up. Saves copy the weights out of shared memory, so save files are the same either way. Helpers keep the same 15-second cache of learning targets as the simulation does. **Measured** on a desktop at the same population (33 dodos): 92 → 57 ms per dodo per game day with 3 helpers, about 1.6× faster. (A loop that never yields can't receive the helpers' replies; the server yields every 25 ms, and so does `tools/bench.mjs`, which counts how many practice batches went to helpers.)
- **What helps, measured:** multi-core about 1.6×; life pace 2 gives twice the generations per game day; the population cap keeps the cost per dodo from climbing. Bigger time steps (fast step) barely help: most of the work is tied to game time (decisions and practice), not to the number of steps. In the browser, pausing drawing at ×100+ raised ×1000 from about ×60–80 to about ×120.
- **On a Raspberry Pi:** install Node.js (for example `sudo apt install nodejs` on Raspberry Pi OS Bookworm gives Node 18), copy this folder to the Pi, and use `server/dodo-island.service` to run it as a service that starts on boot (instructions inside the file). `journalctl -u dodo-island -f` shows its log. A Pi 4 is roughly 3–4× slower than a desktop PC; if you'd rather have more days than more learning, raise `studyEvery` in `BALANCE` (`js/state.js`) to 4.
- **Tested** on a PC: the server ran at full speed, served the page to the browser, which showed the island live with all panels, saved checkpoints in 15–40 ms (a 7 MB file at 40 dodos), and after being killed without warning carried on from its last checkpoint (day 20, 39 dodos).

## Saving

The island saves itself, so refreshing the page or restarting the browser carries on where you left off (`js/save.js`).

- **When:** every minute, whenever you switch tabs, minimise or close the page, and right after **New colony**. The footer shows when it last saved ("Saved 20 s ago").
- **Where:** in the browser's IndexedDB, for this site only. A save is a few MB. Clearing the site's data in the browser deletes it.
- **What:** the day and time, every dodo (genes, brain, memories, skills, needs, what it holds), eggs, each colony's hall of fame, huts, fires, items, planted bushes, the berries on every bush, the weather, stats, the evolution chart and the news.
- **The same island:** the layout is built from a seed kept in the browser (`dodo-island-seed` in localStorage), so the same island comes back and saved memories still point to the right bushes and ponds.
- **Not saved, to keep it small:** each dodo keeps only its 20 most recent experiences for replay (its trained brain keeps what it learned), and whatever it was doing at that moment (it just decides again). Fruit you dropped is not saved.
- **New colony** starts over on the same island and replaces the save.
- **Saves survive updates where they can.** When a newer version gives dodos more to sense (new brain inputs are always added at the end), saved brains get the new inputs with zero weights, so they choose exactly as before and then learn to use them, and saved experiences are padded the same way. The news says so ("Upgraded your saved dodos' brains…"). Huts from before shelters were open-ended become the parts they were built from, and are judged as designs. A save made with different traits or a different island layout can't be used: you then get a new island, and the news says why.
- **Tested:** a game saved on day 4 with 15 dodos came back on day 4 with the same dodos, names, memories, brains, huts, 366 items and the egg, and carried on. A planted (poisonous) bush came back in the same place with the same growth timer, still in its planter's memory. Saving took about 40 ms.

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
| `js/crafts.js` | Items as properties, combining rules, tool powers, fire, open-ended shelter designs and room inside them |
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
| `js/util.js` | Small helpers, including the seeded random numbers for the island layout |
| `js/save.js` | Saving and restoring the whole island (IndexedDB), autosave |
| `tools/sim.mjs` | Headless runner: the real simulation in Node, for long test runs |
| `tools/bench.mjs` | Repeatable speed benchmark (seeded randomness) |
| `server/server.mjs` | The island server: runs the simulation around the clock, saves checkpoints, serves the page and streams the island to viewers |
| `server/trainer.mjs`, `server/train-worker.mjs` | Multi-core brain training on helper threads (server only) |
| `server/dodo-island.service` | systemd service to run the server on boot (e.g. on a Raspberry Pi) |
| `js/species.js` | Species: genetic distance, fertility, detecting and naming species, the family tree |
| `js/viewer.js` | Viewer mode: when served by the server, mirrors its stream and sends taps and buttons as commands |

## Evolution (genetic algorithm)

- **No caps on traits.** A trait can evolve as far as it pays. Every trait has a cost that grows with it (usually food, sometimes energy or heat), while its benefits level off, so natural selection decides where each one stops. Each trait has only a floor (no negative sizes). Brains stop at 256 neurons, but only to keep the page fast; their food cost stops them long before. The evolution chart grows its scale when a trait passes its usual top.
- **Genome** (`js/genes.js`): ten traits, each with a trade-off, plus five body features (below), colour and a brain.
  - Speed: moves faster, but moving costs more energy (speed²)
  - Sight: sees further, but burns more food
  - Metabolism: recovers faster asleep, but gets hungry faster
  - Size: survives starving longer and keeps heat better, but needs more food
  - Strength: wins fights (fight strength is size × strength) and works branches and coconuts better, but needs more food
  - Heat tolerance: copes with heatwaves and the desert (less tiring, less thirst), but loses warmth a little faster and costs a little food
  - Cold hardiness: keeps warmth in the cold, but overheats a little more and costs a little food
  - Poison resistance: less poison builds up from poison berries, but costs a little food
  - Beak skill: better at fine beak work, but costs extra food
  - Brain size: learns more from each experience, but burns more food
- **New body types evolve.** No founder has any of these five body features. Each one first appears as a rare mutation (3% of chicks get one their parents lack, at first only slightly). After that it is inherited and selected like any other trait, so it spreads and grows where it pays and dies out where it doesn't.

  | Body feature | Helps | Costs | Looks |
  | --- | --- | --- | --- |
  | Grasping feet | holds a tool in a foot while eating; steadier beak work | food; walking costs more | long toes and a back claw |
  | Upright stance | sees up to 30% further; walking is cheaper | food; feels the wind and cold more | taller legs, leans back |
  | Throat pouch | stores up to 3 berries (when full) and eats them when hungry | food; a bit slower | orange sac under the beak |
  | Fat hump | goes up to 80% longer starving, needs less water, keeps warm | heavy to walk with; feels the heat more | hump on the back |
  | Webbed feet | walking is cheaper in wet biomes, rain and by ponds | food; clumsy on hot, dry ground | orange paddles |

  Each dodo gets a body-type name from its features and build (e.g. "upright pouch-billed dodo", "fluffy humped giant", "sand webbed dwarf dodo"). The mind panel shows the selected dodo's, and the Colony panel lists every body type alive.
- **Bodies differ, like people:** every chick is a little different from its parents (a small random variation on every trait, plus the usual mutations), and the differences show: strong dodos are broad with thicker legs, cold-hardy ones are fluffy and paler, heat-tolerant ones have bigger wings to shed heat, skilled beaks are longer, and size scales the whole bird. The selected dodo's mind panel lists its traits.
- **Adapting to the biome:** founders start with little heat tolerance, cold hardiness or poison resistance, and nobody decides who gets them. The climate does: in the tundra, cold-hardy dodos are the ones that live long enough to breed, in the desert heat-tolerant ones waste less energy and water, and where poison berries are common resistant ones can eat bushes the rest must avoid. Away from that climate the same traits are just a food cost (and heat and cold pull against each other), so they drift back down. Over generations each colony should drift towards a body that suits its biome, the way populations adapt to where they live. The evolution chart shows each trait's colony average over time.
- **Newcomers keep the colony's adaptations:** a newcomer gets the traits of its colony's hall-of-fame dodo (with a little variation), not random ones, so a colony that dies back to two doesn't lose what it has evolved.
- **Mating:** adults (90 s+) who are reasonably fed and rested and not recently parents can court a willing partner (mating calls carry 60 m, and dodos favour their own colony: an outsider counts as 40 m further away, so small colonies still breed, and genes flow between colonies only now and then). They lay an egg that hatches after 20 s. Mating costs 10 food and has a 2-minute cooldown. There's no limit on colony size: food is the only limit.
- **Crossover and mutation:** each child trait is a random blend of the parents' values, with a 40% chance of a mutation. The child's brain takes each hidden neuron whole from one parent's current network (so what the parents learned in life is passed on), then 10% of weights are nudged slightly.
- **Selection is natural:** there's no fitness score. Food is scarce (see Competition), so dodos starve when the colony outgrows its food, and those that survive long enough to mate pass on their genes. Dodos also die of old age (9–13 minutes). Colonies start with 6 founders.
- **Memories aren't inherited:** every chick starts out knowing nothing about the island.
- **Learning from parents:** a chick inherits its parents' brains and also a sample of their remembered experiences (600 between them), which its network keeps training on. That lets each generation start from what the last one lived through.
- **Newcomers:** if fewer than two dodos (and eggs) are left, a newcomer washes ashore with the hall-of-fame dodo's traits (slightly varied) and a copy of the brain and experiences of the most successful dodo so far (a hall of fame: chicks count most, then days lived).
- 

## Poison berries

Some fruiting bushes grow poisonous berries (`poison` in `BIOMES` in `world.js`: 25% in the forest, 20% in the wetland, 15% in the desert, 12% in the grassland, 10% in the tundra). We see them as purple berries; dodos can't tell them apart by looking.

- They taste fine and feed a dodo like any berry, but poison builds up in its body (`toxic`). Above 0.1 it's sick: it loses food (throwing up) and energy, and it hurts. It wears off slowly, and above 1.3 it dies.
- **Learning:** the first time a bush makes a dodo sick, it remembers that bush is poisonous, stops eating and stays away from it. Colony mates within 10 m who see it being sick learn it too. Whether a bush is known to be poisonous is a network input, so dodos can learn when it's still worth it (if they're starving, say).
- **Evolving:** poison resistance cuts how much builds up (by up to 68%). A resistant dodo may not even feel ill, so it can live off bushes the others avoid. That pays off most in the forest and wetland.

## Weather

Each biome has its own weather, always automatic: it changes to a random kind after a random spell (usually a minute or two, sometimes half a minute, at most six), with odds that suit the biome. Dodos feel the weather where they stand, and the sky and the label next to the clock show the weather where you're looking.

| Biome | Most likely weather |
| --- | --- |
| Grassland | mixed, mostly sunny |
| Forest | frequent rain |
| Desert | sun and heatwaves; rain is very rare and only a short shower; storms are **sandstorms**: they blow and blind like any storm, but bring no water (nobody gets wet, no sip of rain, fires aren't put out), and they show as blowing sand under a sandy sky |
| Tundra | cold snaps and blizzards (storms, shown as snow); never a heatwave |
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
- **Shelters have no recipe.** Nobody tells the dodos what a shelter is. Carrying any part (anything but a coconut or a seed), a dodo can put it down to start a site or add it to one it knows. Its whole colony learns where a new site is, so they build in one place. What each part does comes only from its properties, like tools:

  | Part role | What counts | Does |
  | --- | --- | --- |
  | Pole | long and stiff: sticks, bound sticks, spears | holds things up (the frame) |
  | Tie | binds: fibre, cord | holds the frame together |
  | Block | heavy or hard and short: stones, shells | a low wall that stops wind and steadies the frame |
  | Cover | light and not stiff: leaves | keeps rain and wind off, but has to be held up |

- **Simple physics judges the design** (`design()` in `js/crafts.js`), and many designs don't work:
  - It only stands with at least 2 poles, and only if the frame can carry the roof. Untied poles carry half as much. **Too much roof for the frame and it falls in**: the leaves come down, half of them ruined, and the dodo feels it.
  - **Protection** comes from how much of the frame is roofed, how much is walled, and how sound it is (ties, walls, enough poles, fitted joints). It has no top: the protection level (1, 2, 3, …) keeps rising with better designs.
  - **Room** comes from the frame and the roof over it: bigger frames hold more dodos.
  - **Durability:** a shaky shelter wears out in about 40 minutes, a sound one lasts hours. Storms wear shaky ones up to 5× faster and can blow them down, dropping some poles. Bringing parts repairs one.
  - **Tools:** working a standing shelter with a sharp, heavy tool notches and fits the poles, which makes the frame stronger and the whole thing better (each go helps less). Dodos nearby help.

  | Design | Result |
  | --- | --- |
  | 2 sticks + 1 leaf | a poor lean-to for 1 (level 1) |
  | 2 sticks + 2 leaves | falls in |
  | 2 sticks + 1 fibre + 2 leaves | a tied lean-to for 1, well roofed |
  | 4 sticks + 4 leaves, untied | falls in |
  | 4 sticks + 2 fibre + 4 leaves | a hut for 2 (level 1) |
  | the same + 4 stones | a walled hut for 2 (level 4) |
  | 8 sticks + 4 fibre + 9 leaves + 7 stones | a walled longhouse for 5 (level 4) |
  | the same with joints fully fitted | level 11 |
  | 4 sticks + 2 fibre + 5 leaves + 12 stones | a stone house for 2 (level 9), very sturdy |
  | 4 sticks + 2 fibre + 6 leaves + 20 stones | a bigger stone house, but its roof is short of leaves (level 6) |

- **Stone walls and stone houses are possible, but nothing points the dodos there.** Blocks laid round a site make a low wall at first. Keep stacking (about three rings) and the walls reach full height: they carry the roof themselves, protect far more, and hardly wear or blow down. Worked (knapped) stones fit a wall better than raw ones. A bigger stone house needs a bigger roof, so piling on stone without leaves makes it worse. "Stone house" is only the label a design gets once enough stone is in its walls. Like the Stone Age, getting there takes stages: enough stone needs quarrying, and quarrying needs a hammerstone.
- **Quarrying:** a dodo can try to break stones off a rock it knows. With a bare beak it almost never works; something hard and heavy (a hammerstone) does, and strength helps. It's an option like tugging branches off a palm: whether it's worth it is for the dodos to learn.
- **Building know-how is learned, not given.** Each dodo remembers what adding each kind of part (poles, ties, stones, leaves) has done in its experience: made a shelter stand, made it better, did nothing, or made it fall in. The network sees this when deciding whether to add a part, so dodos work out what's worth adding. A builder passes its know-how on in lessons, so it spreads and builds up over generations. The mind panel shows it (e.g. "Building know-how: poles help, stones help, leaves cause collapses").

  Like the first people, the dodos start with poor lean-tos, and better designs only come as they find out what stands and what keeps them warm. They learn from the warmth, dryness and home comfort a shelter brings, from the nesting urge, and from collapses. They can teach what worked. Each shelter gets a name from its numbers ("lean-to", "walled hut", "tied longhouse", "fallen frame", "pile of parts"), and the Colony panel lists every one with its level, poles, roof and how many are inside.
- **Room is limited.** First come, first in: a dodo standing in a shelter takes a place if one is free, and keeps it until it steps out. A dodo by a full shelter gets no shelter from it, remembers it's full for a minute, and looks elsewhere. Dodos pick a shelter with room, and the network senses how much room is left.
- **Shelters are homes, not one-off.** Dodos keep going back:
  - **Sleeping:** a sleepy dodo that knows a shelter with room within reach sleeps in it (a better one counts as closer). Sleep in a shelter restores faster than under a palm.
  - **Sheltering:** the shelter option goes to the best shelter with room it knows within 30 m, even if it's already under a palm, and stays longer in better ones.
  - **Home comfort:** resting in a shelter on a cold, wet or dark night feels good (a small reward per level), so the network learns to go home.
- **Better shelters keep dodos warmer.** A palm cuts heat loss by a quarter. A shelter keeps out 35% of the cold at level 1, 58% at level 2, 73% at level 3 and 82% at level 4 (up to 90%), and it also warms a resting dodo (+0.006 warmth a second per level). Shelters keep out most rain (all of it from level 2). Huddling inside adds to all of this. A fire is still the strongest heat.
- **Fire supplies heat:** striking two very hard things (stone on stone) in dry weather can throw sparks that light tinder (a leaf, fibre or stick) close by. Lightning and heatwaves start fires too. Fires strongly warm and dry everyone within 4.5 m (enough to beat a cold snap), burn through their fuel (faster in rain) and can be fed sticks, leaves or fibre.

## Day and night

- A day is 2 simulated minutes, starting at sunrise (`js/daynight.js`). The clock under the title shows the day and time of day. Ages, lifespans (about 4.5–6.5 days) and colony news are in days.
- The sun arcs across the sky, and at night the sky turns navy and the light dims. Fires glow.
- **Night matters:** dodos see about half as far (unless by a fire), nights are chilly even in fine weather, and sleep restores more at night. Daylight and whether the sun is rising or setting are network inputs, so dodos can learn a daily rhythm.

## Warmth, wetness and cooperation

- **Warmth** drains in cold, wind and rain (faster when wet, slower for big bodies), and a little on any night. It recovers whenever the weather itself isn't cold or wet (nights included), and a dry shelter (if it has room for him) warms in any weather. Below a quarter warmth for 90 seconds, a dodo freezes to death. Being cold also burns food and saps energy (this is the only food cost of cold, so it isn't counted twice).
- **Wetness** comes from rain and storms unless under cover, and dries in shelter, sun or by a fire.
- **Water is cold:** next to a pond, the air off the water chills a dodo, except in the heat (a heatwave or a hot biome), where the pond takes most of the edge off the heat instead.
- **Ways to keep warm, all learned:** shelter, **huddling** close to other dodos (each one nearby slows heat loss), and sitting by a **fire**.
- **Family:** dodos know their parents, children and siblings (a network input for fights, mating, huddling and teaching).
- **Self, then family, then colony:** each dodo feels how others are doing, weighted by closeness: family at half its own weight, the rest of the colony at a tenth. A family member eating or getting warm feels good, their hunger or cold feels bad, and an untimely death brings grief (strong for family, slight for others). Family can share a bush; strangers can't.

## Culture: skills and teaching

- **Skills:** when a dodo pulls something off (cracks a coconut with a tool, chops, cuts fibre, makes a better tool, makes or feeds a fire, builds a shelter that stands or makes one better, grows a bush from a seed, or gets warmer or drier by huddling or sheltering in bad weather or at night), it becomes a skill it remembers, with the real experiences behind it: what it chose, the reward that actually followed, and what it could do next.
- **Watching:** dodos who see it happen get a copy of that real experience.
- **Teaching:** a dodo with a skill can teach a nearby dodo that lacks it. The student takes in the teacher's real experiences of that skill (so it learns what the skill is actually worth, not an inflated value), gets some practice, and gains the skill, so it can teach others in turn. Skills can spread through the colony and down generations. There's a small innate reward for teaching, doubled for family.

## Brains

- **Brain size is a gene** (founders 10–18 hidden neurons, no cap except a 256-neuron safety limit). A bigger brain learns more from each round of practice but burns more food. Children's brains are built neuron by neuron from their parents'; extra neurons start small so they don't scramble what was inherited.
- **What happened in 2.5-hour test runs:** dodos invented clubs, bound sticks, blades and axes (best around 0.90) with no recipes; fed natural fires; built a few huts; taught each other up to 9 lessons per run. Brain size drifted down in a sunny colony (smaller brains were cheaper and good enough there). Sunny colonies sustain themselves (7 dodos, 32 generations); under Auto weather colonies still rely on newcomers. Nobody has struck their own fire yet.

## Each dodo's AI

- **The network is the whole brain.** There are no hand-written instincts. Each option (eat fruit, forage at a bush, explore, sleep, shelter, court, pick up, crack, build, …) is valued by the dodo's own neural network (98 inputs → a hidden layer whose size is a gene → 1), and it picks the highest, or a random one now and then (35% when newly hatched, settling to 8%; a random try picks a kind of action first) so it keeps learning. It trains in life by Q-learning with experience replay.
- **Innate signals** (what it feels, not what to do): a small reward for every second alive (otherwise a life of hunger and tiredness penalties makes dying look almost as good as living), wellbeing from food and energy (hunger weighs double), a taste reward per bite, hunger pain growing below 30 food, tiredness pain below 20 energy, pain from losing a fight, +5 for mating (a strong urge, bigger than what an egg costs), a longing to breed that builds over a day once grown and is eased by mating, −1.5 for collapsing from exhaustion, −12 for starving or freezing to death, cold pain, wet misery, a tinkering urge (making something better than what it started with), the warmth of making fire, and a teaching urge. The network also trains between decisions, every 2 s.
- **Physical limits:** too hungry to sleep below 10 food; mating needs a willing partner in sight or within earshot of a mating call (60 m).
- Inputs per option: its type, food, energy, distance, expected berries, whether the bush has been checked, run or walk, nap-by-palm, trust in thuds, how much has been explored, the weather, whether it's sheltered, what's in its beak, which item an option is about, its beak-skill gene, its practice, how far along a hut is, a hut's tier and whether its tool is up to the next one, the full properties of what it holds and of the item an option is about, what its held item is good for, its warmth and wetness, whether the other dodo is family, how lively a fire is, daylight and time of day, and for fights the rival's size × strength, energy and record, plus how sick it is from poison, whether a bush is known to be poisonous, its own strength, heat tolerance, cold hardiness and poison resistance, **its body type** (each of the five body features, and how full its pouch is, so it can learn what its own body is good at), how much room is left in a shelter it might go to, whether an option would take it out of its home range, and its know-how about the part it would add to a shelter. New inputs go in `features()` in `brain.js`, with `N_FEATURES` in `learner.js` raised to match.
- **Memory and perception:** each dodo only knows what it has seen (within its sight, less in rain and storms). It learns which bushes grow berries and how fast, where naps are restful, and that a thud from the sky means fruit.
- **How well it works:** without instincts, founders start with random brains and many starve before they learn. In 2-hour test runs a sunny colony recovered from 2 to 9 dodos by generation 21, and under rotating weather newcomers stopped being needed after about 80 minutes. Under auto weather the colony was still relying on newcomers after 3 hours.

## Controls

- **W/A/S/D** or the arrow keys move around the island (Shift for faster), **Q/E** turn. Moving stops following a dodo.
- The camera starts free, so you can watch a group. Tap a dodo (or pick one in the Colony panel) to follow it and see its mind; **Esc** or **Stop following** stops following (the dodo stays selected, so its mind panel still shows); tap the ground to drop fruit; drag to orbit, scroll or pinch to zoom.
- **Call dodo** calls the one you're following, **Life pace** to run the whole island faster and **Colony cap** to limit colony size (see Speed and performance), **Add dodo** adds a dodo where you're looking (random traits, a brain and some experiences copied from a random colony member, no memories or skills), **New colony** to start again from day 1 with five random founders per colony (same island). It asks first, then deletes the save.
