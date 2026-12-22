# AULA Hub Mod

**English** | [Tiếng Việt](README.vi.md)

A new interface for **Aula Hub** (the software for AULA mice and keyboards): a modern layout, fully customizable light and dark themes, custom backgrounds and bundled fonts.

> [!IMPORTANT]
> - **Unofficial**, not affiliated with AULA.
> - **Visual changes only**: it does not touch drivers, firmware or how the app talks to your device. Every device setting is still applied by Aula Hub itself.
> - Built and tested on **Aula Hub 1.1.22**, **2.9.5**, **2.9.7** and **2.9.13**. Other Aula Hub versions **may not be supported**: if an app update breaks the interface, remove the mod or reinstall Aula Hub.
> - For **personal, non-commercial use**. See [LICENSE](LICENSE).

## Before / after

| Stock (Aula Hub 2.9.5) | With the mod |
|---|---|
| ![Device select, stock](docs/screenshots/stock-checkDevice.png) | ![Home, mod](docs/screenshots/mod-mouse-modHome.png) |
| **Device select**: device cards only | **Home**: your device, other devices, quick access, connection and battery status |
| ![Key Mapping, stock](docs/screenshots/stock-mouse-keySet.png) | ![Key Mapping, mod](docs/screenshots/mod-mouse-keySet.png) |
| **Key Mapping**: one long single-column list | **Key Mapping**: lines to each button on the 3D model, command search, command grid |
| ![DPI, stock](docs/screenshots/stock-mouse-dpiSet.png) | ![DPI, mod](docs/screenshots/mod-mouse-dpiSet.png) |
| **DPI**: a thin slider per level, a polling rate dropdown | **DPI**: an equalizer column per level, polling rate knob, real-feel readout |
| ![Parameters, stock](docs/screenshots/stock-mouse-metaSet.png) | ![Parameters, mod](docs/screenshots/mod-mouse-metaSet.png) |
| **Parameters**: rows of buttons | **Parameters**: knobs, sensor angle shown on the mouse, visual LOD and light effects |
| ![Shortcuts, stock](docs/screenshots/stock-mouse-macroSet.png) | ![Shortcuts, mod](docs/screenshots/mod-mouse-macroSet.png) |
| **Shortcut Commands**: just the names M1…M5 | **Shortcut Commands**: macro cards with key preview, action count and duration |
| ![Settings, stock](docs/screenshots/stock-setting.png) | ![Settings, mod](docs/screenshots/mod-setting.png) |
| Stock **Settings** | The mod's **Settings**: themes, presets, colors, background, fonts, backup |

### Light theme

| Home | Parameters | Settings |
|---|---|---|
| ![](docs/screenshots/mod-light-modHome.png) | ![](docs/screenshots/mod-light-metaSet.png) | ![](docs/screenshots/mod-light-setting.png) |

## Features

- **New app shell**: a sidebar with your device, its pages and onboard profiles; page headers; a home page with quick access and a device status ring (battery, charging, connection).
- **Dark / Light / Follow Windows themes**: each theme has its own fully editable colors and background. The sun/moon button in the title bar switches themes with a circular reveal animation.
- **Color presets** (Midnight Blue, Neon Violet, Toxic Green, Crimson, Amber, Cyan, Sakura, Mono), each with a light and a dark version; save your own.
- **Backgrounds**: the app's skin, a solid color, a gradient, or your own image / GIF / video (with dim, blur and saturation).
- **Bundled fonts**: Be Vietnam Pro, Inter, Nunito, Montserrat; work offline.
- **Corner radius, minimum font size, panel opacity, blur and glow** (glow and background are saved per theme).
- **Friendlier device pages**: key mapping on the 3D model, SSHS, knobs for parameters, macro cards with key preview; keyboard support (e.g. AG75 Ultra).
- **DPI page**: one equalizer column per level (drag to set, click to switch, equal values never overlap), a polling rate knob, and a "1 inch ≈ X% of screen" readout.
- **Aula Hub 2.9.5 pages** restyled too: Control Hub, Auto Switch, Cloud Community, Plugin market and the new Settings tabs.
- **Backup**: export/import a `.json` file, copy your config.
- Follows **the app's language** (English / Tiếng Việt).
- Styles load in `<head>`, so the app never flashes its stock look on start.

## Install

1. Download `AulaHubMod-Setup.exe` from [Releases](https://github.com/hiimgyn/aula-hub-mod/releases/latest) (or build it yourself, see below).
2. Run it. It finds your Aula Hub install folder (if not, click **Đổi thư mục** / *Change folder*).
3. Click **Cài mod** / *Install* (or **Cập nhật mod** / *Update* if already installed). Aula Hub is closed while installing.
4. Open Aula Hub. Customize it under **Settings → Theme Skin → AULA Mod**.

**Updates**: the mod checks [Releases](https://github.com/hiimgyn/aula-hub-mod/releases) at most once every 12 hours (a single read-only request to `api.github.com`). When a new version is out, the sidebar and the AULA Mod section show an **Update vX.Y.Z** button: click it to open the download page, then run the new `AulaHubMod-Setup.exe` and click **Cập nhật mod** / *Update*. The mod does not install silently, because the Aula Hub folder needs administrator rights.

**Uninstall**: run `AulaHubMod-Setup.exe` again and click **Gỡ mod** / *Remove*, or turn the mod off quickly with the switch in the AULA Mod section.

### What the installer does

- Backs up the original `resources\app.asar` as `app.asar.aula-mod-backup` (on first install).
- Adds `aula-mod.css`, `aula-mod.js` and the fonts to `app.asar`, plus one marked block at the end of `dist-electron/preload.mjs` that loads them into the app window. No other file is changed.
- Survives Aula Hub's in-app patches (hot updates, 2.9.7+): they replace the app's pages but not the preload, so the mod keeps loading. A full Aula Hub reinstall/update still removes it: run the installer again.
- After writing, verifies that every other file of the app is still **byte-for-byte identical** to the original.
- Refuses to install if the Aula Hub build enforces `app.asar` integrity checks (the mod would stop the app from starting).

## Build from source

Windows only (uses the `csc.exe` that ships with .NET Framework 4):

```powershell
powershell -NoProfile -File build.ps1                    # dev build, no update check
powershell -NoProfile -File build.ps1 -Version v1.2.3    # stamped with a version
# -> dist\AulaHubMod-Setup.exe
```

**Releasing**: push a `v*` tag (e.g. `git tag v1.2.3 && git push origin v1.2.3`). GitHub Actions (`.github/workflows/release.yml`) builds it and creates a Release with `AulaHubMod-Setup.exe`. Installed mods will show the update notice.

| Folder | Contents |
|---|---|
| `src/aula-mod.css`, `src/aula-mod.js` | The whole mod UI |
| `src/fonts/` | Bundled fonts (`.woff2`) and their OFL licenses |
| `installer/` | The installer (C#, WinForms) |
| `docs/screenshots/` | README screenshots |

## License

Personal, non-commercial use; visual changes only; no commitment to support newer Aula Hub versions. See [LICENSE](LICENSE).
Bundled fonts are under the SIL Open Font License 1.1 (`src/fonts/licenses/`).

"AULA" and "Aula Hub" are trademarks of their respective owners. For any issue, copyright concern or takedown request, please contact me via [GitHub Issues](https://github.com/hiimgyn/aula-hub-mod/issues) or hiimgyn@gmail.com.
