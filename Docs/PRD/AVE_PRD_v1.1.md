# AVE — Product Requirements Document

**Version:** 1.1
**Status:** Approved
**Supersedes:** AVE_PRD_v1.0.md
**Owner:** Yiğit Karapunar
**Target device:** iPad Air 5 (M1, 8 GB) + Apple Pencil 2
**Prototype platform:** Windows / browser (throwaway)
**Product platform:** iPadOS (SwiftUI)

---

## 1. Purpose

Ave is a lightweight, distraction-free drawing application for fast daily sketching.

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
The user must be able to start drawing within seconds. Every interaction should
require as few actions as possible.

### 2.3 Quiet
No ads. No unnecessary notifications. No unnecessary animations. No account.
No internet. No telemetry.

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
Any performance or capacity claim in this document must be backed by a number
that has been calculated or measured. See §12.

**Rule 004 — No button lies.**
Nothing appears in the interface unless it works. No placeholder data, no fake
file lists, no controls that do nothing when pressed. If a feature is not
implemented yet, it is not visible yet.

---

## 4. Interaction Model

### 4.1 Input separation (D-102)

| Input | Role |
|---|---|
| **Apple Pencil** | Drawing only |
| **Finger** | Navigation and UI only |

The finger never draws on the canvas. This single rule resolves palm rejection,
accidental marks, and the need for a mode switch.

A settings toggle allows finger drawing for users without a pencil. Default: off.

### 4.2 UI gestures (D-001)

| Gesture | Result |
|---|---|
| Tap | Select tool |
| Long press | Open that tool's settings panel |
| Swipe up from bottom edge (≥ 30 px) | Show / hide the quick menu |

No other UI gestures exist. The 30 px threshold prevents accidental triggering
while drawing.

### 4.3 Navigation gestures (finger only)

| Gesture | Result |
|---|---|
| Two-finger drag | Pan canvas |
| Two-finger pinch | Zoom |
| Two-finger rotate | Rotate canvas |
| Two-finger tap | Undo |
| Three-finger tap | Redo |

These are separate from §4.2 and never conflict with it, because §4.1 guarantees
the pencil and the finger have disjoint responsibilities.

---

## 5. UI System

### 5.1 Three-level panel state (D-002)

Every panel follows the same cycle, without exception:

```
Normal  →  Small  →  Hidden
```

- **Normal** — full panel, opaque, labels visible.
- **Small** — icons only, ~30 % opacity, reduced touch target. After 2–3 s of no
  interaction it fades further to ~20 %. Returns to full opacity on touch.
- **Hidden** — not rendered, not composited, not consuming resources.

Because the rule is identical for every panel, the user learns it once.

### 5.2 Focus Mode (D-003)

Minimising the top bar hides **everything**: top bar, left panel, bottom quick
menu, and all floating panels.

What remains on screen:
- The canvas
- One small restore button, fixed position, top-right corner

Tapping restore returns every panel to its previous position and state.

### 5.3 No close buttons (D-011)

Panels are dismissed with gestures, not with `✕` buttons. Buttons occupy space and
invite accidental taps.

### 5.4 Menu bar (D-114)

Ave draws its own menu bar. It does **not** rely on the iPadOS system menu bar,
because that bar is only available in Windowed Apps mode and Ave runs full screen.

**Menus (Mac convention, six entries):**

```
AVE   Dosya   Düzenle   Görünüm   Katman   Yardım
```

- `AVE` — About, Settings
- `Dosya` — New, Open, Save, Export, Recent
- `Düzenle` — Undo, Redo, Cut, Copy, Paste, **Selection commands**
- `Görünüm` — Zoom, Rotate, Reset view, Focus Mode
- `Katman` — Layer operations
- `Yardım` — Shortcuts, About

There is no `Araçlar` menu — the left tool panel is the only entry point for tools
(Rule 002). There is no `Seçim` menu — selection lives under `Düzenle`.
There is no `Ayarlar` menu — settings live under `AVE`.

**Platform behaviour:**
- **Windows prototype:** menu bar fixed at the top.
- **iPadOS:** hidden by default; opens by tapping the `AVE` title in the top-left
  corner. The top-edge swipe is *not* used — iOS reserves it for Notification and
  Control Center.

### 5.5 Theme

Retro grey, neutral. Flat surfaces. No gradients.

Animation is forbidden with one exception: panel show/hide uses a ~0.15 s slide so
the user can see where the panel came from.

> **Open question OQ-1:** panel title bar style (flat Windows 95 vs. softened).
> To be decided in a separate session. Until then use flat.

### 5.6 State memory (D-004)

On relaunch, Ave restores:
panel positions · panel states (normal/small/hidden) · Focus Mode state ·
last brush · last colour · zoom level · canvas rotation.

---

## 6. Tools

### 6.1 Brush

Parameters: size, opacity, pressure response, softness.

Brush set for v1.0:
`Kalem` · `Eskiz Kalem` · `Mürekkep` · `Marker` · `Airbrush` · `Pixel`

### 6.2 Eraser

Same parameter set as the brush.

### 6.3 Selection (D-006)

**Free selection only.** No rectangle, no polygon, no magic wand.

After a selection is made, a context panel opens containing:

```
Taşı · Kes · Kopyala · Yapıştır · Sil · Katmandan Ayır ·
Yeni Katman · Boyutunu Ayarla · Döndür · Çevir
```

This panel obeys §5.1 — it can be minimised to icons and hidden.

### 6.4 Colour picker (D-005, D-101)

**One picker. No basic/advanced split** (Rule 002).

Layout, top to bottom:
1. Hue ring with saturation/brightness triangle
2. **Current / Original** swatch pair
3. Fixed palette row
4. Hue, Saturation, Brightness sliders

**Original / Current behaviour — this is the specification, not a suggestion:**

- Picking a colour from the ring/triangle sets **both** Original and Current.
- Moving any slider changes **Current only**. Original is never modified.
- Tapping Original resets Current back to it.
- Original persists across tool changes and across app restarts.

*Rationale: in Krita, adjusting HSV after picking a colour destroys the original.
This is the specific problem Ave exists to fix. It is a differentiating feature and
must not be simplified during implementation.*

### 6.5 Bucket fill, colour dropper

Standard behaviour. No settings beyond tolerance.

---

## 7. Layers (D-010)

Supported operations:
new · delete · rename · hide · lock · opacity · reorder by drag

**Not supported in v1.0:** groups, masks, clipping masks, adjustment layers.

**Blend modes (D-109):** `Normal` and `Multiply` only.
Multiply is required because sketch-under / lineart-over is the core daily
workflow. All other blend modes are deferred.

---

## 8. Document

### 8.1 Canvas size (D-105)

**Maximum: 6000 × 6000 px.**

Presets in the New Document dialog:

| Preset | Size |
|---|---|
| Kare | 2048 × 2048 |
| Kare (4K) | 4096 × 4096 |
| Kare (büyük) | 5000 × 5000 |
| Yatay | 6000 × 4000 |
| Dikey | 4000 × 6000 |
| A4 @ 300 dpi | 2480 × 3508 |
| Son kullanılan | — |

### 8.2 Bit depth (D-105 / Ç-1)

**Default: 8-bit per channel.** 16-bit is available as an option.

16-bit doubles memory per layer for a difference that is invisible in sketching.
It must never be the default.

### 8.3 Layer count — dynamic, not fixed

There is no fixed layer limit. Ave computes it from a memory budget of **1.5 GB**
and displays the result to the user in the New Document dialog
("bu boyutta ~N katman").

At 8-bit RGBA (4 bytes/px):

| Canvas | Per layer | Layers within 1.5 GB |
|---|---|---|
| 2048 × 2048 | 16.8 MB | ~89 |
| 4096 × 4096 | 67 MB | ~22 |
| 5000 × 5000 | 100 MB | ~15 |
| 6000 × 6000 | 144 MB | ~10 |

At 16-bit, halve every figure in the last column.

> *Note: PRD v1.0 discussions mentioned 12000 × 12000 with 100+ layers. That
> configuration requires ~57 GB and is impossible on the target device. It has been
> removed.*

### 8.4 Other document settings

- **DPI** — metadata only, affects print size. Default 150.
- **ICC profile** — sRGB. No other profiles in v1.0.

---

## 9. File Formats

### 9.1 Native format: OpenRaster (`.ora`) — D-113

Ave does **not** invent a file format.

`.ora` is an open standard: a ZIP archive containing one PNG per layer plus a
`stack.xml` describing layer name, order, opacity, visibility and composite
operation — exactly the model in §7.

**Consequence:** Krita, GIMP, MyPaint and Drawpile can open Ave files directly.
This delivers the Krita interoperability that motivated the original `.kra`
request, without implementing `.kra`.

Ave-specific state (last brush, zoom, canvas rotation, panel layout) is stored as
an additional `ave-meta.json` inside the archive. The OpenRaster specification
permits extra files; other applications ignore them.

### 9.2 Import / export

| Format | v1.0 |
|---|---|
| `.ora` | Read + write (native) |
| `.png` | Read + write |
| `.jpg` | Read + write |
| `.psd` | **Deferred** — read-only, v2 at the earliest |
| `.kra` | **Removed** — not implemented, ever |

*Rationale for PSD deferral: Krita already opens PSD and exports `.ora`, so the
conversion path exists today without Ave writing a single line of PSD code.*

### 9.3 Brush format (D-107)

Ave uses its own brush description: a JSON file plus an optional PNG stamp.
Shareable, human-readable, implementable in days.

ABR (Photoshop) and Krita preset import are **not** supported. ABR is a closed
format requiring reverse engineering; Krita presets are bound to Krita's engine and
would not render identically in Ave.

---

## 10. Effects (D-108)

Included in v1.0:
`Gaussian Blur` · `Brightness` · `Contrast` · `HSV` · `Invert` · `Grayscale`

These are GPU-cheap on the target platform and are not a scope risk.

---

## 11. Undo and Save

### 11.1 Undo — stroke-based, not bitmap-based (D-103)

Each stroke is stored as a **command** (point array + brush settings), not as a
pixel snapshot.

- History depth: **100 steps**, within the session.
- Not persisted across restarts.

*Rationale: bitmap snapshot undo at 5000 × 5000 costs 100 MB per step and would
make the "lightweight" principle false. Stroke data costs kilobytes. As a
side effect, stroke history also enables timelapse replay in a future version.*

### 11.2 Autosave (D-104)

- Save ~3 s after drawing stops.
- Save when the app moves to the background.
- **No version history.** Autosave overwrites.

---

## 12. Performance Targets

Per Rule 003, these are the numbers "lightweight" and "fast" mean.

| Metric | Target |
|---|---|
| Cold start → canvas ready | < 1.5 s (iPad), < 2 s (prototype) |
| Pencil-to-pixel latency | < 20 ms |
| Frame budget while drawing | 8.3 ms (120 Hz) |
| Idle CPU (no input) | ~0 % — no render loop when nothing changes |
| Idle memory beyond document | < 250 MB |
| Document memory budget | 1.5 GB (see §8.3) |

A build that misses these is not shippable, regardless of feature completeness.

---

## 13. Platform Strategy

### 13.1 The prototype is an interactive specification (D-111, amended)

The browser prototype validates **layout and flow**.

**Amendment (2026-07-31):** the prototype is served over the local network and
opened in Safari on the iPad. iOS Safari exposes Apple Pencil pressure and tilt
through Pointer Events, so the prototype *can* be used to evaluate pressure
response, the pencil/finger split (§4.1) and palm rejection on the real device.

It still does **not** validate, and no effort will be spent making it validate:
- brush engine architecture
- input latency at the 120 Hz level
- absolute pencil feel against a native app

See `Docs/CALISTIRMA.md` for how to run it on the iPad.

**Nothing that depends on the final brush engine architecture is written in the
prototype.** All prototype UI and canvas code is expected to be discarded.

What survives the rewrite: domain types, the `.ora` schema, user flows, and
component naming.

### 13.2 Brush engine decision is deferred (D-112)

`PencilKit` vs. a custom `Metal` engine is decided at the iPadOS stage, not now.

*Current leaning: Metal.* PencilKit was designed for note-taking; it does not
expose the control required for custom brushes, a pixel brush, per-layer blend
modes, or the brush format in §9.3. This is a leaning, not a commitment.

### 13.3 Prototype stack

TypeScript · React 19 · Vite 6 · CSS Modules · Zustand · HTML Canvas 2D

Rejected: WinUI/WPF (zero reuse), Electron (violates §2.1), game engines,
shared C++ core (over-engineering), feature-rich canvas libraries (violates
Rule 001), any backend or auth (violates §2.3).

---

## 14. Version Ladder

The first goal is a **working application**, not a complete one.

| Milestone | Contents | Task |
|---|---|---|
| **v0.1** | Blank canvas · one brush · eraser · undo/redo · PNG export · brush size | AVE-002 ✅ / AVE-002.1 / AVE-002.2 |
| v0.2 | Colour picker (§6.4) + full brush set | AVE-003 |
| v0.3 | Layers + layer panel | AVE-004 |
| v0.4 | `.ora` read/write · PNG/JPG export · autosave | AVE-005 |
| v0.5 | New Document dialog + home screen rebuilt on real files | AVE-006 |
| v0.6 | Panel system, three-level states, Focus Mode, menu bar, quick menu | AVE-007 |
| v0.7 | Free selection + context panel | AVE-008 |
| v0.8 | Effects | AVE-009 |
| v0.9 | Performance measurement against §12 · polish | AVE-010 |
| **v1.0** | iPadOS — see OQ-5 | — |

**Ordering rationale** (revised after the first hands-on test of v0.1):

- **Drawing loop first.** The stroke pipeline is the riskiest and most instructive
  part of a drawing application. Perfecting the panel system before a single line
  can be drawn risks discovering the drawing feel is wrong after everything around
  it has already been built.
- **Colour and brushes before layers.** A single black brush is not something the
  owner will use daily. Daily use is the only source of real feedback, so reaching
  it early is worth more than architectural tidiness.
- **Saving before the home screen.** The home screen lists recent files. Until
  saving exists there are no real files to list, and building it earlier forces
  placeholder data — a Rule 004 violation. AVE-001 shipped with exactly that
  problem and has to be rebuilt.
- **Panel system late.** Panel behaviour cannot be designed without knowing what
  goes inside the panels. Building it before the colour, layer and brush panels
  exist means arranging empty boxes.

See `Docs/ROADMAP.md` for the owner-facing version with effort estimates.

---

## 15. Non-Goals for v1.0

These are **deferred, not rejected**:

PSD export · `.kra` support · workspace presets (Drawing / Pixel Art / Sketch /
Minimal) · symmetry tools · advanced selection tools · layer groups, masks,
clipping masks · perspective guides · text tool · animation · cloud sync ·
plugin system · collaborative editing · AI features

Permanently out of scope:
accounts · advertising · telemetry · network requirements

---

## 16. Open Questions

| ID | Question | Status |
|---|---|---|
| OQ-1 | Panel title bar style — flat Windows 95 vs. softened | Separate session |
| OQ-2 | Brush engine: PencilKit vs. Metal | Deferred to iPadOS stage (D-112) |
| OQ-3 | Repository visibility and licence | Private for now; revisit before release |
| OQ-4 | iPad menu bar ergonomics — is tap-on-title enough? | Revisit after v0.6 |
| OQ-5 | **How is v1.0 delivered?** PWA on iPad (no Mac needed) vs. native SwiftUI (requires a Mac and an Apple Developer account) vs. PWA first and native later | **Must be answered by v0.9.** Current recommendation: PWA first. See `Docs/ROADMAP.md` |

---

## 17. Decision Register

| ID | Decision | Status |
|---|---|---|
| D-001 | Three UI gestures: tap / long press / edge swipe | Approved |
| D-002 | Three-level panel state: Normal → Small → Hidden | Approved |
| D-003 | Focus Mode hides everything but canvas + restore button | Approved |
| D-004 | State memory across restarts | Approved |
| D-005 | Single colour picker, no basic/advanced split | Approved |
| D-006 | Free selection only, with context panel | Approved |
| D-007 | Movable, minimisable floating panels | Approved |
| D-008 | Retro grey neutral theme, no animation except 0.15 s slide | Approved |
| D-009 | Fully offline, no account | Approved |
| D-010 | Layer ops: new/delete/rename/hide/lock/opacity/reorder | Approved |
| D-011 | No close buttons — gestures instead | Approved |
| D-101 | Colour picker Original/Current behaviour | Approved |
| D-102 | Finger = navigation, pencil = drawing | Approved |
| D-103 | Stroke-based undo, 100 steps | Approved |
| D-104 | Autosave, no version history | Approved |
| D-105 | Max 6000², dynamic layer count, 8-bit default | Approved |
| D-106 | Formats: PNG, JPG, ORA. PSD deferred, KRA removed | Approved |
| D-107 | Own brush format (JSON + PNG stamp) | Approved |
| D-108 | Six effects in v1.0 | Approved |
| D-109 | Blend modes: Normal + Multiply | Approved |
| D-110 | Pencil hover removed — unsupported on iPad Air 5 (M1) | Approved |
| D-111 | Windows prototype validates layout only | Approved |
| D-112 | Brush engine decision deferred | Approved |
| D-113 | Native format is OpenRaster (`.ora`) | Approved |
| D-114 | Own hideable Mac-style menu bar, six menus | Approved |

---

## 18. Document Rules

- Screenshots and mockups produced during exploration are **not normative**.
  Where a mockup and this document disagree, this document wins.
- Any change to a `D-xxx` decision requires a new PRD version, not an edit.
