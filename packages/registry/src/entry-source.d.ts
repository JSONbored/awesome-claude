type LinkedEntry = {
  category: string;
  installCommand?: string;
  configSnippet?: string;
  copySnippet?: string;
  repoUrl?: string;
  repoStats?: { url?: string };
};

/** The public host of the service an MCP entry connects to, if it does. */
export function hostedServiceOf(entry: LinkedEntry): string | undefined;

/** Whether the linked repository is the listed software itself. */
export function listsRepoItself(entry: LinkedEntry): boolean;

/** Whether the reader uses the linked project itself, or runs its code. */
export function dependsOnRepo(entry: LinkedEntry): boolean;
