# md-issue Guide

`md-issue` is not a generic CLI product. It is an editable TypeScript reference implementation for teams or individuals who want to manage issues as Markdown files in their own repository.

If you want a fixed tool with a stable plugin/config surface, this repo is not trying to be that. The intended workflow is to clone it, read the code, and change it to match your own issue rules.

## Why This Exists

`md-issue` is built around a few explicit choices:

- The unit is an issue, not a task checklist format.
- The source of truth is Markdown files in your repo.
- Query targets are mainly YAML frontmatter fields.
- Extension points live in TypeScript code, not a DSL or config language.
- The minimum core commands are `list`, `create`, and `ready`.

This shape is useful when you want issue management that is:

- local-first
- easy to diff in Git
- readable by both humans and AI agents
- easy to customize by editing code directly

## Why Markdown And Frontmatter

One issue lives in one Markdown file. That keeps the storage model simple and reviewable.

Frontmatter carries structured fields such as `id`, `status`, `priority`, and `deps`. The Markdown body stays free-form for notes, context, repro steps, and working logs.

That split works well because:

- frontmatter is easy to parse and validate
- the body remains plain text
- both parts are natural to inspect in Git diffs

## Why TypeScript Instead Of A DSL

`md-issue` deliberately avoids adding a query language or configuration DSL.

Instead, the repo expects you to change TypeScript directly:

- edit [`src/schema.ts`](../src/schema.ts) to change issue fields
- edit [`src/commands/ready.ts`](../src/commands/ready.ts) to change ready logic
- edit [`src/commands/create.ts`](../src/commands/create.ts) to change defaults
- add new commands under [`src/commands`](../src/commands)

This keeps the extension surface small. It also makes AI-assisted customization easier because you can point an agent at actual code instead of inventing another language layer.

## How To Use It

There are two practical ways to use `md-issue`.

### 1. Use It As An Editable Local Package

Clone this repo once:

```bash
git clone <your-repo-url> ~/src/md-issue
cd ~/src/md-issue
bun install
```

Then attach it to another project as a local package:

```json
{
  "devDependencies": {
    "md-issue": "file:/absolute/path/to/md-issue"
  }
}
```

Install from the consumer project:

```bash
npm install
npx md-issue list
```

This is the main intended workflow. npm symlinks local `file:` dependencies, so edits you make in the cloned `md-issue` repo are picked up immediately.

### 2. Use It As A Shared Shell Command

If you want `md-issue` available from your shell without adding it to every project, create a wrapper script:

```bash
mkdir -p ~/bin
cat > ~/bin/md-issue <<'SH'
#!/usr/bin/env bash
bun ~/src/md-issue/src/cli.ts "$@"
SH
chmod +x ~/bin/md-issue
```

After adding `~/bin` to `PATH`, you can run:

```bash
md-issue list
md-issue create "Fix auth redirect bug"
md-issue ready
```

In both setups, `md-issue` reads and writes `./issues` in the current working directory. It does not store issues inside the cloned package repo unless you run the command there.

## Issue File Model

Each issue is one Markdown file under `issues/`.

Example:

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

Current built-in schema:

- `id: string`
- `title: string`
- `status: "open" | "in_progress" | "closed"`
- `priority: number`
- `deps: string[]`
- `created_at: YYYY-MM-DD`
- `updated_at: YYYY-MM-DD`
- optional `assignee: string`
- optional `labels: string[]`

## Core Commands

The original minimum command set is still the center of the workflow:

- `md-issue list`
- `md-issue create "Issue title"`
- `md-issue ready`

The current reference implementation also includes:

- `md-issue claim-next`
- `md-issue close <id>`

### `list`

Loads every issue from `issues/**/*.md`, validates frontmatter, and prints rows.

```bash
md-issue list
md-issue list --json
```

### `create`

Creates a new issue file with a date-prefixed slug id.

```bash
md-issue create "Add billing retry logic"
```

### `ready`

Returns issues that are ready to start under the current code definition:

- `status === "open"`
- `deps.length === 0`

Sorted by `priority`, then `created_at`, then `id`.

```bash
md-issue ready
md-issue ready --json
```

### `claim-next`

Moves a ready issue from `open` to `in_progress`.

```bash
md-issue claim-next
md-issue claim-next --id 2026-03-20-fix-auth-redirect-bug
```

### `close`

Moves an `in_progress` issue to `closed`.

```bash
md-issue close 2026-03-20-fix-auth-redirect-bug
```

## How To Customize It

The expected customization path is code editing.

### Change The Schema

Edit [`src/schema.ts`](../src/schema.ts).

Example:

```ts
estimate: z.number().optional(),
area: z.enum(["frontend", "backend", "ops"]).optional(),
```

Because the schema is strict, unknown frontmatter keys fail validation until you add them.

### Change What "Ready" Means

Edit [`src/commands/ready.ts`](../src/commands/ready.ts).

Example:

```ts
.filter((issue) => issue.assignee === "me")
.filter((issue) => !(issue.labels ?? []).includes("blocked"))
```

### Change Creation Defaults

Edit [`src/commands/create.ts`](../src/commands/create.ts).

Example:

```ts
priority: 2,
assignee: process.env.USER,
labels: ["triage"],
```

### Add Commands

Add a new command under [`src/commands`](../src/commands) and wire it in [`src/cli.ts`](../src/cli.ts).

## Recommended Use Cases

`md-issue` fits best when:

- you want lightweight issue tracking in Git
- you want AI agents to read and modify issue state from plain text files
- your team has project-specific rules and wants to encode them in TypeScript
- GitHub Issues or a database-backed tool would be heavier than necessary

It fits less well when you need:

- a stable shared SaaS workflow
- complex multi-user synchronization
- permissions, notifications, or hosted dashboards
- a no-code extension model

## Summary

Use `md-issue` when you want a small, editable reference implementation for Markdown-backed issue management.

Use the built-in commands as the starting point, then adapt the schema and command logic in TypeScript so the repo matches your own workflow.
