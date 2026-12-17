// Types for brief-lib.mjs, so the unit tests import it type-checked.

export type Heading = {
  level: number;
  text: string;
  line: number;
  slug: string;
  path: string[];
};

export type Section = {
  heading: string;
  slug: string;
  path: string[];
  startLine: number;
  endLine: number;
  body: string;
  children: string[];
};

export type Reference = { file: string; anchor: string } | { file: string; mention: string };

export type Task = {
  id: string;
  text: string;
  phase: string | null;
  independentTest: string | null;
  stories: string[];
};

export type ResolvedPath =
  | { kind: "file"; path: string }
  | { kind: "dir"; path: string; files: string[] }
  | { kind: "ambiguous"; path: string; matches: string[] }
  | { kind: "missing"; path: string };

export type Agent = {
  name: string;
  port?: number;
  area?: string;
  branch?: string;
  worktree?: string;
  addedAt: string;
};

export function parseTaskIds(arg: string): string[];
export function parseHeadings(md: string): Heading[];
export function slugify(text: string): string;
export function sectionText(md: string, slug: string): Section | null;
export function resolveReference(md: string, ref: Reference): Section | null;
export function findReferences(text: string): Reference[];
export function extractSpecIds(text: string): string[];
export function specIdLine(specMd: string, id: string): string | null;
export function userStorySection(specMd: string, story: string): Section | null;
export function extractTasks(
  tasksMd: string,
  ids: string[],
): { tasks: Task[]; missing: string[] };
export function extractPaths(text: string): string[];
export function resolvePath(token: string, files: string[]): ResolvedPath;
export function stripComments(src: string): string;
export function listExports(source: string): string[];
export function parseListeningPorts(output: string): Set<number>;
export function choosePort(options: { busy: Set<number>; start?: number }): number;
export function listeningPorts(): Set<number>;
export function addAgent(
  agents: Agent[],
  entry: Partial<Agent> & { name: string },
  now?: Date,
): Agent[];
export function removeAgent(agents: Agent[], key: string): Agent[];
export function pruneAgents(
  agents: Agent[],
  options: {
    branchExists: (branch: string) => boolean;
    pathExists: (path: string) => boolean;
    now?: Date;
    maxAgeHours?: number;
  },
): Agent[];
export function gitCommonDir(cwd?: string): string;
export function registryPath(cwd?: string): string;
export function readRegistry(file: string): Agent[];
export function writeRegistry(file: string, agents: Agent[]): void;
export function branchExists(branch: string, cwd?: string): boolean;
export function worktreeOf(branch: string, cwd?: string): string | undefined;
