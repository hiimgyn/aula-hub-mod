# Home: Device Status as a thin ring

## Why
The Device Status card looked basic. The user wants simple colours, made modern by good motion. Picked from browser
mockups (`.superpowers/brainstorm/…/status-card-v3.html`, option B "Vòng mảnh").

## Approaches
- **B. Thin ring (picked):** a 3px ring around the mouse, battery % beside it with the device name and connection.
- A. Big odometer number + 20 segments; C. settings-style rows. Both shown, not picked.
- Implementation: only one sensible way. `renderHome` replaces the card's HTML whenever its string changes, so the
  battery value must stay out of that string, or every battery update redraws the ring from 0.

## Design
**Look** (monochrome text colour, accent only when charging, red only when low):
- Card keeps its `h3` title. Left: 3px ring (track = `--m-border`-like line, value = text colour, round cap), a
  "breathing" dot at the end of the arc. Inside: the app's own photo of the mouse (fallback: drawn mouse outline),
  floating 3px up and down.
- Right: battery as a large light-weight number (`46px`, weight 300) with a small `%`; device name; a status line
  with a live dot (green ping) and `connection · live`.

**Motion:**
- Ring draws in with a spring and the number counts up together when the card appears (`@starting-style`).
- Battery changes animate from the old value to the new one (registered custom properties `--p` / `--n` with a transition).
- Wireless: two thin outlines ripple out from the mouse every 3.2s. Wired: no ripples.
- Charging (`deviceInfo.isCharging`): an accent comet runs around the ring, the ring is tinted towards the accent,
  the live dot turns accent and the status reads "Charging" / "Đang sạc" (new string `charging`).
- Card lifts 3px on hover. Everything is turned off under `prefers-reduced-motion`.

**States:** wireless with a reading → as above. ≤20% → ring, dot and number in red. No reading yet → empty
ring, "—", `noBat` text. Wired → full ring at low opacity, plug icon instead of the number, "USB · no battery".

**Data flow:** battery %, charging and low are set on `#aula-mod-home` as `--m-pct` and `data-charging` /
`data-low`, outside the HTML string. The number is a CSS counter. So the HTML only changes on structural changes
(device, wired/wireless, reading/no reading).

## Not doing
Sidebar device card and header pill stay as they are. No new data beyond `isCharging`.

## Left to the builder
Exact sizes so it fits the current card height. Easing curves as in the mockup.
