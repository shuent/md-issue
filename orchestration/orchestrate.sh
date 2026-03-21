#!/usr/bin/env bash
set -euo pipefail

# Run this script from the project you want the agent to work on.
# Default launcher:
#   ./orchestration/orchestrate.sh
# Claude launcher:
#   ./orchestration/orchestrate.sh claude
#
# macOS cron setup:
# 1. Run `crontab -e`
# 2. Add an entry like:
#    */10 * * * * cd /absolute/path/to/project && /absolute/path/to/project/orchestration/orchestrate.sh >> /absolute/path/to/project/log/orchestrate.log 2>&1
#    */10 * * * * cd /absolute/path/to/project && /absolute/path/to/project/orchestration/orchestrate.sh claude >> /absolute/path/to/project/log/orchestrate-claude.log 2>&1
# 3. Ensure `md-issue`, `jq`, and your agent CLI are on the cron PATH, or use absolute paths above.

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
