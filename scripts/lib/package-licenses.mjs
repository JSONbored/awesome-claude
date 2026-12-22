// What npm and PyPI state as a package's license, and the file that carries the
// answers into a deploy build. Pure, so every shape can be unit-tested; the
// network part is in scripts/fetch-package-licenses.mjs.
import { entryPackages } from "./entry-packages.mjs";

// Packages whose manifest points to their license file, as that file reads on
// 2026-12-21. Used only while the manifest says so.
const SEE_FILE = "custom, see the license file in the package";
const FROM_FILE = Object.fromEntries(
  ["filesystem", "memory", "sequential-thinking"].map((name) => [
    `npm:@modelcontextprotocol/server-${name}`,
    "Apache-2.0, with some older contributions still under MIT and documentation under CC-BY-4.0",
  ]),
);

const CLASSIFIERS = {
  "Apache Software License": "Apache-2.0",
  "GNU Affero General Public License v3": "AGPL-3.0",
  "GNU Affero General Public License v3 or later (AGPLv3+)":
    "AGPL-3.0-or-later",
  "GNU General Public License v2 (GPLv2)": "GPL-2.0",
  "GNU General Public License v3 (GPLv3)": "GPL-3.0",
  "GNU General Public License v3 or later (GPLv3+)": "GPL-3.0-or-later",
  "ISC License (ISCL)": "ISC",
  "MIT License": "MIT",
  "Mozilla Public License 2.0 (MPL 2.0)": "MPL-2.0",
  "Other/Proprietary License": "proprietary",
  "The Unlicense (Unlicense)": "Unlicense",
};
// How a full license text pasted into the metadata begins.
const TEXTS = [
  [/^(?:the )?MIT License/i, "MIT"],
  [/^Apache License\s+Version 2\.0/i, "Apache-2.0"],
  [/^BSD 3-Clause License/i, "BSD-3-Clause"],
  [/^BSD 2-Clause License/i, "BSD-2-Clause"],
];

/** An SPDX expression in words: "(MIT OR Apache-2.0)" reads "MIT or Apache-2.0". */
function expression(value) {
  const text = value.trim().replace(/^\(([^()]*)\)$/, "$1");
  const custom = /^LicenseRef-(\S+)$/.exec(text);
  if (custom) return `custom license (${custom[1]})`;
  return text.replace(/\b(?:OR|AND|WITH)\b/g, (word) => word.toLowerCase());
}

/**
 * The license an npm manifest names, or undefined. A package can ship a license
 * file its manifest does not mention, so no name does not mean no license.
 */
export function npmLicense(manifest) {
  const older = Array.isArray(manifest?.licenses) ? manifest.licenses : [];
  const stated =
    manifest?.license?.type ??
    manifest?.license ??
    older
      .map((item) => item?.type ?? item?.name ?? item)
      .filter((item) => typeof item === "string")
      .join(", ");
  if (typeof stated !== "string" || !stated.trim()) return undefined;
  // npm's word for "no rights granted". "Unlicense" is a public-domain license.
  if (stated.trim() === "UNLICENSED") return "proprietary";
  if (/^SEE LICENSE IN /i.test(stated)) return SEE_FILE;
  return expression(stated);
}

/** The license PyPI names in a project's `info`, or undefined. */
export function pypiLicense(info) {
  if (info?.license_expression) return expression(info.license_expression);
  const text = String(info?.license ?? "").trim();
  // An SPDX ID or expression, such as "MIT OR Apache-2.0".
  if (/^[\w.+-]{1,40}(?: (?:OR|AND|WITH) [\w.+-]{1,40})*$/.test(text))
    return expression(text);
  const known = TEXTS.find(([pattern]) => pattern.test(text));
  if (known) {
    // A pasted text can open like a known license and then add its own limits.
    return /commercial|commons clause/i.test(text.slice(0, 1500))
      ? "custom, see the license text in the package"
      : known[1];
  }
  const classifiers = (info?.classifiers ?? [])
    .filter((item) => item.startsWith("License :: "))
    .map((item) => item.split(" :: ").at(-1))
    .filter((item) => item !== "OSI Approved")
    .map((item) => CLASSIFIERS[item] ?? item);
  if (classifiers.length) return [...new Set(classifiers)].join(", ");
  return text.length <= 60 ? text || undefined : undefined;
}

/** `owner/repo` in lowercase from any GitHub URL form, or undefined. */
export function githubRepoOf(value) {
  const match = /github\.com[/:]([\w.-]+)\/([\w.-]+)/i.exec(
    String(value ?? ""),
  );
  return match
    ? `${match[1]}/${match[2].replace(/\.git$/, "")}`.toLowerCase()
    : undefined;
}

/** Packages by `registry:name` from the file's parsed content; empty for another shape. */
export function packagesFromLicensesFile(value) {
  const packages = value?.schemaVersion === 1 ? value.packages : null;
  if (!packages || typeof packages !== "object") return new Map();
  return new Map(
    Object.entries(packages).filter(
      ([, item]) => typeof item?.license === "string" && item.license,
    ),
  );
}

/** Words of a name that can tell one project from another. */
const nameWords = (text) =>
  String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (word) =>
        word && !/^(?:mcp|servers?|cli|the|ai|api|app|tools?)$/.test(word),
    );

/** Whether two words match: short ones exactly, longer ones also as a part of the other. */
const sameWord = (a, b) =>
  a === b || (a.length > 3 && b.includes(a)) || (b.length > 3 && a.includes(b));

/**
 * Whether a package belongs to the project an entry lists. A config can show an
 * example server of someone else, or a framework that runs the entry's own
 * code. Projects do move, so the owner or the repository name has to match.
 * When either side names no repository, the names have to share a word.
 */
function sameProject(packageName, packageRepo, entry) {
  const entryRepo = githubRepoOf(entry.repoUrl);
  if (packageRepo && entryRepo) {
    const [owner, name] = packageRepo.split("/");
    const [entryOwner, entryName] = entryRepo.split("/");
    return owner === entryOwner || name === entryName;
  }
  const listed = nameWords(`${entry.slug} ${entry.title} ${entryRepo ?? ""}`);
  return nameWords(packageName).some((word) =>
    listed.some((other) => sameWord(word, other)),
  );
}

/** The licenses of the packages an entry's own server runs from. */
export function entryPackageLicenses(entry, packages) {
  return entryPackages(entry).flatMap((key) => {
    const found = packages.get(key);
    const colon = key.indexOf(":");
    const name = key.slice(colon + 1);
    if (!found || !sameProject(name, found.repo, entry)) return [];
    return [
      {
        registry: key.slice(0, colon),
        name,
        license:
          (found.license === SEE_FILE && FROM_FILE[key]) || found.license,
      },
    ];
  });
}
