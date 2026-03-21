# `md-issue` を使ったオーケストレーション方法

## 目的

`md-issue` を人間向け CLI だけでなく、Codex や Claude Code が扱う file-backed queue として使います。

想定フローは次のとおりです。

1. Cron や手動実行で orchestrator を起動する
2. `md-issue claim-next --json` で ready な issue を 1 件 claim する
3. orchestrator が issue JSON を agent の prompt に埋め込む
4. agent が実装と検証を行う
5. 完了したときだけ agent が `md-issue close <id>` を実行する
6. 完了できなかった場合は close せず、`in_progress` のまま残す

この形なら、issue の正本は常に `md-issue` で、選択と状態遷移も CLI に寄せられます。

## 現在の実装で使える機能

この repo には orchestration に必要な最小機能がすでにあります。

- `list --json`
- `ready --json`
- `claim-next [--id <issue-id>] [--json]`
- `close <issue-id> [--json]`
- `status: open | in_progress | closed`
- schema: `assignee?: string`, `labels?: string[]`

自動化では次のルールで使います。

- 読み取りや claim 結果は `--json` を使う
- 状態変更は `md-issue` コマンド経由で行う
- `ready` を見てから別手段で lock しない
- agent には issue id だけでなく issue JSON 全体を渡す

重要なのは、`ready | head -n1` のような二段階処理ではなく、`claim-next --json` で対象確定と状態遷移を 1 回で済ませることです。

## コマンド仕様

### `--json`

読み取り系と orchestration 用コマンドは `--json` を受けます。

```bash
md-issue list --json
md-issue ready --json
md-issue claim-next --json
md-issue close 2026-03-20-fix-auth --json
```

返却例:

```json
[
  {
    "id": "2026-03-20-fix-auth",
    "title": "Fix auth redirect bug",
    "status": "open",
    "priority": 1,
    "deps": [],
    "created_at": "2026-03-20",
    "updated_at": "2026-03-20",
    "assignee": "me",
    "labels": ["auth", "bug"],
    "path": "issues/2026-03-20-fix-auth.md",
    "body": "Repro:\n- login after session timeout\n- redirected to an invalid callback URL\n"
  }
]
```

### `claim-next`

自動化では `ready` と別に状態更新しないで、`claim-next` を使います。

```bash
md-issue claim-next --json
md-issue claim-next --id 2026-03-20-fix-auth --json
```

動作:

- ready な issue を 1 件だけ選ぶ
- 選んだ issue を `in_progress` に更新する
- `updated_at` を更新する
- 成功時だけ issue JSON を返す
- 対象がなければ exit code `1` で `No ready issue to claim` を返す
- `--id` 付きで対象が存在しなければ `Issue not found: <id>` を返す
- `--id` 付きで存在はするが ready でなければ `Issue is not ready to claim: <id>` を返す

返却例:

```json
{
  "id": "2026-03-20-fix-auth",
  "title": "Fix auth redirect bug",
  "status": "in_progress",
  "priority": 1,
  "deps": [],
  "created_at": "2026-03-20",
  "updated_at": "2026-03-21",
  "assignee": "me",
  "labels": ["auth", "bug"],
  "path": "issues/2026-03-20-fix-auth.md",
  "body": "Repro:\n- login after session timeout\n- redirected to an invalid callback URL\n"
}
```

### `close`

完了時の状態更新は `close` を使います。

```bash
md-issue close 2026-03-20-fix-auth
md-issue close 2026-03-20-fix-auth --json
```

動作:

- 対象 issue を `closed` にする
- `updated_at` を更新する
- 対象が `in_progress` のときだけ成功する
- 対象が存在しなければ `Issue not found: <id>` を返す
- `in_progress` 以外なら `Issue must be in_progress to close: <id>` を返す

### ready 条件

現状の実装で ready とみなす条件は次です。

- `status === "open"`
- `deps.length === 0`

並び順は `priority`、次に `created_at`、次に `id` です。

## 状態遷移

最小の state machine はこれで十分です。

```text
open -> in_progress -> closed
```

やるべきでないこと:

- `open` のまま agent に投げる
- `ready` を見た後に外部で lock する
- agent に frontmatter を直接編集させる

状態変更は必ず `md-issue` コマンド経由に寄せた方が追跡しやすくなります。

## orchestrator の責務

orchestrator script は薄く保ちます。

責務は次だけで十分です。

1. `claim-next --json` を呼ぶ
2. 戻り値 JSON を prompt に埋め込む
3. Codex か Claude Code を起動する
4. 終了コードをそのまま返す

issue の選択や状態更新ロジックは `md-issue` 側に持たせます。

## 参照実装

この repo には [`orchestration/orchestrate.sh`](../orchestration/orchestrate.sh) を置いています。

現状の実装は次の挙動です。

- 引数なしなら `codex exec` を使う
- `claude` を渡したときだけ `claude -p --permission-mode bypassPermissions` を使う
- `md-issue` は `./node_modules/.bin/md-issue` → `md-issue` → `npx --no-install md-issue` の順で探す
- `jq -r '.id'` で claim JSON から issue id を取り出す
- `Error: No ready issue to claim` を検出したら exit `0` で終了する
- no-work 時はそのメッセージを stderr に出したまま終了する
- prompt には repo を先に読むこと、relevant verification を走らせること、frontmatter を直接編集しないことを明示する

```bash
#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="${PWD}"
LAUNCHER="${1:-}"

if [[ -z "$LAUNCHER" ]]; then
  LAUNCHER_ARGS=("codex" "exec")
elif [[ "$LAUNCHER" == "claude" ]]; then
  LAUNCHER_ARGS=(
    "claude"
    "-p"
    "--permission-mode"
    "bypassPermissions"
  )
else
  echo "Error: unsupported launcher '$LAUNCHER'. Use 'claude' or omit the argument." >&2
  exit 1
fi

TMP_DIR="${TMPDIR:-/tmp}/md-issue-orchestrator"
mkdir -p "$TMP_DIR"

RUN_STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
CLAIM_FILE="$TMP_DIR/claim-${RUN_STAMP}.json"
PROMPT_FILE="$TMP_DIR/prompt-${RUN_STAMP}.md"
CLAIM_ERROR_FILE="$TMP_DIR/claim-${RUN_STAMP}.stderr"

if [[ -x "./node_modules/.bin/md-issue" ]]; then
  MD_ISSUE_ARGS=("./node_modules/.bin/md-issue")
  MD_ISSUE_COMMAND_DISPLAY="./node_modules/.bin/md-issue"
elif command -v md-issue >/dev/null 2>&1; then
  MD_ISSUE_ARGS=("md-issue")
  MD_ISSUE_COMMAND_DISPLAY="md-issue"
elif command -v npx >/dev/null 2>&1; then
  MD_ISSUE_ARGS=("npx" "--no-install" "md-issue")
  MD_ISSUE_COMMAND_DISPLAY="npx md-issue"
else
  echo "Error: md-issue command not found" >&2
  exit 1
fi

cd "$ROOT_DIR"

if ! "${MD_ISSUE_ARGS[@]}" claim-next --json >"$CLAIM_FILE" 2>"$CLAIM_ERROR_FILE"; then
  if grep -Fqx "Error: No ready issue to claim" "$CLAIM_ERROR_FILE"; then
    cat "$CLAIM_ERROR_FILE" >&2
    rm -f "$CLAIM_FILE" "$PROMPT_FILE" "$CLAIM_ERROR_FILE"
    exit 0
  fi

  cat "$CLAIM_ERROR_FILE" >&2
  exit 1
fi

ISSUE_ID="$(jq -r '.id' < "$CLAIM_FILE")"

{
  printf '%s\n\n' '# Task'
  printf '%s\n\n' "You are working in: \`$ROOT_DIR\`"
  printf '%s\n\n' 'Implement the following issue.'
  printf '%s\n\n' '## Issue JSON'
  printf '%s\n' '```json'
  cat "$CLAIM_FILE"
  printf '\n%s\n\n' '```'
  printf '%s\n\n' '## Required workflow'
  printf '%s\n' '1. Read the repository before editing.'
  printf '%s\n' '2. Implement the issue.'
  printf '%s\n' '3. Run relevant verification.'
  printf '%s\n' "4. If and only if the work is complete, run: \`$MD_ISSUE_COMMAND_DISPLAY close $ISSUE_ID\`"
  printf '%s\n' "5. Do not edit issue frontmatter directly; use \`$MD_ISSUE_COMMAND_DISPLAY\` commands only."
} > "$PROMPT_FILE"

"${LAUNCHER_ARGS[@]}" < "$PROMPT_FILE"
```

ポイント:

- issue 選択は `claim-next` に一本化する
- prompt に issue JSON をそのまま埋め込む
- close は agent にやらせるが、frontmatter は直接触らせない
- `md-issue` の呼び出し方法は環境に応じて切り替える
- launcher は未指定の Codex と `claude` 指定時の Claude に絞る

## README に書く概要

README では詳細を書きすぎず、次の程度に留めるのが扱いやすいです。

- `md-issue` は Codex / Claude Code のオーケストレーションにも使える
- 基本フローは `claim-next --json` → agent 実行 → 完了時だけ `close`
- 詳細は日本語ガイドにリンクする

## Cron で回す例

```cron
*/10 * * * * cd /path/to/project && ./orchestration/orchestrate.sh >> /var/log/md-issue-codex.log 2>&1
*/10 * * * * cd /path/to/project && ./orchestration/orchestrate.sh claude >> /var/log/md-issue-claude.log 2>&1
```

script 自体の重複起動は別途防ぐ必要があります。実運用では次のどちらかを入れます。

- Cron を 1 系統にする
- `flock` で script を多重起動させない

例:

```bash
exec flock -n /tmp/md-issue-orchestrate.lock ./orchestration/orchestrate.sh
```

## 運用ルール

決定論を少しでも上げるには、次のルールが有効です。

- prompt をテンプレート化し、毎回変えるのは issue JSON だけにする
- issue 選択順を orchestrator 側で再実装しない
- close 条件を prompt で明示する
- 最低限の監査ログとして `issue_id`、使用 agent、開始時刻、終了コードを残す

ここでいう決定論は agent 自体を deterministic にする話ではなく、少なくとも次を CLI 側で固定するという意味です。

- どの issue を選ぶか
- いつ claim するか
- どの issue が close できる状態か
