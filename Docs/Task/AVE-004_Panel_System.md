# AVE-004 — Panel system, Focus Mode, and menu bar

**Status:** Done
**Priority:** Highest
**Milestone:** v0.4
**Branch:** `feature/panel-system`
**Depends on:** AVE-003 ✅
**Spec:** `Docs/PRD/AVE_PRD_v1.2.md` §4.3, §5, §6
**Read first:** `CLAUDE.md`

---

## Goal

Establish Ave's permanent workspace architecture per PRD v1.2 §5:

- Three-level floating panel system (`Normal → Small → Hidden`, D-002) with no `✕` close buttons (D-011)
- Focus Mode (`Tab` / top-bar toggle) hiding everything except the canvas and a fixed top-right restore button (D-003)
- Top menu bar integrated into the frameless title bar (D-114), keeping only working entries (Rule 004)
- Draggable left `Araçlar` panel replacing the temporary top toolbar (Rule 002)
- Draggable bottom `Hızlı Menü` strip
- Desktop canvas navigation (`Space + drag` / middle-mouse pan, `Ctrl+0`, `Ctrl+1`, `Ctrl++`, `Ctrl+-`)
- Workspace layout and Focus Mode persistence across restarts (D-004)

## Out of scope

Colour picker (`v0.5`) · Layers and `Katman` menu (`v0.5`, Rule 004) · Free selection (`v0.6`) · Brush presets (`v0.7`) · `.ora` files and autosave (`v0.8`)

---

## Measurements (Rule 003)

Measured on Windows after `npm run tauri build` (`v0.4.0`, release profile):

- **Executable size (`src-tauri/target/release/ave.exe`):** `3.64 MB` (`3,814,912` bytes — target `< 40 MB`)
- **NSIS installer (`Ave_0.4.0_x64-setup.exe`):** `1.32 MB` (`1,379,441` bytes)
- **Cold start to window ready (`MainWindowHandle != 0` + `WaitForInputIdle`):**
  - Run 1: `795 ms`
  - Run 2: `70 ms`
  - Run 3: `37 ms`
  - Average: `300.7 ms` (target `< 1.5 s`)

---

## Acceptance criteria

- [x] Floating panels cycle `Normal → Small → Hidden` cleanly with zero `✕` close buttons
- [x] `Small` panels render icon-only at ~30 % opacity, fade to ~20 % after 2.5 s idle, and return to full opacity on hover
- [ ] Floating panels drag smoothly within the workspace and clamp inside viewport bounds *(header drag + viewport clamp wired in `FloatingPanel.tsx`; needs interactive desktop mouse drag check)*
- [x] Focus Mode hides the top bar and all panels, leaving only the canvas and top-right restore button, and restores exact prior panel positions and modes
- [x] Menu bar renders working entries (`AVE`, `Dosya`, `Düzenle`, `Görünüm`, `Yardım`) without `Katman` (Rule 004)
- [ ] Desktop pan (`Space + drag`, middle-mouse drag) and zoom shortcuts (`Ctrl+0`, `Ctrl+1`, `Ctrl++`, `Ctrl+-`) work cleanly *(`Ctrl+0`/`Ctrl+1` verified in browser; `Space+drag` / middle-mouse pan wired in `CanvasSurface.tsx`)*
- [ ] Workspace state persists to `<app_config_dir>/workspace-state.json` via `src/platform/files.ts` *(Rust commands + store hydration wired & unit-verified; runtime Tauri restart write needs interactive desktop check)*
- [x] `src/domain/` and `src/state/` remain free of React, DOM, and Tauri imports
- [x] Only `src/platform/files.ts` imports `@tauri-apps/*`
- [x] `npm run build` and `npm run tauri build` pass, with `.exe` < 40 MB and cold start < 1.5 s
