import { afterEach, expect, test } from "bun:test";

import { loadIssues } from "../src/loadIssues.ts";
import { listIssues } from "../src/commands/list.ts";
import { readyIssues } from "../src/commands/ready.ts";
import { formatListOutput, formatReadyOutput } from "../src/lib/format.ts";
import { makeTempProject, removeTempProject, writeIssueFile } from "./test-helpers.ts";

const tempProjects: string[] = [];

afterEach(async () => {
  await Promise.all(tempProjects.splice(0).map((path) => removeTempProject(path)));
});

test("loadIssues reads nested markdown files and powers list/ready output", async () => {
  const projectDir = await makeTempProject("md-issue-load");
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

Fix the auth flow.
`,
  );
  await writeIssueFile(
    projectDir,
    "issues/backlog/2026-03-21-update-copy.md",
    `---
id: 2026-03-21-update-copy
title: Update landing copy
status: open
priority: 2
deps:
  - 2026-03-20-fix-auth
created_at: 2026-03-21
updated_at: 2026-03-21
---

Refresh the homepage.
`,
  );
  await writeIssueFile(
    projectDir,
    "issues/2026-03-18-cleanup-css.md",
    `---
id: 2026-03-18-cleanup-css
title: Cleanup old CSS
status: closed
priority: 3
deps: []
created_at: 2026-03-18
updated_at: 2026-03-18
---

Remove legacy styles.
`,
  );

  const issues = await loadIssues(projectDir);

  expect(issues).toHaveLength(3);
  expect(issues[0]?.path.startsWith("issues/")).toBe(true);

  const listed = listIssues(issues);
  expect(listed.map((issue) => issue.id)).toEqual([
    "2026-03-20-fix-auth",
    "2026-03-21-update-copy",
    "2026-03-18-cleanup-css",
  ]);
  expect(formatListOutput(listed)).toBe(
    [
      "open    p1  2026-03-20-fix-auth     Fix auth redirect bug",
      "open    p2  2026-03-21-update-copy  Update landing copy",
      "closed  p3  2026-03-18-cleanup-css  Cleanup old CSS",
    ].join("\n"),
  );

  const ready = readyIssues(issues);
  expect(ready.map((issue) => issue.id)).toEqual(["2026-03-20-fix-auth"]);
  expect(formatReadyOutput(ready)).toBe("p1  2026-03-20-fix-auth  Fix auth redirect bug");
});

test("loadIssues reports file paths and fields for schema errors", async () => {
  const projectDir = await makeTempProject("md-issue-schema-error");
  tempProjects.push(projectDir);

  await writeIssueFile(
    projectDir,
    "issues/bad.md",
    `---
id: bad
title: Broken issue
status: open
priority: high
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Broken priority type.
`,
  );

  await expect(loadIssues(projectDir)).rejects.toThrow(
    "Invalid issue frontmatter: issues/bad.md\n- priority: Invalid input: expected number, received string",
  );
});

test("loadIssues rejects duplicate ids", async () => {
  const projectDir = await makeTempProject("md-issue-duplicates");
  tempProjects.push(projectDir);

  const content = `---
id: 2026-03-20-fix-auth
title: Fix auth redirect bug
status: open
priority: 1
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Body.
`;

  await writeIssueFile(projectDir, "issues/one.md", content);
  await writeIssueFile(projectDir, "issues/two.md", content);

  await expect(loadIssues(projectDir)).rejects.toThrow(
    'Duplicate issue id "2026-03-20-fix-auth": issues/two.md\n- Already used by issues/one.md',
  );
});
