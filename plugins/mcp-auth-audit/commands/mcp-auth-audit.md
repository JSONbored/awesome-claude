---
description: "Audit MCP OAuth metadata, resource indicators, audience validation, and scopes."
argument-hint: "<server-url>"
---

The /mcp-auth-audit command turns the MCP authorization specification into a
repeatable review workflow for remote servers. It is useful before adding a new
MCP endpoint to Claude Code, Cursor, a gateway, or an internal agent platform.

## Usage

/mcp-auth-audit <server-url>

## What it does

1. Captures the unauthenticated 401 challenge and checks whether it advertises
   protected resource metadata.
2. Fetches resource metadata and authorization server metadata.
3. Checks that the client flow includes the MCP server as the resource.
4. Reviews audience binding and wrong-audience rejection evidence.
5. Reviews scopes, redirect handling, dynamic client registration, and error
   behavior.
6. Flags token passthrough or acceptance of tokens issued for another resource.
7. Produces a public-safe summary plus private evidence handling notes.

## Output format

- Server reviewed
- Metadata discovery result
- Authorization server result
- Resource indicator result
- Audience validation result
- Scope and redirect notes
- Blockers
- Decision

## References

- MCP authorization specification - https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization
- OAuth Resource Indicators - https://www.rfc-editor.org/rfc/rfc8707
- OAuth Protected Resource Metadata - https://www.rfc-editor.org/rfc/rfc9728
