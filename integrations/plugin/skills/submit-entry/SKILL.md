---
name: submit-entry
description: "Prepare a listing for the HeyClaude directory, for an MCP server, skill, agent, hook, command, rule, status line, collection or guide, and check it before a maintainer does. Use when the user wants to submit, list or publish their tool on HeyClaude."
---

# Submit a tool

A listing is free. Maintainers read every one and decide. Nothing in this skill publishes anything.

This uses the HeyClaude connector that comes with the plugin.

## 1. Learn what is needed

Call `submission_guide` with `topic` set to `policy`, then with `guidance` and `schema` for the category. If the tool does not fit the policy, say so now.

## 2. Collect the facts

Read the tool's README, package file and license. Take every fact from there or from the user: what it does, how to install it, what it needs, what it can read, change or send.

- Ask for what is missing. Never make up a feature, a version, a number or a test.
- Name the costs, the account it needs, and the user's part in the project.
- Write for someone who has never heard of the tool: what it does for them, in short sentences, without praise.
- Leave out keys, private addresses, and links that pay someone for a sign-up.

## 3. Check the draft

Call `submission_draft` with the fields:

1. `duplicates`: if the tool is listed already, offer to improve that page instead.
2. `review`: correct what it reports, and repeat until no errors are left.

## 4. Hand it over

Show the user the whole draft and wait for a yes. Then call `submission_draft` with `links` and give them the `submitUrl`. It opens the form with the draft filled in. The user checks it, and the last step makes a pull request on GitHub, which is public.
