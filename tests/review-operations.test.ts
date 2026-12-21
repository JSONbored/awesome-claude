import { describe, expect, it } from "vitest";
import { queueRow, queueHtml, loadQueue } from "../scripts/review-queue.mjs";
import {
  healthReport,
  pageSignals,
  inspectPage,
} from "../scripts/lib/catalog-health.mjs";
import { entryTargets } from "../scripts/lib/entry-freshness.mjs";

const stamp = "2026-01-01T00:00:00Z";
const today = Date.parse(stamp) + 7 * 86400000;
const review = {
  authorAssociation: "OWNER",
  state: "CHANGES_REQUESTED",
  commit: { oid: "head" },
  submittedAt: stamp,
  body: "Please include a result.",
};
const pr = {
  number: 1,
  title: "<script>alert(1)</script>",
  createdAt: stamp,
  updatedAt: stamp,
  body: "Working example",
  headRefOid: "head",
  author: { login: "dev" },
  files: { nodes: [{ path: "content/mcp/test.mdx" }], totalCount: 1 },
  comments: { nodes: [], totalCount: 0 },
  reviews: { nodes: [review], totalCount: 1 },
  commits: {
    nodes: [
      {
        commit: {
          oid: "head",
          statusCheckRollup: {
            contexts: {
              nodes: [
                {
                  name: "required-pr-gate",
                  status: "COMPLETED",
                  conclusion: "SUCCESS",
                },
              ],
            },
          },
        },
      },
    ],
  },
};
describe("Private review queue", () => {
  it("routes new evidence back to maintainers and escapes untrusted HTML", () => {
    const revised = queueRow({ ...pr, headRefOid: "new" }, today);
    expect(revised.lane).toBe("Review response or revision");
    expect(revised.ci).toBe("Stale revision");
    expect(
      queueRow(
        {
          ...pr,
          comments: {
            totalCount: 1,
            nodes: [{ author: pr.author, createdAt: "2026-01-02" }],
          },
        },
        today,
      ).lane,
    ).toBe("Review response or revision");
    const html = queueHtml([revised]);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert");
  });
  it("treats age, old terms and incomplete histories as manual questions", () => {
    expect(queueRow(pr, today - 1).lane).toBe("Outstanding request");
    expect(queueRow(pr, today).lane).toBe("Check inactivity");
    expect(
      queueRow(
        {
          ...pr,
          reviews: {
            nodes: [{ ...review, body: "Offer a free tier" }],
            totalCount: 1,
          },
        },
        today,
      ).lane,
    ).toBe("Check superseded criteria");
    expect(
      queueRow({ ...pr, comments: { nodes: [], totalCount: 42 } }, today).lane,
    ).toBe("Read full discussion");
    expect(queueRow({ ...pr, isDraft: true }).lane).toBe("Draft");
    expect(
      queueRow({ ...pr, commits: { nodes: [{ commit: { oid: "head" } }] } }).ci,
    ).toBe("Missing");
    expect(
      queueRow({
        ...pr,
        reviews: { nodes: [], totalCount: 0 },
        body: "https://site.test/?partner_id=123",
      }).flags,
    ).toContain("Inspect linked destinations");
  });
  it("includes inline replies and never infers inactivity from partial checks", () => {
    const thread = {
      comments: {
        totalCount: 1,
        nodes: [{ author: pr.author, createdAt: "2026-01-03T00:00:00Z" }],
      },
    };
    expect(
      queueRow({ ...pr, reviewThreads: { nodes: [thread] } }, today).lane,
    ).toBe("Review response or revision");
    expect(
      queueRow(
        {
          ...pr,
          reviewThreads: { nodes: [], pageInfo: { hasNextPage: true } },
        },
        today,
      ).lane,
    ).toBe("Read full discussion");
    const checks = pr.commits.nodes[0].commit.statusCheckRollup.contexts;
    const commit = {
      oid: "head",
      statusCheckRollup: {
        contexts: {
          ...checks,
          totalCount: 120,
          nodes: [
            ...checks.nodes,
            { context: "codecov/patch", state: "FAILURE" },
          ],
        },
      },
    };
    const partial = queueRow(
      { ...pr, commits: { nodes: [{ commit }] } },
      today,
    );
    expect(partial.ci).toBe("Incomplete");
    expect(partial.flags).toContain("Inspect codecov/patch");
    expect(queueRow(pr, today).flags).toContain(
      "Recheck applicability 2026-01-08 00:00 UTC",
    );
  });
  it("reads every page and refuses partial results", () => {
    const rows = loadQueue((after?: string) => ({
      data: {
        repository: {
          pullRequests: {
            nodes: [after || "a"],
            pageInfo: { hasNextPage: !after, endCursor: "b" },
          },
        },
      },
    }));
    expect(rows).toEqual(["a", "b"]);
    expect(() => loadQueue(() => ({ errors: [{}] }))).toThrow();
  });
});
describe("Catalog health", () => {
  const entry = {
    category: "mcp",
    slug: "example",
    verifiedAt: "2024-01-01",
    retrievalSources: ["https://vendor.dev/.well-known/mcp.json"],
  };
  const target = entryTargets(entry)[0];
  it("compares fingerprints without putting URLs or page text into findings", () => {
    expect(target.field).toBe("retrievalSources");
    const before = pageSignals(
      '{"tools":[{"name":"old"}],"cost":"5 credits"}',
      "vendor.dev",
    );
    const after = pageSignals(
      '{"tools":[{"name":"new"}],"cost":"6 credits","link":"https://example.net/?partner_id=private"}',
      "vendor.dev",
    );
    const first = healthReport([], [{ ...entry, target, signals: before }]);
    const { findings, snapshot } = healthReport(
      [entry],
      [{ ...entry, target, signals: after }],
      first.snapshot,
      today,
    );
    expect(findings.map((row: { reason: string }) => row.reason)).toEqual([
      "Recheck dated evidence",
      "Inspect possible referral destinations",
      "Review pricing language",
      "Review tool manifest",
    ]);
    expect(JSON.stringify({ snapshot, findings })).not.toContain("private");
    expect(healthReport([], [{ ...entry, target }], snapshot).snapshot).toEqual(
      snapshot,
    );
  });
  it("compares live manifest and pricing against listing claims without a baseline", () => {
    const signals = pageSignals(
      '{"tools":[{"name":"new"}],"cost":"6 credits"}',
      "vendor.dev",
    );
    const report = healthReport(
      [{ ...entry, description: "Two plans, 3 tools, 10 credits" }],
      [{ ...entry, target, signals }],
    );
    expect(report.findings).toContainEqual({
      entry: "mcp/example",
      reason: "Check published tool count",
    });
    expect(report.findings).toContainEqual({
      entry: "mcp/example",
      reason: "Compare listed costs with source",
    });
  });
  it("checks archives and handles non-text bodies", async () => {
    expect(
      pageSignals("This repository was archived by the owner", "github.com"),
    ).toEqual({ archived: true });
    expect(
      await inspectPage(
        new Response("binary", {
          headers: { "content-type": "application/zip" },
        }),
      ),
    ).toBeUndefined();
    const response = new Response("5 credits");
    Object.defineProperty(response, "url", { value: "https://vendor.dev" });
    expect(await inspectPage(response)).toHaveProperty("prices");
  });
});
