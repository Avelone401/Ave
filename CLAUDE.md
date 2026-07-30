# CLAUDE.md — Ave

Read this file first in every session. Read the PRD only when you need detail this
file does not cover.

---

## What Ave is

A lightweight, distraction-free drawing application for fast daily sketching.

**Final product:** iPadOS (SwiftUI), iPad Air 5 (M1) + Apple Pencil 2.
**Current work:** a browser/Windows prototype in React that validates layout and
flow. The prototype's UI and canvas code is expected to be thrown away.

**Mission:** drawing first. Nothing else matters as much.

---

## Non-negotiable rules

1. **Rule 001 — Does this make drawing easier?** If no, do not implement it.
2. **Rule 002 — One way to do a thing.** No basic/advanced modes. No duplicate
   entry points for the same action.
3. **Rule 003 — Measure before promising.** No performance claim without a number.
4. **Do not invent features.** Implement exactly what the current task file
   specifies, nothing more.
5. **Do not implement anything outside the current task.**
6. **No network, no accounts, no telemetry, no analytics, ever.**
7. **No animations** except the 0.15 s panel slide.
8. **No `localStorage` abuse** — panel layout only.
9. Mockups and screenshots in chat are **not normative**. The PRD wins.

---

## Current state

| | |
|---|---|
| Milestone | **v0.1 — drawing loop** |
| Active task | `Docs/Task/AVE-002_Canvas_And_Brush.md` |
| Completed | AVE-001 Home Screen |
| Blocked on | nothing |

**v0.1 means:** blank canvas, one brush, eraser, undo/redo, PNG export.
No layers. No colour picker. No panels. No Focus Mode. No selection.

Everything else is a later milestone — see PRD §14.

---

## Stack

```
TypeScript 5.8 · React 19 · Vite 6 · CSS Modules · Zustand 5 · HTML Canvas 2D
```

No other runtime dependencies without asking. Specifically **not**: Electron,
Tailwind, component libraries, Fabric.js, Konva (unless a task explicitly calls
for it), any state library other than Zustand.

Commands:

```bash
npm run dev       # dev server
npm run build     # tsc -b && vite build
npm run preview   # preview production build
```

---

## Folder structure

```
Ave/
├── CLAUDE.md                  ← this file
├── AGENTS.md
├── Docs/
│   ├── PRD/AVE_PRD_v1.1.md    ← authoritative spec
│   └── Task/                  ← one file per task (NOTE: singular "Task")
├── index.html
├── vite.config.ts             ← CSS Modules camelCaseOnly, @/ → src/
└── src/
    ├── main.tsx               ← bootstrap only
    ├── App.tsx                ← view switch
    ├── domain/                ← PORTABLE: types & rules, survives the rewrite
    ├── state/                 ← PORTABLE: Zustand stores
    ├── components/            ← DISPOSABLE: React UI
    ├── canvas/                ← DISPOSABLE: render adapter
    ├── hooks/
    └── styles/
```

**The portable/disposable split matters.** `domain/` and `state/` become the Swift
model layer later. Keep React types, DOM types and browser APIs out of them.

---

## Naming convention

Mirror the future SwiftUI names from day one. The rewrite should be translation,
not rediscovery.

```
CanvasView · ToolPanel · WorkspaceShell · BrushSettingsPanel
WorkspaceState · PanelConfig · DrawingSession · BrushConfig · Stroke
```

---

## Architecture facts worth knowing before you write code

**Input separation.** Pencil draws. Finger navigates and touches UI. The finger
never draws on the canvas. In the browser prototype this maps to
`PointerEvent.pointerType === 'pen'` vs `'touch'`. Mouse counts as pen in the
prototype so the app is testable on a desktop.

**Undo is stroke-based, not bitmap-based.** Store `Stroke` objects (point array +
brush config), never pixel snapshots. Depth 100, session only. A bitmap undo stack
at 5000×5000 would cost 100 MB per step and break the lightweight principle.

**Idle means idle.** No `requestAnimationFrame` loop when nothing is changing.
Render on input, then stop.

**8-bit is the default.** 16-bit doubles memory per layer. Never default to it.

**Native file format is OpenRaster (`.ora`)** — a ZIP of per-layer PNGs plus
`stack.xml`. Ave does not invent a format and does not implement `.kra`.

---

## Panel behaviour (needed from v0.4 onward, not before)

Every panel cycles: **Normal → Small (icons, ~30 % opacity) → Hidden**.
Same rule everywhere, no exceptions. Panels are dismissed by gesture, not by a
`✕` button.

Focus Mode hides everything except the canvas and one restore button, top-right.

---

## Workflow

1. Read the task file in `Docs/Task/`.
2. **Explain the architecture before writing code.**
3. Implement only that task.
4. Run `npm run build` and confirm it passes.
5. Explain every file created and why.
6. Do not touch future features.

Work on a feature branch, not `main`:

```
feature/canvas-and-brush
feature/layers
feature/color-picker
```

---

## When in doubt

Ask. Do not guess a product decision — every decision in this project is recorded
as `D-xxx` in PRD §17, and a decision that is not there has not been made yet.
