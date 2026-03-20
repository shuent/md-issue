# `md-issue` を使った決定論的な Codex / Claude Code オーケストレーション案

## 目的

`md-issue` を単なる人間向け CLI ではなく、機械が安全に扱えるジョブキューとして使う。

想定フローは次のとおり。

1. Cron が一定間隔で起動する
2. `md-issue` から「今すぐ処理すべき issue」を機械可読形式で 1 件取得する
3. オーケストレータがその issue を `in_progress` に遷移させる
4. Codex または Claude Code に issue 内容を渡して実装させる
5. 成功時は agent 自身に `md-issue close <id>` を実行させる
6. 失敗時は `in_progress` のまま残すか、別コマンドで再オープンする

この形なら、`md-issue` が issue の唯一の真実源になり、Cron から自律実行しやすい。

## 先に変えるべきこと

現状の `md-issue ready` は人間向けの整形テキストを返す。これは対人表示には十分だが、Cron や agent orchestration の入力としては弱い。

決定論を優先するなら、次の方針に変えるべき。

- すべての自動化は `--json` を使う
- state transition は専用コマンドで行う
- 「ready を見る」と「取りに行く」を分離しない
- claim は原子的に扱う
- agent に渡す情報は issue id ではなく issue 本文まで含めた JSON にする

一番重要なのは、`ready | head -n1` ではなく、`claim-next --json` のような 1 回の操作で対象を確定させること。

## 提案する `md-issue` 拡張

### 1. 機械可読な出力形式

すべての読み取り系コマンドに `--json` を追加する。

```bash
md-issue ready --json
md-issue show 2026-03-20-fix-auth --json
md-issue list --json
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

ただし、Cron 用には `ready --json` だけでは足りない。

### 2. `claim-next` を追加する

`ready` で見つけてから別コマンドで `start` すると、並列実行時に競合する。

そのため、次のようなコマンドを追加する。

```bash
md-issue claim-next --json --agent codex --run-id 20260320T010000Z
```

意味:

- ready 条件を満たす issue を 1 件だけ選ぶ
- 選んだ issue を `in_progress` に更新する
- `agent`, `run_id`, `started_at`, `updated_at` を書き込む
- claim 成功時だけ JSON を返す
- 対象がなければ exit code `10` などの専用コードで終了する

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
  "started_at": "2026-03-20T01:00:00Z",
  "agent": "codex",
  "run_id": "20260320T010000Z",
  "path": "issues/2026-03-20-fix-auth.md",
  "body": "Repro:\n- login after session timeout\n- redirected to an invalid callback URL\n"
}
```

### 3. `close` を追加する

agent に最後に実行させるため、`close` は必須。

```bash
md-issue close 2026-03-20-fix-auth --run-id 20260320T010000Z
```

動作:

- 対象 issue を `closed` にする
- `closed_at`, `updated_at` を更新する
- 必要なら `resolution` や `completed_by` を記録する
- `run_id` が一致しない場合は失敗させる

`run_id` を使う理由は、別の実行が claim した issue を誤って閉じるのを防ぐため。

### 4. `fail` または `reopen-stale` を追加する

agent が途中で落ちると `in_progress` が残る。これを放置すると queue が詰まる。

そのため、次のどちらかが必要。

- `md-issue fail <id> --run-id ...`
- `md-issue reopen-stale --before 3600`

最小構成なら `reopen-stale` の方が運用しやすい。

### 5. schema 追加

frontmatter に次を追加する。

```yaml
status: open | in_progress | closed
agent: codex | claude | null
run_id: string | null
started_at: YYYY-MM-DDTHH:mm:ssZ | null
closed_at: YYYY-MM-DDTHH:mm:ssZ | null
```

必要なら追加で:

```yaml
attempts: 0
last_error: null
```

## 提案する state machine

最小の状態遷移はこれで十分。

```text
open -> in_progress -> closed
```

補助的に次を許可してもよい。

```text
in_progress -> open
```

この遷移は stale recovery 専用にする。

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
5. 必要なら stale recovery に任せる

issue の選択や状態更新ロジックは `md-issue` 側に持たせる。

## 推奨スクリプト構成

```text
scripts/
  orchestrate-codex.sh
  orchestrate-claude.sh
prompts/
  codex-implement.md
  claude-implement.md
```

## Codex 向けオーケストレーション例

以下は提案スクリプト。`claim-next --json` と `close` が実装済みであることを前提にしている。

```bash
#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"
TMP_DIR="${TMPDIR:-/tmp}/md-issue-orchestrator"
mkdir -p "$TMP_DIR"

CLAIM_FILE="$TMP_DIR/claim-${RUN_ID}.json"
PROMPT_FILE="$TMP_DIR/prompt-${RUN_ID}.md"
LOG_FILE="$TMP_DIR/codex-${RUN_ID}.log"

if ! md-issue claim-next --json --agent codex --run-id "$RUN_ID" > "$CLAIM_FILE"; then
  exit 0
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
   \`md-issue close $ISSUE_ID --run-id $RUN_ID\`
4. If you cannot complete the issue safely, do not close it.
5. Do not edit issue frontmatter directly. Use \`md-issue\` commands only.
EOF

codex exec \
  --cwd "$ROOT_DIR" \
  --full-auto \
  --output-last-message "$LOG_FILE" \
  - < "$PROMPT_FILE"
```

ポイント:

- issue 選択は `claim-next` に一本化する
- prompt に issue JSON をそのまま埋め込む
- close は agent にやらせるが、直接 YAML を触らせない
- `run_id` を prompt に埋め込む

## Claude Code 向けオーケストレーション例

CLI オプションは実環境のバージョンに合わせて調整が必要だが、構造は同じでよい。

```bash
#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"
TMP_DIR="${TMPDIR:-/tmp}/md-issue-orchestrator"
mkdir -p "$TMP_DIR"

CLAIM_FILE="$TMP_DIR/claim-${RUN_ID}.json"
PROMPT_FILE="$TMP_DIR/prompt-${RUN_ID}.md"

if ! md-issue claim-next --json --agent claude --run-id "$RUN_ID" > "$CLAIM_FILE"; then
  exit 0
fi

ISSUE_ID="$(jq -r '.id' "$CLAIM_FILE")"

cat > "$PROMPT_FILE" <<EOF
# Task

Implement this issue in the current repository.

## Issue JSON

\`\`\`json
$(cat "$CLAIM_FILE")
\`\`\`

## Required workflow

1. Inspect the codebase before editing.
2. Implement the issue.
3. Run relevant verification.
4. If and only if the work is complete, run:
   \`md-issue close $ISSUE_ID --run-id $RUN_ID\`
5. Do not edit issue frontmatter directly.
EOF

claude-code run --cwd "$ROOT_DIR" < "$PROMPT_FILE"
```

## Cron で回す形

例:

```cron
*/10 * * * * cd /path/to/project && ./scripts/orchestrate-codex.sh >> /var/log/md-issue-codex.log 2>&1
*/10 * * * * cd /path/to/project && ./scripts/orchestrate-claude.sh >> /var/log/md-issue-claude.log 2>&1
```

ただし、このままだと同時に別 issue を取りに行く可能性がある。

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
md-issue close <id> --run-id <run_id>
Otherwise leave the issue open or in_progress.
```

### 4. stale recovery を用意する

Cron ベースでは agent 異常終了を前提にすべき。

例:

```bash
md-issue reopen-stale --before-seconds 3600
```

### 5. 監査ログを残す

最低限、次は残す。

- `run_id`
- `issue_id`
- 使用 agent
- 開始時刻
- 終了コード

## この案の良い点

- issue 管理と自動化の責務分離が明確
- 人間向け表示に依存しない
- claim と close に `run_id` を通せる
- Codex と Claude Code の両方に同じ枠組みを使える
- Cron で十分回せる

## この案の弱点

- `md-issue` 側に state transition コマンド追加が必要
- agent が `close` を忘れると `in_progress` が残る
- 真の決定論は agent 自体の非決定性で崩れる

最後の点は避けられない。ここでいう「決定論」は、少なくとも次の部分を deterministic にするという意味になる。

- どの issue を選ぶか
- いつ claim するか
- どの run が close できるか
- 失敗時にどう回復するか

## 最小実装順

実装順はこれがよい。

1. `status: in_progress` を schema に追加
2. `md-issue show --json` を追加
3. `md-issue close <id> --run-id` を追加
4. `md-issue claim-next --json --agent --run-id` を追加
5. `md-issue reopen-stale` を追加
6. orchestrator script を追加
7. Cron に登録

## 結論

この用途では、`md-issue` を「Markdown viewer」ではなく「file-backed job queue」として扱うべき。

そのための最小変更は次の 3 つ。

- `--json`
- `claim-next`
- `close`

この 3 つがあれば、Cron から Codex / Claude Code を起動して、`ready` issue を 1 件ずつ安全に処理する自律システムを組める。
