# md-issue ガイド

`md-issue` は汎用 CLI ツールではありません。Markdown ファイルを issue として扱うための、編集前提の TypeScript 製 reference implementation です。

安定した plugin API や config DSL を持つ完成品を配ることが目的ではなく、このリポジトリを clone して、自分たちの運用に合わせてコードを直して使うことを前提にしています。

## これは何のためのものか

`md-issue` は次の前提で設計されています。

- 単位は task ではなく issue
- 正本はリポジトリ内の Markdown ファイル
- 主な検索対象は YAML frontmatter
- 拡張点は DSL や config ではなく TypeScript のコード
- 最低限の中心コマンドは `list` / `create` / `ready`

この形にすると、次のような運用に向きます。

- ローカルファーストで管理したい
- Git で差分レビューしたい
- 人間にも AI にも読みやすい形にしたい
- プロジェクト固有のルールをコードで持ちたい

## なぜ Markdown と frontmatter なのか

1 issue を 1 Markdown file で表現します。保存モデルが単純で、レビューしやすいからです。

構造化された属性は frontmatter に置き、本文はメモ、背景、再現手順、作業ログのような自由記述に使います。

この分け方には次の利点があります。

- frontmatter は parse と validation がしやすい
- 本文は plain text のまま扱える
- Git diff 上で構造と本文を自然に追える

## なぜ DSL ではなく TypeScript なのか

`md-issue` は query language や config language を作りません。

代わりに、必要な拡張は TypeScript を直接編集して行います。

- issue 属性を変えるなら [`src/schema.ts`](../src/schema.ts)
- ready 条件を変えるなら [`src/commands/ready.ts`](../src/commands/ready.ts)
- 作成時の初期値を変えるなら [`src/commands/create.ts`](../src/commands/create.ts)
- コマンドを増やすなら [`src/commands`](../src/commands)

こうしておくと拡張面が小さく保てます。AI に対しても「この関数を書き換えて」と直接依頼できるので、別の DSL を覚えさせる必要がありません。

## どう使うか

実用上は 2 パターンあります。

### 1. 編集可能なローカル package として使う

まずこの repo を clone します。

```bash
git clone <your-repo-url> ~/src/md-issue
cd ~/src/md-issue
bun install
```

次に、利用側の project からローカル package として参照します。

```json
{
  "devDependencies": {
    "md-issue": "file:/absolute/path/to/md-issue"
  }
}
```

利用側 project で install して使います。

```bash
npm install
npx md-issue list
```

これが主な想定フローです。npm の `file:` dependency は symlink されるため、clone した `md-issue` 側を編集すると、その変更が利用側 project ですぐ反映されます。

### 2. 共有の shell command として使う

各 project に dependency を追加せず、shell から直接 `md-issue` を呼びたい場合は wrapper script を置きます。

```bash
mkdir -p ~/bin
cat > ~/bin/md-issue <<'SH'
#!/usr/bin/env bash
bun ~/src/md-issue/src/cli.ts "$@"
SH
chmod +x ~/bin/md-issue
```

`~/bin` を `PATH` に通せば、次のように使えます。

```bash
md-issue list
md-issue create "Fix auth redirect bug"
md-issue ready
```

どちらの使い方でも、`md-issue` が読むのはコマンドを実行した現在ディレクトリの `./issues` です。clone した `md-issue` repo 自体を issue 保管場所にするわけではありません。

## issue ファイルの形

各 issue は `issues/` 配下の 1 Markdown file です。

例:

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

現状の built-in schema は次の通りです。

- `id: string`
- `title: string`
- `status: "open" | "in_progress" | "closed"`
- `priority: number`
- `deps: string[]`
- `created_at: YYYY-MM-DD`
- `updated_at: YYYY-MM-DD`
- 任意で `assignee: string`
- 任意で `labels: string[]`

## 中心コマンド

もともとの最小コマンドセットは次の 3 つです。

- `md-issue list`
- `md-issue create "Issue title"`
- `md-issue ready`

現在の reference implementation には追加で次も入っています。

- `md-issue claim-next`
- `md-issue close <id>`

### `list`

`issues/**/*.md` を全部読み、frontmatter を validate して一覧を表示します。

```bash
md-issue list
md-issue list --json
```

### `create`

日付プレフィックス付き slug id で新しい issue file を作ります。

```bash
md-issue create "Add billing retry logic"
```

### `ready`

現状のコードでは、次の条件を満たす issue を ready とみなします。

- `status === "open"`
- `deps.length === 0`

並び順は `priority`、次に `created_at`、次に `id` です。

```bash
md-issue ready
md-issue ready --json
```

### `claim-next`

ready な issue を `open` から `in_progress` に進めます。

```bash
md-issue claim-next
md-issue claim-next --id 2026-03-20-fix-auth-redirect-bug
```

### `close`

`in_progress` の issue を `closed` にします。

```bash
md-issue close 2026-03-20-fix-auth-redirect-bug
```

## どう拡張するか

想定している拡張方法はコード編集です。

### schema を変える

[`src/schema.ts`](../src/schema.ts) を編集します。

例:

```ts
estimate: z.number().optional(),
area: z.enum(["frontend", "backend", "ops"]).optional(),
```

schema は strict なので、未定義の frontmatter key は schema に追加するまで validation error になります。

### ready 条件を変える

[`src/commands/ready.ts`](../src/commands/ready.ts) を編集します。

例:

```ts
.filter((issue) => issue.assignee === "me")
.filter((issue) => !(issue.labels ?? []).includes("blocked"))
```

### create の初期値を変える

[`src/commands/create.ts`](../src/commands/create.ts) を編集します。

例:

```ts
priority: 2,
assignee: process.env.USER,
labels: ["triage"],
```

### コマンドを増やす

[`src/commands`](../src/commands) に追加し、[`src/cli.ts`](../src/cli.ts) につなぎます。

## どんな場面に向いているか

`md-issue` は次のような用途に向いています。

- Git 上で軽量に issue 管理したい
- AI agent に issue 状態を plain text で読ませたい
- project ごとのルールを TypeScript に埋め込みたい
- GitHub Issues や DB-backed な仕組みだと重い

逆に、次の要件が強いなら向きません。

- 共有 SaaS としての安定運用
- 複雑な multi-user 同期
- 権限管理、通知、hosted dashboard
- no-code の拡張モデル

## まとめ

`md-issue` は、Markdown ベースの issue 管理を始めるための小さな reference implementation です。

まずは built-in のコマンド群を使い、そのうえで schema や command logic を TypeScript で編集して、自分たちの運用に合わせていくのが基本的な使い方です。
