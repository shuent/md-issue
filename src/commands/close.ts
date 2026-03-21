import { MdIssueError } from "../lib/errors.ts";
import { todayIssueDate, writeIssueFile } from "../lib/issueFile.ts";
import { loadIssues } from "../loadIssues.ts";
import type { Issue } from "../schema.ts";

export type CloseIssueInput = {
  cwd?: string;
  id: string;
};

export async function closeIssue({ cwd = process.cwd(), id }: CloseIssueInput): Promise<Issue> {
  const issues = await loadIssues(cwd);
  const issue = issues.find((candidate) => candidate.id === id);

  if (!issue) {
    throw new MdIssueError(`Issue not found: ${id}`);
  }

  if (issue.status !== "in_progress") {
    throw new MdIssueError(`Issue must be in_progress to close: ${id}`);
  }

  const closedIssue: Issue = {
    ...issue,
    status: "closed",
    updated_at: todayIssueDate(),
  };

  await writeIssueFile(closedIssue, cwd);

  return closedIssue;
}
