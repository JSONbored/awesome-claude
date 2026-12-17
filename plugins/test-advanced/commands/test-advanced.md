---
description: Plan and draft deeper tests for a file, function, or behavior
argument-hint: [file-or-function]
---

Plan advanced test coverage for $ARGUMENTS.

First inspect the target code and nearby tests. Then produce:

1. A short behavior summary grounded in the source.
2. Existing test framework and naming conventions.
3. A scenario table covering happy paths, boundaries, invalid input, and
   regression cases.
4. Property-style invariants if the behavior has stable rules worth checking.
5. Integration or contract cases only where existing project tests already use
   those patterns.
6. Mutation-score or coverage gaps only if the repository already has a tool for
   measuring them.
7. The smallest test command to run after the draft is written.

After the plan, draft the minimal tests that fit the project's current test
stack. Do not introduce a new framework unless the project has no test framework
yet and you explain the tradeoff.
