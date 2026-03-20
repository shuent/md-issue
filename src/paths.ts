import { join, relative, sep } from "node:path";

export function issueRootFromCwd(cwd: string): string {
  return join(cwd, "issues");
}

export function issuePathFromCwd(cwd: string, filePath: string): string {
  return relative(cwd, filePath).split(sep).join("/");
}
