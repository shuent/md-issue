import { afterEach, expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { makeTempProject, removeTempProject, writeIssueFile } from "./test-helpers.ts";

const tempProjects: string[] = [];

afterEach(async () => {
  await Promise.all(tempProjects.splice(0).map((path) => removeTempProject(path)));
});

test("the Bun entrypoint reads issues from the caller directory", async () => {
  const projectDir = await makeTempProject("md-issue-cli");
  tempProjects.push(projectDir);

  await writeIssueFile(
    projectDir,
    "issues/2026-03-20-fix-auth.md",
    `---
id: 2026-03-20-fix-auth
title: Fix auth redirect bug
status: open
priority: 1
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Body.
`,
  );

  const cliPath = join(import.meta.dir, "..", "src", "cli.ts");
  const processHandle = Bun.spawn([process.execPath, cliPath, "list"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = await new Response(processHandle.stdout).text();
  const stderr = await new Response(processHandle.stderr).text();
  const exitCode = await processHandle.exited;

  expect(exitCode).toBe(0);
  expect(stderr).toBe("");
  expect(stdout.trim()).toBe("open  p1  2026-03-20-fix-auth  Fix auth redirect bug");
});

test("the Bun entrypoint creates an issue from a multi-word title", async () => {
  const projectDir = await makeTempProject("md-issue-cli-create");
  tempProjects.push(projectDir);

  const cliPath = join(import.meta.dir, "..", "src", "cli.ts");
  const processHandle = Bun.spawn([process.execPath, cliPath, "create", "Fix", "auth", "redirect", "bug"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = await new Response(processHandle.stdout).text();
  const stderr = await new Response(processHandle.stderr).text();
  const exitCode = await processHandle.exited;

  const issueFiles = await readdir(join(projectDir, "issues"));
  const issueFile = await readFile(join(projectDir, "issues", issueFiles[0]!), "utf8");

  expect(exitCode).toBe(0);
  expect(stderr).toBe("");
  expect(stdout).toContain("Created issues/");
  expect(issueFiles).toHaveLength(1);
  expect(issueFile).toContain('title: "Fix auth redirect bug"');
});

test("the Bun entrypoint reports command and argument errors through crust", async () => {
  const cliPath = join(import.meta.dir, "..", "src", "cli.ts");

  const missingTitle = Bun.spawn([process.execPath, cliPath, "create"], {
    cwd: process.cwd(),
    stdout: "pipe",
    stderr: "pipe",
  });
  const unknownCommand = Bun.spawn([process.execPath, cliPath, "wat"], {
    cwd: process.cwd(),
    stdout: "pipe",
    stderr: "pipe",
  });

  const missingTitleStderr = await new Response(missingTitle.stderr).text();
  const unknownCommandStderr = await new Response(unknownCommand.stderr).text();

  expect(await missingTitle.exited).toBe(1);
  expect(await unknownCommand.exited).toBe(1);
  expect(missingTitleStderr).toContain("Error:");
  expect(missingTitleStderr).toContain("title");
  expect(unknownCommandStderr).toContain("Error:");
  expect(unknownCommandStderr).toContain("wat");
});

test("the Bun entrypoint shows help", async () => {
  const cliPath = join(import.meta.dir, "..", "src", "cli.ts");
  const processHandle = Bun.spawn([process.execPath, cliPath, "--help"], {
    cwd: process.cwd(),
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = await new Response(processHandle.stdout).text();
  const stderr = await new Response(processHandle.stderr).text();

  expect(await processHandle.exited).toBe(0);
  expect(stderr).toBe("");
  expect(stdout).toContain("md-issue");
  expect(stdout).toContain("list");
  expect(stdout).toContain("create");
  expect(stdout).toContain("ready");
});
