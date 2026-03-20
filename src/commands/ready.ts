import type { Issue } from "../schema.ts";

export function readyIssues(issues: Issue[]): Issue[] {
  return issues
    .filter((issue) => issue.status === "open")
    .filter((issue) => issue.deps.length === 0)
    .sort((left, right) => {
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
