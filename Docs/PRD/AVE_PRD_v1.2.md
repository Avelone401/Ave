# AVE — Product Requirements Document

**Version:** 1.2
**Status:** Approved
**Supersedes:** AVE_PRD_v1.1.md
**Owner:** Yiğit Karapunar

**Target platform:** Windows desktop application
**Deferred platform:** iPadOS — see §13.3

---

## What changed in 1.2

Version 1.1 treated Windows as a throwaway prototype for an eventual iPad app.
That is no longer the plan.

**Windows is the product.** v1.0 ships as a real Windows application. iPad support
is deferred, not cancelled, and is revisited only after v1.0 exists.

Consequences, all detailed below:

- The prototype is no longer disposable. Code quality expectations rise.
- Ave is packaged as a standalone desktop application, not a browser tab (D-115).
- The design language moves from flat Windows 95 to **modern retro** — Krita's
  neutral grey discipline with restrained Apple-style refinement (D-116,
  amending D-008).
- The version ladder is reordered around what the owner asked to see by v0.6.
- OQ-5 is resolved.

Everything else — every `D-0xx` and `D-1xx` decision not listed above — carries
over unchanged.

---

## 1. Purpose

Ave is a lightweight, distraction-free drawing application for fast daily
sketching.

It prioritises usability, speed, simplicity and workflow over feature count.
Every design decision must support drawing first.

Ave is not a professional production tool. It is the application you open when you
want to draw something in the next ten seconds.

---

## 2. Core Principles

### 2.1 Lightweight
Consume as little memory, CPU and battery as possible. Unused features must not
consume system resources. An idle canvas must not render.

### 2.2 Fast
The user must be able to start drawing within seconds of launching.

### 2.3 Quiet
No ads. No notifications. No unnecessary animation. No account. No internet.
No telemetry.

### 2.4 User Control
The interface belongs to the user. Panels can be moved, hidden and minimised.
The application never forces a workspace.

---

## 3. Product Rules

**Rule 001 — Drawing comes first.**
Every new feature must answer: *"Does this make drawing easier?"*
If the answer is no, it is not implemented.

**Rule 002 — One way to do a thing.**
No "simple mode / advanced mode" splits. No duplicate entry points for the same
action. If a tool exists in the left panel, it does not also exist in a menu.

**Rule 003 — Measure before promising.**
Any performance or capacity claim must be backed by a number that has been
calculated or measured. See §12.

**Rule 004 — No button lies.**
Nothing appears in the interface unless it works. No placeholder data, no fake
file lists, no controls that do nothing. If a feature is not implemented yet, it
is not visible yet.

---

## 4. Interaction Model

### 4.1 Input separation (D-102, adapted for Windows)

| Input | Role |
|---|---|
| **Pen / stylus** | Drawing only |
| **Mouse** | Drawing and UI |
| **Touch** (touchscreen laptops) | Navigation and UI only — never draws |

On a pen display or tablet the pen draws and touch navigates. On a plain desktop
the mouse does both, because there is nothing else.

A settings toggle allows touch drawing. Default: off.

### 4.2 UI gestures / shortcuts (D-001, adapted)

| Input | Result |
|---|---|
| Click a tool | Select it |
| Long press / right-click a tool | Open that tool's settings panel |
| Keyboard shortcut | Select tool directly |

The bottom-edge swipe from D-001 is a touch idiom. On Windows the quick menu is
shown and hidden with a keyboard shortcut and a menu entry instead. The
three-level panel cycle (§5.1) is unchanged and remains the primary mechanism.

### 4.3 Canvas navigation

| Input | Result |
|---|---|
| Space + drag, or middle-mouse drag | Pan |
| Mouse wheel | Zoom at cursor |
| Two-finger drag / pinch (touch) | Pan / zoom |
| `Ctrl` + wheel | Zoom (alternative) |
| `R` + drag | Rotate canvas |
| `Ctrl+0` | Reset view to 100 % |
| `Ctrl+1` | Fit canvas to window |

---

## 5. UI System

### 5.1 Three-level panel state (D-002)

Every panel follows the same cycle, without exception:

```
Normal  →  Small  →  Hidden
```

- **Normal** — full panel, opaque, labels visible.
- **Small** — icons only, ~30 % opacity, reduced hit area. Fades to ~20 % after
  2–3 s of no interaction, returns to full opacity on hover.
- **Hidden** — not rendered, not composited, not consuming resources.

Because the rule is identical for every panel, the user learns it once.

### 5.2 Focus Mode (D-003)

Minimising the top bar hides **everything**: menu bar, left tool panel, quick
menu, and all floating panels.

What remains: the canvas, and one small restore control fixed to the top-right.
Restoring returns every panel to its previous position and state.

### 5.3 No close buttons (D-011)

Panels are dismissed by cycling them to Hidden, not by a `✕`. Buttons occupy
space and invite accidental clicks.

### 5.4 Menu bar (D-114, adapted)

Ave draws its own menu bar, fixed at the top of the window.

```
AVE   Dosya   Düzenle   Görünüm   Katman   Yardım
```

- `AVE` — About, Settings
- `Dosya` — New, Open, Save, Save As, Export, Recent
- `Düzenle` — Undo, Redo, Cut, Copy, Paste, **Selection commands**
- `Görünüm` — Zoom, Rotate, Reset view, Fit, Focus Mode
- `Katman` — Layer operations
- `Yardım` — Shortcuts, About

No `Araçlar` menu — the left tool panel is the only entry point for tools
(Rule 002). No `Seçim` menu — selection lives under `Düzenle`. No `Ayarlar`
menu — settings live under `AVE`.

The window is frameless; Ave draws its own title bar, and the menu bar and window
controls share that row.

### 5.5 State memory (D-004)

On relaunch, Ave restores: panel positions · panel states · Focus Mode state ·
last brush and size · last colour · zoom · canvas rotation · window size and
position.

---

## 6. Design Language (D-116 — supersedes D-008)

**Direction: modern retro.** Krita's neutral grey discipline, with restrained
Apple-style refinement.

### 6.1 Why neutral grey

Every surface in the interface is fully desaturated — no blue cast, no warm cast.
This is not nostalgia. A coloured interface shifts the perception of colours on
the canvas; neutral grey is the only background against which the artwork can be
judged honestly. This is why serious drawing applications converge on it.

### 6.2 Palette

Light neutral is the default. Every value is a token, so a dark variant is a
token swap and nothing else — do not hardcode colours anywhere.

```css
:root {
  /* Surfaces — fully desaturated, no colour cast */
  --ave-bg:              #565656;  /* area around the canvas — deliberately dark
                                      so the white canvas reads as a sheet */
  --ave-surface:         #d6d6d6;  /* panels, toolbars, menu bar */
  --ave-surface-raised:  #e4e4e4;  /* buttons and inputs at rest */
  --ave-surface-sunken:  #c2c2c2;  /* pressed and active states */
  --ave-surface-overlay: #ebebeb;  /* floating panel bodies */

  /* Borders — hairlines, not bevels */
  --ave-border:          #a8a8a8;
  --ave-border-strong:   #8c8c8c;
  --ave-border-subtle:   #c9c9c9;

  /* Text */
  --ave-text:            #232323;
  --ave-text-muted:      #616161;
  --ave-text-disabled:   #9a9a9a;

  /* The only colour in the interface */
  --ave-accent:          #5b8fb9;
  --ave-accent-text:     #ffffff;

  /* Apple-side refinement — small radii, one soft shadow */
  --ave-radius-sm:       4px;
  --ave-radius-md:       6px;
  --ave-radius-lg:       10px;
  --ave-shadow-panel:    0 2px 10px rgb(0 0 0 / 16%),
                         0 0 0 1px rgb(0 0 0 / 6%);

  /* Typography */
  --ave-font: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  --ave-font-size:       13px;
  --ave-font-size-sm:    12px;
  --ave-line-height:     1.45;

  /* 4 px spacing grid */
  --ave-space-1: 4px;
  --ave-space-2: 8px;
  --ave-space-3: 12px;
  --ave-space-4: 16px;
  --ave-space-6: 24px;
  --ave-space-8: 32px;

  --ave-titlebar-height: 32px;
}
```

### 6.3 Rules

1. **Depth comes from hairlines, not bevels.** One 1 px border in
   `--ave-border`. No white/grey 3D bevel pairs — that was the Windows 95
   direction and it is superseded.
2. **One shadow, one place.** `--ave-shadow-panel` is used on *floating* panels
   only, to lift them off the canvas. Docked surfaces, buttons and inputs have no
   shadow.
3. **Small radii.** 4 px on controls, 6 px on panels, 10 px on dialogs. Enough to
   feel considered, not enough to feel like a toy. Nothing is a pill.
4. **One accent.** `--ave-accent` marks the active tool, the selected layer and
   focus rings. It appears nowhere else. An interface with one colour makes that
   colour mean something.
5. **No gradients. No textures. No icon colour.** Icons are monochrome, using
   `--ave-text` or `--ave-text-muted`.
6. **Spacing on the 4 px grid.** Generous inside panels, tight between related
   controls.
7. **Animation remains forbidden** except the 0.15 s panel slide (§2.3).

### 6.5 Interface language (D-117)

**The interface is in Turkish.** Menus, buttons, dialogs, tooltips and error
messages. Code, comments, documentation and commit messages stay in English.

There is no language switcher in v1.0. Localisation is a v2 concern.

### 6.4 What this replaces

D-008 specified flat Windows 95 surfaces with hard bevels, zero radius and no
shadow. That is withdrawn. The palette stays neutral grey; the execution becomes
quieter and more modern.

---

## 7. Tools

### 7.1 Brush

Parameters: size, opacity, pressure response, softness.
Size is user-adjustable from v0.2 (1–200 px, brush and eraser tracked separately).

Brush set for v1.0:
`Kalem` · `Eskiz Kalem` · `Mürekkep` · `Marker` · `Airbrush` · `Pixel`

### 7.2 Eraser

Same parameter set as the brush, with its own remembered size.

### 7.3 Selection (D-006)

**Free selection only.** No rectangle, no polygon, no magic wand.

After a selection is made, a context panel opens:

```
Taşı · Kes · Kopyala · Yapıştır · Sil · Katmandan Ayır ·
Yeni Katman · Boyutunu Ayarla · Döndür · Çevir
```

This panel obeys §5.1 — it can be minimised to icons and hidden. Per Rule 004,
the two layer-dependent entries only appear once layers exist.

### 7.4 Colour picker (D-005, D-101)

**One picker. No basic/advanced split** (Rule 002).

Layout, top to bottom:
1. Hue ring with saturation/brightness triangle
2. **Current / Original** swatch pair
3. Fixed palette row
4. Hue, Saturation, Brightness sliders

**Original / Current behaviour — this is the specification, not a suggestion:**

- Picking a colour from the ring or triangle sets **both** Original and Current.
- Moving any slider changes **Current only**. Original is never modified.
- Clicking Original resets Current back to it.
- Original persists across tool changes and across application restarts.

*Rationale: in Krita, adjusting HSV after picking a colour destroys the original.
This is the specific problem Ave exists to fix. It is a differentiating feature
and must not be simplified during implementation.*

### 7.5 Bucket fill, colour dropper

Standard behaviour. No settings beyond tolerance.

---

## 8. Layers (D-010)

Supported: new · delete · rename · hide · lock · opacity · reorder by drag.

**Not in v1.0:** groups, masks, clipping masks, adjustment layers.

**Blend modes (D-109):** `Normal` and `Multiply` only. Multiply is required
because sketch-under / lineart-over is the core daily workflow.

---

## 9. Document

### 9.1 Canvas size (D-105)

**Maximum: 6000 × 6000 px.** Presets:

| Preset | Size |
|---|---|
| Kare | 2048 × 2048 |
| Kare (4K) | 4096 × 4096 |
| Kare (büyük) | 5000 × 5000 |
| Yatay | 6000 × 4000 |
| Dikey | 4000 × 6000 |
| A4 @ 300 dpi | 2480 × 3508 |
| Son kullanılan | — |

### 9.2 Bit depth

**Default: 8-bit per channel.** 16-bit available as an option, never the default.

### 9.3 Layer count — dynamic

No fixed limit. Ave computes it from a memory budget and shows the result in the
New Document dialog. On desktop the budget is **3 GB** (double the tablet figure
from v1.1, since a Windows machine has more headroom).

At 8-bit RGBA (4 bytes/px):

| Canvas | Per layer | Layers within 3 GB |
|---|---|---|
| 2048 × 2048 | 16.8 MB | ~178 |
| 4096 × 4096 | 67 MB | ~44 |
| 5000 × 5000 | 100 MB | ~30 |
| 6000 × 6000 | 144 MB | ~20 |

At 16-bit, halve the last column.

### 9.4 Other settings

- **DPI** — metadata only, affects print size. Default 150.
- **ICC profile** — sRGB. No other profiles in v1.0.

---

## 10. File Formats

### 10.1 Native format: OpenRaster (`.ora`) — D-113

Ave does not invent a file format. `.ora` is an open standard: a ZIP archive with
one PNG per layer plus `stack.xml` describing name, order, opacity, visibility
and composite operation — exactly the model in §8.

Krita, GIMP, MyPaint and Drawpile open Ave files directly.

Ave-specific state is stored as an extra `ave-meta.json` inside the archive; the
specification permits extra files and other applications ignore them.

### 10.2 Import / export

| Format | v1.0 |
|---|---|
| `.ora` | Read + write (native) |
| `.png` | Read + write |
| `.jpg` | Read + write |
| `.psd` | Deferred — read-only, v2 at the earliest |
| `.kra` | Removed — not implemented |

### 10.3 Brush format (D-107)

Ave's own description: a JSON file plus an optional PNG stamp. ABR and Krita
preset import are not supported.

---

## 11. Effects (D-108)

`Gaussian Blur` · `Brightness` · `Contrast` · `HSV` · `Invert` · `Grayscale`

---

## 12. Undo, Save and Performance

### 12.1 Undo — stroke-based (D-103)

Each stroke is stored as a command (point array + brush settings), never as a
pixel snapshot. Depth **100**, session only, not persisted.

*A bitmap undo stack at 5000 × 5000 costs 100 MB per step and would make the
lightweight principle false. Stroke data costs kilobytes.*

### 12.2 Autosave (D-104)

Save ~3 s after drawing stops, and on window close. No version history.

### 12.3 Performance targets (Rule 003)

Measured on the owner's Windows machine.

| Metric | Target |
|---|---|
| Cold start → canvas ready | < 1.5 s |
| Installed size | < 40 MB |
| Idle memory beyond document | < 250 MB |
| Idle CPU (no input) | ~0 % — no render loop when nothing changes |
| Pointer-to-pixel latency | < 25 ms |
| Frame budget while drawing | 16 ms (60 Hz) |
| Document memory budget | 3 GB (§9.3) |

A build that misses these is not shippable, regardless of feature completeness.

---

## 13. Platform and Packaging

### 13.1 Ave is a desktop application (D-115)

Ave ships as a **standalone Windows application built with Tauri 2**.

- A single executable. Double-click to launch.
- Its own window with a custom frameless title bar (§5.4). No browser chrome, no
  address bar, no terminal, no `.bat` file.
- Native Windows file dialogs for open, save and export.
- No installer requirement for development; a proper installer is a v1.0 task.

**Why Tauri and not Electron:** Tauri uses the WebView2 runtime already present
in Windows instead of bundling a full browser. The result is roughly 10 MB rather
than roughly 150 MB, with far lower idle memory. Electron would violate §2.1 on
its own.

**Why not native WinUI/WPF:** it would discard the working React codebase and
close the door on the iPad option permanently, for a benefit Ave does not need.

Tauri is introduced early (v0.3), not at the end. Retrofitting a real file system
onto an application designed around browser download semantics is expensive; the
save/open architecture should be native from the moment it is written.

### 13.2 Stack

```
TypeScript 5.8 · React 19 · Vite 6 · CSS Modules · Zustand 5
HTML Canvas 2D · Tauri 2 (from v0.3)
```

Rejected: Electron (§2.1), WinUI/WPF (zero reuse), game engines, a shared C++
core, feature-rich canvas libraries (Rule 001), any backend or auth (§2.3).

### 13.3 iPad is deferred, not cancelled (supersedes D-111, D-112)

The prototype-versus-product distinction from v1.1 is withdrawn. There is no
prototype any more — there is v1.0 for Windows.

`src/domain/` and `src/state/` nevertheless stay free of React and DOM types.
This is now justified on its own merits — a clean data layer is easier to test
and reason about — and it happens to keep the iPad door open at no extra cost.

The brush engine question (PencilKit vs Metal) is moot until iPad work resumes.

---

## 14. Version Ladder

Reordered around the owner's request to see the colour picker, free selection,
the visual identity and the outstanding fixes by **v0.6**.

| Milestone | Contents | Task |
|---|---|---|
| v0.1 ✅ | Canvas · brush · eraser · undo/redo · PNG export | AVE-002 |
| **v0.2** | Outstanding fixes · the design language of §6 · brush and eraser size | AVE-002.1 · AVE-002.2 |
| **v0.3** | Tauri shell — real window, custom title bar, native file dialogs | AVE-003 |
| **v0.4** | Panel system · three-level states · Focus Mode · menu bar · left tool panel · quick menu | AVE-004 |
| **v0.5** | Colour picker (§7.4) · layers (§8) | AVE-005 · AVE-006 |
| **v0.6** | Free selection + context panel | AVE-007 |
| v0.7 | Full brush set + brush settings | AVE-008 |
| v0.8 | `.ora` read/write · autosave | AVE-009 |
| v0.9 | New Document dialog · home screen rebuilt on real files | AVE-010 |
| v0.10 | Effects | AVE-011 |
| **v1.0** | Performance measured against §12 · installer · polish | AVE-012 |

**Ordering rationale:**

- **Fixes and the design language first.** Everything after v0.2 inherits the
  visual system, so defining it once at the start avoids repainting every
  component later.
- **Tauri before file work.** See §13.1.
- **Panels before the things that live in them.** The colour picker and the
  selection context menu are both panels. Building the panel frame first means
  they are written once, correctly.
- **Layers before selection.** The selection context menu contains *Katmandan
  Ayır* and *Yeni Katman*. Without layers those entries cannot exist, and
  shipping them greyed out would violate Rule 004.
- **Home screen last.** It lists recent files. Until `.ora` saving exists there
  are no real files, and building it earlier forces placeholder data. AVE-001
  shipped with exactly that problem and is why Rule 004 exists.

See `Docs/ROADMAP.md` for the owner-facing version with effort estimates.

---

## 15. Non-Goals for v1.0

Deferred, not rejected:

iPad version · PSD export · `.kra` · workspace presets · symmetry tools ·
advanced selection tools · layer groups, masks, clipping masks · perspective
guides · text tool · animation · cloud sync · plugin system · collaboration ·
AI features · macOS and Linux builds

Permanently out of scope:
accounts · advertising · telemetry · network requirements

---

## 16. Open Questions

| ID | Question | Status |
|---|---|---|
| OQ-1 | Panel title bar style | **Resolved** — modern retro, see §6 |
| OQ-2 | Brush engine: PencilKit vs Metal | Moot until iPad resumes (§13.3) |
| OQ-3 | Repository visibility and licence | Private for now; revisit before release |
| OQ-5 | How is v1.0 delivered? | **Resolved** — Windows desktop app via Tauri (D-115) |
| OQ-6 | Dark variant of the §6 palette — ship in v1.0 or later? | Decide at v0.9 |
| OQ-7 | Installer: plain `.exe`, MSI, or winget? | Decide at v1.0 |

---

## 17. Decision Register

| ID | Decision | Status |
|---|---|---|
| D-001 | Tap / long press / edge swipe — adapted for desktop (§4.2) | Amended |
| D-002 | Three-level panel state | Approved |
| D-003 | Focus Mode | Approved |
| D-004 | State memory across restarts | Approved |
| D-005 | Single colour picker | Approved |
| D-006 | Free selection only, with context panel | Approved |
| D-007 | Movable, minimisable floating panels | Approved |
| D-008 | Flat Windows 95 theme | **Superseded by D-116** |
| D-009 | Fully offline, no account | Approved |
| D-010 | Layer operations | Approved |
| D-011 | No close buttons | Approved |
| D-101 | Colour picker Original/Current behaviour | Approved |
| D-102 | Pen draws, touch navigates — adapted (§4.1) | Amended |
| D-103 | Stroke-based undo, 100 steps | Approved |
| D-104 | Autosave, no version history | Approved |
| D-105 | Max 6000², dynamic layer count, 8-bit default | Approved |
| D-106 | Formats: PNG, JPG, ORA | Approved |
| D-107 | Own brush format | Approved |
| D-108 | Six effects | Approved |
| D-109 | Blend modes: Normal + Multiply | Approved |
| D-110 | Pencil hover removed | Moot (iPad deferred) |
| D-111 | Windows prototype validates layout only | **Withdrawn** — Windows is the product |
| D-112 | Brush engine decision deferred | Moot until iPad resumes |
| D-113 | Native format is OpenRaster | Approved |
| D-114 | Own menu bar, six menus | Approved |
| **D-115** | **Ave ships as a Tauri desktop application** | **New** |
| **D-116** | **Modern retro design language (§6)** | **New — supersedes D-008** |
| **D-117** | **Interface language is Turkish; code and docs are English** | **New** |

---

## 18. Document Rules

- Screenshots and mockups produced during exploration are **not normative**.
  Where a mockup and this document disagree, this document wins.
- Any change to a `D-xxx` decision requires a new PRD version, not an edit.
