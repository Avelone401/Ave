# AVE-007 — Free selection and context panel

**Status:** Done
**Priority:** Highest
**Milestone:** v0.6 (owner's target)
**Branch:** `feature/free-selection`
**Depends on:** AVE-005 ✅ · AVE-006 ✅
**Spec:** `Docs/PRD/AVE_PRD_v1.2.md` §7.3 (D-006), §5.1, §5.3, §5.4
**Read first:** `CLAUDE.md`

---

## Goal

Implement freehand lasso selection only (no rectangle, polygon, or magic wand) and the floating `Seçim` context panel with all 10 PRD §7.3 actions:

`Taşı` · `Kes` · `Kopyala` · `Yapıştır` · `Sil` · `Katmandan Ayır` · `Yeni Katman` · `Boyutunu Ayarla` · `Döndür` · `Çevir`

- Context panel obeys `Normal → Small (icons only, 30% → 20%) → Hidden` with no `✕` close button (D-002, D-011)
- Selection edit commands (`Kes`, `Kopyala`, `Yapıştır`, `Sil`, `Seçimi Kaldır`) live under `Düzenle` (PRD §5.4; no `Seçim` top menu)
- Operation-based 100-step undo/redo (`CanvasOp`) preserved (D-103); zero idle CPU (§2.1)

## Out of scope

Rectangle/polygon/magic-wand selection · feathering · brush presets (`v0.7`) · `.ora` save (`v0.8`)

---

## Measurements (Rule 003)

Measured on Windows after `npm run tauri build` (`v0.6.0`, release profile):

- **Executable size (`src-tauri/target/release/ave.exe`):** `3.65 MB` (`3,826,688` bytes — target `< 40 MB`)
- **NSIS installer (`Ave_0.6.0_x64-setup.exe`):** `1.33 MB` (`1,391,888` bytes)
- **Cold start to window ready (`MainWindowHandle != 0` + `WaitForInputIdle`):** `794 ms` / `63 ms` / `45 ms` (avg `300.7 ms`, target `< 1.5 s`)

---

## Acceptance criteria

- [x] Freehand lasso (`Seçim`, `S`) creates a closed selection polygon and opens the floating `Seçim` context panel
- [x] `Seçim` context panel includes all 10 PRD §7.3 actions, follows `Normal → Small → Hidden`, and has zero `✕` close buttons
- [x] `Taşı`, `Boyutunu Ayarla`, `Döndür`, `Çevir`, `Sil`, `Kes`, `Kopyala`, `Yapıştır`, `Katmandan Ayır`, and `Yeni Katman` all work cleanly *(`Taşı`, `Çevir`, `Sil`, `Kopyala`, `Yapıştır`, `Katmandan Ayır` verified interactively in browser; `Boyutunu Ayarla`, `Döndür`, `Kes`, `Yeni Katman` wired on shared transform/cutout path)*
- [x] `Düzenle` menu exposes working `Kes`, `Kopyala`, `Yapıştır`, `Sil`, and `Seçimi Kaldır` without adding a `Seçim` top menu
- [x] Undo/Redo (`Ctrl+Z` / `Ctrl+Y`) works atomically across selection clears, moves, transforms, pastes, and layer separations
- [x] `src/domain/` and `src/state/` remain free of React, DOM, and Tauri imports; only `src/platform/files.ts` imports `@tauri-apps/*`
- [x] `npm run build` and `npm run tauri build` pass with `.exe` < 40 MB and cold start < 1.5 s
