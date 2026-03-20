前提。

* 配るものは汎用 CLI ツールではなく、**編集可能な TypeScript 製 reference implementation**。
* 単位は task ではなく **issue**。
* query DSL や config language は作らず、**拡張点は TypeScript のコード**に寄せる。
* クエリ対象は主に **Markdown の frontmatter**。
* 必須コマンドは **`list` / `create` / `ready`**。
* repo 名は **`md-issue`**。
* ユーザー環境では `md-issue` コマンドで起動できるようにする。

以下をそのまま spec として使えます。

---

# md-issue Specification

## 1. Overview

`md-issue` は、Markdown ファイルをデータソースとして issue を管理するための **TypeScript 製 reference implementation** である。

各 issue は 1 ファイルの Markdown として保存され、メタデータは frontmatter に記述する。
CLI はこれらのファイルを読み込み、frontmatter を型検証し、一覧取得や作成、着手可能 issue の抽出を行う。

`md-issue` の目的は、完成された汎用ツールを提供することではない。
目的は、以下のような運用モデルを小さく明快に示すことにある。

* issue をローカルファイルで管理する
* Git にそのまま載せられる
* AI と人間の両方が読みやすい
* 独自 DSL ではなく TypeScript で拡張できる

---

## 2. Why

### 2.1 なぜ Markdown か

* 人間がそのまま読める
* AI がそのまま読める
* Git で差分管理しやすい
* 専用 DB やサーバーが不要
* 1 issue = 1 file で扱いが明快

### 2.2 なぜ frontmatter か

* 属性と本文を自然に分離できる
* YAML として一般的で可読性が高い
* TypeScript 側で型検証しやすい

### 2.3 なぜ TS の reference implementation か

* query や拡張をそのまま TypeScript で書ける
* config DSL や plugin system を設計しなくてよい
* AI に「この関数を書き換えて」と依頼しやすい
* 人間もコードを追いやすい
* Zod で型定義と runtime validation を一体化できる

### 2.4 なぜ汎用ツール化しないか

汎用ツール化すると次の責務が増える。

* config schema の設計
* command 拡張 API
* query language
* compatibility 維持
* エラー体験の設計

これは reference implementation のスコープを超えやすい。
`md-issue` はそこを避け、**最小の実装パターンを示す**ことを優先する。

---

## 3. What

### 3.1 基本モデル

* 1 issue = 1 Markdown file
* ファイルは `issues/` 配下に保存する
* frontmatter に issue 属性を書く
* 本文は issue の詳細説明、メモ、作業ログなどに使う

### 3.2 主要責務

`md-issue` は以下を行う。

* `issues/**/*.md` を読み込む
* frontmatter を parse する
* schema で validate する
* `Issue` 配列に正規化する
* CLI コマンドで処理する

### 3.3 非目的

`md-issue` は以下を目的としない。

* SaaS 的な issue tracker の代替
* 複雑な workflow engine
* 任意 query DSL の提供
* DB バックエンドの抽象化
* 高度な multi-user 同期

---

## 4. Repository Name

**Repository name:** `md-issue`

---

## 5. Directory Structure

推奨構成は以下。

```text
md-issue/
  issues/
    2026-03-20-fix-auth.md
    2026-03-20-update-landing.md
  src/
    cli.ts
    schema.ts
    loadIssues.ts
    createIssue.ts
    commands/
      list.ts
      create.ts
      ready.ts
  package.json
  bunfig.toml
  README.md
```

---

## 6. Issue Model

## 6.1 Canonical Type

`md-issue` は内部で issue を次のような構造に正規化する。

```ts
export type Issue = {
  id: string
  title: string
  status: "open" | "closed"
  priority: number
  deps: string[]
  created_at: string
  updated_at: string

  path: string
  body: string

  assignee?: string
  labels?: string[]
}
```

## 6.2 Required Attributes

必須属性は以下。

* `id: string`
* `title: string`
* `status: "open" | "closed"`
* `priority: number`
* `deps: string[]`
* `created_at: string`
* `updated_at: string`

## 6.3 Optional Attributes

初期実装で想定する任意属性。

* `assignee?: string`
* `labels?: string[]`

ユーザーは schema を編集して自由に属性を追加できる。

---

## 7. Issue File Format

## 7.1 Example

```md
---
id: 2026-03-20-fix-auth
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
- redirected to invalid callback URL

Notes:
- likely around middleware
```

## 7.2 Conventions

* `priority` は **小さいほど高優先**
* `deps` は issue id の配列
* `status=open` の issue が未完了 issue
* 本文は自由記述
* `id` は repo 内で一意であること

---

## 8. Required Commands

必須の reference implementation として、以下を実装する。

## 8.1 `md-issue list`

すべての issue を一覧表示する。

### 目的

* issue 全体を見渡す
* status, priority, deps の状態を見る
* script や AI からも扱いやすい基礎コマンドにする

### 最低限の動作

* `issues/**/*.md` をロード
* frontmatter を parse/validate
* issue を一覧表示

### 出力例

```text
open   p1  2026-03-20-fix-auth       Fix auth redirect bug
open   p2  2026-03-20-update-landing Update landing copy
closed p3  2026-03-18-cleanup-css    Cleanup old CSS
```

---

## 8.2 `md-issue create`

新しい issue を作成する。

### 目的

* issue 追加を標準化する
* frontmatter の雛形を自動生成する
* schema に合う issue を確実に作る

### 最低限の動作

* title を引数から受け取る
* id を生成する
* Markdown file を `issues/` に作成する
* 初期 frontmatter を書き込む

### 例

```bash
md-issue create "Fix auth redirect bug"
```

### 生成例

```md
---
id: 2026-03-20-fix-auth
title: Fix auth redirect bug
status: open
priority: 3
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

Describe the issue here.
```

---

## 8.3 `md-issue ready`

今すぐ着手可能な issue を一覧または先頭候補として返す。

### 目的

* 「依存関係がなく、未完了で、優先度が高いもの」を取り出す
* 日常運用で最も重要な reference query とする

### 初期定義

ready な issue とは次を満たすもの。

* `status === "open"`
* `deps.length === 0`

将来的にはユーザーがこの定義を TS で書き換えてよい。

### 並び順

* `priority` 昇順
* 次に `created_at` 昇順

### 出力例

```text
p1  2026-03-20-fix-auth       Fix auth redirect bug
p2  2026-03-20-update-landing Update landing copy
```

---

## 9. CLI Behavior

## 9.1 Command Syntax

```bash
md-issue list
md-issue create "Issue title"
md-issue ready
```

## 9.2 Exit Code

* 正常終了: `0`
* バリデーションエラー: `1`
* 不明コマンド: `1`
* IO エラー: `1`

## 9.3 Error Policy

* 壊れた frontmatter は黙殺しない
* どのファイルで schema error が起きたか明示する
* エラー時は対象 file path と field 名を出す

---

## 10. Implementation Strategy

## 10.1 Stack

推奨技術要素。

* runtime: Bun
* language: TypeScript
* markdown frontmatter parse: `gray-matter`
* schema validation: `zod`
* file discovery: `fast-glob`

## 10.2 Core Flow

1. `issues/**/*.md` を列挙
2. 各 file を読む
3. `gray-matter` で frontmatter と body を分離
4. `zod` で frontmatter を validate
5. `Issue` に正規化
6. command ごとの TS 関数に渡す

---

## 11. User Guide

## 11.1 基本的な使い方

### issue を作る

```bash
md-issue create "Add billing retry logic"
```

### 一覧を見る

```bash
md-issue list
```

### 着手可能な issue を見る

```bash
md-issue ready
```

---

## 11.2 issue 属性を増やす方法

issue 属性を増やしたい場合、`src/schema.ts` を編集する。

### 例: `estimate` を追加

```ts
import { z } from "zod";

export const IssueSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(["open", "closed"]).default("open"),
  priority: z.number().int().default(3),
  deps: z.array(z.string()).default([]),
  created_at: z.string(),
  updated_at: z.string(),

  estimate: z.number().optional(),
});
```

Markdown 側では次のように書ける。

```md
---
id: 2026-03-20-add-billing-retry
title: Add billing retry logic
status: open
priority: 2
deps: []
created_at: 2026-03-20
updated_at: 2026-03-20
estimate: 5
---
```

### 例: enum 属性を追加

```ts
area: z.enum(["frontend", "backend", "ops"]).optional()
```

---

## 11.3 `ready` の定義を変える方法

`ready` は config ではなく **TypeScript のコード**として定義する。
`src/commands/ready.ts` を編集して、着手可能条件を変更する。

### 初期例

```ts
export function ready(issues: Issue[]): Issue[] {
  return issues
    .filter((issue) => issue.status === "open")
    .filter((issue) => issue.deps.length === 0)
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority
      return a.created_at.localeCompare(b.created_at)
    })
}
```

### 例: assignee が自分のものだけに絞る

```ts
export function ready(issues: Issue[]): Issue[] {
  return issues
    .filter((issue) => issue.status === "open")
    .filter((issue) => issue.deps.length === 0)
    .filter((issue) => issue.assignee === "me")
    .sort((a, b) => a.priority - b.priority)
}
```

### 例: labels に `blocked` があるものを除外する

```ts
.filter((issue) => !(issue.labels ?? []).includes("blocked"))
```

---

## 11.4 コマンドを増やす方法

新しいコマンドは `src/commands/` に TS 関数として追加し、`src/cli.ts` から呼ぶ。

### 例: `open` コマンドを追加

`src/commands/open.ts`

```ts
import type { Issue } from "../schema";

export function openIssues(issues: Issue[]): Issue[] {
  return issues.filter((issue) => issue.status === "open");
}
```

`src/cli.ts` に分岐を追加する。

```ts
case "open": {
  const result = openIssues(issues);
  printIssues(result);
  break;
}
```

### 追加指針

* コマンドは純粋関数に寄せる
* `Issue[] -> Issue[]` または `Issue[] -> Issue | undefined` の形を基本にする
* 出力整形は別関数に分離する

---

## 11.5 create の初期属性を変える方法

`src/createIssue.ts` の初期値を編集する。

### 例

```ts
const initialIssue = {
  id,
  title,
  status: "open",
  priority: 2,
  deps: [],
  created_at: today,
  updated_at: today,
  labels: ["inbox"],
};
```

これにより、新規作成 issue の初期 frontmatter を変更できる。

---

## 12. Example Use Cases

## 12.1 個人開発の issue 管理

* `issues/` を Git 管理
* `ready` で今やるべきものを見る
* issue ごとにメモを本文へ追記

## 12.2 AI と共同で整理

* AI に `issues/*.md` を読ませる
* `schema.ts` を基に属性理解させる
* `ready.ts` や `list.ts` のロジックを直接編集させる

## 12.3 小規模チームの軽量運用

* GitHub Issues を使うほどではない場面
* PR と一緒に issue markdown を更新
* review 可能なテキスト差分として扱う

## 12.4 プロジェクト別の独自ルール適用

* `area`, `component`, `estimate`, `sprint` を schema に追加
* `ready` をチームルールに合わせて変更
* 独自コマンドを増やして運用する

---

## 13. Design Principles

`md-issue` は以下の原則に従う。

### 13.1 Local-first

issue の正本はローカルの Markdown file。

### 13.2 Plain text

データは人間にも AI にも読める plain text。

### 13.3 Code over config

拡張は config language ではなく TypeScript で行う。

### 13.4 Small surface area

最小の API と最小のコマンドに留める。

### 13.5 Reference-first

配布物は完成品ではなく、編集前提の見本。

---

## 14. Setup

## 14.1 前提

* Bun がインストールされていること
* `md-issue` repository をローカルに clone していること

例:

```bash
git clone <your-repo-url> ~/src/md-issue
cd ~/src/md-issue
bun install
```

---

## 14.2 `md-issue` コマンドを使えるようにする方法

ユーザー環境で `md-issue` コマンドを使えるようにするには、**home directory に shell script を置き、それが Bun の entrypoint を呼ぶ**形にする。

### 例: `~/bin/md-issue` を作る

```bash
mkdir -p ~/bin
cat > ~/bin/md-issue <<'SH'
#!/usr/bin/env bash
bun ~/src/md-issue/src/cli.ts "$@"
SH
chmod +x ~/bin/md-issue
```

### `PATH` に `~/bin` を追加

shell の設定ファイルに追加する。

#### bash

```bash
export PATH="$HOME/bin:$PATH"
```

#### zsh

```bash
export PATH="$HOME/bin:$PATH"
```

設定反映後、次が使える。

```bash
md-issue list
md-issue create "Fix auth redirect bug"
md-issue ready
```

---

## 15. Recommended Initial Files

最低限、以下を用意する。

### `src/schema.ts`

* `IssueSchema`
* `Issue` type

### `src/loadIssues.ts`

* Markdown を読み込み `Issue[]` を返す

### `src/createIssue.ts`

* issue 作成処理

### `src/commands/list.ts`

* 全 issue を返す

### `src/commands/ready.ts`

* 着手可能 issue を返す

### `src/cli.ts`

* subcommand routing

---

## 16. Future Extensions

reference implementation の範囲外だが、将来の拡張余地としては以下がある。

* `close` コマンド
* `show <id>` コマンド
* `edit` コマンド
* dependency 解決補助
* JSON 出力
* TUI
* Git hooks 連携
* issue id 自動生成戦略の改善

ただし初期スコープでは入れない。
まずは `list / create / ready` を堅く実装する。

---

## 17. Summary

`md-issue` は、Markdown frontmatter を使って issue を管理するための **TypeScript 製 reference implementation** である。

特徴は次の通り。

* issue 単位は Markdown file
* frontmatter を Zod で型検証
* 必須コマンドは `list`, `create`, `ready`
* 拡張は config ではなく TypeScript で行う
* ユーザー環境では shell script 経由で `md-issue` コマンドを提供する

この設計により、ローカル・テキストベース・Git 管理可能・AI 可読な issue 管理の最小形を示す。

---

必要なら次に、これをそのまま `README.md` と `SPEC.md` に分けた版に整形する。

