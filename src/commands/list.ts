import type { Issue } from "../schema.ts";

export function listIssues(issues: Issue[]): Issue[] {
  return [...issues].sort((left, right) => {
    if (left.status !== right.status) {
      return left.status === "open" ? -1 : 1;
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
