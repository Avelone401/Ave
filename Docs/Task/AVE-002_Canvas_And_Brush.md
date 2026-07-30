# AVE-002 — Canvas and Brush (v0.1)

**Status:** Ready
**Priority:** Highest
**Milestone:** v0.1 — the drawing loop
**Branch:** `feature/canvas-and-brush`
**Depends on:** AVE-001 (done)
**Spec:** `Docs/PRD/AVE_PRD_v1.2.md` §4, §12, §13
**Status note:** shipped. Superseded in places by AVE-002.1.
**Read first:** `CLAUDE.md`

---

## Goal

Make Ave draw.

Right now Ave has a home screen and no way to put a mark on a canvas. This task
closes that gap with the smallest thing that is genuinely usable.

When this task is done, a person can open Ave, click "New Drawing", draw a line,
erase part of it, undo the mistake, and export a PNG. That is the whole scope.

---

## Why this is first

The stroke pipeline is the riskiest part of a drawing application and the part
that teaches the most. Every panel, picker and effect is built around it.
Building those first risks discovering that the drawing feel is wrong after
everything else has already been built on top of it.

---

## In scope

- A canvas that fills the available area
- One brush — round, soft edge, fixed settings
- One eraser — same shape, removes pixels
- Pressure response from `PointerEvent.pressure`
- Undo / redo, stroke-based
- Pan and zoom
- Export to PNG
- A minimal temporary toolbar to switch brush/eraser and trigger undo/redo/export

## Out of scope — do not implement

Layers · colour picker (use a fixed black) · brush settings UI · brush presets ·
selection · panels · panel states · Focus Mode · menu bar · effects · `.ora` ·
autosave · state memory · canvas rotation · settings screen · themes

If a change is not on the in-scope list, it belongs to a later task.

---

## Input model

Follow PRD §4.1 — **pencil draws, finger navigates.**

| `pointerType` | Behaviour |
|---|---|
| `pen` | Draws |
| `mouse` | Draws — required so the prototype is testable on Windows |
| `touch` | Navigates only (pan / zoom). Never draws. |

Use `pointerdown` / `pointermove` / `pointerup` on the canvas element, and call
`setPointerCapture` so a stroke survives the pointer leaving the canvas.

Use `getCoalescedEvents()` when available. Browsers batch pointer moves to the
frame rate; without coalesced events fast strokes become visibly polygonal.

---

## Stroke model

This is the part that must be right, because `domain/` survives the SwiftUI
rewrite.

```ts
// src/domain/stroke.ts
export interface StrokePoint {
  x: number          // canvas space, not screen space
  y: number
  pressure: number   // 0..1, default 0.5 when unsupported
}

export interface BrushConfig {
  size: number       // px at 100% zoom
  opacity: number    // 0..1
  softness: number   // 0..1
  color: string      // '#000000' for v0.1
}

export interface Stroke {
  id: string
  tool: 'brush' | 'eraser'
  brush: BrushConfig
  points: StrokePoint[]
}
```

Rules:

- Points are stored in **canvas space**. Converting at capture time means pan and
  zoom never corrupt stored strokes.
- `domain/` must not import React, must not reference `window`, `document`,
  `HTMLCanvasElement` or any DOM type. It is a pure data layer.

---

## Undo — stroke-based (PRD §11.1)

Do **not** snapshot the bitmap. Ever.

```ts
// src/state/drawingStore.ts
strokes: Stroke[]        // committed strokes
redoStack: Stroke[]      // popped strokes, cleared on new stroke
```

- Undo pops from `strokes` onto `redoStack`, then redraws.
- Redo does the reverse.
- Starting a new stroke clears `redoStack`.
- Cap `strokes` at 100. Beyond that, bake the oldest stroke into a base bitmap and
  drop it from the array.

Rationale: a bitmap undo stack at 5000×5000 costs 100 MB per step. Stroke data
costs kilobytes.

---

## Rendering

Plain `CanvasRenderingContext2D`. No Konva, no library.

**Two canvases, stacked:**

1. **Committed canvas** — everything already finished. Redrawn only when the
   stroke list changes (undo, redo, load).
2. **Active canvas** — the stroke currently being drawn. Cleared and redrawn every
   frame while the pointer is down.

This keeps the cost of drawing a stroke independent of how many strokes already
exist.

**Stroke rendering:** interpolate between consecutive points and stamp a radial
gradient dab along the path, spaced at ~25 % of brush diameter. Do not just call
`lineTo` — it cannot express per-point pressure.

Radius per dab = `brush.size * point.pressure`.

**Eraser:** same path, `globalCompositeOperation = 'destination-out'`.

**Idle behaviour (PRD §12):** no `requestAnimationFrame` loop when the pointer is
up. Render on input, then stop. Verify with the browser's performance profiler
that CPU drops to ~0 % when the user is not drawing.

**Device pixel ratio:** size the backing store to `canvas.width = cssWidth * dpr`
and scale the context. Otherwise strokes are blurry on high-DPI displays.

---

## Pan and zoom

Store a single view transform in the drawing store:

```ts
view: { x: number; y: number; scale: number }
```

- Two-finger drag → pan
- Two-finger pinch → zoom
- Mouse wheel → zoom (prototype convenience)
- Zoom range: 10 % – 800 %

Rotation is **not** in this task.

---

## Temporary toolbar

A plain horizontal bar. This is scaffolding, not the real quick menu — the real
one arrives in AVE-005. Do not style it elaborately and do not make it hideable.

```
[ Brush ] [ Eraser ] [ Undo ] [ Redo ] [ Export PNG ]
```

Keyboard: `B` brush · `E` eraser · `Ctrl+Z` undo · `Ctrl+Y` redo

---

## Canvas size for v0.1

Fixed **2048 × 2048**, white background. The New Document dialog is AVE-006.

Entry point: the existing `DrawingPlaceholder` view in `App.tsx` is replaced by
the real canvas view. `homeStore.view === 'drawing'` should now render it.

---

## Files to create

```
src/domain/stroke.ts             StrokePoint, BrushConfig, Stroke
src/domain/index.ts              (extend exports)
src/state/drawingStore.ts        strokes, redoStack, tool, view, actions
src/state/index.ts               (extend exports)
src/canvas/renderStroke.ts       dab stamping, pure function over a 2D context
src/canvas/CanvasSurface.tsx     the two stacked canvases + pointer handling
src/components/drawing/DrawingView.tsx       layout shell
src/components/drawing/DrawingToolbar.tsx    temporary toolbar
src/hooks/useDrawingShortcuts.ts
```

Adjust if the architecture you propose is better — but explain the difference
before writing it.

---

## Acceptance criteria

- [ ] Drawing with a mouse produces a smooth, continuous line
- [ ] Fast strokes are not visibly polygonal (coalesced events working)
- [ ] Pressure changes stroke width where the device reports it
- [ ] Touch input pans and zooms but never draws a mark
- [ ] Eraser removes pixels rather than painting white
- [ ] Undo removes the last stroke; redo restores it
- [ ] Redo stack clears when a new stroke starts
- [ ] Undo still behaves correctly after 100+ strokes
- [ ] Export produces a PNG matching what is on screen
- [ ] Strokes stay in place while panning and zooming
- [ ] Lines are sharp on a high-DPI display
- [ ] CPU returns to ~0 % when not drawing
- [ ] `domain/` imports nothing from React or the DOM
- [ ] `npm run build` passes with no TypeScript errors

---

## Definition of done

Someone who has never seen the project can open it, draw, erase, undo and export
without being told how.

---

## Product Rule

*Does this make drawing easier?*
If the answer is no, do not implement it.
