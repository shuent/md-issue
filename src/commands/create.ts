import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { MdIssueError } from "../lib/errors.ts";
import { loadIssues } from "../loadIssues.ts";
import { renderIssueMarkdown, todayIssueDate } from "../lib/issueFile.ts";
import { issuePathFromCwd, issueRootFromCwd } from "../lib/paths.ts";
import type { Issue } from "../schema.ts";

const DEFAULT_BODY = "Describe the issue here.";

export type CreateIssueInput = {
  title: string;
  cwd?: string;
};

export async function createIssue({ title, cwd = process.cwd() }: CreateIssueInput): Promise<Issue> {
  const normalizedTitle = title.trim();
  if (!normalizedTitle) {
    throw new MdIssueError('Missing issue title. Usage: md-issue create "Issue title"');
  }

  const issueRoot = issueRootFromCwd(cwd);
  await mkdir(issueRoot, { recursive: true });

  const existingIssues = await loadIssues(cwd);
  const existingIds = new Set(existingIssues.map((issue) => issue.id));

  const today = todayIssueDate();
  const baseId = `${today}-${slugify(normalizedTitle)}`;
  const id = nextAvailableId(baseId, existingIds);
  const filePath = join(issueRoot, `${id}.md`);
  const issuePath = issuePathFromCwd(cwd, filePath);

  const issue: Issue = {
    id,
    title: normalizedTitle,
    status: "open",
    priority: 3,
    deps: [],
    created_at: today,
    updated_at: today,
    path: issuePath,
    body: DEFAULT_BODY,
  };

  await Bun.write(filePath, renderIssueMarkdown(issue));

  return issue;
}

function nextAvailableId(baseId: string, existingIds: Set<string>): string {
  if (!existingIds.has(baseId)) {
    return baseId;
  }

  let suffix = 2;
  while (existingIds.has(`${baseId}-${suffix}`)) {
    suffix += 1;
  }

  return `${baseId}-${suffix}`;
}

function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "issue";
}
