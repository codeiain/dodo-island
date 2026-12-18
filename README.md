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

- **Genome** (`js/genes.js`): four traits, each with a trade-off, plus colour and a brain.
  - Speed: moves faster, but moving costs more energy
  - Sight: sees further, but burns more food
  - Metabolism: recovers faster asleep, but gets hungry faster
  - Size: survives starving longer, but needs more food
- **Mating:** adults (90 s+) who are reasonably fed and rested and not recently parents can court a nearby willing partner. They lay an egg that hatches after 20 s. Mating costs food and has a 2-minute cooldown. The island holds at most 12 dodos and eggs.
- **Crossover and mutation:** each child trait is a random blend of the parents' values, with a 40% chance of a mutation. The child's brain takes each hidden neuron whole from one parent's current network (so what the parents learned in life is passed on), then 10% of weights are nudged slightly.
- **Selection is natural:** there's no fitness score. Berries are scarce (10 of 30 bushes fruit, regrowing every 30–60 s), so dodos starve when the colony outgrows its food, and those that survive long enough to mate pass on their genes. Dodos also die of old age (9–13 minutes).
- **Memories aren't inherited:** every chick starts out knowing nothing about the island.
- **Newcomers:** if fewer than two dodos (and eggs) are left, a newcomer washes ashore with random traits and a copy of the last dodo's brain.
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

## Each dodo's AI

- **The network is the whole brain.** There are no hand-written instincts. Each option (eat fruit, forage at a bush, explore, sleep, shelter, court, …) is valued by the dodo's own neural network (23 inputs → 24 hidden → 1), and it picks the highest, or a random one now and then (35% when newly hatched, settling to 8%) so it keeps learning. It trains in life by Q-learning with experience replay.
- **Innate signals** (what it feels, not what to do): wellbeing from food and energy (hunger weighs double), a small taste reward per bite, hunger pain below 15 food, +2 for mating, −1 for collapsing from exhaustion, −5 for starving to death.
- **Physical limits:** too hungry to sleep below 10 food; mating needs a willing partner in sight or within earshot of a mating call (30 m).
- Inputs per option: its type, food, energy, distance, expected berries, whether the bush has been checked, run or walk, nap-by-palm, trust in thuds, how much has been explored, the weather, and whether it's sheltered. New inputs go in `features()` in `brain.js`, with `N_FEATURES` in `learner.js` raised to match.
- **Memory and perception:** each dodo only knows what it has seen (within its sight, less in rain and storms). It learns which bushes grow berries and how fast, where naps are restful, and that a thud from the sky means fruit.
- **How well it works:** without instincts, founders start with random brains and many starve before they learn. In 2-hour test runs a sunny colony recovered from 2 to 9 dodos by generation 21, and under rotating weather newcomers stopped being needed after about 80 minutes. Under auto weather the colony was still relying on newcomers after 3 hours.

## Controls

- Tap a dodo (or pick one in the Colony panel) to follow it and see its mind; tap the ground to drop fruit; drag to orbit, scroll or pinch to zoom.
- **Weather** buttons (Sunny, Rain, Storm, Heatwave, Cold snap, Auto), **Call dodo** calls the one you're following, **Speed ×1/×3/×8/×20** to watch evolution faster, **New colony** to start again with four random founders.
