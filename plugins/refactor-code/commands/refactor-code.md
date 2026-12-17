---
description: "Custom slash command for behavior-preserving, scoped refactors of one file, function, or selection — stays inside a narrow ownership boundary for a reviewable, PR-sized change instead of a repo-wide pass"
argument-hint: "<file, function, or selection>"
---

Refactor the target the user named: $ARGUMENTS

Rules:
- Preserve behavior exactly. Do not change public APIs or observable output.
- Stay inside the named file/function/selection. Do not touch unrelated code.
- Show the proposed change as a diff and explain each step before applying.
- Prefer small, named extractions over large rewrites.
- After editing, suggest how to verify (tests to run, edge cases to check).
