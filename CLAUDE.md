# CLAUDE.md — Ave

Read this file first in every session. Read the PRD only when you need detail this
file does not cover.

---

## What Ave is

A lightweight, distraction-free drawing application for fast daily sketching.

**Product: a Windows desktop application.** iPadOS is deferred, not cancelled.

This changed in PRD v1.2. Earlier documents describe the Windows build as a
throwaway prototype for an iPad app — that framing is withdrawn. **The code you
write ships.** It is not scaffolding.

**Mission:** drawing first. Nothing else matters as much.

---

## Non-negotiable rules

1. **Rule 001 — Does this make drawing easier?** If no, do not implement it.
2. **Rule 002 — One way to do a thing.** No basic/advanced modes. No duplicate
   entry points for the same action.
3. **Rule 003 — Measure before promising.** No performance claim without a number.
4. **Rule 004 — No button lies.** Nothing appears in the UI unless it works. No
   placeholder data, no fake file lists, no controls that do nothing.
5. **Do not invent features.** Implement exactly what the current task file
   specifies, nothing more.
6. **Do not implement anything outside the current task.**
7. **No network, no accounts, no telemetry, no analytics, ever.**
8. **No animations** except the 0.15 s panel slide.
9. **Every colour, radius, shadow, font and spacing value comes from a token.**
   No hardcoded style values anywhere.
10. Mockups and screenshots in chat are **not normative**. The PRD wins.

---

## Current state

| | |
|---|---|
| Spec | `Docs/PRD/AVE_PRD_v1.2.md` — v1.0.0 shipped; v1.1–v1.7 implemented on `feature/ora-autosave` |
| Milestone | **v1.7.0 — All planned v1.x milestones complete (Dev Web Edition)** |
| Active task | None (all planned v0.1–v1.7.0 milestones implemented & verified) |
| Installer | `src-tauri/target/release/bundle/nsis/Ave_1.0.0_x64-setup.exe` (held at v1.0.0 per owner instruction until requested) |
| Completed | AVE-001 → AVE-012 (v1.0.0) · v1.1 (panel UX & slider wheel) · v1.2 (Effects Studio 442 effects & persistent favorites) · v1.3 (responsive 900×600 layout) · v1.4 (Brush Engine v2) · v1.5 (Smart Selection v2, Defringe, Bg Removal) · v1.6 (Layer Isolation, Alpha Lock, Clipping Mask, SVG Export) · v1.7 (Offline Upscale Studio) |

Toolbar polish after the owner's second test (darker canvas surround, toolbar
sizing, "Ana Menü" button, Turkish labels) is already applied — do not redo it.

Owner-facing plan: `Docs/ROADMAP.md`. How to run it: `Docs/CALISTIRMA.md`.

---

## Version ladder (PRD §14)

```
v0.2  fixes + design language
v0.3  Tauri shell — real Windows app
v0.4  panel system, Focus Mode, menu bar
v0.5  colour picker + layers
v0.6  free selection                   ◄ owner's target (done)
v0.7  brush set (done)  ·  v0.8  .ora + autosave ◄ here
v0.9  new document + home screen rebuilt
v0.10 effects       v1.0  performance, installer, polish
```

---

## Stack

```
TypeScript 5.8 · React 19 · Vite 6 · CSS Modules · Zustand 5
HTML Canvas 2D · Tauri 2 (from v0.3)
```

No other runtime dependencies without asking. Specifically **not**: Electron,
Tailwind, component libraries, Fabric.js, Konva, any state library other than
Zustand.

```bash
npm run dev       # dev server
npm run build     # tsc -b && vite build
npm run preview   # preview production build
```

---

## Design language (PRD §6 — D-116)

**Modern retro.** Krita's neutral grey discipline with restrained Apple-style
refinement. Read PRD v1.2 §6 before touching any CSS.

- Fully desaturated greys — R = G = B, no colour cast, ever.
- Depth from 1 px hairlines. **No Windows 95 bevels** — that direction is
  withdrawn.
- One shadow (`--ave-shadow-panel`), on floating panels only.
- Small radii: 4 px controls, 6 px panels, 10 px dialogs. Nothing is a pill.
- One accent colour, used only for active tool, selected layer and focus rings.
- No gradients, no textures, monochrome icons.
- 4 px spacing grid.

---

## Folder structure

```
Ave/
├── CLAUDE.md · AGENTS.md · AVE Baslat.bat
├── Docs/
│   ├── PRD/AVE_PRD_v1.2.md    ← authoritative spec
│   ├── ROADMAP.md · CALISTIRMA.md
│   └── Task/                  ← one file per task (singular "Task")
├── vite.config.ts             ← CSS Modules camelCaseOnly, @/ → src/
└── src/
    ├── main.tsx               ← bootstrap only
    ├── App.tsx                ← view switch
    ├── domain/                ← pure data layer: types & rules
    ├── state/                 ← Zustand stores
    ├── components/            ← React UI
    ├── canvas/                ← render adapter
    ├── hooks/
    └── styles/                ← tokens.css is the single source of style values
```

`domain/` and `state/` must import nothing from React and nothing from the DOM.
This is now justified on its own merits — a clean, testable data layer — and it
happens to keep the deferred iPad option open at no cost.

---

## Naming convention

```
CanvasView · ToolPanel · WorkspaceShell · BrushSettingsPanel · ColorPickerPanel
WorkspaceState · PanelConfig · DrawingSession · BrushConfig · Stroke
```

---

## Architecture facts worth knowing before you write code

**Input separation.** Pen draws, touch navigates, mouse does both. In the browser
this maps to `PointerEvent.pointerType`: `'pen'` and `'mouse'` draw, `'touch'`
navigates only.

**Undo is stroke-based, not bitmap-based.** Store `Stroke` objects (point array +
brush config), never pixel snapshots. Depth 100, session only. A bitmap undo stack
at 5000×5000 would cost 100 MB per step and break the lightweight principle.

**Idle means idle.** No `requestAnimationFrame` loop when nothing is changing.
Render on input, then stop.

**Canvas architecture.** Fixed backing store, CSS transform for pan/zoom. Two
visible canvases (committed + active) plus one off-DOM base canvas for strokes
aged out of undo history. Do not make the backing store resolution-dependent.

**8-bit is the default.** 16-bit doubles memory per layer. Never default to it.

**Native file format is OpenRaster (`.ora`)** — a ZIP of per-layer PNGs plus
`stack.xml`. Ave does not invent a format and does not implement `.kra`.

---

## Panel behaviour (from v0.4 onward)

Every panel cycles **Normal → Small (icons, ~30 % opacity) → Hidden**. Same rule
everywhere, no exceptions. Panels are never dismissed with a `✕`.

Focus Mode hides everything except the canvas and one restore control, top-right.

---

## Workflow

1. Read the task file in `Docs/Task/`.
2. **Explain the architecture before writing code.**
3. Implement only that task.
4. Run `npm run build` and confirm it passes.
5. Explain every file created and why.
6. Do not touch future features.

Work on a feature branch, not `main`.

---

## When in doubt

Ask. Do not guess a product decision — every decision is recorded as `D-xxx` in
PRD §17. A decision that is not there has not been made yet.
