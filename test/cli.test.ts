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

test("the Bun entrypoint supports --json for list and ready", async () => {
  const projectDir = await makeTempProject("md-issue-cli-json");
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
  await writeIssueFile(
    projectDir,
    "issues/2026-03-21-active-work.md",
    `---
id: 2026-03-21-active-work
title: Active work
status: in_progress
priority: 2
deps: []
created_at: 2026-03-21
updated_at: 2026-03-21
---

Body.
`,
  );

  const cliPath = join(import.meta.dir, "..", "src", "cli.ts");
  const listHandle = Bun.spawn([process.execPath, cliPath, "list", "--json"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });
  const readyHandle = Bun.spawn([process.execPath, cliPath, "ready", "--json"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });

  const listStdout = await new Response(listHandle.stdout).text();
  const listStderr = await new Response(listHandle.stderr).text();
  const readyStdout = await new Response(readyHandle.stdout).text();
  const readyStderr = await new Response(readyHandle.stderr).text();

  expect(await listHandle.exited).toBe(0);
  expect(await readyHandle.exited).toBe(0);
  expect(listStderr).toBe("");
  expect(readyStderr).toBe("");
  expect(JSON.parse(listStdout)).toMatchObject([
    { id: "2026-03-20-fix-auth", status: "open" },
    { id: "2026-03-21-active-work", status: "in_progress" },
  ]);
  expect(JSON.parse(readyStdout)).toMatchObject([{ id: "2026-03-20-fix-auth", status: "open" }]);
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

test("the Bun entrypoint can claim and close issues", async () => {
  const projectDir = await makeTempProject("md-issue-cli-transitions");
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

  const claimHandle = Bun.spawn([process.execPath, cliPath, "claim-next", "--json"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });

  const claimStdout = await new Response(claimHandle.stdout).text();
  const claimStderr = await new Response(claimHandle.stderr).text();

  expect(await claimHandle.exited).toBe(0);
  expect(claimStderr).toBe("");
  expect(JSON.parse(claimStdout)).toMatchObject({
    id: "2026-03-20-fix-auth",
    status: "in_progress",
  });

  const closeHandle = Bun.spawn([process.execPath, cliPath, "close", "2026-03-20-fix-auth", "--json"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });

  const closeStdout = await new Response(closeHandle.stdout).text();
  const closeStderr = await new Response(closeHandle.stderr).text();
  const issueFile = await readFile(join(projectDir, "issues", "2026-03-20-fix-auth.md"), "utf8");

  expect(await closeHandle.exited).toBe(0);
  expect(closeStderr).toBe("");
  expect(JSON.parse(closeStdout)).toMatchObject({
    id: "2026-03-20-fix-auth",
    status: "closed",
  });
  expect(issueFile).toContain("status: closed");
});

test("the Bun entrypoint rejects invalid claim and close transitions", async () => {
  const projectDir = await makeTempProject("md-issue-cli-errors");
  tempProjects.push(projectDir);

  await writeIssueFile(
    projectDir,
    "issues/2026-03-20-blocked.md",
    `---
id: 2026-03-20-blocked
title: Blocked issue
status: open
priority: 2
deps:
  - dep-1
created_at: 2026-03-20
updated_at: 2026-03-20
---

Body.
`,
  );

  const cliPath = join(import.meta.dir, "..", "src", "cli.ts");
  const claimHandle = Bun.spawn([process.execPath, cliPath, "claim-next", "--id", "2026-03-20-blocked"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });
  const closeHandle = Bun.spawn([process.execPath, cliPath, "close", "2026-03-20-blocked"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });
  const noWorkHandle = Bun.spawn([process.execPath, cliPath, "claim-next"], {
    cwd: projectDir,
    stdout: "pipe",
    stderr: "pipe",
  });

  const claimStderr = await new Response(claimHandle.stderr).text();
  const closeStderr = await new Response(closeHandle.stderr).text();
  const noWorkStderr = await new Response(noWorkHandle.stderr).text();

  expect(await claimHandle.exited).toBe(1);
  expect(await closeHandle.exited).toBe(1);
  expect(await noWorkHandle.exited).toBe(1);
  expect(claimStderr).toContain("Issue is not ready to claim: 2026-03-20-blocked");
  expect(closeStderr).toContain("Issue must be in_progress to close: 2026-03-20-blocked");
  expect(noWorkStderr).toContain("No ready issue to claim");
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
  expect(stdout).toContain("claim-next");
  expect(stdout).toContain("close");
});
