# AVE-009 — OpenRaster (.ora) read/write and autosave

**Status:** Done
**Priority:** Highest
**Milestone:** v0.8
**Branch:** `feature/ora-autosave`
**Depends on:** AVE-008 ✅
**Spec:** `Docs/PRD/AVE_PRD_v1.2.md` §10.1, §10.2, §12.2, §5.5
**Read first:** `CLAUDE.md`

---

## Goal

Make drawings genuinely persistent in Ave's native OpenRaster (`.ora`) format, add PNG/JPG open & export, and protect work with automatic background saving:

- **Native `.ora` archive (OpenRaster 0.0.5, D-113):**
  - First uncompressed entry `mimetype` containing `image/openraster`
  - `stack.xml` describing canvas dimensions, DPI, layer order (top-to-bottom), name, opacity, visibility, `svg:src-over` / `svg:multiply`, and `edit-locked`
  - One lossless PNG per layer (`data/layer-XXX.png`) plus `mergedimage.png` and `Thumbnails/thumbnail.png`
  - `ave-meta.json` preserving Ave-specific layer IDs, lock flags, active layer ID, active brush preset, and DPI
  - Interoperable with external `.ora` files (including nested `<stack>` groups)
- **File commands & shortcuts (`Dosya` menu):**
  - `Yeni Çizim` (`Ctrl+N`)
  - `Aç...` (`Ctrl+O`) — `.ora`, `.png`, `.jpg`, `.jpeg`
  - `Kaydet` (`Ctrl+S`) — saves in-place to open `.ora` path or prompts Save As
  - `Farklı Kaydet...` (`Ctrl+Shift+S`) — saves to a chosen `.ora` path
  - `PNG Dışa Aktar...` (`Ctrl+E`) and `JPG Dışa Aktar...` (`Ctrl+Shift+E`)
- **Autosave (PRD §12.2, D-104):**
  - Saves ~3 s after drawing/layer edits stop, and synchronously before window close
  - Existing `.ora` files autosave in-place; untitled drawings autosave to `%APPDATA%\com.ave.app\autosave\draft.ora` and recover on next launch

## Out of scope

New Document dimensions dialog & Home screen recent-files rebuild (`v0.9`, `AVE-010`) · image effects (`v0.10`, `AVE-011`) · `.psd` / `.kra` import (§10.2)

---

## Measurements (Rule 003)

Measured on Windows after `npm run tauri build` (`v0.8.0`, release profile):

- **Executable size (`src-tauri/target/release/ave.exe`):** `3.67 MB` (`3,845,632` bytes — target `< 40 MB`)
- **NSIS installer (`Ave_0.8.0_x64-setup.exe`):** `1.34 MB` (`1,404,679` bytes)
- **Cold start to window ready (`MainWindowHandle != 0` + `WaitForInputIdle`):** `857 ms` / `74 ms` / `47 ms` (avg `326 ms`, target `< 1.5 s`)

---

## Acceptance criteria

- [x] Pure TS ZIP & OpenRaster 0.0.5 codec (`mimetype` first & STORED, `stack.xml`, per-layer PNGs, `mergedimage.png`, `Thumbnails/thumbnail.png`, `ave-meta.json`) passes unit verification (UTF-8 Turkish names, DEFLATE inflation, nested `<stack>` flattening, bottom-to-top layer order)
- [x] `Dosya` menu & shortcuts implement `Aç...` (`Ctrl+O`), `Kaydet` (`Ctrl+S`), `Farklı Kaydet...` (`Ctrl+Shift+S`), `PNG Dışa Aktar...` (`Ctrl+E`), `JPG Dışa Aktar...` (`Ctrl+Shift+E`)
- [x] `TitleBar` displays live document name and `•` dirty indicator
- [x] Autosave writes ~3 s after editing stops and on window close, with startup recovery in `App.tsx`
- [x] Neutral grey v0.6 panel button styling restored in `Fırçalar` and `Seçim` panels
- [x] `npm run build` and `npm run tauri build` pass cleanly with `.exe` < 40 MB and cold start < 1.5 s

