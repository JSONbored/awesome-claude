// The modules of the plugin's own check, which the page at /validators/mcp-config uses, too.

declare namespace CheckSetup {
  type Verdict = "key" | "placeholder" | "maybe" | "hide";
  type Found = { where: string; verdict: Verdict; value: string };
  type Table = Record<string, unknown>;
}

declare module "*/check-setup/scripts/apps.mjs" {
  export function mistakeIn(
    app: string,
    name: string,
    server: CheckSetup.Table,
  ): string | undefined;
  export function ignoredSetting(app: string, server: CheckSetup.Table): string | undefined;
  export const hiddenSpaces: (server: CheckSetup.Table) => string[];
  export const wrongVariables: (app: string, server: CheckSetup.Table) => string[];
}

declare module "*/check-setup/scripts/keys.mjs" {
  export const IS_PATH: RegExp;
  export const LOCAL_HOST: RegExp;
  export const NAME_OF_KEY: RegExp;
  export const hasVariable: (text: string) => boolean;
  export const isPlainValue: (text: string) => boolean;
  export const isPublicName: (name: string) => boolean;
  export const isReference: (text: string) => boolean;
  export const isRandom: (part: string) => boolean;
  export function judge(name: string, value: unknown): Exclude<CheckSetup.Verdict, "hide"> | null;
  export function judgeOrHide(name: string, value: unknown): CheckSetup.Verdict | null;
  export const keysInText: (text: string) => string[];
  export const isKeyName: (name: string) => boolean;
  export function keysInWords(words: string[]): CheckSetup.Found[];
  export function keysOf(
    server: CheckSetup.Table,
    words: string[],
    address: string | undefined,
  ): CheckSetup.Found[];
  export function urlOf(text: string): URL | undefined;
}

declare module "*/check-setup/scripts/parse.mjs" {
  export function parseJson(text: string): unknown;
  export function parseToml(text: string): CheckSetup.Table;
}

declare module "*/check-setup/scripts/runs.mjs" {
  export const DOUBLE: string;
  export const PRINTED: string;
  export const programName: (command: string) => string;
  export function shellWords(command: string): string[];
  export function whatItRuns(words: string[]): {
    command?: string;
    kind: "npm" | "pypi" | "git" | "image" | "module" | "file" | "program";
    name?: string;
    fixed?: boolean;
  };
}

declare module "*/check-setup/scripts/values.mjs" {
  export const isTable: (value: unknown) => value is CheckSetup.Table;
  export const entriesOf: (value: unknown) => [string, unknown][];
  export const textsIn: (value: unknown) => string[];
}
