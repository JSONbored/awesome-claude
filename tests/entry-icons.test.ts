import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  entryIconDomain,
  entryIconDomainPath,
  entryIconOwner,
  entryIconOwnerPath,
} from "../apps/web/src/lib/entry-icon-keys-lib";
import { entryIconUrl } from "../apps/web/src/lib/entry-icon-lib";
import manifest from "../apps/web/src/lib/entry-icons.json";
import { iconLinks, largestPngInIco } from "../scripts/sync-entry-icons";

const iconRoot = path.join(process.cwd(), "apps/web/public/entry-icons");

describe("entryIconDomain", () => {
  it("returns the project's own domain", () => {
    expect(
      entryIconDomain({ brandDomain: "https://www.Example.com/docs" }),
    ).toBe("example.com");
    expect(entryIconDomain({ brandDomain: "docs.example.dev" })).toBe(
      "docs.example.dev",
    );
  });

  it("gives a hosting domain only to the brand that owns it", () => {
    expect(
      entryIconDomain({ brandDomain: "github.com", title: "Notes MCP Server" }),
    ).toBe("");
    expect(
      entryIconDomain({
        brandDomain: "github.com",
        title: "GitHub MCP Server",
      }),
    ).toBe("github.com");
    expect(
      entryIconDomain({ brandDomain: "someone.github.io", name: "Someone" }),
    ).toBe("someone.github.io");
  });

  it("returns nothing without a usable domain or when icons are turned off", () => {
    expect(entryIconDomain(null)).toBe("");
    expect(entryIconDomain({})).toBe("");
    expect(entryIconDomain({ brandDomain: "not a domain" })).toBe("");
    expect(
      entryIconDomain({ brandDomain: "example.com", brandAssetSource: "none" }),
    ).toBe("");
  });
});

describe("entryIconOwner", () => {
  it("reads the GitHub account from a repository address", () => {
    expect(
      entryIconOwner({ repoUrl: "https://github.com/Anthropics/skills" }),
    ).toBe("anthropics");
    expect(
      entryIconOwner({ repoUrl: "https://github.com/a-b/c/tree/main/x" }),
    ).toBe("a-b");
  });

  it("ignores other hosts and malformed addresses", () => {
    expect(entryIconOwner(undefined)).toBe("");
    expect(
      entryIconOwner({ repoUrl: "https://gitlab.com/group/project" }),
    ).toBe("");
    expect(entryIconOwner({ repoUrl: "https://github.com/-bad/project" })).toBe(
      "",
    );
    expect(entryIconOwner({ repoUrl: "http://github.com/owner/project" })).toBe(
      "",
    );
  });
});

describe("entryIconUrl", () => {
  it("prefers a stored site icon, then a resolved brand icon, then a stored organization avatar", () => {
    const [domain] = manifest.domains;
    const [owner] = manifest.owners;
    expect(domain).toBeTruthy();
    expect(owner).toBeTruthy();
    expect(entryIconUrl({ brandDomain: domain, title: domain })).toBe(
      entryIconDomainPath(domain),
    );
    expect(
      entryIconUrl({
        brandDomain: "not-stored.example",
        brandIconUrl: "/api/brand-assets/icon/not-stored.example",
        brandAssetSource: "brandfetch",
        repoUrl: `https://github.com/${owner}/project`,
      }),
    ).toBe("/api/brand-assets/icon/not-stored.example");
    expect(
      entryIconUrl({ repoUrl: `https://github.com/${owner}/project` }),
    ).toBe(entryIconOwnerPath(owner));
  });

  it("returns nothing for an entry with no icon source", () => {
    expect(entryIconUrl(null)).toBeUndefined();
    expect(entryIconUrl({ title: "Local rules" })).toBeUndefined();
    expect(
      entryIconUrl({
        repoUrl: "https://github.com/no-such-stored-owner-zz/project",
      }),
    ).toBeUndefined();
  });
});

describe("stored icon files", () => {
  it("match the manifest, are sorted, and stay small", () => {
    for (const [dir, listed] of [
      ["d", manifest.domains],
      ["gh", manifest.owners],
    ] as const) {
      const files = fs
        .readdirSync(path.join(iconRoot, dir))
        .filter((name) => name.endsWith(".webp"))
        .map((name) => name.slice(0, -5))
        .sort();
      expect(files).toEqual([...listed].sort());
      expect(listed).toEqual([...listed].sort());
      for (const name of files) {
        const { size } = fs.statSync(path.join(iconRoot, dir, `${name}.webp`));
        expect(size, `${dir}/${name}`).toBeLessThan(24 * 1024);
      }
    }
  });
});

describe("iconLinks", () => {
  it("orders declared icons by quality and resolves relative addresses", () => {
    const html = `
      <link rel="stylesheet" href="/site.css">
      <link rel="icon" href="/favicon.ico">
      <link rel="mask-icon" href="/mask.svg">
      <link rel='icon' type='image/png' sizes='32x32' href='/icon-32.png'>
      <link rel="apple-touch-icon" href="touch.png">
      <link rel="icon" href="https://cdn.example.com/logo.svg" type="image/svg+xml">
      <link rel="icon" href="data:image/png;base64,AAAA">`;
    expect(iconLinks(html, "https://example.com/docs/")).toEqual([
      "https://cdn.example.com/logo.svg",
      "https://example.com/docs/touch.png",
      "https://example.com/icon-32.png",
      "https://example.com/favicon.ico",
    ]);
    expect(iconLinks("<p>no links</p>", "https://example.com/")).toEqual([]);
  });
});

describe("largestPngInIco", () => {
  it("returns the widest PNG image and skips bitmaps", () => {
    const png = (fill: number) =>
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(8, fill),
      ]);
    const images = [
      { width: 16, data: png(1) },
      { width: 64, data: png(2) },
      { width: 128, data: Buffer.alloc(16, 9) },
    ];
    const header = Buffer.alloc(6 + images.length * 16);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(images.length, 4);
    let offset = header.length;
    images.forEach((image, index) => {
      const at = 6 + index * 16;
      header[at] = image.width;
      header.writeUInt32LE(image.data.length, at + 8);
      header.writeUInt32LE(offset, at + 12);
      offset += image.data.length;
    });
    const ico = Buffer.concat([header, ...images.map((image) => image.data)]);
    expect(largestPngInIco(ico)?.equals(png(2))).toBe(true);
    expect(largestPngInIco(Buffer.from("not an icon"))).toBeNull();
  });
});
