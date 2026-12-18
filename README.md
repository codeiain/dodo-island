# Dodo island

A small 3D virtual island with a dodo that has a simple AI of its own. Single static page, no build step: open `index.html` in a browser (three.js r128 loads from cdnjs).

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
