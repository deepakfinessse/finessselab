# THE LAB

The project-management operating system for **Finessse Interactive** — built to the node-workflow
architecture in the agency's flowchart, extended with division ownership, Google Workspace
notifications, Google Ads reporting, and a performance layer for upper management.

Works as one app on desktop and phone. No native shell, no separate mobile build.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle in dist/
```

---

## Design

Matte, near-black, high contrast — the CRED register rather than the glassy dashboard one.

- **Surfaces.** Four of them: `card`, `card-2`, `inset`, `veil`. Everything in the app is one of
  the four, separated by hairlines rather than shadows, on large radii (16–28px).
- **Colour is functional only.** The palette is a powdered VIBGYOR — violet, indigo, blue, green,
  yellow, orange, red, each desaturated to roughly 30% — defined once in `TONE` in
  `src/lib/types.ts`. Nothing in the interface may introduce a colour outside it. Categories are
  carried by a 5px dot, not a coloured pill; avatars are greyscale on purpose, because ten tinted
  monograms would drown the four indicators that actually mean something.
- **Type.** Geist for the interface and Geist Mono for labels and figures. Two registers only: a
  tight display face for numbers and headlines, and small uppercase mono for labels. The gap
  between them is the hierarchy.
- **Motion.** Two spring curves and one easing curve. Shared-element transitions carry the nav
  pill, stage pills and segmented controls. Sheets drag and flick away like iOS sheets. The OS
  reduce-motion setting is honoured through `MotionConfig`.

---

## The flowchart, as a working state machine

| Flowchart section | Where it lives |
| --- | --- |
| **1. Roles & governance** | `src/lib/store.ts` → `can()` / `denyReason()`. Locked controls show a padlock and explain why on hover. |
| **2. Project & division setup** | **Projects** — onboarding routes a project into divisions; divisions gate who can be assigned. |
| **3. Task entity** | Task sheet — dates, description, priority, file upload *and* Google Doc link, assignee, collaborators. |
| **4. Task lifecycle** | **Board** — Open → Start → In Progress → In Review → Completed, plus the blocked state. |
| **5. Admin intelligence** | **Pulse**, **Timeline**, **Heatmap**, **Reports**, **People**, **Intelligence**. |

Three gates, enforced on drag *and* on click:

1. **Only an admin marks a task Completed**, and only out of In Review.
2. **An open blocker freezes forward motion** — internal or client-side, toggled per the flowchart.
3. **Dates, priority, deletion, approval and undo are admin-exclusive.**

Approving snapshots the due date into `slaDueAt`, so later date edits cannot rewrite whether
something was delivered on time.

### Roles

Five nodes. The **division lead** is the addition to the original chart.

| | Admin | Lead | Assignee | Collaborator | Exec |
| --- | :-: | :-: | :-: | :-: | :-: |
| Create task | ✓ | ✓ | ✓ | — | — |
| Move stage (to In Review) | ✓ | own division | own tasks | — | — |
| Mark Completed | ✓ | — | — | — | — |
| Edit dates / priority | ✓ | — | — | — | — |
| Reassign | ✓ | inside own division | — | — | — |
| Delete / undo / configure | ✓ | — | — | — | — |
| Blockers, comments, files | ✓ | ✓ | ✓ | ✓ | — |

A lead owns a centre of excellence: they can move work between people inside it and are copied on
every message it generates. Everything else stays with the admin — the lead node extends the
flowchart, it does not bypass it. Senior management (`exec`) is read-only, with a banner saying so.

Set leads in **Tools → Org & access**. Switch identity from the sidebar avatar to see access change.

### Undo

Every state change routes through one `commit()` that snapshots the affected tasks before and
after. Undo restores the snapshot rather than replaying an inverse operation — the only version
that stays correct once changes compose. Undoing is itself written to the task's audit trail.

`⌘Z` reverses the last change, every destructive toast carries an inline **Undo**, and
**Tools → History** lists the last 80 changes with per-entry undo. Admin only.

---

## Google Workspace notifications

`src/lib/notify.ts` watches the board and composes the messages that should go out. Recipients, CC
chain, subject and body are all derived from real task state, so what lands in an inbox is exactly
what the board says.

**Eleven rules**, grouped and individually switchable:

| Kind | Rules |
| --- | --- |
| Updates | task assigned · stage moved · task completed |
| Reminders | due in 3 days · due tomorrow |
| Follow-ups | awaiting approval 2+ days · revisions requested |
| Escalations | overdue (daily) · blocker raised · blocker open 2+ days |
| Digests | weekly per-person roll-up |

**The CC chain** is configured in **Tools → Notifications**:

- **Always CC** — copied on everything (defaults to the admin).
- **CC the division lead** — anything in a division copies its lead.
- **Escalation CC — senior management** — added *only* when something is overdue or has been blocked
  two days or more. Leadership stays out of routine traffic and in the loop when it matters.
- Collaborators are copied on their own tasks; nobody ever appears on both the To and CC line.

Quiet hours hold reminders until morning; escalations ignore them. **Hold everything for review**
(on by default) parks messages in the outbox. Rules fire once per task — the overdue escalation
re-arms every day the task stays late.

The **Outbox** shows every message in full, with Send, *Open in Gmail* (pre-filled compose), Copy,
and Discard. Each task's **Signals** tab previews exactly what it will trigger next and who it
reaches.

### Connecting it for real

**Tools → Connections** takes the URL of an Apps Script Web App deployed inside the agency's
Workspace, executing as the sender account. The reference implementation is in the panel, one click
to copy. Mail then goes out through Gmail with the CC chain intact.

There is deliberately nowhere to paste a Google credential: a refresh token in a browser tab is a
domain-wide key sitting in localStorage. Without a transport configured, the queue still fills and
every message can still be sent by hand — the workflow is testable before anyone wires up OAuth.

---

## Google Ads — the five-page report

**Campaigns** builds a full performance report per client for any window (7 / 14 / 30 / 60 / 90
days), paginated:

1. **Executive summary** — headline metrics against the previous equivalent period, then a
   **ten-chart deck** you page through with arrows, dots, swipe or ← →. Every chart carries its own
   stat header, a hover crosshair with exact daily figures, a toggleable legend, and a written read
   of what it says:

   | | Chart | What it adds |
   | --- | --- | --- |
   | 1 | Spend against return, daily | Both 7-day moving averages over the raw lines |
   | 2 | ROAS trend | Break-even and blended-target reference lines, daily spend as context bars |
   | 3 | CPA and CPC | Dual axis, because they sit an order of magnitude apart |
   | 4 | Volume | Impressions, clicks and conversions at three scales on two axes |
   | 5 | CTR and CVR | Both on one axis — the distance between them is the funnel |
   | 6 | Cumulative spend vs budget | Pacing line, and where return crossed spend |
   | 7 | Channel mix over time | Stacked daily spend that re-stacks as you toggle channels |
   | 8 | Day-of-week | Spend bars with the ROAS each day returned |
   | 9 | Funnel | Impression → click → conversion at true relative scale |
   | 10 | Spend vs ROAS scatter | Bubble size is conversions; quadrants split above/below target |
2. **Campaign performance** — the ledger with spend share, pacing, target attainment and a
   `Scale / Hold / Fix / Cut` verdict per campaign, each with the reason that produced it.
3. **Audience & creative** — its own three-chart deck (device, age, creative rotation) with the
   conversion-rate gap called out, plus the full asset table.
4. **Efficiency & waste** — cost-by-search-term chart colour-coded by verdict, findings against
   stated thresholds (no conversions above 1.5× target CPA, expensive above 2×, winners below 0.6×),
   recoverable spend, scale headroom, and a one-click copy of the negative list.
5. **Roadmap** — phased *This week / This month / This quarter*, ordered by return per hour. Each
   item carries why it was raised, the modelled impact, the effort, the owner and the metric it is
   measured on. Admins can turn any item into a task on the board.

Every recommendation is arithmetic over the daily metrics plus a stated threshold — no number
appears without the calculation that produced it. Export drops a plain-text version of the whole
report.

**Tools → Connections** takes an Ads proxy endpoint; the API needs a developer token and an OAuth
refresh token, which belong on a server. Point it at a proxy returning campaigns for a customer id
and every figure switches to live data. The analysis itself does not change.

---

## People — evaluation and live support

Two different questions, deliberately kept apart.

**Live snapshot** asks whether someone is in trouble *today*: load against capacity, overdue count,
predicted slips, client-side blockers, stale tasks and concurrent criticals produce a pressure score
and a level. Each card ends with *what would actually help* — escalate the client blocker, move one
task off their plate, re-baseline the dates, clear their review queue, or pair them for a day —
with the ones an admin can execute wired to a button.

**Evaluation** asks whether they delivered over six months, across six weighted facets:

| Facet | Weight | What it reads |
| --- | :-: | --- |
| Reliability | 30% | Completions landing on or before the due date at the moment of completion |
| First-pass quality | 20% | How often work survived review without being sent back |
| Throughput | 18% | Hours of work closed per week against capacity |
| Cycle discipline | 12% | How much of the planned window was actually used |
| Escalation hygiene | 10% | Blockers raised early rather than late — a virtue, not a failure |
| Board control | 10% | Whether today's board is under control |

Each evaluation produces a score, a band, a written narrative, what is working, what to raise, and a
copyable review. Fewer than four completions marks it **provisional** rather than pretending to a
verdict. A strong score and an urgent support signal can coexist — that is the point: strong people
get overloaded precisely because they are strong.

Both are exportable to CSV, and the top support signals surface on **Pulse** so upper management
sees them before anything else.

---

## Suggested work

**Tools → Suggested work** proposes tasks the admin can align to a person in one click. Every
suggestion comes from an observable condition on the board:

- a contracted division with nothing live on it
- a completed task with an obvious successor (audit → remediation, benchmark → close the gaps)
- a reporting cadence that has lapsed past its interval
- a target date inside 35 days with nothing scheduled to land in the run-up
- a division where more than 40% of completions have gone late

Each card shows the condition that raised it, a confidence, the routed person (least-loaded
executor covering that division, leads weighted down), and a one-click **Align to** that creates the
task and queues its assignment email.

---

## The rest of the intelligence layer

Everything in `src/lib/ai.ts` runs locally and deterministically — no key, no network, no latency —
and shows the reasoning behind every recommendation.

- **Slip prediction** — stage → work remaining in working days vs calendar runway, adjusted by
  blockers, staleness, priority weight and assignee load. Scored 0–100 on every card.
- **Natural-language intake** — `Design launch key visual system for Lumen in 5 days 14h @kabir`
  resolves to the right title, division, project, person, priority, due date and estimate, with
  every inference shown as an editable chip.
- **Risk radar** — ranks all live work by likelihood of slipping, the point being that nothing on
  the list is late yet.
- **Workload rebalancing**, **duplicate detection**, **division playbooks**, and generated
  **stand-ups**, **client updates** and **blocker escalations** composed from real state.

`src/lib/llm.ts` layers an optional hosted model over the prose surfaces via a proxy endpoint —
same reasoning as the other connectors, and the same fallback.

---

## Keyboard

| | |
| --- | --- |
| `⌘K` / `/` | Command palette — search, jump, run actions |
| `⌘Z` | Undo the last change (admin) |
| `N` or `C` | New task |
| `1`–`0` | Jump to a view |
| `⌘↵` | Post a comment |
| `Esc` | Close sheet, modal or palette |
| `Space` + arrows | Keyboard drag-and-drop on the board |
| `←` `→` | Page the chart deck when it is on screen |

---

## Data

State lives in `localStorage` under `thelab.workspace` — tasks, projects, campaigns, division leads,
notification settings, the outbox, the undo history and the full audit trail. The app boots with a
seeded agency dataset (4 clients, 13 people across 5 roles, ~65 tasks with six months of completion
history, 10 Google Ads campaigns with 120 days of daily metrics) generated from a fixed seed, so it
is identical on every cold start.

Seeded work starts marked as already announced, so the first notification sweep surfaces only what
is genuinely actionable today rather than re-introducing six months of history.

**Tools → Connections** resets or exports it. In development, `window.theLab` exposes the store.

---

## Layout

```
src/
  lib/
    types.ts      domain model + the entire colour palette
    store.ts      state, permissions, the state machine, undo
    ai.ts         slip prediction, NL intake, insights, SLA
    notify.ts     notification rules and message composition
    workspace.ts  Google Workspace delivery adapter
    ads.ts        Google Ads analysis, derived chart series, verdicts and roadmap
    evaluate.ts   performance evaluation + support signals
    suggest.ts    task suggestions
    llm.ts        optional hosted-model layer
    seed.ts       deterministic dataset
    date.ts       date helpers
  components/     ui primitives, chart kit + carousel, task card, task sheet, composer, palette
  views/          pulse · board · timeline · heatmap · people · campaigns
                  reports · projects · intelligence · tools
  App.tsx         shell — rail, top bar, filters, routing, toasts
```

Stack: React 18 · TypeScript · Vite · Tailwind · Framer Motion · dnd-kit · Zustand.
