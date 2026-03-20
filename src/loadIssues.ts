import fg from "fast-glob";
import matter from "gray-matter";

import { normalizeIssueBody } from "./lib/body.ts";
import { IssueFileError, formatZodIssues } from "./lib/errors.ts";
import { issuePathFromCwd } from "./lib/paths.ts";
import { IssueSchema, type Issue } from "./schema.ts";

const ISSUE_GLOB = "issues/**/*.md";

export async function loadIssues(cwd: string = process.cwd()): Promise<Issue[]> {
  const filePaths = await fg(ISSUE_GLOB, {
    cwd,
    absolute: true,
    onlyFiles: true,
  });

  const seenIds = new Map<string, string>();
  const issues: Issue[] = [];

  for (const filePath of filePaths.sort((left, right) => left.localeCompare(right))) {
    const issue = await loadIssueFile(filePath, cwd);
    const existingPath = seenIds.get(issue.id);

    if (existingPath) {
      throw new IssueFileError(issue.path, `Duplicate issue id "${issue.id}"`, [`Already used by ${existingPath}`]);
    }

    seenIds.set(issue.id, issue.path);
    issues.push(issue);
  }

  return issues;
}

async function loadIssueFile(filePath: string, cwd: string): Promise<Issue> {
  const relativePath = issuePathFromCwd(cwd, filePath);
  const raw = await Bun.file(filePath).text();

  let parsed: matter.GrayMatterFile<string>;
  try {
    parsed = matter(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown frontmatter parse error";
    throw new IssueFileError(relativePath, "Failed to parse frontmatter", [message]);
  }

  const result = IssueSchema.safeParse(parsed.data);
  if (!result.success) {
    throw new IssueFileError(relativePath, "Invalid issue frontmatter", formatZodIssues(result.error.issues));
  }

  return {
    ...result.data,
    path: relativePath,
    body: normalizeIssueBody(parsed.content),
  };
}
