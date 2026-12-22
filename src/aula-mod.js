/* AULA Hub Mod — new UI shell over the unchanged app engine.
   Touches: CSS variables / data-* attributes on <html>, one background layer, one settings panel, a search box over
   Key Mapping commands, last-seen battery badges, title-bar tooltips (title -> data-mod-tip), the shell (#aula-mod-shell:
   sidebar + header replacing the app's tool bar) and home dashboard (#aula-mod-home) layers, and a runtime "modHome"
   child route per device layout.
   Network: only GET api.github.com/repos/<repo>/releases/latest, at most every 12 h, to show an update notice.
   Never touches: window.electronAPI, WebHID, device code, or any app file on disk. App state is only read.
   App interaction is limited to clicks a user could make (card, tab, device entry, Settings, Theme Mode) and router navigation. */
(() => {
  if (window.__aulaMod) return
  window.__aulaMod = true

  const KEY = 'aula-mod:v1'
  const PRESETS_KEY = 'aula-mod:presets'
  // filled in by build.ps1 (release tag, GitHub repo); left as is in dev builds, which never check for updates
  const VERSION = '__MOD_VERSION__', REPO = '__MOD_REPO__', UPD_KEY = 'aula-mod:update'
  const DEFAULTS = {
    enabled: true,
    name: '',                   // shown in the home greeting
    mode: 'dark',               // 'dark' | 'light' | 'system' (follows Windows)
    radius: 12,                 // px
    font: '"Segoe UI Variable Text", "Segoe UI", sans-serif',
    scale: 13,                  // minimum root font px (app default is 12)
    // one full palette per theme, each edited on its own
    dark: {
      accent: '#4c7dff', text: '#ebedf2', surface: '#111217',
      surfaceAlpha: 78,         // %
      blur: 16,                 // px, panel backdrop blur
      glow: true,
      bgType: 'app',            // 'app' | 'color' | 'aurora' (soft gradient) | 'media'
      bgColor: '#0c0d10', bgFit: 'cover', bgDim: 62, bgBlur: 3, bgSat: 85,
    },
    light: {
      accent: '#2563eb', text: '#1c1f26', surface: '#ffffff', surfaceAlpha: 86, blur: 16, glow: true,
      bgType: 'aurora', bgColor: '#e4ebfa', bgFit: 'cover', bgDim: 0, bgBlur: 3, bgSat: 100,
    },
  }
  const MODES = ['dark', 'light', 'system']
  const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255] }
  const isDark = h => { const [r, g, b] = hexRgb(h); return 0.299 * r + 0.587 * g + 0.114 * b < 128 }
  const mix = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v * t + hexRgb(b)[i] * (1 - t)).toString(16).padStart(2, '0')).join('')
  // a preset is an accent family: its dark palette is hand-tuned, its light one is tinted from the (deeper) light accent
  const preset = (accent, dark, la) => ({ dark: { accent, ...dark },
    light: { accent: la, surface: mix(la, '#ffffff', .03), text: mix(la, '#1a1d24', .1), bgColor: mix(la, '#eef0f4', .1) } })
  const BUILTIN = {
    'Midnight Blue': preset('#4c7dff', { surface: '#111217', text: '#ebedf2', bgColor: '#0c0d10' }, '#2563eb'),
    'Neon Violet':   preset('#a855f7', { surface: '#140f1d', text: '#efe9f7', bgColor: '#0d0912' }, '#9333ea'),
    'Toxic Green':   preset('#22c55e', { surface: '#0f1512', text: '#e8f2ec', bgColor: '#080c0a' }, '#16a34a'),
    'Crimson':       preset('#ef4444', { surface: '#170f10', text: '#f4e9ea', bgColor: '#0e0809' }, '#dc2626'),
    'Amber':         preset('#f59e0b', { surface: '#16130d', text: '#f5efe4', bgColor: '#0d0b07' }, '#d97706'),
    'Cyan':          preset('#06b6d4', { surface: '#0e1517', text: '#e6f2f4', bgColor: '#070c0d' }, '#0891b2'),
    'Sakura':        preset('#f472b6', { surface: '#1a1016', text: '#f7e9f1', bgColor: '#100a0e' }, '#db2777'),
    'Mono':          preset('#e5e7eb', { surface: '#141414', text: '#e5e5e5', bgColor: '#0a0a0a' }, '#27272a'),
  }
  const FONTS = {
    // bundled with the mod, full Vietnamese support
    'Be Vietnam Pro': '"Be Vietnam Pro", "Segoe UI", sans-serif',
    'Inter': '"Inter Variable", "Segoe UI", sans-serif',
    'Nunito': '"Nunito Variable", "Segoe UI", sans-serif',
    'Montserrat': '"Montserrat Variable", "Segoe UI", sans-serif',
    'Segoe UI Variable': '"Segoe UI Variable Text", "Segoe UI", sans-serif',
    'Bahnschrift': 'Bahnschrift, "Segoe UI", sans-serif',
    'Segoe UI': '"Segoe UI", sans-serif',
    'Arial': 'Arial, sans-serif',
    'Consolas (mono)': 'Consolas, monospace',
    'App default': '"PingFang SC", "Microsoft YaHei", sans-serif',
  }

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const PAL = DEFAULTS.dark   // palette keys and their types
  const ok = (v, d) => typeof v === typeof d && (typeof d !== 'string' || d[0] !== '#' || /^#[0-9a-f]{6}$/i.test(v))
  const clean = (o, d) => Object.fromEntries(Object.keys(d).map(k => [k, o && ok(o[k], d[k]) ? o[k] : d[k]]))
  // settings, a config file or a user preset -> a complete, type-checked settings object (unknown keys dropped)
  function fromStored(o) {
    o = o && typeof o === 'object' ? o : {}
    if (!o.dark && Object.keys(PAL).some(k => k in o)) {
      const slot = /^#[0-9a-f]{6}$/i.test(o.surface) && !isDark(o.surface) ? 'light' : 'dark'
      o = { ...o, mode: slot, [slot]: o }
    }
    const s = { ...clean(o, DEFAULTS), dark: clean({ ...DEFAULTS.dark, ...o.dark }, PAL), light: clean({ ...DEFAULTS.light, ...o.light }, PAL) }
    if (!MODES.includes(s.mode)) s.mode = DEFAULTS.mode
    return s
  }
  let S = fromStored(load(KEY, {}))
  const sysDark = matchMedia('(prefers-color-scheme: dark)')
  const curMode = () => S.mode === 'system' ? (sysDark.matches ? 'dark' : 'light') : S.mode
  const P = () => S[curMode()]   // palette of the theme on screen

  // ---------- media background (IndexedDB, survives restarts) ----------
  const idb = () => new Promise((res, rej) => {
    const r = indexedDB.open('aula-mod', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
  const idbDo = async (mode, fn) => {
    const db = await idb()
    return new Promise((res, rej) => {
      const tx = db.transaction('files', mode)
      const q = fn(tx.objectStore('files'))
      tx.oncomplete = () => res(q?.result)
      tx.onerror = () => rej(tx.error)
    })
  }
  const media = { dark: null, light: null }   // { url, kind } per theme
  const mediaKey = m => m === 'light' ? 'bg-light' : 'bg'
  async function loadMedia() {
    for (const m of ['dark', 'light']) {
      const f = await idbDo('readonly', s => s.get(mediaKey(m))).catch(() => null)
      if (media[m]) URL.revokeObjectURL(media[m].url)
      media[m] = f ? { url: URL.createObjectURL(f), kind: f.type?.startsWith('video/') ? 'video' : 'img' } : null
    }
  }

  // ---------- apply ----------
  const onColor = h => { const [r, g, b] = hexRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '#111' : '#fff' }

  function apply() {
    const root = document.documentElement
    if (!S.enabled) {
      delete root.dataset.mod; delete root.dataset.modBg; delete root.dataset.modMode
      for (const p of [...root.style]) if (p.startsWith('--m-')) root.style.removeProperty(p)
      document.getElementById('aula-mod-bg')?.remove()
      return
    }
    const p = P(), md = media[curMode()]
    const [r, g, b] = hexRgb(p.accent), [sr, sg, sb] = hexRgb(p.surface)
    const v = {
      '--m-accent': p.accent,
      '--m-on-accent': onColor(p.accent),
      '--m-glow': p.glow ? `0 4px 16px rgba(${r},${g},${b},.35)` : 'none',
      '--m-glow-k': p.glow ? 1 : 0,   // scales every other accent glow
      '--m-text': p.text,
      '--m-surface': `rgba(${sr},${sg},${sb},${p.surfaceAlpha / 100})`,
      '--m-surface-solid': p.surface,
      '--m-blur': p.blur + 'px',
      '--m-radius': S.radius + 'px',
      '--m-font': S.font,
      '--m-scale': S.scale + 'px',
      '--m-bg-color': p.bgColor,
      '--m-bg-fit': p.bgFit,
      '--m-bg-filter': `brightness(${1 - p.bgDim / 100}) blur(${p.bgBlur}px) saturate(${p.bgSat}%)`,
    }
    for (const k in v) root.style.setProperty(k, v[k])
    root.dataset.mod = ''
    root.dataset.modMode = curMode()
    root.dataset.modBg = p.bgType === 'media' && !md ? 'color' : p.bgType

    let layer = document.getElementById('aula-mod-bg')
    if (root.dataset.modBg === 'app') { layer?.remove(); return }
    if (!document.body) return   // early call from <head>: boot() adds the layer
    if (!layer) { layer = document.createElement('div'); layer.id = 'aula-mod-bg'; document.body.prepend(layer) }
    const want = root.dataset.modBg === 'media' ? md.kind : null
    const cur = layer.firstElementChild
    if (!want) { cur?.remove(); return }
    if (cur?.tagName.toLowerCase() === want && cur.src === md.url) return
    const el = document.createElement(want)
    if (want === 'video') Object.assign(el, { muted: true, loop: true, autoplay: true, playsInline: true })
    el.src = md.url
    layer.replaceChildren(el)
  }

  // layout changes resize the content; let the app's 3D view re-fit (same event a window resize sends)
  let lastLayout = null
  const refit = () => { if (S.enabled !== lastLayout) { lastLayout = S.enabled; dispatchEvent(new Event('resize')) } }
  // ---------- language: follows the app's own (Vietnamese or English; English for its other languages) ----------
  const STR = {
    en: {
      sub: 'Colors, background and layout for the whole app. Visual only — device settings are never touched.',
      light: 'Light', dark: 'Dark', system: 'Windows', themes: 'Themes', active: 'In use', themesHint: 'Click a theme to use and edit it — each keeps its own colours and background. The sun/moon in the title bar switches too.',
      general: 'General',
      presets: 'Presets', presetName: 'New preset name', save: 'Save', rclick: 'Right-click to delete',
      colors: 'Colors', accent: 'Accent', text: 'Text', surface: 'Panels', surfaceAlpha: 'Panel opacity', blur: 'Panel blur', glow: 'Glow',
      bg: 'Background', bgApp: 'App skin', bgColor: 'Solid', bgMedia: 'Image', color: 'Color', fileOk: 'File selected', noFile: 'No file yet',
      pick: 'Choose image/GIF/video…', remove: 'Remove', fit: 'Fit', cover: 'Cover', contain: 'Contain', fill: 'Stretch',
      bgDim: 'Dim', bgBlur: 'Blur', bgSat: 'Saturation', appHint: 'Pick an image under “Background Skin” below.',
      shape: 'Shape & type', radius: 'Corner radius', scale: 'Min. font size', font: 'Font',
      backup: 'Backup', exportFile: 'Export .json', importFile: 'Import .json', copy: 'Copy config', copied: 'Copied ✓',
      reset: 'Reset', bad: 'Invalid file', imported: 'Imported ✓', search: 'Search commands…', kbHint: 'Pick a mouse button above, then press a key to assign it', pickBtn: 'Pick a mouse button above first, then a command for it',
      noMacro: 'No shortcut commands yet: create one in Shortcut Commands first', emptyMacro: '{m} has no actions yet, so it was not assigned (the button would stop working): record it first', openMacro: 'Record it', dpiLevels: 'DPI levels', dpiLevel: 'Level', dpiSub: 'Drag a column to change a level, click it to switch', pollSub: 'How often the mouse reports to the PC', feel: '1 inch ≈ {v} screen', feelTip: 'Assumes Windows pointer speed 6/11 with Enhance pointer precision off', editMacros: 'Edit shortcut commands', steps: '{n} actions', empty: 'empty', macroEmpty: 'No actions yet', pressKey: 'Press a key', macroHint: 'No actions yet. Press Start Recording and type, or insert a key below.', cta: 'Customize  →',
      hello: 'Hello', homeSub: 'Manage your AULA devices, customize your experience.', home: 'Home', live: 'live', settings: 'Settings',
      qKeys: 'Key Mapping', qKeysSub: 'Buttons & bindings', qDpi: 'DPI', qDpiSub: 'Levels & polling rate', qMacro: 'Shortcuts', qMacroSub: 'Macros & commands',
      qParams: 'Parameters', qParamsSub: 'LOD, debounce, sleep', quick: 'Quick Access', status: 'Device Status', bat: 'Battery', connected: 'Connected',
      noBat: 'Open it once to read', usb: 'USB', noBatt: 'No battery', noDevice: 'No device connected', charging: 'Charging', yourName: 'Your name', bgAurora: 'Gradient', wake: 'Plug it in or wake it up',
      devTitle: 'Choose a device', now: 'just now', min: 'min ago', hr: 'h ago', day: 'd ago', update: 'Update {v}', updateTip: 'A new version of the mod is out: open the download page',
    },
    vi: {
      sub: 'Màu sắc, hình nền và bố cục của toàn bộ app. Chỉ thay đổi giao diện — cài đặt thiết bị không bị ảnh hưởng.',
      light: 'Sáng', dark: 'Tối', system: 'Theo Windows', themes: 'Chủ đề', active: 'Đang dùng', themesHint: 'Bấm vào một chủ đề để dùng và chỉnh nó — mỗi chủ đề giữ màu và hình nền riêng. Nút mặt trời/mặt trăng trên thanh tiêu đề cũng đổi được.',
      general: 'Chung',
      presets: 'Preset', presetName: 'Tên preset mới', save: 'Lưu', rclick: 'Chuột phải để xóa',
      colors: 'Màu sắc', accent: 'Màu nhấn', text: 'Màu chữ', surface: 'Màu khung', surfaceAlpha: 'Độ đặc khung', blur: 'Làm mờ khung', glow: 'Hiệu ứng phát sáng',
      bg: 'Hình nền', bgApp: 'Skin của app', bgColor: 'Màu trơn', bgMedia: 'Ảnh', color: 'Màu nền', fileOk: 'Đã chọn tệp', noFile: 'Chưa có tệp',
      pick: 'Chọn ảnh/GIF/video…', remove: 'Xóa', fit: 'Kiểu hiển thị', cover: 'Phủ kín', contain: 'Vừa khung', fill: 'Kéo giãn',
      bgDim: 'Làm tối', bgBlur: 'Làm mờ', bgSat: 'Độ bão hòa', appHint: 'Chọn ảnh ở mục “Background Skin” bên dưới.',
      shape: 'Hình dạng & chữ', radius: 'Bo góc', scale: 'Cỡ chữ tối thiểu', font: 'Font',
      backup: 'Sao lưu', exportFile: 'Xuất file .json', importFile: 'Nhập file .json', copy: 'Copy mã cấu hình', copied: 'Đã copy ✓',
      reset: 'Mặc định', bad: 'File không hợp lệ', imported: 'Đã nhập ✓', search: 'Tìm lệnh…', kbHint: 'Chọn nút chuột ở trên, rồi bấm một phím để gán', pickBtn: 'Chọn một nút chuột ở trên trước, rồi chọn lệnh cho nút đó',
      noMacro: 'Chưa có lệnh tắt nào: tạo trong Shortcut Commands trước', emptyMacro: '{m} chưa có thao tác nào nên không gán (nút sẽ bị chết): ghi macro trước', openMacro: 'Ghi macro', dpiLevels: 'Các mức DPI', dpiLevel: 'Mức', dpiSub: 'Kéo cột để đổi mức, bấm để chuyển mức', pollSub: 'Số lần chuột báo về máy tính mỗi giây', feel: '1 inch ≈ {v} màn hình', feelTip: 'Tính với tốc độ con trỏ Windows 6/11 và tắt Enhance pointer precision', editMacros: 'Sửa lệnh tắt', steps: '{n} thao tác', empty: 'trống', macroEmpty: 'Chưa có thao tác', pressKey: 'Nhấn phím', macroHint: 'Chưa có thao tác. Bấm Start Recording rồi gõ phím, hoặc chèn phím ở dưới.', cta: 'Tùy chỉnh  →',
      hello: 'Xin chào', homeSub: 'Quản lý thiết bị AULA, tùy biến theo cách của bạn.', home: 'Trang chủ', live: 'trực tiếp', settings: 'Cài đặt',
      qKeys: 'Gán phím', qKeysSub: 'Nút & chức năng', qDpi: 'DPI', qDpiSub: 'Mức DPI & tần số', qMacro: 'Phím tắt', qMacroSub: 'Macro & lệnh',
      qParams: 'Thông số', qParamsSub: 'LOD, debounce, ngủ', quick: 'Truy cập nhanh', status: 'Trạng thái thiết bị', bat: 'Pin', connected: 'Đã kết nối',
      noBat: 'Mở 1 lần để đọc pin', usb: 'USB', noBatt: 'Không dùng pin', noDevice: 'Chưa có thiết bị nào', charging: 'Đang sạc', yourName: 'Tên của bạn', bgAurora: 'Dải màu', wake: 'Cắm dây hoặc đánh thức thiết bị',
      devTitle: 'Chọn thiết bị', now: 'vừa xong', min: 'phút trước', hr: 'giờ trước', day: 'ngày trước', update: 'Bản mới {v}', updateTip: 'Đã có bản mod mới: mở trang tải về',
    },
  }
  const appLang = () => document.querySelector('#app')?.__vue_app__?.config.globalProperties.$pinia?.state.value.aula?.language ?? load('aula-store', {}).language
  const T = k => (STR[appLang()] || STR.en)[k] ?? STR.en[k]

  // ---------- update check: reads the mod's latest GitHub release at most every 12 h; installing stays the user's choice ----------
  const ver = v => String(v).replace(/^v/i, '').split('.').map(n => parseInt(n) || 0)
  const newer = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
  const update = () => { const u = load(UPD_KEY, null); return u && /^https:\/\/github\.com\//.test(u.url) && newer(u.tag, VERSION) ? u : null }
  const openUpdate = () => { const u = update(); if (u) window.open(u.url) }   // the app hands https links to the default browser
  async function checkUpdate() {
    if (VERSION.startsWith('__') || Date.now() - (load(UPD_KEY, null)?.t || 0) < 12 * 36e5) return
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
      if (!r.ok) return
      const j = await r.json()
      save(UPD_KEY, { t: Date.now(), tag: String(j.tag_name), url: String(j.html_url) })
      renderHome(); render()
    } catch {}
  }

  // ---------- small UI helpers living next to app markup (attributes/elements the app doesn't manage) ----------
  // Key Mapping: search box on top of the command list
  const search = document.createElement('input')
  search.type = 'search'; search.className = 'aula-mod-search'
  for (const t of ['keydown', 'keyup', 'keypress']) search.addEventListener(t, e => e.stopPropagation())
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  function filterCommands() {
    const box = search.parentElement
    if (!box) return
    const q = norm(search.value.trim())
    let title = null, any = false
    const close = () => title?.toggleAttribute('data-mod-hide', !!q && !any)
    for (const el of box.children) {
      if (el.classList.contains('menu-content-title')) { close(); title = el; any = false }
      else if (el.classList.contains('menu-content-subtitle')) {
        const show = !q || norm(el.textContent).includes(q)
        el.toggleAttribute('data-mod-hide', !show); any ||= show
      }
    }
    close()
  }
  search.addEventListener('input', filterCommands)

  // Key Mapping -> Keyboard: the app's text list as a full-size 108-key keyboard (the list itself is hidden).
  // A key clicks the app's own list entry, matched by its English label or, in other app languages, by its position in
  // the list. The media keys are entries of the app's System list: switch there, click, switch back.
  const KB_LIST = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890', ...Array.from({ length: 12 }, (_, i) => 'F' + (i + 1)),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0, '.', 'Lock', '/', '*', '-', '+', 'Enter'].map(k => 'Num ' + k),
    ...'`-=[]\;\',./'.split(''), 'Enter', 'Esc', 'Back Space', 'Tab', 'Space', 'CapsLock', 'PrintScreen', 'ScrollLock', 'Pause',
    'Insert', 'Home', 'PageUp', 'Delete', 'End', 'PageDown', 'L-Ctrl', 'L-Shift', 'L-Alt', 'L-Win', 'R-Ctrl', 'R-Shift', 'R-Alt', 'R-Win', '↑', '↓', '←', '→']
  const KB_SYS = { 'Volume +': 14, 'Volume -': 15, 'Mute': 16, 'Play/Pause': 22 }   // positions in the System list
  // rows: label[~width[~height]], "~w" alone is a gap, "_" stands for a space in the label
  const KB_ROWS = [
    'Esc ~1 F1 F2 F3 F4 ~.5 F5 F6 F7 F8 ~.5 F9 F10 F11 F12 ~.25 PrintScreen ScrollLock Pause ~.25 Mute Volume_- Volume_+ Play/Pause',
    '` 1 2 3 4 5 6 7 8 9 0 - = Back_Space~2 ~.25 Insert Home PageUp ~.25 Num_Lock Num_/ Num_* Num_-',
    'Tab~1.5 Q W E R T Y U I O P [ ] \~1.5 ~.25 Delete End PageDown ~.25 Num_7 Num_8 Num_9 Num_+~1~2',
    'CapsLock~1.75 A S D F G H J K L ; \' Enter~2.25 ~3.5 Num_4 Num_5 Num_6',
    'L-Shift~2.25 Z X C V B N M , . / R-Shift~2.75 ~1.25 ↑ ~1.25 Num_1 Num_2 Num_3 Num_Enter~1~2',
    'L-Ctrl~1.25 L-Win~1.25 L-Alt~1.25 Space~6.25 R-Alt~1.25 R-Win~1.25 Menu~1.25 R-Ctrl~1.25 ~.25 ← ↓ → ~.25 Num_0~2 Num_.',
  ]
  const KB_SHORT = { 'Back Space': 'Backspace', CapsLock: 'Caps Lock', PrintScreen: 'PrtSc', ScrollLock: 'ScrLk', Insert: 'Ins', PageUp: 'PgUp',
    Delete: 'Del', PageDown: 'PgDn', 'Num Lock': 'Num', 'Volume -': 'Vol −', 'Volume +': 'Vol +', 'Play/Pause': '⏯', Space: '', 'Num Enter': 'Enter' }
  const kb = document.createElement('div')
  kb.className = 'aula-mod-kb'
  kb.innerHTML = KB_ROWS.map((row, r) => { let x = 0; const y = r ? r + .5 : 0
    return row.split(' ').map(t => { const [l, w = 1, h = 1] = t.split('~'), at = x; x += +w
      if (!l) return ''
      const label = l.replace(/_/g, ' '), d = KB_SHORT[label] ?? label.replace(/^[LR]-|^Num (?=.)/, '')
      return `<button data-l="${esc(label)}" ${label === 'Menu' ? 'disabled' : ''} class="${label in KB_SYS ? 'media' : ''}"
        style="--x:${at};--y:${y};--w:${w};--h:${h}">${esc(d)}</button>` }).join('') }).join('')
  const kbItems = () => [...document.querySelectorAll('.key-set-content .menu-content .menu-content-subtitle')]
  const kbHeads = () => document.querySelectorAll('.key-set-content .menu-header-item')
  const kbEntry = (items, l, list = KB_LIST) => items.find(e => e.textContent.trim() === l) || items[Array.isArray(list) ? list.indexOf(l) : list[l]]
  let kbWas = false
  function syncKeyboard() {
    const menu = document.querySelector('.key-set-content .menu-content')
    const on = !!(S.enabled && menu && location.hash.startsWith('#/mouse') && kbHeads()[1]?.classList.contains('active-fn-type'))
    document.querySelector('.key-set-content')?.toggleAttribute('data-mod-kb', on)
    if (on !== kbWas) { kbWas = on; setTimeout(() => dispatchEvent(new Event('resize')), 0) }   // the 3D view is hidden on this tab: let it re-fit
    // light up, in the lists too, the command the selected mouse button has now
    const cur = document.querySelector('.key-set-content .top-tab-item.active-key .fn-name')?.textContent.trim()
    for (const el of kbItems()) el.toggleAttribute('data-mod-on', !!cur && el.textContent.trim() === cur)
    syncNote(menu); syncMacroBar(menu)
    if (!on) { kb.remove(); return }
    if (kb.parentElement !== menu) menu.prepend(kb)
    kb.dataset.hint = T('kbHint')
    // light up the function the selected mouse button has now
    const fn = document.querySelector('.key-set-content .top-tab-item.active-key .fn-name')?.textContent.trim()
    const items = kbItems()
    for (const b of kb.children) b.classList.toggle('on', !!fn && !(b.dataset.l in KB_SYS) && kbEntry(items, b.dataset.l)?.textContent.trim() === fn)
  }
  // a line in the panel saying why a click on a command does nothing: no button picked, or the macro is empty / missing
  const note = document.createElement('div'); note.className = 'aula-mod-note'
  let emptyMacro = ''
  const macroTab = () => kbHeads()[2]?.classList.contains('active-fn-type')
  const macros = () => document.querySelector('#app')?.__vue_app__?.config.globalProperties.$pinia?._s.get('aula')?.getProductMacroList || []
  function syncNote(menu) {
    let msg = '', link = false
    if (menu && S.enabled && !kbHeads()[1]?.classList.contains('active-fn-type')) {
      if (macroTab() && !menu.querySelector('.menu-content-subtitle')) { msg = T('noMacro'); link = true }
      else if (menu.closest('.left-menu')?.classList.contains('aula-disabled')) msg = T('pickBtn')
      else if (macroTab() && emptyMacro) { msg = T('emptyMacro').replace('{m}', emptyMacro); link = true }
    }
    if (!msg) return note.remove()
    const html = `<span>${esc(msg)}</span>${link ? `<button type="button">${esc(T('openMacro'))}</button>` : ''}`
    if (note.dataset.html !== html) { note.innerHTML = html; note.dataset.html = html }   // innerHTML reads back normalised: compare what was written
    const after = menu.querySelector('.aula-mod-search')
    if (note.previousElementSibling !== after) after ? after.after(note) : menu.prepend(note)
  }
  note.addEventListener('click', e => { if (e.target.closest('button')) editMacro(emptyMacro || macros()[0]?.name) })
  // Shortcut Command tab: edit any macro from here. The mod opens the app's own editor (its drawer on the Shortcut
  // Commands page, as a click there would) and comes back to this tab when the drawer closes.
  const macroBar = document.createElement('div'); macroBar.className = 'aula-mod-macros'
  function syncMacroBar(menu) {
    if (!menu || !S.enabled || !macroTab() || !location.hash.startsWith('#/mouse')) return macroBar.remove()
    const html = `<b>${esc(T('editMacros'))}</b>` + macros().map(m => `<button type="button" data-m="${esc(m.name)}">${svg('edit')}<span>${esc(m.name)}</span>
      <small>${m.actions?.length ? T('steps').replace('{n}', m.actions.length) : T('empty')}</small></button>`).join('')
    if (macroBar.dataset.html !== html) { macroBar.innerHTML = html; macroBar.dataset.html = html }
    if (macroBar.parentElement !== menu || macroBar.nextElementSibling) menu.append(macroBar)
  }
  macroBar.addEventListener('click', e => { const b = e.target.closest('button'); if (b) editMacro(b.dataset.m) })
  const until = async (f, ms = 4000) => { for (let t = 0; t < ms; t += 100) { const v = f(); if (v) return v; await new Promise(r => setTimeout(r, 100)) } }
  let editing = false
  async function editMacro(name) {
    const tab = n => [...appTabs()].find(el => tabIcon(el) === n)
    if (editing || !name || !tab('macro')) return
    editing = true; document.documentElement.toggleAttribute('data-mod-macro-edit', true)
    try {
      tab('macro').click()
      const item = await until(() => [...document.querySelectorAll('.macro-item')].find(e => e.textContent.trim() === name))
      item?.click()
      if (!await until(() => document.querySelector('.macro-drawer'))) return
      await until(() => !document.querySelector('.macro-drawer'), Infinity)
      if (!location.hash.includes('macro')) return   // the user went elsewhere meanwhile
      tab('keys')?.click()
      ;(await until(() => kbHeads()[2]))?.click()
    } finally { editing = false; document.documentElement.toggleAttribute('data-mod-macro-edit', false) }
  }
  document.addEventListener('click', e => {
    const it = e.target.closest?.('.key-set-content .menu-content-subtitle')
    if (it && macroTab()) {
      const name = it.textContent.trim(), m = macros().find(x => x.name === name || x.id === name)
      emptyMacro = m && !m.actions?.length ? name : ''
      // the app would still write it, and a button bound to a macro with no actions does nothing: stop that click here
      if (emptyMacro) e.stopPropagation()
      setTimeout(syncKeyboard, 50)
    }
    if (e.target.closest?.('.menu-header-item')) { emptyMacro = ''; setTimeout(syncKeyboard, 50) }
  }, true)
  // picking another mouse button only flips a class (the body observer watches childList): re-sync on that click
  document.addEventListener('click', e => { if (e.target.closest?.('.top-tab-item')) setTimeout(syncKeyboard, 50) }, true)
  kb.addEventListener('click', async e => {
    const b = e.target.closest('button'), l = b?.dataset.l
    if (!b || b.disabled) return
    if (!(l in KB_SYS)) return kbEntry(kbItems(), l)?.click()
    kbHeads()[0]?.click()
    await new Promise(r => setTimeout(r, 60))
    kbEntry(kbItems(), l, KB_SYS)?.click()
    kbHeads()[1]?.click()
  })

  // three.js announces each WebGLRenderer it creates to window.__THREE_DEVTOOLS__ (its devtools hook; the mod runs before
  // the app, so it can set the hook up). The mod wraps that renderer's render() only to note the scene + camera it draws.
  if (!window.__THREE_DEVTOOLS__) window.__THREE_DEVTOOLS__ = new EventTarget()
  const renderers = new Set()   // ponytail: never pruned; the app keeps one renderer per 3D view
  __THREE_DEVTOOLS__.addEventListener('observe', e => {
    const r = e.detail
    if (!r?.isWebGLRenderer || renderers.has(r)) return
    const render = r.render
    let depth = 0   // a Reflector re-renders the scene from its mirror camera inside render(): keep the outer call only
    r.render = function (scene, camera) { if (!depth) this.__modView = { scene, camera }; depth++; try { return render.call(this, scene, camera) } finally { depth-- } }
    renderers.add(r)
  })
  const viewOf = canvas => [...renderers].find(r => r.domElement === canvas)?.__modView

  // Key Mapping: the app's button cards float beside the 3D mouse, each with a leader line to its button.
  // The model names its parts by material (左键 left key, 右键 right key, 滚轮和侧键 wheel + side keys, 外壳 shell...).
  // The key/wheel meshes are split into connected pieces (wheel, each side key), and each button of the app's layout takes
  // the free piece lying the way the app's camera spot for it lies; the node sits where that spot looks onto the piece.
  // Without such pieces (another model, or the bottom button, which has none) a ray from the spot onto the whole model.
  // The point is kept in its mesh's own space, so it follows rotation/animation, with its outward normal: a button turned
  // away from the camera is drawn hidden.
  const anchorsOf = new WeakMap(), orderOf = new WeakMap()
  function keyPieces(meshes, V) {
    const out = []
    for (const m of meshes) {
      if (!/键|滚轮|key|button|wheel/i.test(m.material?.name || '')) continue
      const pos = m.geometry.attributes.position, idx = m.geometry.index, cnt = idx ? idx.count : pos.count
      // vertices joined by position (seams duplicate them), triangles joined through shared vertices
      const ids = new Map(), par = [], vid = new Int32Array(pos.count)
      const find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x }
      for (let i = 0; i < pos.count; i++) {
        const k = pos.getX(i).toFixed(4) + ',' + pos.getY(i).toFixed(4) + ',' + pos.getZ(i).toFixed(4)
        let v = ids.get(k); if (v === undefined) { v = par.length; par.push(v); ids.set(k, v) } vid[i] = v
      }
      const vi = i => vid[idx ? idx.getX(i) : i]
      for (let i = 0; i < cnt; i += 3) { const r = find(vi(i)); par[find(vi(i + 1))] = r; par[find(vi(i + 2))] = r }
      const groups = new Map()
      for (let i = 0; i < cnt; i += 3) { const r = find(vi(i)); let g = groups.get(r); if (!g) groups.set(r, g = []); g.push(i) }
      const mine = []
      for (const tris of groups.values()) {
        if (tris.length < 20) continue   // screws, slivers
        const c = new V(), t = new V(), lo = new V(Infinity, Infinity, Infinity), hi = new V(-Infinity, -Infinity, -Infinity)
        for (const i of tris) { t.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld); c.add(t); lo.min(t); hi.max(t) }
        mine.push({ mesh: m, tris, c: c.divideScalar(tris.length), lo, hi })
      }
      // a piece inside another's box is part of the same button (the wheel is a tyre round a core): merge them
      const inside = (A, B) => A.c.x >= B.lo.x && A.c.x <= B.hi.x && A.c.y >= B.lo.y && A.c.y <= B.hi.y && A.c.z >= B.lo.z && A.c.z <= B.hi.z
      for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
        if (!inside(mine[i], mine[j]) && !inside(mine[j], mine[i])) continue
        const A = mine[i], B = mine.splice(j, 1)[0], na = A.tris.length, nb = B.tris.length
        A.c.multiplyScalar(na).addScaledVector(B.c, nb).divideScalar(na + nb); A.lo.min(B.lo); A.hi.max(B.hi); A.tris = A.tris.concat(B.tris); j = i
      }
      out.push(...mine)
    }
    return out
  }
  function findAnchors({ scene, camera }) {
    const L = store()?.deviceLayout, V = camera.position.constructor
    if (!L?.length) return null
    // the bottom button: the app turns the mouse over for it (the card's label can't tell, it follows the app's language)
    const bottom = L.map(it => Math.abs(+it.rotationX || 0) > 1)
    const meshes = []
    scene.updateMatrixWorld(); scene.traverse(o => { if (o.isMesh && o.type !== 'Reflector' && o.visible) meshes.push(o) })
    if (!meshes.length) return null
    const ctr = new V(), p = new V(); let n = 0
    for (const m of meshes) { m.geometry.computeBoundingSphere(); ctr.add(p.copy(m.geometry.boundingSphere.center).applyMatrix4(m.matrixWorld)); n++ }
    ctr.divideScalar(n)
    const dir = camera.getWorldDirection(new V()), tgt = camera.position.clone().addScaledVector(dir, ctr.clone().sub(camera.position).dot(dir))
    tgt.x = ctr.x   // aim down the model's middle, so the wheel's ray lands on the wheel
    const a = new V(), b = new V(), c = new V(), e1 = new V(), e2 = new V(), q = new V(), s = new V()
    // ponytail: brute-force ray/triangle (~150 ms for 280k tris, once per scene); per-mesh bounds test if it lags
    const hit = (o, d, far, list = meshes.map(mesh => ({ mesh }))) => {
      let best = far ? -Infinity : Infinity, bm = null; const bn = new V()
      for (const { mesh: m, tris } of list) {
        const pos = m.geometry.attributes.position, idx = m.geometry.index, cnt = idx ? idx.count : pos.count, M = m.matrixWorld
        const at = i => idx ? idx.getX(i) : i
        for (let k = 0, N = tris ? tris.length : cnt / 3; k < N; k++) {
          const i = tris ? tris[k] : k * 3
          a.fromBufferAttribute(pos, at(i)).applyMatrix4(M); b.fromBufferAttribute(pos, at(i + 1)).applyMatrix4(M); c.fromBufferAttribute(pos, at(i + 2)).applyMatrix4(M)
          e1.subVectors(b, a); e2.subVectors(c, a); p.crossVectors(d, e2)
          const det = e1.dot(p); if (Math.abs(det) < 1e-12) continue
          s.subVectors(o, a); const u = s.dot(p) / det; if (u < 0 || u > 1) continue
          q.crossVectors(s, e1); const v = d.dot(q) / det; if (v < 0 || u + v > 1) continue
          const t = e2.dot(q) / det; if (t > 1e-6 && (far ? t > best : t < best)) { best = t; bm = m; bn.crossVectors(e1, e2) }
        }
      }
      if (!bm) return null
      const w = o.clone().addScaledVector(d, best), local = bm.worldToLocal(w.clone())
      if ((bn.dot(d) > 0) !== far) bn.negate()   // outward: back toward the ray's start (near side) or on along it (far side)
      return { mesh: bm, local, normal: bm.worldToLocal(w.clone().add(bn.normalize())).sub(local), y: w.y }
    }
    const spot = it => new V(it.x, it.y, it.z)
    const pieces = keyPieces(meshes, V), dirTo = v => v.clone().sub(ctr).normalize()
    const mk = (pc, w, nrm) => { const local = pc.mesh.worldToLocal(w.clone()); return { mesh: pc.mesh, local, normal: pc.mesh.worldToLocal(w.clone().add(nrm)).sub(local), y: w.y, w } }
    // the point of piece pc seen from o: where the ray to its centre meets it, or (a curved piece the ray slips past) its
    // vertex nearest o, facing o
    const onPiece = (o, pc) => {
      const h = hit(o, pc.c.clone().sub(o).normalize(), false, [pc])
      if (h) return { ...h, w: pc.mesh.localToWorld(h.local.clone()) }
      const pos = pc.mesh.geometry.attributes.position, idx = pc.mesh.geometry.index, t = new V(); let bd = Infinity, bw = null
      for (const i of pc.tris) for (let k = 0; k < 3; k++) {
        t.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(pc.mesh.matrixWorld)
        const dd = t.distanceTo(o); if (dd < bd) { bd = dd; bw = t.clone() }
      }
      return mk(pc, bw, o.clone().sub(bw).normalize())
    }
    // buttons -> pieces by direction from the model's centre (the camera spot faces its button; plain distance can't tell,
    // the spots are ~7x farther out than the buttons are apart). Buttons the layout puts on one model part (Forward/Back:
    // the side keys) share a piece; parts get distinct pieces, the assignment aligning best overall (tried exhaustively)
    const al = (v, it) => dirTo(v).dot(dirTo(spot(it))), parts = new Map()
    L.forEach((it, i) => { if (!bottom[i]) { const k = it.modelName || i; parts.set(k, [...(parts.get(k) || []), i]) } })
    const groups = [...parts.values()], score = (g, pc) => g.reduce((t, i) => t + al(pc.c, L[i]), 0) / g.length
    let best = -Infinity, bestPick = []
    // ponytail: exhaustive, (pieces+1)^parts tries: ~2400 for 4 parts on 6 pieces; Hungarian if a model ever has 8+ parts
    const tryAll = (g, taken, sum, picked) => {
      if (g === groups.length) { if (sum > best) { best = sum; bestPick = [...picked] } return }
      pieces.forEach((pc, j) => { if (!taken.has(j)) { taken.add(j); picked.push(pc); tryAll(g + 1, taken, sum + score(groups[g], pc), picked); picked.pop(); taken.delete(j) } })
      picked.push(null); tryAll(g + 1, taken, sum - 1, picked); picked.pop()   // no piece fits (or too few): ray fallback
    }
    tryAll(0, new Set(), 0, [])
    const byPiece = new Map(groups.map((g, k) => [bestPick[k], g]).filter(([pc]) => pc))
    // one piece for several buttons (the side keys are one strip): split its triangles between them, first by which way
    // from the piece's middle each lies, then a few k-means rounds so the cut falls in the gap between the keys; each
    // button aims at the middle of its part as its camera spot sees it (faces weighted by their area seen from there:
    // the cap counts, side walls and the stem inside the shell barely, however finely they are meshed)
    const pick = new Map(), tv = new V()
    byPiece.forEach((is, pc) => {
      const pos = pc.mesh.geometry.attributes.position, idx = pc.mesh.geometry.index, at = i => idx ? idx.getX(i) : i, M = pc.mesh.matrixWorld
      const T = pc.tris.map(t => {
        a.fromBufferAttribute(pos, at(t)).applyMatrix4(M); b.fromBufferAttribute(pos, at(t + 1)).applyMatrix4(M); c.fromBufferAttribute(pos, at(t + 2)).applyMatrix4(M)
        return { t, c: a.clone().add(b).add(c).divideScalar(3), n: e1.subVectors(b, a).cross(e2.subVectors(c, a)).clone() }
      })
      const way = i => spot(L[i]).sub(pc.c).normalize()
      let own = T.map(x => is.reduce((b, i) => tv.copy(x.c).sub(pc.c).dot(way(i)) > tv.copy(x.c).sub(pc.c).dot(way(b)) ? i : b))
      for (let r = 0; r < 8 && is.length > 1; r++) {
        const mean = new Map(is.map(i => [i, [new V(), 0]]))
        T.forEach((x, k) => { const m = mean.get(own[k]); m[0].add(x.c); m[1]++ })
        mean.forEach(m => m[1] && m[0].divideScalar(m[1]))
        own = T.map(x => is.reduce((b, i) => x.c.distanceTo(mean.get(i)[0]) < x.c.distanceTo(mean.get(b)[0]) ? i : b))
      }
      // the caps stick out of the shell: on a shared piece only faces in its outer part along its outward way count (the
      // side strip's base plate under the shell faces out too; a single key's way is slanted, its cap is all of it)
      // ponytail: "outer" = top 35% of the piece's depth along that way, holds for the X5's side strip; tune per model
      const out = is.reduce((v, i) => v.add(way(i)), new V()).normalize(), dep = T.map(x => tv.copy(x.c).sub(pc.c).dot(out))
      const dMax = Math.max(...dep), dMin = Math.min(...dep), cut = is.length > 1 ? dMax - (dMax - dMin) * .35 : -Infinity
      is.forEach(i => {
        const o = spot(L[i]), tris = [], cen = new V(); let sw = 0
        T.forEach((x, k) => {
          if (own[k] !== i) return
          tris.push(x.t)
          const w = x.n.dot(tv.copy(o).sub(x.c).normalize()); if (w > 0 && dep[k] >= cut) { cen.addScaledVector(x.c, w); sw += w }
        })
        if (sw) pick.set(i, onPiece(o, { mesh: pc.mesh, tris, c: cen.divideScalar(sw) }))
      })
    })
    // the bottom button: of the pieces left under the model's centre, the one with most triangles (round, where the slide
    // switch beside it is flat); its lowest point, facing down
    // ponytail: "most triangles = the round button" holds for the X5; a layout hint would be better if the app ever gives one
    L.forEach((it, i) => {
      if (!bottom[i]) return
      const pc = pieces.filter(pc => !byPiece.has(pc) && pc.c.y < ctr.y).sort((x, y) => y.tris.length - x.tris.length)[0]
      if (!pc) return
      const pos = pc.mesh.geometry.attributes.position, idx = pc.mesh.geometry.index, t = new V(); let bw = null
      for (const k of pc.tris) for (let m = 0; m < 3; m++) { t.fromBufferAttribute(pos, idx ? idx.getX(k + m) : k + m).applyMatrix4(pc.mesh.matrixWorld); if (!bw || t.y < bw.y) bw = t.clone() }
      pick.set(i, mk(pc, bw, new V(0, -1, 0)))
    })
    const res = L.map((it, i) => {
      if (pick.has(i)) return pick.get(i)
      const o = spot(it), d = tgt.clone().sub(o).normalize(), near = hit(o, d, false)
      // no piece: the bottom button's spot looks down through the shell, so of the ray's two crossings take the lower one
      const f = bottom[i] && near && hit(o, d, true)
      return f && f.y < near.y ? f : near
    })
    res.meshes = meshes
    return res
  }
  const NS = 'http://www.w3.org/2000/svg'
  const leads = document.createElementNS(NS, 'svg'); leads.id = 'aula-mod-leads'
  let floatRaf = 0
  function floatCards() {
    floatRaf = 0
    const root = document.querySelector('.key-set-content'), mc = root?.querySelector('.ModelCanvas'), canvas = mc?.querySelector('canvas')
    const cards = root ? [...root.querySelectorAll('.top-tab-item')] : []
    const view = S.enabled && canvas && root.querySelector('.is-show') && viewOf(canvas)
    if (view && !anchorsOf.has(view.scene)) anchorsOf.set(view.scene, findAnchors(view))   // null = no layout yet: retried below
    const anchors = view && anchorsOf.get(view.scene)
    const on = !!(anchors && anchors.length === cards.length && anchors.every(Boolean))
    if (view && !anchors) anchorsOf.delete(view.scene)
    if (root && on !== root.hasAttribute('data-mod-float')) { root.toggleAttribute('data-mod-float', on); dispatchEvent(new Event('resize')) }   // view box changed: let it re-fit
    if (!on) { leads.remove(); return root && (floatRaf = requestAnimationFrame(floatCards)) }
    // the view sits above the tab's panel, sized off that panel's height
    const kbh = root.querySelector('.left-menu').offsetHeight + 'px'
    if (root.style.getPropertyValue('--kb-h') !== kbh) { root.style.setProperty('--kb-h', kbh); dispatchEvent(new Event('resize')) }
    const top = root.querySelector('.top-tab')
    if (leads.parentElement !== top) top.prepend(leads)
    // visible part of the view: the canvas box is --z times the panel, clipped back to it
    const base = root.getBoundingClientRect(), cr = canvas.getBoundingClientRect(), z = parseFloat(getComputedStyle(mc).getPropertyValue('--z')) || 1
    const ix = cr.width * (z - 1) / (2 * z), iy = cr.height * (z - 1) / (2 * z)
    const R = { l: cr.left + ix - base.left, t: cr.top + iy - base.top, r: cr.right - ix - base.left, b: cr.bottom - iy - base.top }
    const scr = w => [cr.left - base.left + (w.x + 1) / 2 * cr.width, cr.top - base.top + (1 - w.y) / 2 * cr.height]
    const pts = anchors.map(({ mesh, local, normal }, i) => {
      const w = mesh.localToWorld(local.clone()), n = mesh.localToWorld(local.clone().add(normal)).sub(w)
      const hid = n.dot(view.camera.position.clone().sub(w)) < 0, [x, y] = scr(w.project(view.camera))
      return { i, x, y, hid }
    })
    // the model's outline on screen (its meshes' boxes): the level runs stop at it instead of crossing the mouse
    const box = { l: Infinity, r: -Infinity }, cv = new view.camera.position.constructor()
    for (const m of anchors.meshes) {
      const bb = m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox)
      for (let k = 0; k < 8; k++) {
        const [x] = scr(cv.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(m.matrixWorld).project(view.camera))
        box.l = Math.min(box.l, x); box.r = Math.max(box.r, x)
      }
    }
    // cards stay put: first half of the buttons (main) in a left column, the rest (side) in a right one, each centred;
    // only the leader lines follow the model
    const half = Math.ceil(pts.length / 2), pad = 14, gap = 8
    // each column ordered once by where its buttons sit on screen in the first view, so the lines don't cross; then fixed
    if (!orderOf.has(anchors)) orderOf.set(anchors, [pts.slice(0, half), pts.slice(half)].map(c => [...c].sort((p, q) => p.y - q.y).map(p => p.i)))
    const order = orderOf.get(anchors)
    // built once, then only attributes change: the body observer reacts to childList, so rewriting it per frame would starve mount()
    if (leads.childElementCount !== pts.length) leads.innerHTML = '<g><path/><circle r="3.5"/></g>'.repeat(pts.length)
    for (const [left, col] of [[true, order[0].map(i => pts[i])], [false, order[1].map(i => pts[i])]]) {
      const hs = col.map(p => cards[p.i].offsetHeight), total = hs.reduce((a, h) => a + h + gap, -gap)
      let y = (R.t + R.b - total) / 2
      col.forEach((p, k) => {
        const el = cards[p.i], w = el.offsetWidth, x = left ? R.l + pad : R.r - pad - w
        el.style.setProperty('--fx', x + 'px'); el.style.setProperty('--fy', y + 'px')
        const ex = left ? x + w : x, ey = y + hs[k] / 2, g = leads.children[p.i]
        g.classList.toggle('on', el.classList.contains('active-key')); g.classList.toggle('hover', el.matches(':hover')); g.classList.toggle('hid', p.hid)
        // run level from the card to just outside the model (level runs at different heights never cross), then straight
        // into the button; the cards are ordered by their buttons' height, so the short slanted ends don't cross either
        const bx = left ? Math.min(p.x, Math.max(ex + 14, box.l - 12)) : Math.max(p.x, Math.min(ex - 14, box.r + 12))
        g.firstChild.setAttribute('d', `M${ex} ${ey}H${bx}L${p.x} ${p.y}`)
        g.lastChild.setAttribute('cx', p.x); g.lastChild.setAttribute('cy', p.y)
        y += hs[k] + gap
      })
    }
    floatRaf = requestAnimationFrame(floatCards)
  }

  // DPI Settings: an equalizer, one column per level standing on that level's card (log scale, so low levels don't bunch
  // up; equal values never hide each other). Dragging a column types the new value into that level's own number field,
  // as a user would; a plain click picks the level. Under each number: how far 1 inch of mouse travel moves the cursor.
  const dpiBar = document.createElement('div'); dpiBar.className = 'aula-mod-dpibar'
  let dpiRaf = 0, dpiDrag = null, pollKnob = null
  const dpiInputs = () => [...document.querySelectorAll('.dpi-info-content .dpi-item')].map(it => it.querySelector('input'))
  const dpiRange = i => [+i?.getAttribute('aria-valuemin') || 100, +i?.getAttribute('aria-valuemax') || 26000, +i?.getAttribute('step') || 50]
  // 1 count = 1 physical pixel at Windows pointer speed 6/11 without "Enhance pointer precision"
  const feel = dpi => { const p = dpi / (screen.width * devicePixelRatio); return p < 1 ? Math.round(p * 100) + '%' : p.toFixed(1).replace(/\.0$/, '') + '×' }
  function dpiFrame() {
    dpiRaf = 0
    const content = S.enabled && document.querySelector('.dpi-info-content'), inputs = content ? dpiInputs() : []
    if (!content) { pollKnob?.el.remove(); pollKnob = null; dpiDrag = null; return dpiBar.remove() }
    // polling rate: the Parameter knob, clicking the app's own (hidden) dropdown items
    const poll = document.querySelector('.dpi-info-template .w-216px')
    if (poll?.querySelector('.select-item')) {
      if (pollKnob?.c !== poll) { pollKnob?.el.remove(); pollKnob = makeKnob(poll, { item: '.select-item', on: 'active-select' }); pollKnob.c = poll }
      if (pollKnob.el.parentElement !== poll) poll.append(pollKnob.el)
      drawKnob(pollKnob)
    }
    if (!inputs.length || inputs.some(i => !i)) { dpiBar.remove(); dpiRaf = requestAnimationFrame(dpiFrame); return }
    const [min, max] = dpiRange(inputs[0]), pct = v => (Math.log(Math.min(max, Math.max(min, v))) - Math.log(min)) / (Math.log(max) - Math.log(min)) * 100
    if (dpiBar.nextElementSibling !== content) content.before(dpiBar)
    const key = String(inputs.length)
    if (dpiBar.dataset.key !== key) {
      // header like a Parameter Settings card (texts come from CSS vars so a language switch needs no rebuild)
      dpiBar.innerHTML = `<header class="status-header item-center">${svg('dpi')}<b></b><button type="button" class="add" hidden>${svg('plus')}<span></span></button></header><p class="status-subtitle"></p><div class="cols">` +
        inputs.map((_, i) => `<div class="col" data-i="${i}"><div class="trk"><i class="fill"></i><button type="button" class="h" tabindex="-1"><span></span></button></div></div>`).join('') + '</div>'
      dpiBar.dataset.key = key; dpiDrag = null
    }
    // 2.9.5 adds levels with a button under the polling dropdown: shown here, in the levels card, and clicked through
    const add = poll?.querySelector(':scope > :has(> [i-aula-adddpi])'), addBtn = dpiBar.querySelector('.add')
    addBtn.hidden = !add
    if (add && addBtn.lastChild.textContent !== add.textContent.trim()) addBtn.lastChild.textContent = add.textContent.trim()
    if (dpiDrag && !dpiDrag.col.isConnected) dpiDrag = null   // the bar was moved or rebuilt mid-drag: drop it, never write
    const items = document.querySelectorAll('.dpi-info-content .dpi-item'), cols = dpiBar.querySelectorAll('.col'), feelText = T('feel'), feelTip = T('feelTip')
    inputs.forEach((inp, i) => {
      const v = dpiDrag?.i === i ? dpiDrag.v : +inp.value, col = cols[i], it = items[i]
      col.style.setProperty('--p', pct(v) + '%'); col.style.setProperty('--c', getComputedStyle(it.querySelector('.el-color-picker__color-inner') || it).backgroundColor)
      col.classList.toggle('on', it.classList.contains('active-dpi')); col.classList.toggle('drag', dpiDrag?.i === i && dpiDrag.moved)
      const b = col.querySelector('span'); if (b.textContent !== String(v)) b.textContent = v
      // the readout lives in the app's card (re-added if Vue re-renders the card)
      let f = it.querySelector(':scope > .aula-mod-feel'); if (!f) { f = document.createElement('i'); f.className = 'aula-mod-feel'; it.append(f) }
      const t = feelText.replace('{v}', feel(+inp.value)); if (f.textContent !== t) f.textContent = t
      if (f.title !== feelTip) f.title = feelTip
    })
    if (dpiDrag?.done && (+inputs[dpiDrag.i]?.value === dpiDrag.v || Date.now() - dpiDrag.done > 1500)) dpiDrag = null
    dpiRaf = requestAnimationFrame(dpiFrame)
  }
  dpiBar.addEventListener('pointerdown', e => {
    const col = e.target.closest('.col'); if (!col || e.button) return
    e.preventDefault(); col.setPointerCapture(e.pointerId)
    dpiDrag = { i: +col.dataset.i, v: +dpiInputs()[+col.dataset.i].value, y: e.clientY, moved: false, col }
  })
  dpiBar.addEventListener('pointermove', e => {
    if (!dpiDrag || dpiDrag.done) return
    if (Math.abs(e.clientY - dpiDrag.y) > 3) dpiDrag.moved = true
    if (!dpiDrag.moved) return
    const [min, max, step] = dpiRange(dpiInputs()[dpiDrag.i]), r = dpiDrag.col.querySelector('.trk').getBoundingClientRect()
    const t = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))
    // snap to round numbers (the device's step is often 1, which makes a drag land on 1599 or 7780); typing stays exact
    const raw = Math.exp(Math.log(min) + t * (Math.log(max) - Math.log(min))), q = Math.max(step, raw < 2000 ? 50 : raw < 10000 ? 100 : 500)
    dpiDrag.v = Math.min(max, Math.max(min, Math.round(raw / q) * q))
  })
  const dpiUp = () => {
    if (!dpiDrag || dpiDrag.done) return
    const { i, v, moved } = dpiDrag, inp = dpiInputs()[i]
    if (!moved) { dpiDrag = null; return document.querySelectorAll('.dpi-info-content .dpi-item')[i]?.click() }
    dpiDrag.done = Date.now()
    inp.value = String(v)
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }))
  }
  dpiBar.addEventListener('pointerup', dpiUp)
  dpiBar.addEventListener('click', e => { if (e.target.closest('.add')) document.querySelector('.dpi-info-template .w-216px > :has(> [i-aula-adddpi])')?.click() })
  // a cancel, or losing the capture before the release (bar detached, page left), throws the drag away instead of saving it
  dpiBar.addEventListener('pointercancel', () => { if (!dpiDrag?.done) dpiDrag = null })
  document.addEventListener('lostpointercapture', () => { if (dpiDrag && !dpiDrag.done) dpiDrag = null }, true)

  // Parameter Settings: rotary knobs for the stepped options (debounce, sleep) and the sensor angle. A knob picks an
  // option by clicking the app's own segment button, and sets the angle by dragging the app's own handle, as a user would.
  const knobs = new Map(), KR = 72
  let parRaf = 0
  const polar = (a, r) => [100 + r * Math.sin(a * Math.PI / 180), 100 - r * Math.cos(a * Math.PI / 180)]
  const arcD = (a0, a1, r) => { const [x0, y0] = polar(a0, r), [x1, y1] = polar(a1, r); return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}` }
  const knobAng = (k, v) => -k.sweep + 2 * k.sweep * (v - k.min) / ((k.max() - k.min) || 1)
  // the app's sensor handle maps its x on the track to -30..30 (32px dead margin each side) and saves on mouseup
  function dragSensor(c, v) {
    const btn = c.querySelector('.drag-btn'), r = btn?.parentElement.getBoundingClientRect()
    if (!r?.width) return
    const o = { bubbles: true, button: 0, clientY: r.top + 4, clientX: r.left + 32 + (v + 30) / 60 * (r.width - 64) }
    btn.dispatchEvent(new MouseEvent('mousedown', o)); window.dispatchEvent(new MouseEvent('mousemove', o)); window.dispatchEvent(new MouseEvent('mouseup', o))
  }
  // sel: which of the app's buttons are the options, and the class that marks the chosen one
  function makeKnob(c, sel = { item: '.aula-segment-item', on: 'is-select-seg' }) {
    const sensor = c.matches('.sensor-container'), items = () => [...c.querySelectorAll(sel.item)]
    const k = sensor
      ? { sensor, sweep: 90, min: -30, max: () => 30, get: () => Math.round(+c.querySelector('.sensor-num')?.textContent) || 0, set: v => dragSensor(c, v) }
      : { sweep: 135, min: 0, max: () => items().length - 1, get: () => items().findIndex(i => i.classList.contains(sel.on)), set: v => items()[v]?.click() }
    k.text = v => sensor ? (v > 0 ? '+' : '') + v + '°' : items()[v]?.textContent.trim() ?? '–'
    const el = k.el = document.createElement('div')
    el.className = 'aula-mod-knob' + (sensor ? ' sensor' : ''); el.tabIndex = 0; el.setAttribute('role', 'slider')
    el.innerHTML = `<div class="dial"><svg viewBox="0 0 200 200"><path class="trk"/><path class="val"/><g class="tk"></g><circle class="th" r="9"/></svg>` +
      (sensor ? `<div class="cap"><img class="ghost" alt=""><img class="photo" alt=""><svg class="mouse" viewBox="0 0 40 64"><rect x="3" y="2" width="34" height="60" rx="17"/><path d="M20 2v20M3 22h34"/><rect class="whl" x="17" y="8" width="6" height="10" rx="3"/></svg></div>`
        : `<div class="cap"><i></i><b></b><small></small></div>`) + `<div class="lbl"></div></div>` +
      (sensor ? `<div class="foot"><button type="button" data-d="-1">−</button><b class="read"></b><button type="button" data-d="1">+</button></div>` : '')
    const cur = () => k.pend?.v ?? Math.max(k.min, k.get())
    const commit = v => { v = Math.max(k.min, Math.min(k.max(), v)); if (v === k.get()) return; k.pend = { v, t: Date.now() }; k.set(v) }
    const at = e => {
      const r = el.querySelector('.dial').getBoundingClientRect()
      const a = Math.max(-k.sweep, Math.min(k.sweep, Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) * 180 / Math.PI))
      return Math.round(k.min + (a + k.sweep) / (2 * k.sweep) * (k.max() - k.min))
    }
    el.addEventListener('pointerdown', e => {
      if (e.button || e.target.closest('button') || !e.target.closest('.dial')) return
      e.preventDefault(); el.focus(); el.setPointerCapture(e.pointerId); k.drag = { v: at(e) }
    })
    el.addEventListener('pointermove', e => { if (k.drag) k.drag.v = at(e) })
    const up = () => { if (!k.drag) return; const { v } = k.drag; k.drag = null; commit(v) }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) commit(b.dataset.d ? cur() + +b.dataset.d : +b.dataset.v) })
    // the wheel only turns a knob you picked (clicked/tabbed to): scrolling the page past one must not write to the device
    el.addEventListener('wheel', e => { if (document.activeElement !== el) return; e.preventDefault(); commit(cur() + (e.deltaY < 0 ? 1 : -1)) }, { passive: false })
    el.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
      if (d) { e.preventDefault(); commit(cur() + d) }
    })
    return k
  }
  function drawKnob(k) {
    if (k.pend && (k.get() === k.pend.v || Date.now() - k.pend.t > 1500)) k.pend = null
    const el = k.el, max = k.max(), key = max + ':' + k.text(0) + k.text(max)
    if (k.sensor) {   // the app's own top-down photo of this mouse (as on SSHS); the drawn mouse stays as a fallback
      const img = [].concat(document.querySelector('#app')?.__vue_app__?.config.globalProperties.$pinia?.state.value.aula?.deviceInfo?.img || [])[0] || ''
      const cap = el.querySelector('.cap')
      if (cap.dataset.img !== img) { cap.dataset.img = img; cap.querySelectorAll('img').forEach(i => img ? i.src = img : i.removeAttribute('src')) }
    }
    if (el.dataset.key !== key) {
      const vals = k.sensor ? [-30, -15, 0, 15, 30] : [...Array(max + 1).keys()]
      el.querySelector('.lbl').innerHTML = vals.map(v => { const [x, y] = polar(knobAng(k, v), k.sensor ? 106 : 112); return `<button type="button" tabindex="-1" data-v="${v}" style="left:${x / 2}%;top:${y / 2}%">${esc(k.sensor ? v + '°' : k.text(v))}</button>` }).join('')
      el.querySelector('.tk').innerHTML = (k.sensor ? [...Array(13)].map((_, i) => -30 + i * 5) : vals).map(v => {
        const a = knobAng(k, v), [x0, y0] = polar(a, 84), [x1, y1] = polar(a, k.sensor && v % 15 ? 88 : 91)
        return `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"/>`
      }).join('')
      el.querySelector('.trk').setAttribute('d', arcD(-k.sweep, k.sweep, KR))
      el.dataset.key = key; k.v = undefined
    }
    const v = k.drag?.v ?? k.pend?.v ?? k.get()
    el.classList.toggle('drag', !!k.drag)
    if (k.v === v) return
    k.v = v
    const on = v >= k.min, a = knobAng(k, on ? v : k.min), from = k.sensor ? Math.min(0, a) : -k.sweep, to = k.sensor ? Math.max(0, a) : a
    el.querySelector('.val').setAttribute('d', on && to > from ? arcD(from, to, KR) : '')
    const [tx, ty] = polar(a, KR), th = el.querySelector('.th'); th.setAttribute('cx', tx); th.setAttribute('cy', ty)
    el.style.setProperty('--a', (k.sensor ? v : a) + 'deg')
    const t = on ? k.text(v) : '–'
    if (k.sensor) el.querySelector('.read').textContent = t
    else { const m = /^([\d.]+)\s*(.*)$/.exec(t); el.querySelector('.cap b').textContent = m ? m[1] : t; el.querySelector('.cap small').textContent = m ? m[2] : '' }
    el.querySelectorAll('.lbl button').forEach(b => b.classList.toggle('on', +b.dataset.v === v))
    el.setAttribute('aria-valuemin', k.min); el.setAttribute('aria-valuemax', max); el.setAttribute('aria-valuenow', on ? v : k.min); el.setAttribute('aria-valuetext', t)
  }
  function paramFrame() {
    parRaf = 0
    const page = S.enabled && document.querySelector('.meta-container')
    knobs.forEach((k, c) => { if (!page || !c.isConnected) { k.el.remove(); knobs.delete(c) } })
    if (!page) return
    // toggle tiles: the app's switch shows its state only through inline colours
    page.querySelectorAll('.status-container').forEach(t => t.toggleAttribute('data-mod-on', !!t.querySelector('.on-item')?.getAttribute('style')?.includes('var(--color)')))
    for (const c of page.querySelectorAll('.debounce-container, .sleep-container, .sensor-container')) {
      if (!c.querySelector('.aula-segment-item, .drag-btn')) continue
      const k = knobs.get(c) || knobs.set(c, makeKnob(c)).get(c)
      if (k.el.parentElement !== c) c.append(k.el)
      drawKnob(k)
    }
    parRaf = requestAnimationFrame(paramFrame)
  }
  // the whole tile toggles, not just its small switch
  document.addEventListener('click', e => {
    const t = S.enabled && e.target.closest?.('.meta-container .status-container')
    if (t && !e.target.closest('.aula-switch')) t.querySelector('.aula-switch')?.click()
  })

  // Shortcut Commands: macro cards with a keycap preview, and an editor whose actions read as keycaps on a timeline.
  // Only labels are added; every click still lands on the app's own controls.
  let macRaf = 0
  const keyName = c => !c ? '' : c.startsWith('Arrow') ? { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[c] || c
    : c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ').replace(/^Control/, 'Ctrl').replace(/^Meta/, 'Win').replace(/^Escape$/, 'Esc')
      .replace(/^Backspace$/, '⌫').replace(/^Enter$/, '↵').replace(/(.)(Left|Right)$/, (_, a, s) => a + ' ' + s[0])
  const msFmt = ms => ms >= 1000 ? (ms / 1000).toFixed(1).replace(/\.0$/, '') + ' s' : ms + ' ms'
  function macroFrame() {
    macRaf = 0
    const drawer = S.enabled && document.querySelector('.macro-drawer'), group = S.enabled && document.querySelector('.macro-item-group')
    if (!drawer && !group) return
    if (group) {
      const list = macros()
      group.querySelectorAll('.macro-item').forEach(it => {
        const name = it.firstChild?.textContent?.trim() ?? it.textContent.trim(), m = list.find(x => x.name === name), acts = m?.actions || []
        const downs = acts.filter(a => a.keyStatus !== 'keyup').map(a => keyName(a.keyValue)).filter(Boolean)
        const html = `<b>${esc(name)}</b><span class="keys">${downs.slice(0, 6).map(k => `<kbd>${esc(k)}</kbd>`).join('') + (downs.length > 6 ? '<i>…</i>' : '')}</span>` +
          `<small>${acts.length ? T('steps').replace('{n}', acts.length) + ' · ' + msFmt(acts.reduce((s, a) => s + (+a.time || 0), 0)) : T('macroEmpty')}</small>`
        let p = it.querySelector('.aula-mod-mprev')
        if (!p) { p = document.createElement('span'); p.className = 'aula-mod-mprev'; it.append(p) }
        if (p.dataset.html !== html) { p.innerHTML = html; p.dataset.html = html }
        it.toggleAttribute('data-mod-empty', !acts.length)
      })
    }
    if (drawer) {
      drawer.querySelectorAll('.action-code').forEach(c => { const k = keyName(c.textContent.trim()) || T('pressKey'); if (c.dataset.k !== k) c.dataset.k = k })
      const rows = drawer.querySelectorAll('.action-item'), head = drawer.querySelector('.action-header .macro-name')
      let total = 0; rows.forEach(r => total += +r.querySelector('input')?.value || 0)
      const txt = rows.length ? T('steps').replace('{n}', rows.length) + ' · ' + msFmt(total) : ''
      let st = drawer.querySelector('.aula-mod-mstats')
      if (head && !st) { st = document.createElement('small'); st.className = 'aula-mod-mstats'; head.after(st) }
      if (st && st.textContent !== txt) st.textContent = txt
      drawer.style.setProperty('--m-macro-empty', JSON.stringify(T('macroHint')))
    }
    macRaf = requestAnimationFrame(macroFrame)
  }

  // Title bar: instant styled tooltips (the native title tooltip appears late)
  function tips() {
    if (!S.enabled) {
      document.querySelectorAll('[data-mod-tip]').forEach(el => { el.title = el.dataset.modTip; delete el.dataset.modTip })
      return
    }
    document.querySelectorAll('.window-controls .icon-container[title]:not(.el-tooltip__trigger)').forEach(el => {
      if (el.title) el.dataset.modTip = el.title
      el.removeAttribute('title')
    })
  }

  // Device select: the app only reads the battery after a device is opened. Remember the level the sidebar
  // last showed (read from text already on screen — the device is never queried) and show it on the card.
  const BAT_KEY = 'aula-mod:battery'
  const ago = t => { const m = (Date.now() - t) / 60000
    return m < 1 ? T('now') : m < 60 ? `${m | 0} ${T('min')}` : m < 1440 ? `${m / 60 | 0} ${T('hr')}` : `${m / 1440 | 0} ${T('day')}` }
  function battery() {
    const b = load(BAT_KEY, {})
    const name = document.querySelector('.device-info .device-name')?.textContent.trim()
    const pct = document.querySelector('.device-info .wireless-battery')?.textContent.match(/(\d+)\s*%/)?.[1]
    if (name && pct && (b[name]?.pct !== +pct || Date.now() - b[name].t > 60000)) { b[name] = { pct: +pct, t: Date.now() }; save(BAT_KEY, b) }
    document.querySelectorAll('.check-device-parent').forEach(card => {
      const e = b[card.querySelector('.product-name')?.textContent.trim()]
      const text = S.enabled && e ? `${e.pct}%  ·  ${ago(e.t)}` : null
      if (text === null) { delete card.dataset.modBat; card.style.removeProperty('--m-bat'); return }
      card.style.setProperty('--m-bat', e.pct + '%') // custom property only; Vue patches just the width it owns
      if (card.dataset.modBat !== text) card.dataset.modBat = text
      card.toggleAttribute('data-mod-bat-low', e.pct <= 20)
    })
  }

  // ---------- Shell: the Home look on every screen ----------
  // Two mod-owned layers outside the Vue tree:
  //  #aula-mod-shell — left sidebar (device, navigation, Settings) + page header. Shown on the device list and on
  //                    every page of an open device. The app's own tool bar is hidden; the sidebar clicks its tabs.
  //                    The app's profile column (.aside-bar-container) is placed into the sidebar by CSS.
  //  #aula-mod-home  — the dashboard body (hero + quick access + status) on the device list and on the Home tab:
  //                    the route /<device>/modHome, added to the app's router at runtime as an empty child page.
  //                    The app closes the device (and replays its connect intro) only when leaving the device's
  //                    routes, so Home and the tabs switch instantly. Other connected devices are listed there;
  //                    picking one clicks the app's own device dropdown entry.
  // Buttons only do what a user could: click the app's card / tab / dropdown entry / Settings button. No app file is modified.
  const ICON = {
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    keys: '<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 2v7M6 9h12"/>',
    dpi: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-6"/>',
    macro: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    params: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    light: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r=".8"/>',
    plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/>',
    mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v3"/>',
    kbd: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    gif: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4-2.5z"/>',
    trigger: '<path d="M12 3v10M8 9l4 4 4-4"/><path d="M5 17h14M5 21h14"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    dl: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
  }
  const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`
  const iconFor = t => /key|按键/i.test(t) ? 'keys' : /dpi/i.test(t) ? 'dpi' : /macro|shortcut|宏|快捷/i.test(t) ? 'macro' : /light|灯/i.test(t) ? 'light'
    : /sshs|hit|瞄/i.test(t) ? 'target' : /version|firmware|版本/i.test(t) ? 'info' : 'params'
  // the app's tab icon ids are stable (#icon-keySetMouse, #icon-dpiSetMouse, ...), unlike its translated labels
  // keyboard ids all contain "Keyboard" (which /key/ would catch), so they map by their stem
  const KB_ICON = { lightSet: 'light', matrixLightSet: 'light', liveGifLightSet: 'gif', pointScreenSet: 'gif', tftScreenSet: 'gif', triggerSet: 'trigger', masterSet: 'params', keySet: 'kbd', highSet: 'macro', perfSet: 'dpi', versionSet: 'info' }
  const tabIcon = el => { const u = el.querySelector('use'), h = u?.getAttribute('href') || u?.getAttribute('xlink:href') || '', kb = h.match(/^#icon-(\w+)Keyboard$/)?.[1]
    return kb ? KB_ICON[kb] || 'params' : iconFor(h + ' ' + el.textContent) }
  const SUB = { keys: 'qKeysSub', dpi: 'qDpiSub', macro: 'qMacroSub', params: 'qParamsSub' }
  // mouse tabs in the app's order: 0 Key Mapping, 1 DPI, 2 SSHS, 3 Shortcut, 4 Parameter, 5 Version
  const TABS = [['keys', 0, 'qKeys', 'qKeysSub'], ['dpi', 1, 'qDpi', 'qDpiSub'], ['macro', 3, 'qMacro', 'qMacroSub'], ['params', 4, 'qParams', 'qParamsSub']]
  const DEV_KEY = 'aula-mod:devices'   // product name -> { img, conn }, remembered from the device cards
  const LAYOUTS = ['mouse', 'keyboard', 'headset', 'headphone']
  const appTabs = () => document.querySelectorAll('.tool-bar .menu-item')
  const router = () => document.querySelector('#app')?.__vue_app__?.config.globalProperties.$router
  const store = () => document.querySelector('#app')?.__vue_app__?.config.globalProperties.$pinia?.state.value.aula   // read only
  const deviceRoot = () => location.hash.match(/^#\/(mouse|keyboard|headset|headphone)(\/|$)/)?.[1]
  const onHomePage = () => /^#\/(mouse|keyboard|headset|headphone)\/modHome/.test(location.hash)
  // 'list' = device select, 'page' = Home tab, 'tab' = any other page of an open device
  const mode = () => !S.enabled ? null : location.hash.startsWith('#/checkDevice') ? 'list' : !deviceRoot() ? null : onHomePage() ? 'page' : 'tab'
  const goHome = () => { const d = deviceRoot(); if (d) router()?.push(`/${d}/modHome`) }
  // empty child page under each device layout; the dashboard layer draws over the content area
  function addRoutes() {
    const R = router()
    if (!R) return
    for (const p of LAYOUTS) if (R.hasRoute(p) && !R.hasRoute('modHome-' + p)) R.addRoute(p, { path: 'modHome', name: 'modHome-' + p, component: { name: 'AulaModHome', render: () => null } })
  }
  function activeCard() {
    const cards = document.querySelectorAll('.check-device-parent')
    const i = [...document.querySelectorAll('.pointer-group .pointer-outer')].findIndex(d => d.classList.contains('active-point'))
    return cards[Math.max(0, i)] || null
  }
  function rememberCards(cards) {
    const dev = load(DEV_KEY, {})
    let changed = false
    for (const c of cards) {
      const n = c.querySelector('.product-name')?.textContent.trim()
      const v = { img: c.querySelector('img')?.src || '', conn: c.querySelector('.wireless-status')?.textContent.trim() || '' }
      if (n && v.img && (dev[n]?.img !== v.img || dev[n]?.conn !== v.conn)) { dev[n] = v; changed = true }
    }
    if (changed) save(DEV_KEY, dev)
  }
  const setVar = (k, v) => { const r = document.documentElement.style; if (r.getPropertyValue(k) !== v) r.setProperty(k, v) }
  const setHtml = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html } }   // unchanged -> no DOM write (the body observer would loop)
  const layer = id => { const el = document.createElement('div'); el.id = id; return el }
  const shell = layer('aula-mod-shell'), home = layer('aula-mod-home')
  let lastNav = []

  function renderHome() {
    addRoutes()
    // the welcome splash only links to the device list (its button is push('/checkDevice')): go straight there
    if (S.enabled && location.hash === '#/home') { router()?.replace('/checkDevice'); return }
    const root = document.documentElement, m = mode()
    root.toggleAttribute('data-mod-homeon', !!S.enabled)   // hides the app's "Device List" link: Home replaces it
    if (m) root.dataset.modShell = m; else delete root.dataset.modShell
    if (m === 'list' || m === 'page') root.dataset.modHome = m; else delete root.dataset.modHome
    if (!m) { shell.remove(); home.remove(); shell._h = home._h = ''; return }
    if (!shell.isConnected) document.body.append(shell)
    const bar = document.querySelector('.custom-titlebar')
    if (bar) setVar('--m-top', bar.getBoundingClientRect().bottom + 'px')

    // ---- what is on screen: device, connection, tabs (all read from the app's own markup) ----
    let cards = [], others = [], name, conn, img = ''
    if (m === 'list') {
      cards = [...document.querySelectorAll('.check-device-parent')]
      const card = activeCard()
      cards.forEach(c => c.toggleAttribute('data-mod-active', c === card))
      rememberCards(cards)
      name = card?.querySelector('.product-name')?.textContent.trim() || ''
      conn = card?.querySelector('.wireless-status')?.textContent.trim() || ''   // app's own (translated) text
      img = card?.querySelector('img')?.src || ''
    } else {
      const info = store()?.deviceInfo   // while the device is still starting up, its tool bar isn't there yet
      name = document.querySelector('.device-info .device-name')?.textContent.trim() || info?.customName || info?.pName || ''
      ;({ img = '', conn = '' } = load(DEV_KEY, {})[name] || {})
      const items = [...document.querySelectorAll('.dp-dr-popover .list-item')]
      others = (store()?.globalDevice || []).map((d, i) => ({ i, name: d.customName || d.pName || '', img: (Array.isArray(d.img) ? d.img[0] : d.img) || '', wired: d.wireless !== 1, cur: items[i]?.classList.contains('active-device') }))
        .filter(d => items[d.i] && !(d.cur || (!items.some(e => e.classList.contains('active-device')) && d.name === name)))
    }
    const wired = m !== 'list' && store()?.deviceInfo ? store().deviceInfo.wireless !== 1 : /\bwired?\b|有线|có dây/i.test(conn)
    const bat = name && load(BAT_KEY, {})[name]
    const batWhen = bat && (m === 'list' ? ago(bat.t) : T('live'))   // device open: the hidden tool bar was just read
    const mouse = m === 'list' || deviceRoot() === 'mouse'
    // sidebar: every tab of the open device; on the device list the mouse set (opens the device first)
    const nav = m === 'list'
      ? TABS.map(([ic, i, l]) => ({ ic, i, l: T(l), on: false }))
      : appTabs().length ? (lastNav = [...appTabs()].map((el, i) => { const l = el.textContent.trim(); return { ic: tabIcon(el), i, l, on: m === 'tab' && el.classList.contains('is-active-menu') } }))
      : lastNav.map(t => ({ ...t, on: false }))   // a page without the app's tab bar (Cloud Community): the tabs last seen
    const cur = nav.find(t => t.on)
    // mouse: Shortcut Commands is edited from Key Mapping's Shortcut Command tab, so it has no sidebar entry of its own
    const side = mouse ? nav.filter(t => t.ic !== 'macro').map(t => t.ic === 'keys' && cur?.ic === 'macro' ? { ...t, on: true } : t) : nav
    const dis = name ? '' : 'disabled', upd = S.enabled && update()
    const batBar = (b, cls = 'mh-bat') => `<span class="${cls} ${b.pct <= 20 ? 'low' : ''}" style="--lvl:${b.pct}%"></span>`
    // on a cable: the level the app shows (fresh), else the last one read, marked ≈ with its age (the sidebar has no room for it)
    const fresh = bat && Date.now() - bat.t < 120000, wiredPct = wired && bat ? ` · ${fresh ? '' : '≈'}${bat.pct}%` : ''
    const wiredBat = wiredPct && wiredPct + (fresh ? '' : ` · ${ago(bat.t)}`)
    const connLine = wired ? T('usb') + wiredPct : bat ? `${bat.pct}% · ${esc(conn)}` : esc(conn)

    setHtml(shell, `
      <aside class="mh-side">
        <button class="mh-devcard" data-go="home" ${dis}>
          <span class="mh-thumb">${img ? `<img src="${esc(img)}" alt="">` : svg('mouse')}</span>
          <span class="mh-dinfo"><b>${name ? esc(name) : T('noDevice')}</b>
            <small>${name ? `${bat && !wired ? batBar(bat) : svg(wired ? 'plug' : 'wifi')}${connLine}` : T('wake')}</small></span>
        </button>
        <nav>
          <button data-go="home" class="${m === 'tab' ? '' : 'on'}">${svg('home')}<span>${T('home')}</span></button>
          ${side.map(t => `<button data-tab="${t.i}" class="${t.on ? 'on' : ''}" ${dis}>${svg(t.ic)}<span>${esc(t.l)}</span></button>`).join('')}
        </nav>
        ${upd ? `<button class="mh-update" data-go="update" title="${T('updateTip')}">${svg('dl')}<span>${T('update').replace('{v}', esc(upd.tag))}</span></button>` : ''}
        ${m !== 'list' ? '' : `<div class="mh-slogan"><b>AULA</b><span>Play Smarter<br>Live Stronger</span><i></i></div>`}
        <button class="mh-settings" data-go="settings">${svg('gear')}<span>${T('settings')}</span></button>
      </aside>
      <header class="mh-head">
        <div>${m === 'tab'
          ? `<h1>${esc(cur?.l || document.querySelector('.cloud-page-drawer :is(.title-box .title, .panel-right .cfg-tab)')?.textContent.trim() || '')}</h1><p>${esc(SUB[cur?.ic] ? T(SUB[cur.ic]) : name)}</p>`
          : `<h1>${S.name ? `${T('hello')}, ${esc(S.name)}!` : `${T('hello')}!`} <span class="mh-wave">👋</span></h1><p>${T('homeSub')}</p>`}</div>
        ${name ? `<div class="mh-pill mh-panel">${bat && !wired ? `${batBar(bat)}${T('bat')} ${bat.pct}% · ${batWhen}<i class="mh-sep"></i>` : ''}
          ${svg(wired ? 'plug' : 'wifi')}${esc(conn)}<i class="mh-dot"></i></div>` : ''}
      </header>`)
    // the app's profile column goes right under the navigation
    const navEl = shell.querySelector('nav')
    setVar('--m-aside-top', navEl.getBoundingClientRect().bottom + 12 + 'px')

    if (m === 'tab') { home.remove(); home._h = ''; if (name && load(LAST_KEY, '') !== name) save(LAST_KEY, name); return }
    if (!home.isConnected) document.body.append(home)
    // quick access: mice get the fixed set with descriptions; other devices the app's own first four tabs
    const quick = m === 'list' ? TABS.map(([ic, i, l, s]) => ({ ic, i, l: T(l), sub: T(s) }))
      : mouse ? ['keys', 'dpi', 'macro', 'params'].map(ic => nav.find(t => t.ic === ic)).filter(Boolean).map(t => ({ ...t, sub: T(SUB[t.ic]) }))
      : nav.slice(0, 4).map(t => ({ ...t, sub: '' }))
    setHtml(home, `
      <div class="mh-hero">${m === 'page' ? `<div class="mh-cur">${img ? `<img src="${esc(img)}" alt="">` : ''}
        <div class="mh-namepill">${esc(name)}</div></div>
        ${others.length ? `<div class="mh-others">${others.map(d => { const b = load(BAT_KEY, {})[d.name]
          return `<button class="mh-dev mh-panel" data-dev="${d.i}" title="${T('switchTo')} ${esc(d.name)}">${d.img ? `<img src="${esc(d.img)}" alt="">` : ''}
            <b>${esc(d.name)}</b><small>${d.wired ? T('usb') : b ? `${T('bat')} ${b.pct}%` : '&nbsp;'}</small></button>` }).join('')}</div>` : ''}`
        : cards.length ? '' : `<div class="mh-none"><span>${svg('mouse')}</span><b>${T('noDevice')}</b><small>${T('wake')}</small></div>`}</div>
      <section class="mh-bottom">
        <div class="mh-card mh-panel"><h3>${T('quick')}</h3><div class="mh-quick">${quick.map(t =>
          `<button data-tab="${t.i}" ${dis}><span class="mh-qi">${svg(t.ic)}</span><b>${esc(t.l)}</b><small>${esc(t.sub)}</small>${svg('chev')}</button>`).join('')}</div></div>
        <div class="mh-card mh-panel mh-status"><h3>${T('status')}</h3>${name ? `
          <div class="mh-sbody">
            <div class="mh-ring"><svg viewBox="0 0 100 100"><circle class="t" cx="50" cy="50" r="45"/><circle class="v" cx="50" cy="50" r="45"/>
              <circle class="comet" cx="50" cy="50" r="45"/><g class="cap"><circle class="halo" cx="95" cy="50" r="5"/><circle cx="95" cy="50" r="3.2"/></g></svg>
              <div class="mh-ring-m">${wired ? '' : '<i class="rip"></i><i class="rip"></i>'}${img ? `<img src="${esc(img)}" alt="">` : svg('mouse')}</div></div>
            <div class="mh-stxt">${wired ? `<div class="mh-num">${svg('plug')}</div>` : '<div class="mh-num"><span class="mh-cnt"></span><small>%</small></div>'}
              <b>${esc(name)}</b><small class="mh-st"><i class="mh-live"></i><span class="mh-ok">${wired ? (wiredBat ? T('usb') + wiredBat : `${T('usb')} · ${T('noBatt')}`)
                : bat ? `${esc(conn)} · ${m === 'page' ? batWhen : '≈ ' + batWhen}` : T('noBat')}</span><span class="mh-chg">${T('charging')}</span></small></div>
          </div>`
          : `<p class="mh-empty">${T('noDevice')}</p>`}</div></section>`)
    // the battery value lives outside the HTML (a CSS var + flags on the layer), so an update slides the ring instead
    // of recreating the card
    const charging = m === 'page' && String(store()?.deviceInfo?.isCharging) === 'true'
    const pctVar = String(bat && !wired ? bat.pct : wired ? 100 : 0)
    if (home.style.getPropertyValue('--m-pct') !== pctVar) home.style.setProperty('--m-pct', pctVar)
    home.toggleAttribute('data-charging', !!name && charging)
    home.toggleAttribute('data-low', !!bat && !wired && bat.pct <= 20)
    home.toggleAttribute('data-nobat', !!name && !bat && !wired)
    home.toggleAttribute('data-wired', !!name && wired)
    if (m === 'list') autoOpen()
    else if (name && load(LAST_KEY, '') !== name) save(LAST_KEY, name)
  }
  // With Home inside the device (which also lists the other devices), the device list is only shown when nothing
  // is connected. Otherwise open the last used device — exactly as clicking its card — and land on Home.
  const LAST_KEY = 'aula-mod:last'
  let opening = false
  async function autoOpen() {
    if (opening || mode() !== 'list') return
    const cards = [...document.querySelectorAll('.check-device-parent')]
    if (!cards.length) return
    const last = load(LAST_KEY, '')
    opening = true
    ;(cards.find(c => c.querySelector('.product-name')?.textContent.trim() === last) || cards[0]).click()
    for (let n = 0; n < 100 && !deviceRoot(); n++) await new Promise(r => setTimeout(r, 100))
    opening = false
    if (deviceRoot()) goHome()
  }
  const later = () => setTimeout(renderHome, 60)   // the app changes routes / active tab via class changes the childList observer misses
  addEventListener('hashchange', later)
  addEventListener('resize', later)
  async function onClick(e) {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    if (b.dataset.dev) {   // same as picking it in the app's device dropdown; the app re-inits (its intro plays), then back to Home
      document.querySelectorAll('.dp-dr-popover .list-item')[+b.dataset.dev]?.click()
      await new Promise(r => setTimeout(r, 400))
      for (let n = 0; n < 150 && !store()?.logicReady; n++) await new Promise(r => setTimeout(r, 100))
      if (deviceRoot() && !onHomePage()) goHome()
      return
    }
    if (b.dataset.go === 'home') return goHome()
    if (b.dataset.go === 'update') return openUpdate()
    if (b.dataset.go === 'settings') {   // the app's own title-bar Settings button
      const btn = [...document.querySelectorAll('.window-controls .icon-container')].find(el => /setting|设置/i.test(el.dataset.modTip || el.title))
      return btn ? btn.click() : (location.hash = '#/setting')
    }
    if (!b.dataset.tab) return
    if (mode() !== 'list') {   // device already open: switch tab, instantly
      if (!appTabs().length) {   // no tab bar on this page: back to the device's Home first, then the tab
        goHome()
        for (let n = 0; n < 40 && !appTabs()[+b.dataset.tab]; n++) await new Promise(r => setTimeout(r, 100))
      }
      appTabs()[+b.dataset.tab]?.click(); return later()
    }
    const card = activeCard()
    if (!card) return
    card.click()   // same as clicking the device card
    for (let n = 0; n < 60; n++) {   // then the tab, once the device page is up (mice only)
      await new Promise(r => setTimeout(r, 100))
      const el = location.hash.startsWith('#/mouse') && appTabs()[+b.dataset.tab]
      if (el) { el.click(); return }
    }
  }
  shell.addEventListener('click', onClick)
  home.addEventListener('click', onClick)

  // The mod's settings live in Settings -> Theme Skin, as the first section.
  // Vue re-creates pages on navigation, so (re)attach whenever they appear.
  function mount() {
    if (!document.body) return
    // Settings page: a page header like the device pages (title + the open tab's name)
    const sc = S.enabled && document.querySelector('.setting-item-content')
    if (sc) {
      sc.style.setProperty('--m-set-title', JSON.stringify(T('settings')))
      sc.style.setProperty('--m-set-sub', JSON.stringify(document.querySelector('.setting-side-bar .is-select-radio')?.textContent.trim() || ''))
    }
    tips(); battery(); renderHome()
    document.documentElement.style.setProperty('--m-cta', JSON.stringify(T('cta')))
    document.documentElement.style.setProperty('--m-dev-title', JSON.stringify(T('devTitle')))
    document.documentElement.style.setProperty('--m-dpi-levels', JSON.stringify(T('dpiLevels')))
    document.documentElement.style.setProperty('--m-dpi-level', JSON.stringify(T('dpiLevel')))
    document.documentElement.style.setProperty('--m-dpi-sub', JSON.stringify(T('dpiSub')))
    document.documentElement.style.setProperty('--m-poll-sub', JSON.stringify(T('pollSub')))
    const list = document.querySelector('.key-set-content .menu-content')
    if (list && S.enabled && search.parentElement !== list) list.prepend(search)
    search.placeholder = T('search')
    filterCommands(); syncKeyboard()
    if (!floatRaf && document.querySelector('.key-set-content .ModelCanvas')) floatCards()
    if (!dpiRaf && document.querySelector('.dpi-info-content')) dpiFrame()
    if (!parRaf && document.querySelector('.meta-container')) paramFrame()
    if (!macRaf && document.querySelector('.macro-drawer, .macro-item-group')) macroFrame()
    syncApp()
    const first = document.querySelector('.setting-item-content .theme-item')
    if (!first) return
    // app's own Theme Color is overridden while the mod is on (Theme Mode still drives the 3D view's backdrop)
    first.dataset.modOverridden = ''
    const modeCard = document.querySelectorAll('.setting-item-content .theme-item')[1]
    if (modeCard) modeCard.dataset.modOverridden = ''
    if (host.parentElement !== first.parentElement || host.dataset.lang !== appLang()) { first.parentElement.insertBefore(host, first); host.dataset.lang = appLang(); render() }
  }
  let raf = 0
  // switching a Settings tab only flips classes and v-show (no childList change): refresh its header
  document.addEventListener('click', e => { if (e.target.closest?.('.setting-side-bar')) setTimeout(mount, 60) })
  // watched from <html>, not <body>: the script runs in <head>, so the shell is in place before the app's first paint
  new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(mount) })
    .observe(document.documentElement, { childList: true, subtree: true })

  const set = patch => { put(patch); save(KEY, S); apply(); mount(); render(); refit() }

  // ---------- settings section (Shadow DOM: isolated from the app's CSS, follows the mod's colours) ----------
  const host = document.createElement('div')
  host.id = 'aula-mod-host'
  // keep typing inside the section from reaching the app's key-capture handlers
  for (const t of ['keydown', 'keyup', 'keypress']) host.addEventListener(t, e => e.stopPropagation())
  const sh = host.attachShadow({ mode: 'open' })
  sh.innerHTML = `<style>
    :host { all: initial; display: block; margin-bottom: 28px; }
    * { box-sizing: border-box; font-family: var(--m-font, "Segoe UI", sans-serif); }
    svg { width: 16px; height: 16px; flex-shrink: 0; }
    .wrap { --fg: var(--m-text, var(--active-color, #e8eaf0)); --card: var(--m-surface, var(--bg, rgba(20,21,26,.8)));
      --line: var(--m-border, rgba(127,127,127,.2)); --soft: color-mix(in srgb, var(--fg) 6%, transparent);
      --mute: color-mix(in srgb, var(--fg) 55%, transparent); --r: var(--m-radius, 12px); color: var(--fg); font-size: 13px; }
    /* hero: name, what it does, theme switch, on/off */
    .hero { position: relative; display: flex; align-items: center; gap: 16px; padding: 18px 20px; margin-bottom: 14px; overflow: hidden;
      border: 1px solid var(--line); border-radius: calc(var(--r) + 4px); backdrop-filter: blur(var(--m-blur, 8px));
      background: linear-gradient(115deg, color-mix(in srgb, var(--a) 20%, var(--card)), var(--card) 55%); }
    .hero::after { content: ""; position: absolute; right: -60px; top: -90px; width: 260px; height: 260px; border-radius: 50%;
      background: radial-gradient(circle, color-mix(in srgb, var(--a) 28%, transparent), transparent 70%); pointer-events: none; }
    .logo { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 14px; background: var(--a); color: var(--on);
      box-shadow: 0 8px 24px color-mix(in srgb, var(--a) calc(45% * var(--m-glow-k, 1)), transparent); flex-shrink: 0; }
    .logo svg { width: 24px; height: 24px; }
    .ht { flex: 1; min-width: 0; }
    .ht h2 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -.01em; }
    .ht .ver { font-size: 11px; font-weight: 600; color: var(--mute); }
    .ht p { margin: 3px 0 0; color: var(--mute); font-size: 12px; }
    .hero > * { position: relative; z-index: 1; }
    /* segmented pills */
    .seg { display: flex; gap: 2px; padding: 4px; border-radius: 999px; background: var(--soft); border: 1px solid var(--line); }
    .seg button { display: flex; align-items: center; justify-content: center; gap: 6px; flex: 1; padding: 7px 14px; border: 0; border-radius: 999px;
      background: none; color: var(--mute); font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: background .2s, color .2s; }
    .seg button:hover { color: var(--fg); }
    .seg button.on { background: var(--a); color: var(--on); box-shadow: 0 2px 10px color-mix(in srgb, var(--a) calc(40% * var(--m-glow-k, 1)), transparent); }
    .seg.tiles { display: grid; grid-template-columns: repeat(4, 1fr); border-radius: calc(var(--r) - 2px); }
    .seg.tiles button { flex-direction: column; gap: 5px; padding: 9px 4px; border-radius: calc(var(--r) - 5px); font-size: 11px; }
    .seg.tiles svg { width: 18px; height: 18px; }
    /* layout */
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; align-items: stretch; }
    .col { display: flex; flex-direction: column; gap: 14px; }
    .col > .card:last-child { flex: 1; }
    .card { padding: 16px; background: var(--card); border: 1px solid var(--line); border-radius: calc(var(--r) + 2px); backdrop-filter: blur(var(--m-blur, 8px)); }
    h4 { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; font-size: 14px; font-weight: 700; }
    h4 > svg { width: 30px; height: 30px; padding: 7px; border-radius: 9px; color: var(--a); background: color-mix(in srgb, var(--a) 14%, transparent); }
    h5 { margin: 16px 0 10px; font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--mute); }
    .tag { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 600;
      color: var(--mute); background: var(--soft); border: 1px solid var(--line); }
    .tag svg { width: 12px; height: 12px; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 38px; }
    .row > label { white-space: nowrap; }
    .hint { margin-top: 10px; color: var(--mute); font-size: 11px; line-height: 1.45; }
    /* the two themes, drawn as tiny windows in their own colours */
    .themes { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .tcard { padding: 0; overflow: hidden; text-align: left; cursor: pointer; background: var(--soft); border: 1px solid var(--line);
      border-radius: var(--r); transition: transform .15s, box-shadow .2s, border-color .2s; }
    .tcard:hover { transform: translateY(-2px); }
    .tcard.on { border-color: var(--a); box-shadow: 0 0 0 3px color-mix(in srgb, var(--a) 28%, transparent); }
    .mock { display: grid; grid-template-columns: 32% 1fr; gap: 5px; height: 82px; padding: 8px; background: var(--bg); }
    .mock i { display: flex; flex-direction: column; gap: 5px; padding: 6px; border-radius: 6px; background: var(--sf); }
    .mock b { display: block; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--tx) 28%, transparent); }
    .mock .side b:first-child { background: var(--ac); }
    .mock .h { width: 55%; height: 6px; background: var(--tx); }
    .mock .s { width: 70%; }
    .mock .pill { width: 40%; height: 11px; margin-top: auto; border-radius: 6px; background: var(--ac); }
    .tname { display: flex; align-items: center; gap: 6px; padding: 9px 10px; font-size: 12px; font-weight: 600; color: var(--fg); }
    .tname em { margin-left: auto; padding: 2px 8px; border-radius: 999px; font-size: 10px; font-style: normal; background: var(--a); color: var(--on); }
    /* presets: left half = dark theme, right half = light theme, dot = accent */
    .dots { display: flex; flex-wrap: wrap; gap: 10px; }
    .dot { position: relative; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 50%; cursor: pointer;
      background: linear-gradient(90deg, var(--d) 50%, var(--l) 50%); box-shadow: inset 0 0 0 1px rgba(127,127,127,.35); transition: transform .15s, box-shadow .2s; }
    .dot::after { content: ""; position: absolute; inset: 10px; border-radius: 50%; background: var(--ac); }
    .dot:hover { transform: scale(1.1); }
    .dot.on { box-shadow: 0 0 0 2px var(--m-surface-solid, #111), 0 0 0 4px var(--a); }
    .dot.user { outline: 1.5px dashed var(--mute); outline-offset: 2px; }
    .inline { display: flex; gap: 8px; margin-top: 14px; }
    /* inputs */
    input.pname, select { min-width: 0; padding: 8px 14px; color: var(--fg); font-size: 12px; background: var(--soft); border: 1px solid var(--line); border-radius: 999px; outline: none; }
    input.pname { flex: 1; } input.nm { flex: 0 1 160px; }
    select { appearance: none; padding-right: 32px; cursor: pointer;
      background: var(--soft) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") right 10px center / 14px no-repeat; }
    select option { background: var(--m-surface-solid, #1a1b20); color: var(--fg); }
    input.pname:focus, select:focus { border-color: var(--a); box-shadow: 0 0 0 3px color-mix(in srgb, var(--a) 22%, transparent); }
    .clr { display: flex; align-items: center; gap: 8px; padding: 3px 3px 3px 12px; border-radius: 999px; background: var(--soft); border: 1px solid var(--line); cursor: pointer; }
    .clr:hover { border-color: var(--mute); }
    .hex { font: 600 11px/1 Consolas, monospace; color: var(--mute); letter-spacing: .04em; }
    input[type=color] { appearance: none; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; }
    input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
    input[type=color]::-webkit-color-swatch { border: 0; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(127,127,127,.45); }
    .rng { display: flex; align-items: center; gap: 10px; }
    input[type=range] { appearance: none; width: 128px; height: 6px; margin: 0; border-radius: 3px; cursor: pointer;
      background: linear-gradient(90deg, var(--a) var(--p), color-mix(in srgb, var(--fg) 14%, transparent) var(--p)); }
    input[type=range]::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; border-radius: 50%; background: #fff;
      box-shadow: 0 0 0 3px var(--a), 0 2px 8px rgba(0,0,0,.35); transition: transform .15s; }
    input[type=range]:active::-webkit-slider-thumb { transform: scale(1.15); }
    .val { min-width: 40px; text-align: right; color: var(--mute); font-size: 12px; font-variant-numeric: tabular-nums; }
    .switch { position: relative; flex-shrink: 0; width: 42px; height: 24px; border: 0; border-radius: 12px; cursor: pointer;
      background: color-mix(in srgb, var(--fg) 20%, transparent); transition: background .2s; }
    .switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff;
      box-shadow: 0 1px 4px rgba(0,0,0,.3); transition: left .2s cubic-bezier(.4,0,.2,1); }
    .switch.on { background: var(--a); } .switch.on::after { left: 21px; }
    /* buttons */
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 8px 14px; color: var(--fg); font-size: 12px; font-weight: 600;
      background: var(--soft); border: 1px solid var(--line); border-radius: 999px; cursor: pointer; white-space: nowrap; transition: border-color .2s, background .2s; }
    .btn:hover { border-color: var(--mute); background: color-mix(in srgb, var(--fg) 10%, transparent); }
    .btn.primary { background: var(--a); border-color: var(--a); color: var(--on); }
    .btn svg { width: 14px; height: 14px; }
    .actions { display: flex; flex-wrap: wrap; gap: 6px; }
    .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .acts .btn { flex-direction: column; gap: 6px; padding: 12px 8px; border-radius: var(--r); white-space: normal; text-align: center; font-weight: 500; }
    .acts .btn svg { width: 18px; height: 18px; color: var(--a); }
    .acts .danger svg { color: #ef4444; }
  </style><div class="wrap"></div>`
  const $ = s => sh.querySelector(s)

  // palette keys live in the theme on screen, the rest in S
  const own = k => k in PAL ? P() : S
  const get = k => own(k)[k]
  const put = patch => { for (const k in patch) own(k)[k] = patch[k] }
  const PI = {
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c.9 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.3-4-7.8-9-7.8z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15.5" cy="8.5" r="1"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
    type: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    spark: '<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z"/><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    box: '<path d="M21 8v12H3V8"/><path d="M1 3h22v5H1zM10 12h4"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    upload: '<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
  }
  const ic = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PI[k]}</svg>`
  const pct = (v, min, max) => (v - min) / (max - min) * 100 + '%'
  const range = (k, min, max, unit = '') =>
    `<div class="row"><label>${T(k)}</label><span class="rng"><input type="range" data-k="${k}" data-u="${unit}" min="${min}" max="${max}" value="${get(k)}"
      style="--p:${pct(get(k), min, max)}"><span class="val">${get(k)}${unit}</span></span></div>`
  const color = (k, label = T(k)) => `<div class="row"><label>${label}</label><label class="clr"><span class="hex">${esc(get(k)).toUpperCase()}</span><input type="color" data-k="${k}" value="${esc(get(k))}"></label></div>`
  const seg = (k, opts, icons = {}, cls = '') => `<div class="seg ${cls}">${Object.entries(opts).map(([v, l]) =>
    `<button data-seg="${k}" data-v="${v}" class="${get(k) === v ? 'on' : ''}">${icons[v] ? ic(icons[v]) : ''}<span>${l}</span></button>`).join('')}</div>`
  const sw = k => `<button class="switch ${get(k) ? 'on' : ''}" data-sw="${k}"></button>`
  const opt = (k, v, l) => `<option value="${esc(v)}" ${get(k) === v ? 'selected' : ''}>${l}</option>`
  // a theme as a tiny window in its own colours
  const bgOf = (p, m) => p.bgType === 'aurora' ? `radial-gradient(120% 90% at 15% 0%, ${mix(p.accent, p.bgColor, .35)}, ${p.bgColor} 70%)`
    : p.bgType === 'media' && media[m]?.kind === 'img' ? `center / cover url("${media[m].url}")` : p.bgColor
  const tcard = m => { const p = S[m], on = curMode() === m
    return `<button class="tcard ${on ? 'on' : ''}" data-mode="${m}" style="${esc(`--bg:${bgOf(p, m)};--sf:${p.surface};--tx:${p.text};--ac:${p.accent}`)}">
      <span class="mock"><i class="side"><b></b><b></b><b></b><b></b></i><i class="main"><b class="h"></b><b></b><b class="s"></b><b class="pill"></b></i></span>
      <span class="tname">${ic(m === 'dark' ? 'moon' : 'sun')}${T(m)}${on ? `<em>${S.mode === 'system' ? T('system') : T('active')}</em>` : ''}</span></button>` }
  // preset dot: left half dark theme, right half light theme, centre = accent of the theme on screen
  const pdot = (attr, n, p, title = n) => { const d = p.dark || p, l = p.light || p, a = (p[curMode()] || p).accent
    return `<button class="dot ${a.toLowerCase() === P().accent.toLowerCase() ? 'on' : ''} ${attr === 'data-upreset' ? 'user' : ''}" ${attr}="${esc(n)}" title="${esc(title)}"
      style="${esc(`--d:${d.surface};--l:${l.surface};--ac:${a}`)}"></button>` }
  // ---------- theme: the mod decides dark/light; the app's Theme Mode (3D view backdrop) is clicked to match ----------
  const appThemeBtn = () => [...document.querySelectorAll('.custom-titlebar .icon-container')]
    .find(d => /#icon-electron(Light|Dark)Theme$/.test(d.querySelector('use')?.getAttribute('xlink:href') || d.querySelector('use')?.getAttribute('href') || ''))
  // 'custom' = the app's Background Skin is on: it fits either theme, and clicking the switch would remove it
  const appMode = () => { const t = document.documentElement.dataset.theme; return t === 'custom' ? curMode() : t === 'light' ? 'light' : 'dark' }
  let syncing = false, waitApp = 0
  // the title-bar Theme Switch toggles light/dark: one click when the app's mode differs from the mod's.
  // The app flips data-theme a moment later, so no second click until it has (or 1.5 s passed): two would cancel out.
  function syncApp() {
    if (!S.enabled || syncing || appMode() === curMode() || performance.now() < waitApp) return
    const b = appThemeBtn()
    if (!b) return
    syncing = true; waitApp = performance.now() + 1500
    try { b.click() } finally { syncing = false }
  }
  new MutationObserver(() => { waitApp = 0; syncApp() }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  // theme change as a circle growing from where it was clicked
  function morph(fn, ev) {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return fn()
    const x = ev?.clientX ?? innerWidth / 2, y = ev?.clientY ?? 0
    const t = document.startViewTransition(async () => { fn(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) })
    t.ready.then(() => {
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
      document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 480, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })
    }, () => {})
  }
  const setMode = (mode, ev) => morph(() => { set({ mode }); syncApp() }, ev)
  // the title-bar sun/moon switches the mod's theme (the app follows through syncApp)
  document.addEventListener('click', e => {
    if (syncing || !S.enabled) return
    const b = e.target.closest?.('.custom-titlebar .icon-container')
    if (!b || b !== appThemeBtn()) return
    e.stopPropagation(); e.preventDefault()
    setMode(curMode() === 'dark' ? 'light' : 'dark', e)
  }, true)
  sysDark.addEventListener('change', () => { if (S.mode === 'system') morph(() => { apply(); mount(); render(); syncApp() }) })
  const accentVars = a => { $('.wrap').style.setProperty('--a', a); $('.wrap').style.setProperty('--on', onColor(a)) }

  function render() {
    if (!host.isConnected) return
    accentVars(P().accent)
    const user = load(PRESETS_KEY, {}), m = curMode(), bt = get('bgType'), md = media[m]
    const tag = `<span class="tag">${ic(m === 'dark' ? 'moon' : 'sun')}${T(m)}</span>`
    const hero = `<div class="hero"><span class="logo">${ic('palette')}</span><div class="ht"><h2>AULA Mod${VERSION.startsWith('__') ? '' : ` <small class="ver">v${esc(VERSION)}</small>`}</h2><p>${T('sub')}</p></div>
      ${update() ? `<button class="btn primary" data-act="update" title="${T('updateTip')}">${ic('download')}${T('update').replace('{v}', esc(update().tag))}</button>` : ''}
      ${S.enabled ? seg('mode', { dark: T('dark'), light: T('light'), system: T('system') }, { dark: 'moon', light: 'sun', system: 'monitor' }) : ''}${sw('enabled')}</div>`
    if (!S.enabled) { $('.wrap').innerHTML = hero; return }
    $('.wrap').innerHTML = hero + `<div class="grid">
      <div class="col">
        <div class="card">
          <h4>${ic('layers')}${T('themes')}</h4>
          <div class="themes">${tcard('dark')}${tcard('light')}</div>
          <div class="hint">${T('themesHint')}</div>
          <h5>${T('presets')}</h5>
          <div class="dots">${Object.entries(BUILTIN).map(([n, p]) => pdot('data-preset', n, p)).join('')}${Object.keys(user).map(n => pdot('data-upreset', n, user[n], `${n} · ${T('rclick')}`)).join('')}</div>
          <div class="inline"><input class="pname pn" maxlength="24" placeholder="${T('presetName')}"><button class="btn" data-act="savePreset">${ic('plus')}${T('save')}</button></div>
        </div>
        <div class="card">
          <h4>${ic('user')}${T('general')}</h4>
          <div class="row"><label>${T('yourName')}</label><input class="pname nm" data-k="name" maxlength="24" value="${esc(S.name)}"></div>
        </div>
      </div>
      <div class="col">
        <div class="card">
          <h4>${ic('palette')}${T('colors')}${tag}</h4>
          ${color('accent')}${color('text')}${color('surface')}
          ${range('surfaceAlpha', 20, 100, '%')}${range('blur', 0, 40, 'px')}
          <div class="row"><label>${T('glow')}</label>${sw('glow')}</div>
        </div>
        <div class="card">
          <h4>${ic('type')}${T('shape')}</h4>
          ${range('radius', 0, 24, 'px')}${range('scale', 12, 16, 'px')}
          <div class="row"><label>${T('font')}</label><select data-k="font">${Object.entries(FONTS).map(([n, f]) => opt('font', f, n)).join('')}</select></div>
        </div>
      </div>
      <div class="col">
        <div class="card">
          <h4>${ic('image')}${T('bg')}${tag}</h4>
          ${seg('bgType', { app: T('bgApp'), color: T('bgColor'), aurora: T('bgAurora'), media: T('bgMedia') }, { app: 'layers', color: 'drop', aurora: 'spark', media: 'image' }, 'tiles')}
          ${bt === 'color' || bt === 'aurora' ? color('bgColor', T('color')) : ''}
          ${bt === 'media' ? `<div class="hint" style="margin:12px 0 8px">${md ? T('fileOk') : T('noFile')}</div>
            <div class="actions"><button class="btn primary" style="flex:1" data-act="pick">${ic('upload')}${T('pick')}</button>${md ? `<button class="btn" data-act="clearMedia">${T('remove')}</button>` : ''}</div>
            <div class="row"><label>${T('fit')}</label><select data-k="bgFit">${opt('bgFit', 'cover', T('cover'))}${opt('bgFit', 'contain', T('contain'))}${opt('bgFit', 'fill', T('fill'))}</select></div>` : ''}
          ${bt === 'app' || bt === 'media' ? range('bgDim', 0, 95, '%') + range('bgBlur', 0, 30, 'px') + range('bgSat', 0, 200, '%') : ''}
          ${bt === 'app' ? `<div class="hint">${T('appHint')}</div>` : ''}
        </div>
        <div class="card">
          <h4>${ic('box')}${T('backup')}</h4>
          <div class="acts">
            <button class="btn" data-act="exportFile">${ic('download')}<span>${T('exportFile')}</span></button>
            <button class="btn" data-act="importFile">${ic('upload')}<span>${T('importFile')}</span></button>
            <button class="btn" data-act="copy">${ic('copy')}<span>${T('copy')}</span></button>
            <button class="btn danger" data-act="reset">${ic('reset')}<span>${T('reset')}</span></button>
          </div>
        </div>
      </div></div>`
  }

  const file = document.createElement('input')
  file.type = 'file'; file.accept = 'image/*,video/*'
  file.onchange = async () => {
    const f = file.files[0]; file.value = ''
    if (!f) return
    await idbDo('readwrite', s => s.put(f, mediaKey(curMode())))
    await loadMedia(); set({ bgType: 'media' })
  }
  const cfgOut = () => { const { enabled, ...cfg } = S; return JSON.stringify(cfg, null, 2) }
  // only known keys with the right type get in (fromStored) — a config file can't inject anything else
  const cfgIn = text => { const { enabled, ...cfg } = fromStored(JSON.parse(text)); return cfg }
  const jsonFile = document.createElement('input')
  jsonFile.type = 'file'; jsonFile.accept = '.json,application/json'
  jsonFile.onchange = async () => {
    const f = jsonFile.files[0]; jsonFile.value = ''
    if (!f) return
    try { const cfg = cfgIn(await f.text()); morph(() => { Object.assign(S, cfg); set({}); syncApp() }); flash('importFile', T('imported')) } catch { flash('importFile', T('bad')) }
  }
  const flash = (act, text) => { const b = $(`[data-act=${act}]`); if (b) { b.textContent = text; setTimeout(() => render(), 1500) } }

  sh.addEventListener('input', e => {
    const k = e.target.dataset.k
    if (!k) return
    const val = e.target.type === 'range' ? +e.target.value : e.target.value
    put({ [k]: val }); save(KEY, S); apply()
    if (e.target.type === 'range') { e.target.nextElementSibling.textContent = val + e.target.dataset.u; e.target.style.setProperty('--p', pct(val, +e.target.min, +e.target.max)) }
    if (e.target.type === 'color') e.target.previousElementSibling.textContent = val.toUpperCase()
    if (k === 'accent') accentVars(val)
    if (k === 'name') renderHome()
  })
  sh.addEventListener('change', e => { if (e.target.type === 'color') render() })
  sh.addEventListener('contextmenu', e => {
    const n = e.target.closest('[data-upreset]')?.dataset.upreset
    if (!n) return
    e.preventDefault()
    const user = load(PRESETS_KEY, {}); delete user[n]; save(PRESETS_KEY, user); render()
  })
  sh.addEventListener('click', async e => {
    const t = e.target.closest('button')
    if (!t) return
    if (t.dataset.seg === 'mode') return setMode(t.dataset.v, e)
    if (t.dataset.mode) return setMode(t.dataset.mode, e)
    if (t.dataset.seg) return set({ [t.dataset.seg]: t.dataset.v })
    if (t.dataset.sw === 'enabled') { set({ enabled: !S.enabled }); return syncApp() }
    if (t.dataset.sw) return set({ [t.dataset.sw]: !get(t.dataset.sw) })
    // presets fill both themes; an old single-palette user preset only the theme on screen
    const pr = t.dataset.preset ? BUILTIN[t.dataset.preset] : t.dataset.upreset && load(PRESETS_KEY, {})[t.dataset.upreset]
    if (pr) {
      if (pr.dark) for (const m of ['dark', 'light']) S[m] = clean({ ...S[m], ...pr[m] }, PAL)
      else S[curMode()] = clean({ ...P(), ...pr }, PAL)
      return set({})
    }
    switch (t.dataset.act) {
      case 'pick': return file.click()
      case 'update': return openUpdate()
      case 'clearMedia': await idbDo('readwrite', s => s.delete(mediaKey(curMode()))); await loadMedia(); return set({ bgType: 'app' })
      case 'reset': S = fromStored({}); return morph(() => { set({}); syncApp() })
      case 'copy': navigator.clipboard?.writeText(cfgOut()).catch(() => {}); return flash('copy', T('copied'))
      case 'exportFile': {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([cfgOut()], { type: 'application/json' }))
        a.download = 'aula-mod-theme.json'; a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 10000); return
      }
      case 'importFile': return jsonFile.click()
      case 'savePreset': {
        const name = $('.pn').value.trim() || 'Preset ' + (Object.keys(load(PRESETS_KEY, {})).length + 1)
        save(PRESETS_KEY, { ...load(PRESETS_KEY, {}), [name]: { dark: { ...S.dark }, light: { ...S.light } } })
        return render()
      }
    }
  })

  // palette and data-mod go on <html> at once (the script loads in <head>), so the app never shows its stock look first;
  // the media background follows when IndexedDB answers
  apply()
  const boot = () => {
    apply(); mount(); refit()
    loadMedia().then(apply, () => {})
    setTimeout(checkUpdate, 4000)
  }
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', boot) : boot()
})()
