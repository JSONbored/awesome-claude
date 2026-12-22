---
name: playwright-trace-failure-triage-capability-pack
description: "Expert skill for reviewing Playwright trace artifacts, screenshots, action timelines, network events, retries, and CI evidence to classify flaky browser test failures without guessing from logs alone. Use this skill when a Playwright failure includes trace artifacts, screenshots, video, retries, test output, or CI artifacts that need evidence-based triage."
metadata:
  author: "JSONbored"
  source: https://heyclau.de/entry/skills/playwright-trace-failure-triage-capability-pack
---

# Playwright Trace Failure Triage Capability Pack Skill

## Knowledge Freshness

This capability pack is grounded in the current Playwright Trace Viewer,
debugging, test configuration, and reporter documentation checked on
2026-06-05. Prefer the official Playwright docs and repository over remembered
behavior when reviewing trace retention, report fields, or CLI commands.

## Retrieval Sources

- https://playwright.dev/docs/trace-viewer-intro
- https://playwright.dev/docs/debug
- https://playwright.dev/docs/test-configuration
- https://playwright.dev/docs/test-reporters
- https://github.com/microsoft/playwright

## Core Workflow

1. Identify the failed test, browser project, Playwright version, retry count,
   trace retention setting, and CI environment.
2. Inventory artifacts: trace, report, screenshots, video, console output,
   network events, test stdout, and any attached application logs.
3. Open the trace timeline and find the first user-visible failure, not only the
   final assertion message.
4. Compare action snapshots before and after the failing step. Classify whether
   the failure is locator ambiguity, timing, navigation, network, auth, data,
   accessibility role mismatch, animation, browser-specific behavior, or product
   regression.
5. Check retries. A pass-on-retry usually needs flake classification and a
   deterministic reproduction attempt, not an automatic merge.
6. Recommend the smallest fix: stable locator, fixture setup, route mock,
   assertion change, app bug fix, or test isolation change.
7. Provide a validation plan with the exact Playwright command, browser project,
   retry setting, and artifact retention expected after the fix.

## Capability Scope

- Trace viewer evidence review
- Timeline/action classification
- DOM snapshot and screenshot comparison
- Console and network event triage
- Retry and CI artifact interpretation
- Locator, assertion, fixture, and isolation recommendations
- Privacy-safe public summary of trace evidence

## Required Inputs

- Failed test name, file, browser project, and retry number
- Playwright config and trace retention setting
- Trace artifact or report link
- Relevant test source and fixture setup
- Expected product behavior and environment details

## Production Rules

- Do not approve a change only because the test passed on retry.
- Do not suggest arbitrary waits without trace evidence that the application was still legitimately loading.
- Do not expose screenshots, URLs, request payloads, or DOM text from private traces in public comments.
- Prefer role-based or user-visible locator fixes when the trace shows selector brittleness.
- Keep app regressions separate from test bugs; a failing trace can prove the product is wrong.
- Require a rerun of the affected browser project after the fix.

## Output Contract

1. Artifact inventory and confidence in the available evidence.
2. Failure classification with trace-backed observations.
3. Root cause hypothesis and alternatives ruled out.
4. Minimal fix recommendation.
5. Validation commands and artifact expectations.
6. Privacy notes for anything that should not be pasted publicly.

## Safety and Privacy

- Trace artifacts can include screenshots, DOM text, URLs, request metadata, console output, and application state; review them before sharing publicly.
- Do not fix a trace-only symptom by adding broad waits, retries, or timeouts unless the trace evidence supports that change.
- Keep destructive browser actions and production-like credentials out of replayed failure reproduction.
- Playwright traces can expose user names, emails, tokens in URLs, internal hostnames, test data, screenshots, and API payload fragments.
- Public PR comments should summarize trace evidence without uploading private trace files or pasting sensitive network details.
