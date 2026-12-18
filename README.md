# Dodo island

A small 3D virtual island with a dodo that has a simple AI of its own. Static site, no build step; three.js r128 loads from cdnjs.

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
| `js/state.js` | Shared state: sim clock and speed, the dodo's body (`S`) |
| `js/scene.js` | Renderer, camera, lights, mesh helper |
| `js/world.js` | Island, landmarks, berry regrowth, walkability |
| `js/fruit.js` | Fruit the player drops |
| `js/dodo-model.js` | The dodo's 3D model and animation pose |
| `js/memory.js` | What the dodo knows (`M`) and perception |
| `js/brain.js` | Decision-making: lists options and scores them. The place to plug in a neural network |
| `js/behaviour.js` | Carries out the chosen action, drains needs, learning from outcomes |
| `js/ui.js` | The "Dodo's mind" panel and map |
| `js/controls.js` | Camera orbit, taps and buttons |
| `js/util.js` | Small helpers |

## The dodo's AI

- **Needs:** food and energy drain over time (faster when running). Hunger, tiredness and curiosity compete as scored options (utility AI); the highest score wins, with a small bonus for sticking with the current plan.
- **Perception:** he only knows what he has seen within a few metres. The explored area and known landmarks build up on the mind-panel map.
- **Learning:**
  - which bushes grow berries, and roughly how fast each one regrows (running average of observed regrowth)
  - where naps are restful: palm shade recovers energy about twice as fast as open ground, and after comparing he prefers palms
  - that a thud from the sky means fruit: trust rises each time a noise leads to food and falls when it doesn't, and with high trust he runs to it
  - targets he can't reach are avoided for a while

## Controls

- Tap the ground to drop fruit; tap the dodo to pat him; drag to orbit, scroll or pinch to zoom.
- **Call dodo**, **Speed ×1/×3/×8** to watch him learn faster, **Wipe memory** to start his learning over.
