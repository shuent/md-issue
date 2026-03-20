#!/usr/bin/env bun

import { createIssue } from "./commands/create.ts";
import { readyIssues } from "./commands/ready.ts";
import { listIssues } from "./commands/list.ts";
import { formatListOutput, formatReadyOutput } from "./format.ts";
import { MdIssueError } from "./errors.ts";
import { loadIssues } from "./loadIssues.ts";

type CliIO = {
  log: (message: string) => void;
  error: (message: string) => void;
};

export async function runCli(
  argv: string[] = Bun.argv.slice(2),
  cwd: string = process.cwd(),
  io: CliIO = console,
): Promise<number> {
  const [command, ...args] = argv;

  try {
    switch (command) {
      case "list": {
        assertNoExtraArgs(command, args);
        const issues = listIssues(await loadIssues(cwd));
        const output = formatListOutput(issues);
        if (output) {
          io.log(output);
        }
        return 0;
      }

      case "create": {
        const title = args.join(" ").trim();
        const issue = await createIssue({ title, cwd });
        io.log(`Created ${issue.path} (${issue.id})`);
        return 0;
      }

      case "ready": {
        assertNoExtraArgs(command, args);
        const issues = readyIssues(await loadIssues(cwd));
        const output = formatReadyOutput(issues);
        if (output) {
          io.log(output);
        }
        return 0;
      }

      default:
        throw new MdIssueError(command ? `Unknown command: ${command}\n${usageText()}` : usageText());
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.error(message);
    return 1;
  }
}

function assertNoExtraArgs(command: string, args: string[]): void {
  if (args.length > 0) {
    throw new MdIssueError(`Unexpected arguments for "${command}".\n${usageText()}`);
  }
}

function usageText(): string {
  return [
    "Usage:",
    "  md-issue list",
    '  md-issue create "Issue title"',
    "  md-issue ready",
  ].join("\n");
}

if (import.meta.main) {
  process.exit(await runCli());
}
