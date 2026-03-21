# `md-issue` を使った Codex / Claude Code オーケストレーション

## 目的

`md-issue` を人間向け CLI だけでなく、機械が扱える file-backed queue として使う。

想定フローは次のとおり。

1. Cron が一定間隔で起動する
2. `md-issue` から「今すぐ処理すべき issue」を機械可読形式で 1 件取得する
3. オーケストレータがその issue を `in_progress` に遷移させる
4. Codex または Claude Code に issue 内容を渡して実装させる
5. 成功時は agent 自身に `md-issue close <id>` を実行させる
6. 失敗時は `in_progress` のまま残すか、別コマンドで再オープンする

この形なら、`md-issue` が issue の唯一の真実源になり、Cron から自律実行しやすい。

## 実装済みの前提

この repo では、orchestration に必要な最小機能をすでに持っている。

- `list --json`
- `ready --json`
- `claim-next [--id <issue-id>] [--json]`
- `close <issue-id> [--json]`
- `status: open | in_progress | closed`

自動化では次のルールで使う。

- 読み取りや claim 結果は `--json` を使う
- state transition は `md-issue` コマンド経由で行う
- 「ready を見る」と「取る」を分けず、`claim-next` に寄せる
- agent には issue id だけでなく issue JSON 全体を渡す

一番重要なのは、`ready | head -n1` ではなく、`claim-next --json` のような 1 回の操作で対象を確定させること。

## コマンド仕様

### 1. `--json`

読み取り系と orchestration 用コマンドは `--json` を受ける。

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
    "path": "issues/2026-03-20-fix-auth.md",
    "body": "Repro:\n- login after session timeout\n- redirected to an invalid callback URL\n"
  }
]
```

### 2. `claim-next`

`ready` で見つけてから別コマンドで state を更新すると、並列実行時に競合する。

そのため、自動化は `claim-next` を使う。

```bash
md-issue claim-next --json
md-issue claim-next --id 2026-03-20-fix-auth --json
```

動作:

- ready 条件を満たす issue を 1 件だけ選ぶ
- 選んだ issue を `in_progress` に更新する
- `updated_at` を更新する
- claim 成功時だけ issue JSON を返す
- 対象がなければ exit code `1` で `No ready issue to claim` を返す
- `--id` 付きでは、その issue が ready のときだけ成功する

返却例:

```json
{
  "id": "2026-03-20-fix-auth",
  "title": "Fix auth redirect bug",
  "status": "in_progress",
  "priority": 1,
  "deps": [],
  "created_at": "2026-03-20",
  "updated_at": "2026-03-20",
  "path": "issues/2026-03-20-fix-auth.md",
  "body": "Repro:\n- login after session timeout\n- redirected to an invalid callback URL\n"
}
```

### 3. `close`

agent に最後に実行させるため、`close` は必須。

```bash
md-issue close 2026-03-20-fix-auth
md-issue close 2026-03-20-fix-auth --json
```

動作:

- 対象 issue を `closed` にする
- `updated_at` を更新する
- 対象が `in_progress` のときだけ成功する
- `open` や `closed` の issue は close できない

## 提案する state machine

最小の状態遷移はこれで十分。

```text
open -> in_progress -> closed
```

やるべきでないこと:

- `open` のまま agent に投げる
- `ready` を見た後に外部でロックする
- agent に frontmatter を直接編集させる

状態変更は必ず `md-issue` コマンド経由に寄せた方が監査しやすい。

## 推奨する orchestrator の責務

orchestrator script 自体は薄く保つ。

責務は次だけでよい。

1. `claim-next --json` を呼ぶ
2. 戻り値 JSON を prompt に埋め込む
3. Codex か Claude Code を起動する
4. 終了コードを記録する

issue の選択や状態更新ロジックは `md-issue` 側に持たせる。

## 推奨スクリプト構成

```text
orchestration/
  orchestrate.sh
```

## 参照実装

この repo では `./orchestration/orchestrate.sh` を参照実装として置く。

- デフォルト launcher は `codex exec`
- `./orchestration/orchestrate.sh claude` のときだけ Claude を使う
- Claude では固定で `claude -p --permission-mode bypassPermissions` を使う
- `jq` を使って claim JSON から `.id` を取り出す
- no-work は `claim-next` の安定したエラーメッセージ `No ready issue to claim` を見て exit `0` にする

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

cd "$ROOT_DIR"

TMP_DIR="${TMPDIR:-/tmp}/md-issue-orchestrator"
mkdir -p "$TMP_DIR"

RUN_STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
CLAIM_FILE="$TMP_DIR/claim-${RUN_STAMP}.json"
PROMPT_FILE="$TMP_DIR/prompt-${RUN_STAMP}.md"
CLAIM_ERROR_FILE="$TMP_DIR/claim-${RUN_STAMP}.stderr"

if ! md-issue claim-next --json >"$CLAIM_FILE" 2>"$CLAIM_ERROR_FILE"; then
  if grep -Fqx "Error: No ready issue to claim" "$CLAIM_ERROR_FILE"; then
    exit 0
  fi
  cat "$CLAIM_ERROR_FILE" >&2
  exit 1
fi

ISSUE_ID="$(jq -r '.id' "$CLAIM_FILE")"

cat > "$PROMPT_FILE" <<EOF
# Task

You are working in:

\`$ROOT_DIR\`

Implement the following issue.

## Issue JSON

\`\`\`json
$(cat "$CLAIM_FILE")
\`\`\`

## Required workflow

1. Read the repository and implement the issue.
2. Run the relevant tests.
3. If implementation is complete, run:
   \`md-issue close $ISSUE_ID\`
4. If you cannot complete the issue safely, do not close it.
5. Do not edit issue frontmatter directly. Use \`md-issue\` commands only.
EOF

"${LAUNCHER_ARGS[@]}" < "$PROMPT_FILE"
```

ポイント:

- issue 選択は `claim-next` に一本化する
- prompt に issue JSON をそのまま埋め込む
- close は agent にやらせるが、直接 YAML を触らせない
- launcher は「未指定なら Codex / `claude` なら Claude」の 2 パターンだけに絞る

## Cron で回す形

例:

```cron
*/10 * * * * cd /path/to/project && ./orchestration/orchestrate.sh >> /var/log/md-issue-codex.log 2>&1
*/10 * * * * cd /path/to/project && ./orchestration/orchestrate.sh claude >> /var/log/md-issue-claude.log 2>&1
```

ただし、このままだと同時に script 自体が重複起動する可能性はある。

そのため、実運用では次のどちらかを入れるべき。

- Cron を 1 系統にする
- スクリプト先頭に `flock` を入れる

例:

```bash
exec 9>/tmp/md-issue-orchestrator.lock
flock -n 9 || exit 0
```

## 決定論を高めるためのルール

### 1. prompt を固定化する

自由記述の prompt を毎回変えない。テンプレート化して、差分は issue JSON だけにする。

### 2. issue 選択ロジックを `md-issue` に閉じ込める

orchestrator 側で `jq`, `sort`, `head` を組み合わせて ready 順を再実装しない。

### 3. close 条件を明示する

agent prompt には必ず次を入れる。

```text
If and only if the implementation is complete and verified, run:
md-issue close <id>
Otherwise leave the issue open or in_progress.
```

### 4. 監査ログを残す

最低限、次は残す。

- `issue_id`
- 使用 agent
- 開始時刻
- 終了コード

## この案の良い点

- issue 管理と自動化の責務分離が明確
- 人間向け表示に依存しない
- Codex と Claude Code の両方に同じ枠組みを使える
- Cron で十分回せる

## この案の弱点

- `md-issue` 側に state transition コマンド追加が必要
- agent が `close` を忘れると `in_progress` が残る
- stale recovery は別途運用で考える必要がある
- 真の決定論は agent 自体の非決定性で崩れる

最後の点は避けられない。ここでいう「決定論」は、少なくとも次の部分を deterministic にするという意味になる。

- どの issue を選ぶか
- いつ claim するか
- どの issue が close できる状態か

## 最小実装順

実装順はこれがよい。

1. `status: in_progress` を schema に追加
2. `list` と `ready` に `--json` を追加
3. `md-issue close <id>` を追加
4. `md-issue claim-next [--id] --json` を追加
5. orchestrator script を追加
6. Cron に登録

## 結論

この用途では、`md-issue` を「Markdown viewer」ではなく「file-backed job queue」として扱うべき。

そのための最小変更は次の 3 つ。

- `--json`
- `claim-next`
- `close`

この 3 つがあれば、Cron から Codex / Claude Code を起動して、`ready` issue を 1 件ずつ安全に処理する自律システムを組める。
