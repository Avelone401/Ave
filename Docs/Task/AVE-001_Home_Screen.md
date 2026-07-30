# AVE-001 — Home Screen (v0.5)

Status: Implemented
Priority: Highest
Sprint: v0.5

> **This file is historical. PRD v1.2 supersedes most of it.**
> - "Dark theme" is **superseded** — the design language is modern retro neutral
>   grey (D-116, PRD v1.2 §6).
> - The example filename `Landscape.av` is superseded — the native format is
>   `.ora` / OpenRaster (D-113).
> - The recent-files list shipped with placeholder data, which is what Rule 004
>   now forbids. The home screen is rebuilt in v0.9, once `.ora` saving exists
>   and there are real files to list.
> - Where this file and `Docs/PRD/AVE_PRD_v1.2.md` disagree, the PRD wins.

---

# Goal

Build the first screen shown when Ave launches.

This screen replaces the traditional "New/Open" dialog.

The objective is to let the user start drawing within seconds.

---

# Philosophy

The application opens quietly.

No splash screen.

No loading animation.

No login.

No tutorials.

No advertisements.

The first interaction should always be either:

• Continue a recent drawing

or

• Create a new drawing

---

# Layout

Window

────────────────────────────────────

Top Bar

────────────────────────────────────

Logo

Project name

Window controls

────────────────────────────────────

Main Area

Centered vertically.

Contains:

+ New Drawing

Recent Files

────────────────────────────────────

Bottom

Version

Example:

Ave v0.5

---

# New Drawing Card

Large button.

Approximately 320x180 px.

Contains:

+

New Drawing

Subtitle:

Create a blank canvas

Clicking opens the New Document screen.

---

# Recent Files

Maximum:

8

Displayed as cards.

Each card contains:

Thumbnail

Filename

Canvas size

Last edited

Example

Landscape.av

5000 × 5000

Edited yesterday

---

# Empty State

If there are no recent drawings:

Show:

"No drawings yet."

Below:

Create your first drawing.

---

# Behavior

Double click

Open drawing

Single click

Select drawing

Delete key

Not active

No right click menu yet.

---

# Performance

Home screen should appear instantly.

No noticeable loading delay.

---

# Visual Style

Dark theme.

Soft shadows.

Rounded corners.

No gradients.

No unnecessary borders.

Large spacing.

Minimal appearance.

---

# Keyboard

Ctrl + N

New Drawing

Esc

Close dialog

Enter

Open selected recent file

Arrow keys

Navigate recent files

---

# Mouse

Scroll

Scroll recent files

Double click

Open drawing

---

# Future Hooks

Search

Pinned files

Folders

Cloud

These are NOT implemented.

Leave room in the design.

---

# Acceptance Criteria

✓ Opens immediately

✓ Shows New Drawing card

✓ Shows Recent Files section

✓ Handles empty state

✓ Keyboard shortcuts work

✓ No splash screen

✓ Clean minimal appearance

---

# Product Rule

Does this make drawing easier?

If the answer is no,

do not implement it.