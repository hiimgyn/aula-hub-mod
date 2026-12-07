# DPI Equalizer + Polling Knob Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** DPI Settings gets per-level equalizer columns (with a "real feel" readout) and a polling-rate knob, laid out as two cards like Parameter Settings.

**Architecture:** Everything is mod UI drawn over the app's own controls in `src/aula-mod.js` + `src/aula-mod.css`. Every change to the device still goes through the app's own elements (typing into a level's input, clicking a level card, clicking a polling `.select-item`), exactly as the current code does.

**Tech Stack:** plain DOM JS + CSS injected into the Aula Hub Electron page. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-07-dpi-equalizer-design.md`

## Global Constraints

- No device writes other than those the app's own controls make; verification restores any value it changes.
- The real AULA-X5 Ultra is connected: never load `fakehid.js`.
- Strings in both `en` and `vi` tables of `T()`; texts that must follow a language switch go through CSS vars set in the `tips()`-adjacent block (`aula-mod.js` ~line 935).
- Dev loop: Aula Hub started with `--remote-debugging-port=9222`; `node inject.mjs` (scratchpad) reloads the page with local `src/`; navigate by clicking the sidebar (`clk.js` = Parameter, `clk2.js` = DPI), not `router.push`.

## Review Focus

1. Two levels with the same DPI: both columns must be independently draggable (the bug this replaces).
2. A level count other than 6 (e.g. 4 or 8): columns and cards must stay aligned one-to-one.
3. Locked/disabled level (`.is-lock.aula-disabled`): its column must not be draggable.
4. Language switch EN↔VI while on the page: header, subtitle and readout follow without reload.
5. Polling rates the device doesn't list (fewer than 7 items): the knob shows only the app's items.

---

### Task 1: Polling-rate knob + two-card layout

**Files:**
- Modify: `src/aula-mod.js` — `makeKnob` (~line 546), `paramFrame` (~line 614); new `pollFrame` driven from the same place `dpiFrame` is kicked (~line 942)
- Modify: `src/aula-mod.css` — DPI section (~lines 618-790)

**Interfaces:**
- Produces: `makeKnob(c, sel = { item: '.aula-segment-item', on: 'is-select-seg' })`; existing callers unchanged.
- Produces: CSS grid on `.dpi-info-template > .flex-1`: column 1 = `.aula-mod-dpibar` + `.dpi-info-content` (rows 1-2), column 2 = `.w-216px` (spans both rows), `grid-template-columns: minmax(0, 2fr) minmax(240px, 1fr)`; stacks to one column under 900px.

- [ ] **Step 1:** Generalise `makeKnob`'s `items()` / active check to `sel`. Mount a knob in `.dpi-info-template .w-216px` with `{ item: '.select-item', on: 'active-select' }`; hide `.aula-select` (`display:none`, `.click()` still works). Card header via existing title `::before`/`::after` rules.
- [ ] **Step 2: Verify** (inject, open DPI via sidebar):
  `node cdp.mjs eval "[document.querySelectorAll('.w-216px .aula-mod-knob .lbl button').length, document.querySelector('.w-216px .aula-mod-knob .cap').textContent]"`
  Expected: `[7, "1000Hz"]` (item count = app's `.select-item` count). Screenshot: knob card to the right of the DPI card.
- [ ] **Step 3: Verify write path, then restore:** click the `2000Hz` knob label, confirm `.select-item.active-select` text is `2000Hz`, click `1000Hz` back, confirm restored.
- [ ] **Step 4:** Parameter page screenshot unchanged (debounce/sleep knobs still work: label count 6/7 as before).

### Task 2: Equalizer columns replace the horizontal bar

**Files:**
- Modify: `src/aula-mod.js` — `dpiFrame` / drag handlers (~lines 472-527), strings (~lines 181, 200), CSS vars (~line 935)
- Modify: `src/aula-mod.css` — `.aula-mod-dpibar` block (~lines 731-745) and DPI card rules

**Interfaces:**
- Consumes: Task 1 grid (dpibar sits directly above `.dpi-info-content` in column 1).
- Produces: `dpiBar` inner structure `header`, `p.status-subtitle`, `.cols > .col[data-i] > (.trk > .fill + button.h > span)`; `.col` uses `--p` (0-100, log %) and `--c` (LED colour); `.col.on` = active, `.col.drag` = dragging, `.col.lock` = disabled.
- Produces: `feel(dpi) -> string`: `p = dpi / (screen.width * devicePixelRatio)`; `p < 1 ? Math.round(p*100) + '%' : p.toFixed(1).replace(/\.0$/,'') + '×'`, rendered as `T('feel').replace('{v}', …)`; en `'1 inch ≈ {v} screen'`, vi `'1 inch ≈ {v} màn hình'`; tooltip `T('feelTip')`: en `'Assumes Windows pointer speed 6/11 with Enhance pointer precision off'`, vi `'Tính với tốc độ con trỏ Windows 6/11 và tắt Enhance pointer precision'`.

- [ ] **Step 1:** Columns: `.cols` uses `grid-auto-flow: column; grid-auto-columns: minmax(0,1fr)` with the same gap as `.dpi-info-content` (which gets the same auto-flow, so N columns always sit on N cards). Track ~160px, log scale over the input's `aria-valuemin`/`aria-valuemax` (existing `dpiRange`). Vertical drag: `t = 1 - (clientY - trk.top) / trk.height`, then the existing log/step rounding. Bubble on the handle shows the live value only while `.drag`. Click without move = existing card click. Locked level: no drag.
- [ ] **Step 2:** Readout line appended to each `.dpi-item` as a mod-owned `<i class="aula-mod-feel">` after `.dpi-content` (re-appended in `dpiFrame` if Vue drops it), text from `feel()`, `title` = tooltip. Remove the old horizontal `.track/.fill/em` CSS.
- [ ] **Step 3: Verify layout** (inject, DPI via sidebar):
  `node cdp.mjs eval "(()=>{const c=[...document.querySelectorAll('.aula-mod-dpibar .col')].map(e=>Math.round(e.getBoundingClientRect().left)),d=[...document.querySelectorAll('.dpi-item')].map(e=>Math.round(e.getBoundingClientRect().left));return [c.length===d.length, c.every((x,i)=>Math.abs(x-d[i])<=1), [...document.querySelectorAll('.aula-mod-feel')].map(e=>e.textContent)]})()"`
  Expected: `[true, true, [... one readout per level ...]]`; L3 and L4 (both 1600) show the same readout and two separate handles.
- [ ] **Step 4: Verify drag maths without changing the device:** pointerdown on L4's handle, pointermove up 40px, read the bubble (higher than 1600), pointermove back to start, pointerup; confirm L4's input still `1600`.
- [ ] **Step 5:** Switch language to VI and back (mod settings), confirm header/subtitle/readout text change live. Screenshot DPI + Parameter pages.
- [ ] **Step 6:** `powershell -NoProfile -File build.ps1` builds; user decides on install/commit.
