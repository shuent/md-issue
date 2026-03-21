import { MdIssueError } from "../lib/errors.ts";
import { todayIssueDate, writeIssueFile } from "../lib/issueFile.ts";
import { loadIssues } from "../loadIssues.ts";
import type { Issue } from "../schema.ts";
import { readyIssues } from "./ready.ts";

export type ClaimNextIssueInput = {
  cwd?: string;
  id?: string;
};

export async function claimNextIssue({
  cwd = process.cwd(),
  id,
}: ClaimNextIssueInput = {}): Promise<Issue> {
  const issues = await loadIssues(cwd);
  const ready = readyIssues(issues);
  const issue = id ? ready.find((candidate) => candidate.id === id) : ready[0];

  if (!issue) {
    if (id) {
      const existing = issues.find((candidate) => candidate.id === id);
      if (!existing) {
        throw new MdIssueError(`Issue not found: ${id}`);
      }

      throw new MdIssueError(`Issue is not ready to claim: ${id}`);
    }

    throw new MdIssueError("No ready issue to claim");
  }

  const claimedIssue: Issue = {
    ...issue,
    status: "in_progress",
    updated_at: todayIssueDate(),
  };

  await writeIssueFile(claimedIssue, cwd);

  return claimedIssue;
}
