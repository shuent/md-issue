import type { Issue } from "../schema.ts";

export function formatListOutput(issues: Issue[]): string {
  return formatRows(issues.map((issue) => [issue.status, `p${issue.priority}`, issue.id, issue.title]));
}

export function formatReadyOutput(issues: Issue[]): string {
  return formatRows(issues.map((issue) => [`p${issue.priority}`, issue.id, issue.title]));
}

export function formatJsonOutput(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function formatRows(rows: string[][]): string {
  if (rows.length === 0) {
    return "";
  }

  const widths = rows[0]!.map((_, index) =>
    Math.max(...rows.map((row) => row[index]?.length ?? 0)),
  );

  return rows
    .map((row) =>
      row
        .map((cell, index) => (index === row.length - 1 ? cell : cell.padEnd(widths[index]!)))
        .join("  "),
    )
    .join("\n");
}
