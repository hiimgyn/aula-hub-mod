# Home Status Ring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Home "Device Status" card body with the thin battery ring (option B) and its motion.

**Architecture:** `renderHome` (`src/aula-mod.js` ~line 795) keeps building the card's HTML, but without the battery
value; a small `statusVars()` sets `--m-pct`, `data-charging`, `data-low` on `#aula-mod-home` on every render. CSS
(`src/aula-mod.css`, Home section ~line 448) draws the ring, counter and motion from those.

**Tech Stack:** DOM JS + CSS in the Aula Hub page (Chromium 144: `@property`, `@starting-style`, `linear()` easing).

**Spec:** `docs/superpowers/specs/2026-12-07-status-ring-design.md`

## Global Constraints

- Colours: text colour only; `--m-accent` only while charging; `#ef4444` only at ≤20%.
- The HTML string passed to `setHtml(home, …)` must not contain the battery %, the charging flag or the "ago" time
  of a live device, so a battery update never recreates the card.
- New strings in both `en` and `vi`: `charging: 'Charging'` / `'Đang sạc'`.
- `prefers-reduced-motion: reduce` disables every animation and transition added here.
- Real mouse attached: no `fakehid.js`; read-only checks.

## Review Focus

1. Battery value changes (e.g. 81→80) while Home is open: ring and number slide, card is not recreated.
2. Wired device (USB): no ripples, plug icon, "USB · no battery".
3. No battery reading yet: empty ring and "—", no NaN in the counter.
4. Switching to another device from Home: ring animates to the new device's value.
5. `isCharging` arrives as the string `"false"`/`"true"` (seen live), not a boolean.

---

### Task 1: Ring card + motion

**Files:**
- Modify: `src/aula-mod.js` — `renderHome` status card markup (~line 883-888), strings (~184, ~203)
- Modify: `src/aula-mod.css` — replace `.mh-smain/.mh-bigbat/.mh-sfoot/.mh-usb` rules (~448-467) with `.mh-ring*`

**Interfaces:**
- Produces: `#aula-mod-home` style `--m-pct: <0-100 integer>`; attributes `data-charging` (present when charging),
  `data-low` (present when ≤20), `data-nobat` (no reading).
- Markup: `.mh-status > h3 + .mh-ring(svg .t .v .comet .cap) + .mh-ring-m(.rip ×2 (wireless only), img|svg) + .mh-stxt(.mh-num(.mh-cnt + small %) | plug, b name, small.mh-st(.mh-live + text))`.

- [ ] **Step 1: Check (fails now):** `node cdp.mjs evalfile tr1.js` on Home, asserting
  `{ ring: !!document.querySelector('#aula-mod-home .mh-ring'), pctVar: getComputedStyle(home).getPropertyValue('--m-pct').trim() === '81', count: getComputedStyle(home.querySelector('.mh-cnt'),'::before').content === '"81"' (after 2 s), htmlHasPct: home._h?.includes('81%') === false }`.
  Expected now: `ring:false`.
- [ ] **Step 2:** Implement markup + `statusVars(bat, charging, wired)` + CSS per spec (mockup v3 option B values: ring 132px, stroke 3, r 45, `--spring` easing, ripples 3.2s, comet dash 14, float 4s).
- [ ] **Step 3: Verify:** tr1.js → `ring:true, pctVar:true, count:true, htmlHasPct:false`. Screenshot Home.
- [ ] **Step 4: Verify no re-render on value change:** keep a reference to `.mh-ring`, set `--m-pct` path by
  writing `localStorage['aula-mod:battery']` for the device to 80 and calling the mod's render (or waiting for its
  tick), then confirm the same node is still connected and the counter reads 80; restore 81 afterwards.
- [ ] **Step 5: Verify states via attributes only (no device change):** toggle `data-charging` / `data-low` /
  `data-nobat` on `#aula-mod-home` in DevTools and screenshot each; remove them after.
- [ ] **Step 6:** Language VI→EN live check of "Đang sạc"/"Charging"; `build.ps1` succeeds.
