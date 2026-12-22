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
  const text = value.trim().replace(/^\((.*)\)$/, "$1");
  const custom = /^LicenseRef-(\S+)$/.exec(text);
  if (custom) return `custom license (${custom[1]})`;
  return text.replace(/\b(?:OR|AND|WITH)\b/g, (word) => word.toLowerCase());
}

/** The license in an npm manifest, or "none stated". */
export function npmLicense(manifest) {
  const stated =
    manifest?.license?.type ??
    manifest?.license ??
    manifest?.licenses?.[0]?.type;
  if (typeof stated !== "string" || !stated.trim()) return "none stated";
  // npm's word for "no rights granted". "Unlicense" is a public-domain license.
  if (stated.trim() === "UNLICENSED") return "proprietary";
  if (/^SEE LICENSE IN /i.test(stated)) return SEE_FILE;
  return expression(stated);
}

/** The license in a PyPI project's `info`, or "none stated". */
export function pypiLicense(info) {
  if (info?.license_expression) return expression(info.license_expression);
  const text = String(info?.license ?? "").trim();
  const known = TEXTS.find(([pattern]) => pattern.test(text));
  if (known) return known[1];
  if (/^[A-Za-z0-9][A-Za-z0-9.+-]{0,40}$/.test(text)) return text;
  const classifier = (info?.classifiers ?? [])
    .filter((item) => item.startsWith("License :: "))
    .map((item) => item.split(" :: ").at(-1))
    .find((item) => item !== "OSI Approved");
  if (classifier) return CLASSIFIERS[classifier] ?? classifier;
  return text && text.length <= 60 ? text : "none stated";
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

/**
 * Whether a package belongs to the project an entry links. A config can show an
 * example server of someone else, or a framework that runs the entry's own
 * code. Projects do move, so the owner or the repository name has to match.
 */
function sameProject(packageRepo, entryRepo) {
  if (!packageRepo || !entryRepo) return true;
  const [owner, name] = packageRepo.split("/");
  const [entryOwner, entryName] = entryRepo.split("/");
  return owner === entryOwner || name === entryName;
}

/** The licenses of the packages an entry's own server runs from. */
export function entryPackageLicenses(entry, packages) {
  return entryPackages(entry).flatMap((key) => {
    const found = packages.get(key);
    if (!found || !sameProject(found.repo, githubRepoOf(entry.repoUrl)))
      return [];
    const colon = key.indexOf(":");
    return [
      {
        registry: key.slice(0, colon),
        name: key.slice(colon + 1),
        license:
          (found.license === SEE_FILE && FROM_FILE[key]) || found.license,
      },
    ];
  });
}
