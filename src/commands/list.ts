import type { Issue } from "../schema.ts";

export function listIssues(issues: Issue[]): Issue[] {
  return [...issues].sort((left, right) => {
    if (left.status !== right.status) {
      return statusRank(left.status) - statusRank(right.status);
    }

    if (left.priority !== right.priority) {
      return left.priority - right.priority;
    }

    const createdAtComparison = left.created_at.localeCompare(right.created_at);
    if (createdAtComparison !== 0) {
      return createdAtComparison;
    }

    return left.id.localeCompare(right.id);
  });
}

function statusRank(status: Issue["status"]): number {
  switch (status) {
    case "open":
      return 0;
    case "in_progress":
      return 1;
    case "closed":
      return 2;
  }
}
