#!/bin/bash
# git-peer-sync.sh: keep one hub of bare repositories in step with several peers, safely.
#
# What it does: for every repository in the hub and every peer listed in the peers file, it fetches the
# peer's branches, fast-forwards the hub where the peer is ahead, and pushes where the hub is ahead.
#
# Why it is built this way:
#   - Fast-forward only. Nothing is ever forced or rewritten, so a sync can never destroy history.
#   - Branches that diverged are left alone and reported, because only a person can decide who is right.
#   - A branch deleted in the hub is deleted on a peer only if the peer still holds exactly what was last
#     synced. Anything newer on the peer is kept, so a delete cannot erase someone else's work.
#   - The last-synced tip of each branch per peer is stored under refs/sync-state/, which is what makes
#     the delete rule and the "nothing changed, skip the network call" shortcut possible.
#   - A lock file stops two runs from overlapping.
#
# Peers file, one per line:  name  url  mode      (mode is two-way, push or pull-only; # starts a comment)
# Usage: git-peer-sync.sh [-n] HUB_DIR PEERS_FILE [repo...]
#   -n  dry run for the push step: report what would be pushed, change nothing remote.
set -u
dry=0; [ "${1:-}" = "-n" ] && { dry=1; shift; }
HUB=${1:?hub directory of bare repositories}; PEERS=${2:?peers file}; shift 2
STATE="$HUB/.sync"; mkdir -p "$STATE"
LOG="$STATE/sync.log"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG"; }
alert() { log "ALERT $*"; echo "ALERT $*" >&2; }

if [ -e "$STATE/lock" ] && kill -0 "$(cat "$STATE/lock")" 2>/dev/null; then echo "sync already running"; exit 0; fi
echo $$ > "$STATE/lock"; trap 'rm -f "$STATE/lock"' EXIT
export GIT_TERMINAL_PROMPT=0
export GIT_SSH_COMMAND="ssh -o BatchMode=yes -o ConnectTimeout=15"

repos=("$@")
if [ ${#repos[@]} -eq 0 ]; then for g in "$HUB"/*.git; do [ -d "$g" ] && repos+=("$(basename "$g" .git)"); done; fi

# reconcile <repo> <peer> <url> <mode>
reconcile() {
  local r=$1 peer=$2 url=$3 mode=$4 G="git --git-dir=$HUB/$1.git"
  if ! $G fetch -q --prune --no-tags "$url" "+refs/heads/*:refs/peers/$peer/heads/*" 2>>"$LOG"; then
    log "$r $peer fetch failed"; return 1
  fi
  local pushes=() b h p s
  while read -r b; do
    [ -z "$b" ] && continue
    h=$($G rev-parse -q --verify "refs/heads/$b^{commit}" 2>/dev/null)          # hub tip
    p=$($G rev-parse -q --verify "refs/peers/$peer/heads/$b^{commit}" 2>/dev/null) # peer tip
    s=$($G rev-parse -q --verify "refs/sync-state/$peer/heads/$b" 2>/dev/null)     # last synced tip
    if [ "$h" = "$p" ]; then
      [ -n "$h" ] && [ "$s" != "$h" ] && $G update-ref "refs/sync-state/$peer/heads/$b" "$h"
    elif [ -z "$h" ]; then
      if [ -n "$s" ] && [ "$p" = "$s" ] && [ "$mode" != pull-only ]; then
        pushes+=(":refs/heads/$b")                       # deleted in the hub, peer unchanged since
      else
        $G update-ref "refs/heads/$b" "$p" "" && log "$r $peer new branch $b from peer"
      fi
    elif [ -z "$p" ]; then
      [ "$mode" != pull-only ] && pushes+=("refs/heads/$b:refs/heads/$b")
    elif $G merge-base --is-ancestor "$p" "$h"; then
      [ "$mode" != pull-only ] && pushes+=("refs/heads/$b:refs/heads/$b")
    elif $G merge-base --is-ancestor "$h" "$p"; then
      $G update-ref "refs/heads/$b" "$p" "$h" && log "$r $peer fast-forwarded hub $b"
      $G update-ref "refs/sync-state/$peer/heads/$b" "$p"
    else
      alert "$r $peer branch $b diverged (hub ${h:0:9}, peer ${p:0:9}); left alone"
    fi
  done < <( { $G for-each-ref --format='%(refname:lstrip=2)' refs/heads
              $G for-each-ref --format='%(refname:lstrip=4)' "refs/peers/$peer/heads"
              $G for-each-ref --format='%(refname:lstrip=4)' "refs/sync-state/$peer/heads"; } | sort -u )

  [ ${#pushes[@]} -eq 0 ] && return 0
  if [ $dry = 1 ]; then printf '%s %s would push: %s\n' "$r" "$peer" "${pushes[*]}"; return 0; fi
  if $G push -q --no-verify --porcelain "$url" "${pushes[@]}" >>"$LOG" 2>&1; then
    log "$r $peer pushed ${#pushes[@]} ref(s)"
    local x; for x in "${pushes[@]}"; do
      case "$x" in
        :refs/heads/*) $G update-ref -d "refs/sync-state/$peer/heads/${x#:refs/heads/}" ;;
        refs/heads/*) b=${x%%:*}; b=${b#refs/heads/}; $G update-ref "refs/sync-state/$peer/heads/$b" "$($G rev-parse "refs/heads/$b")" ;;
      esac
    done
  else
    log "$r $peer push rejected or failed (will retry next run)"
  fi
}

# True when the hub's branches equal what was last synced to the peer, so no network call is needed.
unchanged_since_sync() {
  diff -q <(git --git-dir="$HUB/$1.git" for-each-ref --format='%(objectname) %(refname:lstrip=2)' refs/heads) \
          <(git --git-dir="$HUB/$1.git" for-each-ref --format='%(objectname) %(refname:lstrip=4)' "refs/sync-state/$2/heads") >/dev/null 2>&1
}

while read -r name url mode _; do
  case "$name" in ""|"#"*) continue ;; esac
  for r in "${repos[@]}"; do
    [ -d "$HUB/$r.git" ] || continue
    # A push-only peer cannot have changes we need, so skip it with no network call when nothing changed here.
    if [ "${mode:-two-way}" = push ] && unchanged_since_sync "$r" "$name"; then continue; fi
    reconcile "$r" "$name" "${url%/}/$r.git" "${mode:-two-way}"
  done
done < "$PEERS"
log "sync done"
