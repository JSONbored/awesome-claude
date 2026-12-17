---
description: Drive a red-green-refactor TDD loop for the requested change
argument-hint: [feature description]
allowed-tools: Read, Edit, Write
disable-model-invocation: true
---

Follow strict test-driven development for: $ARGUMENTS

1. RED — Before writing any implementation, add focused failing tests that
   describe only the requested behavior. Run the project's test command and
   show me the failing output. Do not implement yet.
2. GREEN — Write the minimum implementation needed to make those tests pass.
   Re-run the tests and show that they pass. Do not add behavior the tests
   do not require.
3. REFACTOR — Clean up names and structure while keeping the tests green.
   Re-run the tests after refactoring.

Use the test framework already configured in this project. First inspect the
project's test scripts or documented test command with me, then run only the
exact command I approve. Stop and ask me before changing test configuration,
adding new dependencies, or running a different command.
