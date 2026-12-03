// Markdown escaping for the prose scripts/generate-readme.mjs interpolates into
// README.md (entry titles and descriptions). Split out so it can be unit-tested
// without running the generator.
//
// Prettier releases disagree about prose escapes, and the README meets two of
// them: the generator formats with the workspace's Prettier, while Trunk Check
// lints README.md with the version pinned in .trunk/trunk.yaml. Prettier 3.8
// escapes every `*` and every `_` that could open emphasis; 3.10 adds no
// escapes and keeps whatever escapes the source already has. Text that
// is escaped here the way the stricter release escapes it is therefore left
// unchanged by both, so the generated README is already formatted under either
// one, and `tv.*` cannot be written by one release and refused by the other.

// A run of two or more underscores is always escaped (Prettier 3.8 escapes it
// even inside a word, where `a__b__c` would otherwise read as strong
// emphasis). A single underscore is escaped where CommonMark could read it as
// emphasis: at the start or end of a whitespace-separated word, or next to
// punctuation. One inside a word (`snake_case`) is left alone, because it
// cannot open emphasis and Prettier 3.8 removes an escape there.
function escapeUnderscores(word) {
  return word.replace(/_+/g, (run, offset) => {
    const before = word[offset - 1];
    const after = word[offset + run.length];
    const atBoundary =
      before === undefined ||
      after === undefined ||
      /\p{P}/u.test(before) ||
      /\p{P}/u.test(after);
    return run.length > 1 || atBoundary ? run.replaceAll("_", "\\_") : run;
  });
}

/**
 * Escape `value` for use as plain prose in the generated README, so that it
 * renders literally and is a fixed point of every Prettier release the
 * README is formatted or checked with.
 */
export function escapeReadmeText(value) {
  return String(value ?? "")
    .replaceAll("*", "\\*")
    .split(/(\s+)/)
    .map((part) => (/^\s*$/.test(part) ? part : escapeUnderscores(part)))
    .join("");
}
