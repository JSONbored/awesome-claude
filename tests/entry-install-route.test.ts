import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  entry: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/content.server", () => ({
  getEntry: () => Promise.resolve(state.entry),
  isSafeContentPathPart: (part: string) => /^[a-z0-9-]+$/.test(part),
}));

async function plan(category: string, slug: string, client?: string) {
  const { GET } =
    await import("../apps/web/src/routes/api/registry/entries/$category/$slug/install");
  const response = await GET(
    new Request(
      `https://heyclau.de/api/registry/entries/${category}/${slug}/install${client ? `?client=${client}` : ""}`,
    ),
    { params: { category, slug } },
  );
  return { status: response.status, body: await response.json() };
}

describe("/api/registry/entries/{category}/{slug}/install", () => {
  beforeEach(() => {
    state.entry = null;
  });

  it("gives the command of a plugin to Claude Code only", async () => {
    const installCommand = "claude plugin install lint --marketplace acme/all";
    state.entry = { category: "plugins", slug: "lint", installCommand };
    const own = await plan("plugins", "lint");
    expect(own.body).toMatchObject({
      client: "claude-code",
      supported: false,
      installCommand,
    });
    for (const client of ["codex", "cursor", "windsurf", "gemini"]) {
      const { body } = await plan("plugins", "lint", client);
      expect(body.reason).toBe(
        `This is a plugin for Claude Code. It does not install in ${client}.`,
      );
      expect(body).not.toHaveProperty("installCommand");
    }
  });

  it("gives the command of a skill to each client that it serves", async () => {
    const installCommand = "npx skills add acme/lint --skill lint -a cursor";
    state.entry = { category: "skills", slug: "lint", installCommand };
    expect((await plan("skills", "lint", "cursor")).body).toMatchObject({
      installCommand,
    });
    expect((await plan("skills", "lint")).body).not.toHaveProperty(
      "installCommand",
    );
  });

  it("answers 404 for an entry that is not there", async () => {
    expect((await plan("plugins", "gone")).status).toBe(404);
  });
});
