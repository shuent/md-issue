import { afterEach, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { claimNextIssue } from "../src/commands/claim-next.ts";
import { closeIssue } from "../src/commands/close.ts";
import { listIssues } from "../src/commands/list.ts";
import { loadIssues } from "../src/loadIssues.ts";
import { makeTempProject, removeTempProject, writeIssueFile } from "./test-helpers.ts";

const tempProjects: string[] = [];

afterEach(async () => {
  await Promise.all(tempProjects.splice(0).map((path) => removeTempProject(path)));
});

test("listIssues orders open, in_progress, then closed", () => {
  const issues = listIssues([
    {
      id: "closed-issue",
      title: "Closed",
      status: "closed",
      priority: 1,
      deps: [],
      created_at: "2026-03-20",
      updated_at: "2026-03-20",
      path: "issues/closed.md",
      body: "Closed",
    },
    {
      id: "active-issue",
      title: "Active",
      status: "in_progress",
      priority: 1,
      deps: [],
      created_at: "2026-03-20",
      updated_at: "2026-03-20",
      path: "issues/active.md",
      body: "Active",
    },
    {
      id: "open-issue",
      title: "Open",
      status: "open",
      priority: 1,
      deps: [],
      created_at: "2026-03-20",
      updated_at: "2026-03-20",
      path: "issues/open.md",
      body: "Open",
    },
  ]);

  expect(issues.map((issue) => issue.id)).toEqual(["open-issue", "active-issue", "closed-issue"]);
});

test("claimNextIssue updates the file and keeps it loadable", async () => {
  const projectDir = await makeTempProject("md-issue-claim");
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
labels:
  - auth
  - bug
---

Fix the auth flow.
`,
  );

  const claimed = await claimNextIssue({ cwd: projectDir });
  const fileContent = await readFile(join(projectDir, "issues", "2026-03-20-fix-auth.md"), "utf8");
  const reloaded = await loadIssues(projectDir);

  expect(claimed.status).toBe("in_progress");
  expect(fileContent).toContain("status: in_progress");
  expect(reloaded).toMatchObject([
    {
      id: "2026-03-20-fix-auth",
      status: "in_progress",
      labels: ["auth", "bug"],
    },
  ]);
});

test("claimNextIssue can claim a specific ready issue id", async () => {
  const projectDir = await makeTempProject("md-issue-claim-id");
  tempProjects.push(projectDir);

  await writeIssueFile(
    projectDir,
    "issues/one.md",
    `---
id: one
title: One
status: open
priority: 2
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Body.
`,
  );
  await writeIssueFile(
    projectDir,
    "issues/two.md",
    `---
id: two
title: Two
status: open
priority: 1
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Body.
`,
  );

  const claimed = await claimNextIssue({ cwd: projectDir, id: "one" });

  expect(claimed.id).toBe("one");
  expect(claimed.status).toBe("in_progress");
});

test("closeIssue closes an in-progress issue and preserves the body", async () => {
  const projectDir = await makeTempProject("md-issue-close");
  tempProjects.push(projectDir);

  await writeIssueFile(
    projectDir,
    "issues/2026-03-20-fix-auth.md",
    `---
id: 2026-03-20-fix-auth
title: Fix auth redirect bug
status: in_progress
priority: 1
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Repro:
- login after session timeout
`,
  );

  const closed = await closeIssue({ cwd: projectDir, id: "2026-03-20-fix-auth" });
  const fileContent = await readFile(join(projectDir, "issues", "2026-03-20-fix-auth.md"), "utf8");

  expect(closed.status).toBe("closed");
  expect(fileContent).toContain("status: closed");
  expect(fileContent).toContain("Repro:");
});
