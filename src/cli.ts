#!/usr/bin/env bun

import { Crust } from "@crustjs/core";
import { helpPlugin } from "@crustjs/plugins";

import { claimNextIssue } from "./commands/claim-next.ts";
import { closeIssue } from "./commands/close.ts";
import { createIssue } from "./commands/create.ts";
import { readyIssues } from "./commands/ready.ts";
import { listIssues } from "./commands/list.ts";
import { formatJsonOutput, formatListOutput, formatReadyOutput } from "./lib/format.ts";
import { loadIssues } from "./loadIssues.ts";

export const app = new Crust("md-issue")
  .meta({ description: "Manage Markdown-backed issues" })
  .use(helpPlugin())
  .command("list", (cmd) =>
    cmd
      .meta({ description: "List all issues" })
      .flags({
        json: { type: "boolean", description: "Output JSON" },
      })
      .run(async ({ flags }) => {
        const issues = listIssues(await loadIssues());
        const output = flags.json ? formatJsonOutput(issues) : formatListOutput(issues);
        if (output) {
          console.log(output);
        }
      }),
  )
  .command("create", (cmd) =>
    cmd
      .meta({ description: "Create a new issue" })
      .args([
        {
          name: "title",
          type: "string",
          description: "Issue title",
          variadic: true,
          required: true,
        },
      ] as const)
      .run(async ({ args }) => {
        const issue = await createIssue({ title: args.title.join(" ") });
        console.log(`Created ${issue.path} (${issue.id})`);
      }),
  )
  .command("ready", (cmd) =>
    cmd
      .meta({ description: "List ready issues" })
      .flags({
        json: { type: "boolean", description: "Output JSON" },
      })
      .run(async ({ flags }) => {
        const issues = readyIssues(await loadIssues());
        const output = flags.json ? formatJsonOutput(issues) : formatReadyOutput(issues);
        if (output) {
          console.log(output);
        }
      }),
  )
  .command("claim-next", (cmd) =>
    cmd
      .meta({ description: "Claim the next ready issue" })
      .flags({
        id: { type: "string", description: "Claim a specific ready issue id" },
        json: { type: "boolean", description: "Output JSON" },
      })
      .run(async ({ flags }) => {
        const issue = await claimNextIssue({ id: flags.id });
        const output = flags.json ? formatJsonOutput(issue) : `Claimed ${issue.id}`;
        console.log(output);
      }),
  )
  .command("close", (cmd) =>
    cmd
      .meta({ description: "Close an in-progress issue" })
      .args([
        {
          name: "id",
          type: "string",
          description: "Issue id",
          required: true,
        },
      ] as const)
      .flags({
        json: { type: "boolean", description: "Output JSON" },
      })
      .run(async ({ args, flags }) => {
        const issue = await closeIssue({ id: args.id });
        const output = flags.json ? formatJsonOutput(issue) : `Closed ${issue.id}`;
        if (output) {
          console.log(output);
        }
      }),
  );

if (import.meta.main) {
  await app.execute();
}
