import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";

import { runCli } from "../src/cli.ts";
import { makeTempProject, removeTempProject, writeIssueFile } from "./test-helpers.ts";

const tempProjects: string[] = [];

afterEach(async () => {
  await Promise.all(tempProjects.splice(0).map((path) => removeTempProject(path)));
});

test("runCli returns usage errors for missing titles and unknown commands", async () => {
  const errors: string[] = [];
  const io = {
    log(_message: string) {},
    error(message: string) {
      errors.push(message);
    },
  };

  const missingTitleExitCode = await runCli(["create"], process.cwd(), io);
  const unknownCommandExitCode = await runCli(["wat"], process.cwd(), io);

  expect(missingTitleExitCode).toBe(1);
  expect(unknownCommandExitCode).toBe(1);
  expect(errors[0]).toBe('Missing issue title. Usage: md-issue create "Issue title"');
  expect(errors[1]).toContain("Unknown command: wat");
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
