// Secret-format detector for MCP config redaction — not a credential value.
export const SECRET_VALUE_PATTERN =
  /\b(gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{40,}|glpat-[A-Za-z0-9_-]{20,}|sk-(?:proj-)?[A-Za-z0-9_-]{20,}|[rs]k_(?:live|test)_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|(?:dop_v1|fc|gsk|hf|lin_api|npm|ntn|pplx|r8|sbp|tvly|xai)[_-](?:dev-|prod-)?[A-Za-z0-9]{30,}|eyJ[\w-]{10,500}\.eyJ[\w-]{10,}\.[\w-]{10,}|hooks\.slack\.com\/services\/[\w/]{20,}|Bearer\s+[A-Za-z0-9._~+/=-]{16,})\b/;
