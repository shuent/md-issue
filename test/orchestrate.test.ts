import { afterEach, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

test("orchestrate.sh uses the default launcher and jq-parsed issue id", async () => {
  const rootDir = await mkdtemp(join(tmpdir(), "md-issue-orchestrate-"));
  tempDirs.push(rootDir);

  const binDir = join(rootDir, "bin");
  await mkdir(binDir, { recursive: true });
  await writeExecutable(
    join(binDir, "md-issue"),
    `#!/usr/bin/env bash
if [[ "$1" == "claim-next" && "$2" == "--json" ]]; then
  printf '%s\\n' '{"id":"issue-123","title":"Fix auth","status":"in_progress","priority":1,"deps":[],"created_at":"2026-03-20","updated_at":"2026-03-21","path":"issues/issue-123.md","body":"Implement it."}'
  exit 0
fi
echo "unexpected md-issue args: $*" >&2
exit 1
`,
  );
  await writeExecutable(
    join(binDir, "jq"),
    `#!/usr/bin/env python3
import json, sys
data = json.load(sys.stdin)
if sys.argv[1] == "-r" and sys.argv[2] == ".id":
    print(data["id"])
elif sys.argv[1] == "-r" and sys.argv[2] == ".title":
    print(data["title"])
else:
    raise SystemExit("unsupported jq args")
`,
  );
  await writeExecutable(
    join(binDir, "codex"),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" > "$TEST_OUTPUT"
cat > "$TEST_PROMPT"
`,
  );

  const scriptPath = join(import.meta.dir, "..", "orchestration", "orchestrate.sh");
  const outputFile = join(rootDir, "launcher.txt");
  const promptFile = join(rootDir, "prompt.txt");
  const processHandle = Bun.spawn(["bash", scriptPath], {
    cwd: rootDir,
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH ?? ""}`,
      TEST_OUTPUT: outputFile,
      TEST_PROMPT: promptFile,
    },
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = await new Response(processHandle.stdout).text();
  const stderr = await new Response(processHandle.stderr).text();

  expect(await processHandle.exited).toBe(0);
  expect(stdout).toBe("");
  expect(stderr).toBe("");
  expect(await readFile(outputFile, "utf8")).toContain("exec");
  expect(await readFile(promptFile, "utf8")).toContain("issue-123");
  expect(await readFile(promptFile, "utf8")).toContain("md-issue close issue-123");
});

test("orchestrate.sh uses the fixed claude launcher when requested", async () => {
  const rootDir = await mkdtemp(join(tmpdir(), "md-issue-orchestrate-claude-"));
  tempDirs.push(rootDir);

  const binDir = join(rootDir, "bin");
  await mkdir(binDir, { recursive: true });
  await writeExecutable(
    join(binDir, "md-issue"),
    `#!/usr/bin/env bash
if [[ "$1" == "claim-next" && "$2" == "--json" ]]; then
  printf '%s\\n' '{"id":"issue-claude","title":"Fix auth","status":"in_progress","priority":1,"deps":[],"created_at":"2026-03-20","updated_at":"2026-03-21","path":"issues/issue-claude.md","body":"Implement it."}'
  exit 0
fi
echo "unexpected md-issue args: $*" >&2
exit 1
`,
  );
  await writeExecutable(
    join(binDir, "jq"),
    `#!/usr/bin/env python3
import json, sys
data = json.load(sys.stdin)
if sys.argv[1] == "-r" and sys.argv[2] == ".id":
    print(data["id"])
elif sys.argv[1] == "-r" and sys.argv[2] == ".title":
    print(data["title"])
else:
    raise SystemExit("unsupported jq args")
`,
  );
  await writeExecutable(
    join(binDir, "claude"),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" > "$TEST_OUTPUT"
cat > "$TEST_PROMPT"
`,
  );

  const scriptPath = join(import.meta.dir, "..", "orchestration", "orchestrate.sh");
  const outputFile = join(rootDir, "launcher.txt");
  const promptFile = join(rootDir, "prompt.txt");
  const processHandle = Bun.spawn(["bash", scriptPath, "claude"], {
    cwd: rootDir,
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH ?? ""}`,
      TEST_OUTPUT: outputFile,
      TEST_PROMPT: promptFile,
    },
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = await new Response(processHandle.stdout).text();
  const stderr = await new Response(processHandle.stderr).text();
  const launcherArgs = await readFile(outputFile, "utf8");

  expect(await processHandle.exited).toBe(0);
  expect(stdout).toBe("");
  expect(stderr).toBe("");
  expect(launcherArgs).toContain("-p");
  expect(launcherArgs).toContain("--permission-mode");
  expect(launcherArgs).toContain("bypassPermissions");
  expect(await readFile(promptFile, "utf8")).toContain("issue-claude");
});

test("orchestrate.sh treats no-work as success in claude mode", async () => {
  const rootDir = await mkdtemp(join(tmpdir(), "md-issue-orchestrate-nowork-"));
  tempDirs.push(rootDir);

  const binDir = join(rootDir, "bin");
  await mkdir(binDir, { recursive: true });
  await writeExecutable(
    join(binDir, "md-issue"),
    `#!/usr/bin/env bash
echo "Error: No ready issue to claim" >&2
exit 1
`,
  );
  await writeExecutable(
    join(binDir, "jq"),
    `#!/usr/bin/env bash
echo "jq should not run" >&2
exit 1
`,
  );
  await writeExecutable(
    join(binDir, "claude"),
    `#!/usr/bin/env bash
echo "claude should not run" >&2
exit 1
`,
  );

  const scriptPath = join(import.meta.dir, "..", "orchestration", "orchestrate.sh");
  const processHandle = Bun.spawn(["bash", scriptPath, "claude"], {
    cwd: rootDir,
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH ?? ""}`,
    },
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = await new Response(processHandle.stdout).text();
  const stderr = await new Response(processHandle.stderr).text();

  expect(await processHandle.exited).toBe(0);
  expect(stdout).toBe("");
  expect(stderr).toBe("Error: No ready issue to claim\n");
});

async function writeExecutable(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
  await chmod(path, 0o755);
}
