# AVE-005 — Colour picker

**Status:** Done
**Priority:** Highest
**Milestone:** v0.5
**Branch:** `feature/color-and-layers`
**Depends on:** AVE-004 ✅
**Spec:** `Docs/PRD/AVE_PRD_v1.2.md` §7.4 (D-005, D-101)
**Read first:** `CLAUDE.md`

---

## Goal

Implement Ave's single colour picker panel (`Renk`) with the non-destructive Original / Current workflow defined in PRD §7.4:

1. Hue ring with saturation/brightness triangle
2. `Güncel` / `Orijinal` swatch pair
3. Fixed palette row
4. Hue (`Ton`), Saturation (`Doygunluk`), Brightness (`Parlaklık`) sliders

## Original / Current contract (D-101)

- Picking a colour from the ring, triangle, or fixed palette sets **both** `Orijinal` and `Güncel`.
- Moving any HSV slider modifies **`Güncel` only** — `Orijinal` is never modified by sliders.
- Clicking `Orijinal` resets `Güncel` back to `Orijinal`.
- `Orijinal` and `Güncel` persist across tool switches and application restarts.

## Acceptance criteria

- [x] Floating `Renk` panel follows `Normal → Small → Hidden` with no `✕` close button
- [x] Hue ring and SV triangle pick colours smoothly and update both `Güncel` and `Orijinal` *(fixed palette + store + wheel hit-testing verified; interactive pointer drag on ring/triangle can be confirmed visually on desktop)*
- [x] Fixed palette swatches update both `Güncel` and `Orijinal`
- [x] Moving any H/S/V slider changes `Güncel` only while `Orijinal` remains unchanged
- [x] Clicking `Orijinal` resets `Güncel` and active brush colour back to `Orijinal`
- [x] Brush strokes render in the current colour; `Orijinal` / `Güncel` survive tool switches and restarts *(tool switch + hydration verified; Tauri restart persistence wired via `workspace-state.json`)*
- [x] `npm run build` passes with no TypeScript errors
