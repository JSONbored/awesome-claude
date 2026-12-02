import { describe, expect, it } from "vitest";

import { validateEntry } from "../packages/registry/src/content-schema-lib.js";
import {
  GITHUB_LOGIN_PATTERN,
  isGitHubLogin,
} from "../packages/registry/src/source-url-lib.js";
import { cleanGithubLogin } from "../scripts/lib/readme-refresh-format.mjs";

// The pattern every copy used before the trailing-hyphen fix. It rejected real
// legacy logins such as `escott-` and accepted `a--b`, which GitHub refuses.
const PREVIOUS_PATTERN =
  /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?(?:\[bot\])?$/;

const VALID = [
  "octocat",
  "a",
  "a-b",
  "escott-",
  "x1-y2-z3",
  "dependabot[bot]",
  "a".repeat(39),
  `${"a".repeat(38)}-`,
];

const INVALID = [
  "",
  "-escott",
  "-",
  "a--b",
  "escott--",
  "a_b",
  "has space",
  "a".repeat(40),
  `${"a".repeat(39)}-`,
  "a[bot]x",
];

describe("GitHub login pattern", () => {
  it.each(VALID)("accepts %j", (login) => {
    expect(GITHUB_LOGIN_PATTERN.test(login)).toBe(true);
    expect(isGitHubLogin(login)).toBe(true);
    expect(isGitHubLogin(`@${login}`)).toBe(true);
  });

  it.each(INVALID)("rejects %j", (login) => {
    expect(GITHUB_LOGIN_PATTERN.test(login)).toBe(false);
    expect(isGitHubLogin(login)).toBe(false);
  });

  it("differs from the previous pattern exactly where GitHub does", () => {
    // Legacy trailing hyphen: a real account the old pattern refused.
    expect(PREVIOUS_PATTERN.test("escott-")).toBe(false);
    expect(GITHUB_LOGIN_PATTERN.test("escott-")).toBe(true);
    // Double hyphen: GitHub refuses it; the old pattern let it through.
    expect(PREVIOUS_PATTERN.test("a--b")).toBe(true);
    expect(GITHUB_LOGIN_PATTERN.test("a--b")).toBe(false);
    // Leading hyphen: refused by both.
    expect(PREVIOUS_PATTERN.test("-escott")).toBe(false);
    expect(GITHUB_LOGIN_PATTERN.test("-escott")).toBe(false);
  });
});

describe("consumers of the GitHub login pattern", () => {
  const entry = {
    title: "Demo",
    slug: "demo",
    description: "Demo entry.",
    author: "Demo",
  };

  it("content validation accepts a trailing-hyphen submitter", () => {
    const result = validateEntry("agents", {
      ...entry,
      submittedBy: "escott-",
    });
    expect(result.semanticErrors).not.toContain(
      "submittedBy must be a GitHub username",
    );
  });

  it.each(["-escott", "a--b"])(
    "content validation rejects submitter %j",
    (submittedBy) => {
      const result = validateEntry("agents", { ...entry, submittedBy });
      expect(result.semanticErrors).toContain(
        "submittedBy must be a GitHub username",
      );
    },
  );

  it("the README refresh keeps a trailing-hyphen login", () => {
    expect(cleanGithubLogin("escott-")).toBe("escott-");
    expect(cleanGithubLogin("a--b")).toBe("");
  });
});
