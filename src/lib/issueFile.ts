import { join } from "node:path";

import { format } from "date-fns";

import { normalizeIssueBody } from "./body.ts";
import type { Issue } from "../schema.ts";

export function todayIssueDate(): string {
  return format(new Date(), "yyyy-MM-dd");
}

export function renderIssueMarkdown(issue: Issue): string {
  const lines = [
    "---",
    `id: ${issue.id}`,
    `title: ${JSON.stringify(issue.title)}`,
    `status: ${issue.status}`,
    `priority: ${issue.priority}`,
  ];

  if (issue.deps.length === 0) {
    lines.push("deps: []");
  } else {
    lines.push("deps:");
    for (const dep of issue.deps) {
      lines.push(`  - ${JSON.stringify(dep)}`);
    }
  }

  lines.push(`created_at: ${issue.created_at}`, `updated_at: ${issue.updated_at}`);

  if (issue.assignee) {
    lines.push(`assignee: ${JSON.stringify(issue.assignee)}`);
  }

  if (issue.labels && issue.labels.length > 0) {
    lines.push("labels:");
    for (const label of issue.labels) {
      lines.push(`  - ${JSON.stringify(label)}`);
    }
  }

  lines.push("---", "", normalizeIssueBody(issue.body), "");

  return lines.join("\n");
}

export async function writeIssueFile(issue: Issue, cwd: string = process.cwd()): Promise<void> {
  await Bun.write(join(cwd, issue.path), renderIssueMarkdown(issue));
}
