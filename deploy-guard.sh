#!/bin/sh
# deploy-guard.sh: refuse to ship anything that is not exactly what the shared main branch holds.
#
# Why it exists: a deploy command that uploads the working folder will happily ship a stale or half-edited
# copy. That has cost real commits in production before. Run this as the first step of the deploy command so
# the mistake cannot reach a server.
#
# It refuses unless: this is a git checkout, the remote branch can be fetched, tracked files have no
# uncommitted changes, and HEAD is exactly the remote branch tip. Untracked files are not checked.
# Every refusal says what is wrong and what to do. Override for an emergency with ALLOW_UNPUSHED_DEPLOY=1.
#
# Settings: DEPLOY_REMOTE (default origin), DEPLOY_BRANCH (default main).
set -eu
remote=${DEPLOY_REMOTE:-origin}
branch=${DEPLOY_BRANCH:-main}

if [ "${ALLOW_UNPUSHED_DEPLOY:-}" = "1" ]; then
  echo "deploy-guard: ALLOW_UNPUSHED_DEPLOY=1, deploying the working tree as it is." >&2
  exit 0
fi

refuse() { echo "deploy-guard: $1 Refusing to deploy (ALLOW_UNPUSHED_DEPLOY=1 overrides)." >&2; exit 1; }

git rev-parse --git-dir >/dev/null 2>&1 || refuse "Not a git checkout. Deploy from a clean checkout of $remote/$branch."
git fetch -q "$remote" "+refs/heads/$branch:refs/remotes/$remote/$branch" || refuse "Cannot fetch $remote/$branch to compare."
changes=$(git status --porcelain --untracked-files=no) || refuse "Cannot read git status."
[ -z "$changes" ] || refuse "Uncommitted changes to tracked files. Commit and push first."
head=$(git rev-parse HEAD) || refuse "No commit checked out."
tip=$(git rev-parse "refs/remotes/$remote/$branch") || refuse "No $remote/$branch after the fetch."
[ "$head" = "$tip" ] || refuse "HEAD ($(git rev-parse --short HEAD)) is not $remote/$branch ($(git rev-parse --short "$tip")). Push or pull first."
echo "deploy-guard: HEAD is $remote/$branch ($(git rev-parse --short HEAD)) and the tree is clean." >&2
