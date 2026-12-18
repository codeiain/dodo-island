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
| `js/dodo-model.js` | 3D model per dodo (coloured by genes) and animation pose |
| `js/memory.js` | What each dodo knows and perception |
| `js/brain.js` | Decision-making: lists options, scores them by instinct and by the network, picks one |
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
- **Mating:** adults (90 s+) who are fed, rested and not recently parents can court a nearby willing partner. They lay an egg that hatches after 20 s. Mating costs food and has a 2-minute cooldown. The island holds at most 12 dodos and eggs.
- **Crossover and mutation:** each child trait is a random blend of the parents' values, with a 40% chance of a mutation. The child's brain takes each hidden neuron whole from one parent's current network (so what the parents learned in life is passed on), then 10% of weights are nudged slightly.
- **Selection is natural:** there's no fitness score. Berries are scarce (10 of 30 bushes fruit, regrowing every 30–60 s), so dodos starve when the colony outgrows its food, and those that survive long enough to mate pass on their genes. Dodos also die of old age (9–13 minutes).
- **Memories aren't inherited:** every chick starts out knowing nothing about the island.
- **Newcomers:** if fewer than two dodos (and eggs) are left, a newcomer washes ashore with random traits and a copy of the last dodo's brain.
- In 4-hour simulated test runs, colonies stayed stable for about 60 generations, and average speed rose in each.

## Each dodo's AI

- **Needs:** food and energy drain over time. Each option (eat, forage, explore, sleep, court, …) has an instinct score and a neural-network value; the highest wins.
- **Neural network (learning to survive):** a small network (17 inputs → 24 hidden → 1) estimates how much reward each option will lead to, trained in life by Q-learning with experience replay.
  - Reward: keeping food and energy up, a little for exploring and +2 for mating, −1 for collapsing from exhaustion, −5 for starving to death.
  - Brain modes (button, applies to all): **mixed** starts on instinct and hands decisions to the network as experience builds (chicks of experienced parents hand over sooner); **network** only; **instinct** only (the network still learns by watching).
  - Inputs per option: its type, food, energy, distance, expected berries, whether the bush has been checked, run or walk, nap-by-palm, trust in thuds, how much has been explored. New inputs (e.g. weather) go in `features()` in `brain.js`, with `N_FEATURES` in `learner.js` raised to match.
- **Memory and perception:** each dodo only knows what it has seen (within its sight). It learns which bushes grow berries and how fast, where naps are restful, and that a thud from the sky means fruit.

## Controls

- Tap a dodo (or pick one in the Colony panel) to follow it and see its mind; tap the ground to drop fruit; drag to orbit, scroll or pinch to zoom.
- **Call dodo** calls the one you're following, **Speed ×1/×3/×8/×20** to watch evolution faster, **Brain** to switch mode, **New colony** to start again with four random founders.
