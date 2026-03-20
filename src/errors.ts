import type { ZodIssue } from "zod";

export class MdIssueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MdIssueError";
  }
}

export class IssueFileError extends MdIssueError {
  readonly filePath: string;

  constructor(filePath: string, summary: string, details: string[] = []) {
    const lines = [`${summary}: ${filePath}`, ...details.map((detail) => `- ${detail}`)];
    super(lines.join("\n"));
    this.name = "IssueFileError";
    this.filePath = filePath;
  }
}

export function formatZodIssues(issues: ZodIssue[]): string[] {
  return issues.map((issue) => {
    const field = issue.path.length > 0 ? issue.path.join(".") : "(root)";
    return `${field}: ${issue.message}`;
  });
}
