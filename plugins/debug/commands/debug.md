---
description: "Advanced debugging assistant with root cause analysis, step-by-step troubleshooting, and automated fix suggestions"
argument-hint: "[options] <error_or_file>"
---

The `/debug` command provides intelligent debugging assistance with root cause analysis, systematic troubleshooting, performance profiling, and automated fix generation across common languages and frameworks.

## Usage

```
/debug [options] <error_or_file>
```

## Options

### Debug modes

- `--interactive` — step-by-step guided debugging
- `--automated` — automatic issue detection and fixes
- `--analysis` — deep code analysis without applying fixes
- `--performance` — performance bottleneck identification

### Error types

- `--runtime` — runtime errors and exceptions
- `--logic` — logic errors and unexpected behavior
- `--memory` — memory leaks and allocation issues
- `--network` — network and API problems
- `--database` — database connection and query issues

### Scope

- `--function` — debug a specific function
- `--class` — debug an entire class
- `--module` — debug a module or file
- `--system` — system-wide debugging

### Output formats

- `--format=detailed` — comprehensive analysis (default)
- `--format=quick` — quick diagnosis and fix
- `--format=checklist` — debugging checklist
- `--format=trace` — execution-trace analysis

## Example

```
/debug --runtime --format=detailed src/user-manager.js
```

For each issue it finds — missing input validation, race conditions in ID generation, unhandled async errors, case-sensitive lookups, or mutating an array while iterating — the assistant reports the location and severity, explains the root cause, and proposes a concrete fix with a prevention strategy.
