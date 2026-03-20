import { afterEach, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { createIssue } from "../src/commands/create.ts";
import { formatLocalDate } from "../src/date.ts";
import { makeTempProject, removeTempProject } from "./test-helpers.ts";

const tempProjects: string[] = [];

afterEach(async () => {
  await Promise.all(tempProjects.splice(0).map((path) => removeTempProject(path)));
});

test("createIssue creates issues and appends numeric suffixes on collisions", async () => {
  const projectDir = await makeTempProject("md-issue-create");
  tempProjects.push(projectDir);

  const first = await createIssue({ cwd: projectDir, title: "Fix auth redirect bug" });
  const second = await createIssue({ cwd: projectDir, title: "Fix auth redirect bug" });

  const today = formatLocalDate();
  expect(first.id).toBe(`${today}-fix-auth-redirect-bug`);
  expect(second.id).toBe(`${today}-fix-auth-redirect-bug-2`);

  const firstFile = await readFile(join(projectDir, first.path), "utf8");
  expect(firstFile).toContain(`id: ${first.id}`);
  expect(firstFile).toContain('title: "Fix auth redirect bug"');
  expect(firstFile).toContain("Describe the issue here.");
});
