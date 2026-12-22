/**
 * What an entry's linked repository is to the entry.
 *
 * Pure helpers live in `entry-source-lib.js`. This module re-exports that
 * surface as `@heyclaude/registry/entry-source`.
 */
export {
  dependsOnRepo,
  hostedServiceOf,
  listsRepoItself,
} from "./entry-source-lib.js";
