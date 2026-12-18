# Dodo island

A 3D island with a colony of dodos that learn and evolve. Each dodo has genes and its own neural network. It gets hungry and tired, explores, learns about its world in its life, and (if it stays fed long enough) mates and lays eggs. Chicks inherit a mutated mix of their parents' genes and brains, so over generations the colony evolves. Static site, no build step; three.js r128 loads from cdnjs.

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
| `js/colony.js` | Creating dodos, eggs and hatching, deaths, newcomers |
| `js/genes.js` | Genome, crossover and mutation |
| `js/scene.js` | Renderer, camera, lights, mesh helper |
| `js/world.js` | Island, landmarks, berry regrowth, walkability |
| `js/fruit.js` | Fruit the player drops |
| `js/crafts.js` | Items (sticks, leaves, stones, coconuts) and huts |
| `js/weather.js` | Weather kinds, their effects on dodos, rain/snow/lightning visuals |
| `js/dodo-model.js` | 3D model per dodo (coloured by genes) and animation pose |
| `js/memory.js` | What each dodo knows and perception |
| `js/brain.js` | Decision-making: lists options, values them with the dodo's network, picks one |
| `js/nn.js` | A tiny neural network (one hidden layer) with crossover and mutation, no libraries |
| `js/learner.js` | Reinforcement learning: rewards and experience replay |
| `js/behaviour.js` | Carries out the chosen action, drains needs, learning from outcomes |
| `js/ui.js` | The Colony panel (roster, evolution chart, news) and the selected dodo's mind panel and map |
| `js/controls.js` | Camera orbit, taps and buttons |
| `js/util.js` | Small helpers |

## Evolution (genetic algorithm)

- **Genome** (`js/genes.js`): five traits, each with a trade-off, plus colour and a brain.
  - Speed: moves faster, but moving costs more energy
  - Sight: sees further, but burns more food
  - Metabolism: recovers faster asleep, but gets hungry faster
  - Size: survives starving longer, but needs more food
  - Beak skill: cracks coconuts and builds better, but costs extra food
- **Mating:** adults (90 s+) who are reasonably fed and rested and not recently parents can court a nearby willing partner. They lay an egg that hatches after 20 s. Mating costs food and has a 2-minute cooldown. The island holds at most 12 dodos and eggs.
- **Crossover and mutation:** each child trait is a random blend of the parents' values, with a 40% chance of a mutation. The child's brain takes each hidden neuron whole from one parent's current network (so what the parents learned in life is passed on), then 10% of weights are nudged slightly.
- **Selection is natural:** there's no fitness score. Food is scarce (see Competition), so dodos starve when the colony outgrows its food, and those that survive long enough to mate pass on their genes. Dodos also die of old age (9–13 minutes). Colonies start with 6 founders.
- **Memories aren't inherited:** every chick starts out knowing nothing about the island.
- **Learning from parents:** a chick inherits its parents' brains and also a sample of their remembered experiences (600 between them), which its network keeps training on. That lets each generation start from what the last one lived through.
- **Newcomers:** if fewer than two dodos (and eggs) are left, a newcomer washes ashore with random traits and a copy of the last dodo's brain and experiences.
- 

## Weather

Pick it with the weather buttons, or **Auto** to let it change by itself every 1–3 minutes. Each kind favours different genes and behaviour:

| Weather | Effect | Under a palm |
| --- | --- | --- |
| Sunny | normal | – |
| Rain | berries regrow 1.6× faster; sight ×0.75; moving costs a bit more; naps in the open restore less | naps normal |
| Storm | sight halved; moving and standing about tiring; open naps barely work; berries get knocked off | most penalties lifted |
| Heatwave | moving and standing in the sun drain energy; berries regrow slower | cooler, naps better |
| Cold snap | keeping warm burns extra food (big dodos cope better); berries regrow slowly | a little warmer |

Dodos get the weather and whether they're under a palm as network inputs, and have a **shelter** option (go to the nearest known palm and wait). Nobody tells them when to use it: they learn from what the weather does to their food and energy.

## Competition

Food and materials are scarce on purpose, so dodos compete like real animals.

- **Scarce food:** 10 of 30 bushes fruit, each holding at most 2 berries and regrowing one every 28–50 s. Only 8 stones exist, and sticks and leaves trickle in slowly (8 and 6 on the ground at most), so only some dodos can have a tool or build a hut.
- **One dodo per bush:** a dodo can't join another that is already eating at a bush.
- **Fights:** a dodo can challenge a grown rival it can see that is eating at a bush or carrying a stick, leaf or stone.
  - Strength is mostly size, then energy (less if still hurt), plus luck. That gives size a real advantage.
  - The winner takes the bush or the item and loses a little energy. The loser loses more energy, is slowed for 30 s, is driven off, and remembers who beat it.
  - Fighting is just another network option. Its inputs are the rival's relative size, the rival's energy, whether that rival has beaten it before, and whether the fight is over food. Dodos learn when a fight is worth it.
- **What happened in 3-hour test runs:** 12–34 fights per run, plenty of starvation, 32–42 generations. Colonies hovered at 2–5 dodos and needed 5–19 newcomers. It's a hard island; the berry numbers in `world.js` are the main dial.

## Beaks, tools and huts

Dodos carry one item at a time in their beaks. Sticks and leaves drop under palms and bushes, stones lie near rocks, and coconuts fall from palms (more in storms).

- **Tool use:** a coconut is a big meal (+35 food), but without a stone it almost never opens (8% of the usual chance). With a stone in its beak a dodo can crack it. The stone isn't used up, but there are only 8 on the island.
- **Building:** 3 sticks and 2 leaves brought to one spot make a hut that shelters like a palm, for naps and bad weather. Huts slowly fall apart (about 15 minutes, 3× faster in storms) unless patched with more material. They belong to the whole colony and outlast their builders, so later generations inherit them. Half-built sites are abandoned after 30 minutes untouched.
- **Beak skill gene:** success at cracking and building depends mostly on this gene (founders start clumsy, 0.2–0.45) and partly on practice in life. A skilled beak costs extra food.
- **Nothing is scripted:** picking up, cracking and building are just more options for the network. The only push is a small innate nesting drive (a reward for adding to a hut, larger for finishing one), like a bird's urge to build. Whether a dodo uses a stone on a coconut it has to discover.
- **What happened in test runs:** with plentiful stones, dodos learned to use them (70–80% of cracked coconuts). With materials now scarce, huts are rare (0–2 per 3 hours) and stone use is less common.

## Each dodo's AI

- **The network is the whole brain.** There are no hand-written instincts. Each option (eat fruit, forage at a bush, explore, sleep, shelter, court, pick up, crack, build, …) is valued by the dodo's own neural network (39 inputs → 32 hidden → 1), and it picks the highest, or a random one now and then (35% when newly hatched, settling to 8%; a random try picks a kind of action first) so it keeps learning. It trains in life by Q-learning with experience replay.
- **Innate signals** (what it feels, not what to do): a small reward for every second alive (otherwise a life of hunger and tiredness penalties makes dying look almost as good as living), wellbeing from food and energy (hunger weighs double), a taste reward per bite, hunger pain growing below 30 food, tiredness pain below 20 energy, pain from losing a fight, +2 for mating, −1.5 for collapsing from exhaustion, −12 for starving to death. The network also trains between decisions, every 2 s.
- **Physical limits:** too hungry to sleep below 10 food; mating needs a willing partner in sight or within earshot of a mating call (30 m).
- Inputs per option: its type, food, energy, distance, expected berries, whether the bush has been checked, run or walk, nap-by-palm, trust in thuds, how much has been explored, the weather, whether it's sheltered, what's in its beak, which item an option is about, its beak-skill gene, its practice, how far along a hut is, and for fights the rival's size, energy and record. New inputs go in `features()` in `brain.js`, with `N_FEATURES` in `learner.js` raised to match.
- **Memory and perception:** each dodo only knows what it has seen (within its sight, less in rain and storms). It learns which bushes grow berries and how fast, where naps are restful, and that a thud from the sky means fruit.
- **How well it works:** without instincts, founders start with random brains and many starve before they learn. In 2-hour test runs a sunny colony recovered from 2 to 9 dodos by generation 21, and under rotating weather newcomers stopped being needed after about 80 minutes. Under auto weather the colony was still relying on newcomers after 3 hours.

## Controls

- Tap a dodo (or pick one in the Colony panel) to follow it and see its mind; tap the ground to drop fruit; drag to orbit, scroll or pinch to zoom.
- **Weather** buttons (Sunny, Rain, Storm, Heatwave, Cold snap, Auto), **Call dodo** calls the one you're following, **Speed ×1/×3/×8/×20** to watch evolution faster, **New colony** to start again with four random founders.
