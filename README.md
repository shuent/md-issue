# md-issue

`md-issue` is a small Bun-first TypeScript reference implementation for managing issues as Markdown files with YAML frontmatter.

This repo is meant to be cloned and edited. The extension surface is TypeScript code, not a custom config language or plugin API.

## Requirements

- [Bun](https://bun.sh)
- npm or another package manager that can install a local path dependency

## What It Does

- Stores one issue per Markdown file
- Reads `issues/**/*.md` from the current working directory
- Validates frontmatter with Zod
- Ships five commands:
  - `md-issue list`
  - `md-issue create "Issue title"`
  - `md-issue ready`
  - `md-issue claim-next`
  - `md-issue close <id>`

## Issue Format

```md
---
id: 2026-03-20-fix-auth-redirect-bug
title: Fix auth redirect bug
status: open
priority: 1
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
assignee: me
labels:
  - auth
  - bug
---

Repro:
- login after session timeout
- redirected to an invalid callback URL
```

## Develop This Repo

Clone the repo and install its dependencies:

```bash
git clone <your-repo-url> ~/src/md-issue
cd ~/src/md-issue
bun install
```

Run the test and typecheck suite:

```bash
bun run check
```

## Use It As An Editable Local Package

The primary workflow is to clone this repo once and attach it to each project as a local package. npm currently symlinks local `file:` packages, so edits to the cloned `md-issue` repo are reflected immediately.

In a consumer project:

```json
{
  "devDependencies": {
    "md-issue": "file:/absolute/path/to/md-issue"
  }
}
```

Then install and run it from that consumer project:

```bash
npm install
npx md-issue list
npx md-issue create "Add billing retry logic"
npx md-issue ready
npx md-issue claim-next --json
npx md-issue close 2026-03-20-fix-auth-redirect-bug
```

The command always reads and writes `./issues` from the directory where you run it. It does not use the cloned package directory as its issue store.

## Use It As A Shared Local Command

If you want a shell-level command without adding a package dependency to each project, create a small wrapper that calls the Bun entrypoint from your cloned repo.

Example `~/bin/md-issue`:

```bash
#!/usr/bin/env bash
bun ~/src/md-issue/src/cli.ts "$@"
```

After making it executable and adding `~/bin` to `PATH`, you can run:

```bash
md-issue list
md-issue create "Fix auth redirect bug"
md-issue ready
```

The command still operates on the current working directory's `issues/` directory.

## Commands

### `md-issue list`

Loads every issue from `issues/**/*.md`, validates the frontmatter, and prints aligned rows:

```text
open   p1  2026-03-20-fix-auth-redirect-bug  Fix auth redirect bug
open   p2  2026-03-20-update-landing-copy    Update landing copy
closed p3  2026-03-18-cleanup-old-css        Cleanup old CSS
```

### `md-issue create "Issue title"`

Creates a new file in `./issues` with a date-prefixed slug id:

```md
---
id: 2026-03-20-add-billing-retry-logic
title: Add billing retry logic
status: open
priority: 3
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Describe the issue here.
```

If the generated id already exists, `md-issue` appends `-2`, `-3`, and so on.

### `md-issue ready`

Returns issues that are:

- `status === "open"`
- `deps.length === 0`

Sorted by `priority`, then by `created_at`.

```text
p1  2026-03-20-fix-auth-redirect-bug  Fix auth redirect bug
p2  2026-03-20-update-landing-copy    Update landing copy
```

Add `--json` to `list` and `ready` for machine-readable output.

### `md-issue claim-next [--id <issue-id>]`

Claims a ready issue by moving it from `open` to `in_progress`.

- Without `--id`, it claims the first issue from `md-issue ready`.
- With `--id`, it only succeeds if that issue is currently ready.
- Add `--json` to print the claimed issue object.

```bash
md-issue claim-next
md-issue claim-next --id 2026-03-20-fix-auth-redirect-bug --json
```

### `md-issue close <issue-id>`

Closes an issue that is already `in_progress`.

- Fails if the issue does not exist
- Fails if the issue is still `open` or already `closed`
- Add `--json` to print the closed issue object

```bash
md-issue close 2026-03-20-fix-auth-redirect-bug
md-issue close 2026-03-20-fix-auth-redirect-bug --json
```

### Reference Orchestrator

`[orchestration/orchestrate.sh](/Users/shuent/Develop/md-issue/orchestration/orchestrate.sh)` is a jq-based reference wrapper for Cron or launchd-style polling.

- Default launcher: `./orchestration/orchestrate.sh`
- Claude mode: `./orchestration/orchestrate.sh claude`
- Requires `jq` on `PATH`

The script claims one ready issue with `md-issue claim-next --json`, injects that JSON into the prompt, and expects the agent to finish by running `md-issue close <id>`. With no argument it runs `codex exec`; with `claude` it runs `claude -p --permission-mode bypassPermissions`.

## Customize The Schema

Edit [`src/schema.ts`](/Users/shuent/Develop/md-issue/src/schema.ts) to add or change issue attributes.

Example:

```ts
estimate: z.number().optional(),
area: z.enum(["frontend", "backend", "ops"]).optional(),
```

Because `IssueSchema` is strict, unknown frontmatter fields fail validation until you add them to the schema.

## Customize The Ready Logic

Edit [`src/commands/ready.ts`](/Users/shuent/Develop/md-issue/src/commands/ready.ts) if your team wants a different definition of "ready".

Example:

```ts
.filter((issue) => issue.assignee === "me")
.filter((issue) => !(issue.labels ?? []).includes("blocked"))
```

## Customize The Create Logic

Edit [`src/commands/create.ts`](/Users/shuent/Develop/md-issue/src/commands/create.ts) if your team wants a different default template, id strategy, or initial field values.

Example changes:

```ts
priority: 2,
assignee: process.env.USER,
labels: ["triage"],
```
