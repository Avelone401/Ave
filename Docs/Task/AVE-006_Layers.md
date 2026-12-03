# AVE-006 — Layers

**Status:** Done
**Priority:** Highest
**Milestone:** v0.5
**Branch:** `feature/color-and-layers`
**Depends on:** AVE-004 ✅
**Spec:** `Docs/PRD/AVE_PRD_v1.2.md` §8 (D-010, D-109), §5.4
**Read first:** `CLAUDE.md`

---

## Goal

Implement per-layer drawing and compositing with the floating `Katmanlar` panel and the `Katman` menu:

- Supported operations: new, delete (minimum 1 layer), inline rename, hide/show, lock/unlock, opacity (`0–100%`), drag-to-reorder
- Supported blend modes (D-109): `Normal` (`normal`) and `Çarpma` (`multiply`) only
- Per-layer off-DOM compositing preserving 100-stroke undo history (D-103) and zero idle CPU (§2.1)
- Locked or hidden layers block drawing/erasing on that layer

## Out of scope

Layer groups · masks · clipping masks · adjustment layers

## Measurements (Rule 003)

Measured on Windows after `npm run tauri build` (`v0.5.0`, release profile):

- **Executable size (`src-tauri/target/release/ave.exe`):** `3.65 MB` (`3,822,080` bytes — target `< 40 MB`)
- **NSIS installer (`Ave_0.5.0_x64-setup.exe`):** `1.32 MB` (`1,386,230` bytes)
- **Cold start to window ready (`MainWindowHandle != 0` + `WaitForInputIdle`):** `777 ms` / `65 ms` / `38 ms` (avg `293.3 ms`, target `< 1.5 s`)

---

## Acceptance criteria

- [x] Floating `Katmanlar` panel follows `Normal → Small → Hidden` with no `✕` close button
- [x] Creating, deleting, inline-renaming, hiding, locking, opacity, and blend mode (`Normal` / `Çarpma`) all work cleanly
- [x] Drag-to-reorder updates layer z-order immediately on the canvas *(`reorderLayer` + `moveActiveLayer` verified; HTML5 drag-drop wired in `LayersPanel.tsx`)*
- [x] Erasing on an upper layer erases only that layer and leaves lower layers intact
- [x] `Katman` top menu exposes working layer operations (`Yeni Katman`, `Katmanı Sil`, `Görünürlüğü Değiştir`, `Kilidi Değiştir`, `Yukarı/Aşağı Taşı`)
- [x] `npm run build` and `npm run tauri build` pass with `.exe` < 40 MB and cold start < 1.5 s
