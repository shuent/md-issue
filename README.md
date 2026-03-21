# md-issue

`md-issue` is a Beads-inspired local issue management tool for humans and AI, delivered as an editable Bun-first TypeScript reference implementation.

It keeps the core idea of AI-friendly, dependency-aware issue tracking, but uses Markdown files and TypeScript customization instead of Beads' own storage and workflow system.

It is not meant to be a generic issue-tracker product. The intended model is to clone it, use it, and change the TypeScript code to match your workflow.

More detail:

- [English guide](./docs/md-issue-guide.en.md)
- [日本語ガイド](./docs/md-issue-guide.ja.md)
- [Orchestration guide (ja)](./docs/orchestration.md)

## What

- One issue = one Markdown file
- Issue files live under `issues/`
- Structured fields live in frontmatter
- The Markdown body is for notes, context, and logs
- The extension surface is TypeScript code, not a DSL or config language

Current built-in commands:

- `md-issue list`
- `md-issue create "Issue title"`
- `md-issue ready`
- `md-issue claim-next`
- `md-issue close <id>`

## Orchestration

`md-issue` can also be used to orchestrate Codex or Claude Code with a Markdown-backed issue queue.

The rough flow is:

1. Run `md-issue claim-next --json`
2. Pass the claimed issue JSON to the agent
3. Let the agent implement and verify the change
4. Close the issue with `md-issue close <id>` only when the work is complete

Detailed guide here (ja):

- [`md-issue` を使ったオーケストレーション方法](./docs/orchestration.md)

## Basic Usage

Clone this repo and install dependencies:

```bash
git clone <repo-url>
cd md-issue
bun install
```

Use it from a project that has an `issues/` directory.

As a local package:

```json
{
  "devDependencies": {
    "md-issue": "file:/absolute/path/to/md-issue"
  }
}
```

```bash
npm install
npx md-issue list
npx md-issue create "Add billing retry logic"
npx md-issue ready
```

Or as a shell command:

```bash
#!/usr/bin/env bash
bun /absolute/path/to/md-issue/src/cli.ts "$@"
```

`md-issue` always reads and writes `./issues` in the current working directory.

Example issue file:

```md
---
id: 2026-03-20-fix-auth-redirect-bug
title: Fix auth redirect bug
status: open
priority: 1
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Repro:
- login after session timeout
- redirected to an invalid callback URL
```

## Customize

Edit the code directly:

- [`src/schema.ts`](./src/schema.ts): change issue fields
- [`src/commands/ready.ts`](./src/commands/ready.ts): change ready logic
- [`src/commands/create.ts`](./src/commands/create.ts): change creation defaults
- [`src/commands`](./src/commands): add commands
- [`src/cli.ts`](./src/cli.ts): wire new commands into the CLI
