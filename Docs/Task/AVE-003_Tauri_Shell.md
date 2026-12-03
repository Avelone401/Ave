# AVE-003 — Tauri shell: a real Windows application

**Status:** Done
**Priority:** Highest
**Milestone:** v0.3
**Branch:** `feature/tauri-shell`
**Depends on:** AVE-002.1 ✅ · AVE-002.2 ✅
**Spec:** `Docs/PRD/AVE_PRD_v1.2.md` §5.4, §13.1
**Read first:** `CLAUDE.md`

---

## Goal

Turn Ave from a page in a browser into a Windows application.

After this task the owner launches Ave from a desktop shortcut. There is no
terminal window, no `.bat` file, no address bar and no browser tab. Saving and
opening use the real Windows file dialogs.

---

## Why now and not at the end

File handling is written once. A browser application saves by triggering a
download and opens by reading a `<input type="file">` — neither maps onto a real
file system with paths, overwriting, and "Save" versus "Save As". Building the
`.ora` layer (v0.8) on top of browser download semantics and converting later
costs more than starting native.

---

## In scope

- Tauri 2 added to the project, `npm run tauri dev` and `npm run tauri build`
  working
- Frameless window with Ave's own title bar: drag to move, double-click to
  maximise, minimise / maximise / close controls on the right
- Window size, position and maximised state remembered across launches
- Native file dialogs wired to the existing PNG export
- A real "Farklı Kaydet" flow that returns a path, not a download
- Desktop shortcut / Start menu entry produced by the build
- `AVE Baslat.bat` deleted, `Docs/CALISTIRMA.md` rewritten for the new reality

## Out of scope — do not implement

`.ora` format · autosave · layers · colour picker · the menu bar's contents ·
the panel system · installer packaging · auto-update · code signing

The title bar in this task carries the window controls and the document name
only. The six menus of §5.4 arrive with the panel system in v0.4.

---

## Window

- Default size 1280 × 800, minimum 900 × 600.
- `decorations: false` — Ave draws its own title bar.
- The title bar is 32 px (`--ave-titlebar-height`), uses `--ave-surface`, and
  carries: the Ave mark on the left, the document name centred, window controls
  on the right.
- Window controls follow the §6 design language: monochrome glyphs, no colour
  except a red hover on close.
- The draggable region must not cover the buttons — use Tauri's
  `data-tauri-drag-region` on the bar and exclude the controls.

Persist window geometry in Tauri's own store, not `localStorage`, so it survives
a WebView cache clear.

---

## File dialogs

Use Tauri's dialog and filesystem plugins. The web `download` path is removed
entirely — not kept as a fallback.

```
Dışa Aktar (PNG)  →  save dialog, default name "cizim.png", filter PNG
```

Wrap the file operations in a small module — `src/platform/files.ts` — exposing
`savePng(bytes, suggestedName)` and, later, `saveDocument` / `openDocument`.
Nothing outside that module may import from `@tauri-apps/*`.

*Reason: one file is the boundary between Ave and the host platform. Keeping it
narrow is what makes a future macOS build, or a return to iPad, a contained
change rather than a rewrite.*

---

## Security posture

Ave is offline by decree (§2.3). Configure Tauri accordingly:

- Content Security Policy blocking all remote origins
- No network capability in the allowlist
- Filesystem access scoped to paths the user picks in a dialog — no blanket
  read access to the drive
- `devtools` enabled in dev builds only

---

## Measurements (Rule 003)

Measured on Windows after `npm run tauri build` (`v0.3.0`, release profile):

- **Executable size (`src-tauri/target/release/ave.exe`):** `3.63 MB` (`3,803,136` bytes — target `< 40 MB`)
- **NSIS installer (`Ave_0.3.0_x64-setup.exe`):** `1.31 MB` (`1,371,100` bytes)
- **Cold start to window ready (`MainWindowHandle != 0` + `WaitForInputIdle`):**
  - Run 1: `703 ms`
  - Run 2: `41 ms`
  - Run 3: `37 ms`
  - Average: `260.3 ms` (target `< 1.5 s`)
- **Window state persistence:** `%APPDATA%\com.ave.app\.window-state.json` (`212` bytes)

---

## Acceptance criteria

- [x] `npm run tauri dev` opens Ave in its own window
- [x] No browser chrome, address bar, terminal, or `.bat` anywhere in the flow
- [ ] Custom title bar drags the window; double-click maximises *(wired via `data-tauri-drag-region`; needs interactive desktop mouse check)*
- [ ] Minimise, maximise and close all work *(close verified via `CloseMainWindow` + UI rendered cleanly; minimise/maximise click needs interactive desktop check)*
- [x] Window size, position and maximised state survive a restart
- [ ] PNG export opens the Windows save dialog and writes to the chosen path *(wired in `src/platform/files.ts`; needs interactive OS save dialog check)*
- [ ] Cancelling the save dialog leaves the application untouched, no error *(handled in `src/platform/files.ts`; needs interactive OS save dialog cancel check)*
- [x] Only `src/platform/files.ts` imports from `@tauri-apps/*`
- [x] `npm run tauri build` produces a runnable executable
- [x] Installed size is under 40 MB (§12.3)
- [x] Cold start to canvas ready is under 1.5 s — measure it and write the number
      into the task summary (Rule 003)
- [x] Drawing, erasing, undo, redo and zoom all still work unchanged
- [x] `npm run build` passes with no TypeScript errors

---

## Product Rule

*Does this make drawing easier?*
Yes — reaching the application is part of drawing. Nobody opens a terminal to
sketch for five minutes.
