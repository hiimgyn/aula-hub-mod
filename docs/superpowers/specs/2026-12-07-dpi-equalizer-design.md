# DPI Settings: equalizer levels + polling knob

## Why
The DPI page should feel as good as Parameter Settings. The current horizontal bar also has a real bug: two levels with
the same value (e.g. L3 and L4 both 1600) put their dots on top of each other, so one can't be dragged.

## Approaches considered
- **A. Equalizer columns (picked):** one vertical column per level, in that level's LED colour, height = DPI on a log
  scale; drag the top to change, click to switch. Levels never overlap; the whole curve reads at a glance.
- B. Speedometer gauge with 6 coloured needles: matches the knobs, but equal values still overlap.
- C. "Real feel" (how far the cursor travels per inch of mouse movement): makes the numbers meaningful but can't be
  edited on its own, so it rides along under A as a readout line.

## Design
**Layout** (like Parameter): two cards side by side, DPI levels (about 2/3 width), Polling rate (about 1/3).

**DPI levels card**
- Header as now (icon, "DPI levels", subtitle).
- Chart: one column per level, same column grid as the level cards under it, so each column stands on its card.
  Track height about 160px, log scale from the input's min to max, fill and handle in the LED colour. The active level glows.
  While dragging, a bubble on the handle shows the live value; release types it into the level's own input (as now).
  Click without moving = switch to that level (clicks the app's card, as now).
- Level cards stay as the column feet: colour dot (still opens the colour picker), LEVEL n, the exact number (still
  typeable), X/Y toggle on the active one. New readout line under the number: `1 inch ≈ 83% of screen`
  (DPI / physical screen width; `2.9× screen` above 100%). A tooltip notes it assumes Windows pointer speed 6/11 with
  "Enhance pointer precision" off.
- The old horizontal bar goes away.

**Polling rate card**
- The Parameter knob, reused: `makeKnob` gets the item selector as a parameter so it can drive the app's
  `.select-item`s (active = `.active-select`). 7 stops, 125→8000Hz; click a label, drag, wheel, arrow keys.
- The app's dropdown/pills are hidden; the knob clicks them, as a user would.

## Not doing
- No new settings, no device writes other than the ones the app's own controls already make.
- Doesn't touch presets, profile header, or other pages.

## Left to the builder
Exact spacing/sizes, tick marks on the column scale, narrow-window fallback (cards may stack under 900px).
