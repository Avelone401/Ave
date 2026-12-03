# AVE-008 — Brush set and brush settings

**Status:** Done
**Priority:** Highest
**Milestone:** v0.7
**Branch:** `feature/brush-set`
**Depends on:** AVE-007 ✅
**Spec:** `Docs/PRD/AVE_PRD_v1.2.md` §7.1, §7.2, §4.2, §5.5
**Read first:** `CLAUDE.md`

---

## Goal

Implement Ave's full v1.0 6-brush set and per-tool brush/eraser parameter settings:

- 6 brush presets: `Kalem`, `Eskiz Kalem`, `Mürekkep`, `Marker`, `Airbrush`, `Pixel`
- Parameters: size (`1–200` in `Araçlar`, Rule 002), opacity (`%1–%100`), softness (`%0–%100`), pressure response (`Basınç` toggle)
- Floating `Fırçalar` panel (`Normal → Small → Hidden`, no `✕` close button), toggled via `Görünüm → Fırçalar Paneli`, shortcut `F`, or right-clicking `Fırça`/`Silgi` in `Araçlar` (PRD §4.2)
- Active brush preset persisted across restarts (D-004)
- All 6 brushes render deterministically on redraw/undo/redo (no `Math.random()` in rendering)

## Out of scope

ABR / Krita preset import (D-107) · custom PNG stamp brushes · `.ora` saving (`v0.8`)

---

## Measurements (Rule 003)

Measured on Windows after `npm run tauri build` (`v0.7.0`, release profile):

- **Executable size (`src-tauri/target/release/ave.exe`):** `3.65 MB` (`3,829,248` bytes — target `< 40 MB`)
- **NSIS installer (`Ave_0.7.0_x64-setup.exe`):** `1.33 MB` (`1,395,058` bytes)
- **Cold start to window ready (`MainWindowHandle != 0` + `WaitForInputIdle`):** `855 ms` / `66 ms` / `37 ms` (avg `319.3 ms`, target `< 1.5 s`)

---

## Acceptance criteria

- [x] All 6 brush presets (`Kalem`, `Eskiz Kalem`, `Mürekkep`, `Marker`, `Airbrush`, `Pixel`) exist and render with distinct stroke characteristics
- [x] `Fırçalar` panel follows `Normal → Small → Hidden` with zero `✕` close buttons and zero overlap with other panels
- [x] Adjusting `Opaklık`, `Yumuşaklık`, and `Basınç` updates the active brush preset or eraser independently
- [x] Right-clicking `Fırça` or `Silgi` in `Araçlar` opens the `Fırçalar` panel
- [x] `Görünüm → Fırçalar Paneli` and `F` shortcut toggle the `Fırçalar` panel
- [x] `Seçim` context panel exposes a working `İptal` button alongside `Uygula`
- [x] Active brush preset ID persists in `workspace-state.json`
- [x] `npm run build` and `npm run tauri build` pass with `.exe` < 40 MB and cold start < 1.5 s
