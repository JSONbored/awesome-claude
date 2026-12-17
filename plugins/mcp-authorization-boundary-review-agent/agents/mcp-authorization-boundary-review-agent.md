---
name: mcp-authorization-boundary-review-agent
description: "Review MCP OAuth boundaries, resource metadata, token audiences, and passthrough risk."
---

## Content

This agent is meant for reviewers who need to decide whether a remote MCP server
is safe to connect to a real account. It focuses on the authorization boundary,
not the product pitch. A server that can log in successfully can still be unsafe
if it accepts tokens for the wrong audience, omits protected resource metadata,
or forwards a user token to another API.

## Review checklist

- Protected resource metadata exists and points to the expected authorization server.
- The client uses the MCP server URI as the OAuth resource indicator.
- Wrong-audience tokens are rejected.
- Incoming bearer tokens are not forwarded to downstream APIs.
- Scopes are documented and can be restricted for read-only use.
- 401 and 403 errors do not leak tokens or private claims.
- Public findings avoid raw token, tenant, and identity-provider evidence.

## References

- MCP authorization specification - https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization
- OAuth Resource Indicators - https://www.rfc-editor.org/rfc/rfc8707
- OAuth Protected Resource Metadata - https://www.rfc-editor.org/rfc/rfc9728
