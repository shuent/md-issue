#!/usr/bin/env bun

import { Crust } from "@crustjs/core";
import { helpPlugin } from "@crustjs/plugins";

import { createIssue } from "./commands/create.ts";
import { readyIssues } from "./commands/ready.ts";
import { listIssues } from "./commands/list.ts";
import { formatListOutput, formatReadyOutput } from "./lib/format.ts";
import { loadIssues } from "./loadIssues.ts";

export const app = new Crust("md-issue")
  .meta({ description: "Manage Markdown-backed issues" })
  .use(helpPlugin())
  .command("list", (cmd) =>
    cmd
      .meta({ description: "List all issues" })
      .run(async () => {
        const output = formatListOutput(listIssues(await loadIssues()));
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
      .run(async () => {
        const output = formatReadyOutput(readyIssues(await loadIssues()));
        if (output) {
          console.log(output);
        }
      }),
  );

if (import.meta.main) {
  await app.execute();
}
