/**
 * Store one small icon per entry source as a static file.
 *
 *   pnpm sync:entry-icons            fetch what is missing
 *   pnpm sync:entry-icons --refresh  fetch everything again
 *   pnpm sync:entry-icons --check    fail when the manifest and the files disagree
 *
 * Every icon is a 96px WebP under apps/web/public/entry-icons:
 *   d/<domain>.webp   the project's own site icon, read from that site
 *   gh/<owner>.webp   the avatar of the GitHub organization that owns the
 *                     source repository (never a personal account)
 * The list of stored icons is apps/web/src/lib/entry-icons.json. Files no
 * entry points at any more are removed.
 *
 * Reads apps/web/public/data/directory-index.json, so build the registry
 * artifacts first. Set GH_TOKEN to raise the GitHub API limit.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import {
  entryIconDomain,
  entryIconOwner,
  type EntryIconTarget,
} from "../apps/web/src/lib/entry-icon-keys-lib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iconRoot = path.join(root, "apps/web/public/entry-icons");
const manifestPath = path.join(root, "apps/web/src/lib/entry-icons.json");
const indexPath = path.join(root, "apps/web/public/data/directory-index.json");

const SIZE = 96;
const MIN_SOURCE = 32;
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;
const CONCURRENCY = 4;
const USER_AGENT = "Mozilla/5.0 (compatible; directory-icon-sync)";

const args = new Set(process.argv.slice(2));
const refresh = args.has("--refresh");
const check = args.has("--check");

type Manifest = { domains: string[]; owners: string[] };

function publicHost(hostname: string) {
  const host = hostname.toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return false;
  return !/(^|\.)(localhost|local|internal|lan|home|arpa)$/.test(host);
}

/** GET with a size cap, a timeout and redirects followed only to public https hosts. */
async function get(
  url: string,
  accept: string,
): Promise<{ body: Buffer; type: string } | null> {
  let current = url;
  for (let hop = 0; hop < 5; hop += 1) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return null;
    }
    if (parsed.protocol !== "https:" || !publicHost(parsed.hostname))
      return null;
    let response: Response;
    try {
      response = await fetch(parsed, {
        headers: { accept, "user-agent": USER_AGENT },
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return null;
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return null;
      current = new URL(location, parsed).toString();
      continue;
    }
    if (!response.ok || !response.body) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return {
      body: Buffer.concat(chunks),
      type: (response.headers.get("content-type") || "").toLowerCase(),
    };
  }
  return null;
}

/** The largest PNG image inside an .ico file, or null (bitmap entries are skipped). */
export function largestPngInIco(data: Buffer): Buffer | null {
  if (
    data.length < 6 ||
    data.readUInt16LE(0) !== 0 ||
    data.readUInt16LE(2) !== 1
  )
    return null;
  const count = data.readUInt16LE(4);
  let best: Buffer | null = null;
  let bestWidth = 0;
  for (let index = 0; index < count; index += 1) {
    const at = 6 + index * 16;
    if (at + 16 > data.length) break;
    const width = data[at] || 256;
    const length = data.readUInt32LE(at + 8);
    const offset = data.readUInt32LE(at + 12);
    if (offset + length > data.length) continue;
    const image = data.subarray(offset, offset + length);
    const isPng = image.length > 8 && image.readUInt32BE(0) === 0x89504e47;
    if (isPng && width > bestWidth) {
      best = image;
      bestWidth = width;
    }
  }
  return best;
}

/** A 96px WebP of an image, or null when it is not a usable image. */
async function toIcon(data: Buffer): Promise<Buffer | null> {
  const source = largestPngInIco(data) ?? data;
  try {
    const image = sharp(source, {
      limitInputPixels: 4096 * 4096,
      density: 192,
    });
    const meta = await image.metadata();
    const vector = meta.format === "svg";
    if (!meta.width || !meta.height) return null;
    if (!vector && Math.max(meta.width, meta.height) < MIN_SOURCE) return null;
    return await image
      .resize(SIZE, SIZE, {
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .webp({ quality: 82, effort: 6 })
      .toBuffer();
  } catch {
    return null;
  }
}

type IconLink = { href: string; score: number };

/** Icon links declared by a page, best first. */
export function iconLinks(html: string, baseUrl: string): string[] {
  const links: IconLink[] = [];
  for (const tag of html.slice(0, 400_000).match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (name: string) =>
      new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")
        .exec(tag)
        ?.slice(2)
        .find((value) => value !== undefined) ?? "";
    const rel = attr("rel").toLowerCase();
    if (!/\bicon\b|apple-touch-icon/.test(rel) || /mask-icon/.test(rel))
      continue;
    const href = attr("href");
    if (!href || href.startsWith("data:")) continue;
    let resolved: string;
    try {
      resolved = new URL(href, baseUrl).toString();
    } catch {
      continue;
    }
    const size = Number(/(\d+)x\d+/.exec(attr("sizes"))?.[1] ?? 0);
    const svg = /\.svg(\?|$)/i.test(resolved) || /svg/.test(attr("type"));
    const ico = /\.ico(\?|$)/i.test(resolved);
    let score = size;
    if (rel.includes("apple-touch-icon")) score = Math.max(score, 180);
    if (svg) score = Math.max(score, 512);
    if (ico) score = Math.min(score || 16, 48);
    if (!score) score = 64;
    links.push({ href: resolved, score });
  }
  return [
    ...new Set(
      links.sort((left, right) => right.score - left.score).map((l) => l.href),
    ),
  ];
}

async function iconFromSite(domain: string): Promise<Buffer | null> {
  const origin = `https://${domain}`;
  const candidates: string[] = [];
  const page = await get(`${origin}/`, "text/html,application/xhtml+xml");
  if (page && page.type.includes("html")) {
    candidates.push(
      ...iconLinks(page.body.toString("utf8"), `${origin}/`).slice(0, 4),
    );
  }
  candidates.push(
    `${origin}/apple-touch-icon.png`,
    `${origin}/favicon.svg`,
    `${origin}/favicon.png`,
    `${origin}/favicon.ico`,
  );
  for (const candidate of [...new Set(candidates)]) {
    const file = await get(candidate, "image/*");
    if (!file || file.type.includes("html")) continue;
    const icon = await toIcon(file.body);
    if (icon) return icon;
  }
  return null;
}

async function iconForDomain(domain: string): Promise<Buffer | null> {
  const direct = await iconFromSite(domain);
  if (direct) return direct;
  const labels = domain.split(".");
  // A documentation or product subdomain usually shares its parent's icon.
  if (labels.length > 2) {
    const parent = labels.slice(-2).join(".");
    if (entryIconDomain({ brandDomain: parent })) return iconFromSite(parent);
  }
  return null;
}

async function iconForOwner(owner: string): Promise<Buffer | null> {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": USER_AGENT,
  };
  if (process.env.GH_TOKEN)
    headers.authorization = `Bearer ${process.env.GH_TOKEN}`;
  let account: { type?: string; avatar_url?: string };
  try {
    const response = await fetch(`https://api.github.com/users/${owner}`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    account = (await response.json()) as typeof account;
  } catch {
    return null;
  }
  // An organization's avatar is its logo. A person's avatar is their photo.
  if (account.type !== "Organization" || !account.avatar_url) return null;
  const url = new URL(account.avatar_url);
  url.searchParams.set("s", String(SIZE * 2));
  const file = await get(url.toString(), "image/*");
  return file ? toIcon(file.body) : null;
}

async function pool<T>(items: T[], worker: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) await worker(items[next++]);
    }),
  );
}

function stored(dir: string) {
  const full = path.join(iconRoot, dir);
  if (!fs.existsSync(full)) return new Set<string>();
  return new Set(
    fs
      .readdirSync(full)
      .filter((name) => name.endsWith(".webp"))
      .map((name) => name.slice(0, -5)),
  );
}

async function main() {
  if (check) {
    const manifest = JSON.parse(
      fs.readFileSync(manifestPath, "utf8"),
    ) as Manifest;
    const problems: string[] = [];
    for (const [dir, listed] of [
      ["d", manifest.domains],
      ["gh", manifest.owners],
    ] as const) {
      const files = stored(dir);
      for (const key of listed)
        if (!files.has(key)) problems.push(`missing file ${dir}/${key}`);
      for (const key of files)
        if (!listed.includes(key)) problems.push(`unlisted file ${dir}/${key}`);
      if ([...listed].sort().join("\n") !== listed.join("\n"))
        problems.push(`${dir} list is unsorted`);
    }
    if (problems.length) {
      console.error(problems.join("\n"));
      process.exit(1);
    }
    console.log(
      `Entry icons match the manifest (${manifest.domains.length} sites, ${manifest.owners.length} organizations).`,
    );
    return;
  }

  if (!fs.existsSync(indexPath)) {
    console.error(
      "Build the registry artifacts first: directory-index.json is missing.",
    );
    process.exit(1);
  }
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as
    { entries: EntryIconTarget[] } | EntryIconTarget[];
  const entries = Array.isArray(index) ? index : index.entries;

  const domains = new Set<string>();
  const owners = new Set<string>();
  for (const entry of entries) {
    const domain = entryIconDomain(entry);
    if (domain) domains.add(domain);
    const owner = entryIconOwner(entry);
    if (owner) owners.add(owner);
  }

  const plan = [
    { dir: "d", wanted: domains, fetchIcon: iconForDomain },
    { dir: "gh", wanted: owners, fetchIcon: iconForOwner },
  ];
  const result: Record<string, string[]> = {};
  for (const { dir, wanted, fetchIcon } of plan) {
    fs.mkdirSync(path.join(iconRoot, dir), { recursive: true });
    const have = stored(dir);
    for (const key of have) {
      if (!wanted.has(key)) {
        fs.rmSync(path.join(iconRoot, dir, `${key}.webp`));
        have.delete(key);
      }
    }
    const todo = [...wanted].filter((key) => refresh || !have.has(key)).sort();
    let done = 0;
    await pool(todo, async (key) => {
      const icon = await fetchIcon(key);
      if (icon) {
        fs.writeFileSync(path.join(iconRoot, dir, `${key}.webp`), icon);
        have.add(key);
      }
      done += 1;
      if (done % 50 === 0) console.log(`${dir}: ${done}/${todo.length}`);
    });
    result[dir] = [...have].sort();
    console.log(`${dir}: ${have.size} stored of ${wanted.size} wanted`);
  }

  const manifest: Manifest = { domains: result.d, owners: result.gh };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
