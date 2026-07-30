# AGENTS.md

All agent instructions for this project live in **[`CLAUDE.md`](./CLAUDE.md)**.

Read that file first, then the task file named in its "Current state" section.

Single source of truth for product decisions:
**[`Docs/PRD/AVE_PRD_v1.1.md`](./Docs/PRD/AVE_PRD_v1.1.md)**

Short version:

- Drawing comes first. If a feature does not make drawing easier, do not build it.
- Implement only the current task. Do not invent features.
- No network, no accounts, no telemetry.
- `src/domain/` and `src/state/` are portable and must stay free of React and DOM
  types. `src/components/` and `src/canvas/` are disposable prototype code.
- Explain your architecture before writing code.
