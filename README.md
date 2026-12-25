# Engineering samples

**A few small, self-contained files that show how I write production code. Each one is complete, commented with the reason it exists, and free of anything specific to a product.**

Built and run by [Mark DeLeap King](https://markdeleapking.com) at [CloudVerg](https://cloudverg.com/). The products themselves are private, see the [case studies](https://github.com/markdeleapking) for what they do.

## What is here

| File | What it shows |
|---|---|
| [`git-peer-sync.sh`](git-peer-sync.sh) | Keeping one hub of git repositories in step with several peers, safely. Fast-forward only, never forced. Diverged branches are left alone and reported. A delete only reaches a peer that still holds exactly what was last synced. A lock file stops overlapping runs, and a push-only peer costs no network call when nothing changed. |
| [`deploy-guard.sh`](deploy-guard.sh) | A first step for any deploy command. It refuses to ship unless the tree has no uncommitted changes and HEAD is exactly the shared main branch. Every refusal says what is wrong and what to do, and there is one explicit emergency override. |
| [`password-policy.ts`](password-policy.ts) | One password rule for the browser and the server. The hint text, the HTML pattern attribute and the server check come from the same constants, so a form never accepts what the server then rejects. Applies to new passwords only, so older passwords keep working. |
| [`flyout-auto-close.tsx`](flyout-auto-close.tsx) | A React helper that closes click-opened menus when the mouse leaves. It only reacts to a real mouse, waits a grace period, never closes a menu while someone is typing in it, and keeps Escape and outside press working. Built on native `details` elements so keyboard and screen reader behavior stay native. |

## How to read them

Each file starts with a short comment that says what it does and why it is built that way. They are meant to be read, not installed.

---

<sub>© 2026 [CloudVerg](https://cloudverg.com/) LLC. All rights reserved. See [LICENSE](LICENSE).</sub>
