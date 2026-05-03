# Architecture

This document is the entry point for understanding the Daily Habits codebase. Read it before any other document. Read it before the code.

> **Note to the developer:** sections marked `TODO` are where your voice matters more than a template. Fill them in with your own reasoning — auditors can smell generic or AI-generated explanations and it erodes trust.

---

## 1. What the app does

Daily Habits is a local-first Progressive Web App that helps a family — parents and children — track and build daily routines. A child opens it, sees their list of habits for the day, taps to check things off, and sees streaks and points accumulate. A parent gates a separate dashboard behind a PIN and can configure the family's habits, review history, and export data.

The app runs entirely in the browser. No backend, no accounts, no analytics, no network traffic after the initial page load.

---

## 2. Who uses it

- **Primary user: a child ages 6–18.** They open the app most mornings and evenings, tap habits off their list, and occasionally look at their streak or points.
- **Secondary user: a parent.** They set up the family once, occasionally adjust habits, and review progress in the dashboard.
- **Not a user: anyone outside the family.** There is no "share" feature, no cross-family visibility, no social layer.

The child is the primary user. Every design decision that trades off between "makes the kid's experience better" and "makes the parent's experience better" resolves toward the kid.

---

## 3. System diagram

See `diagrams/data-flow.svg` for a check-off path diagram and `diagrams/state-tree.svg` for a complete inventory of state.

At the highest level, there are **two deployment shapes** of the app:

**React artifact (single-device, localStorage):**
```
   ┌─────────────┐      ┌──────────────┐      ┌───────────────┐
   │ Browser UI  │ ───▶ │ DataProvider │ ───▶ │ localStorage  │
   │  (React)    │      │   context    │      │  (browser)    │
   └─────────────┘      └──────────────┘      └───────────────┘
          ▲                     │                     │
          └─────── re-render ◀──┘                     │
                         ▲                            │
                         └──── cross-tab storage ◀────┘
```

**HTML/Firebase deploy (multi-device, family-code-scoped):**
```
   ┌─────────────┐      ┌──────────────┐      ┌─────────────────┐
   │ Browser UI  │ ───▶ │ state obj +  │ ───▶ │ Firebase        │
   │  (vanilla)  │      │ connectTo-   │      │ families/CODE/  │
   └─────────────┘      │ Family()     │      └─────────────────┘
          ▲             └──────────────┘              │
          │                    ▲                      │
          │                    │                      ▼
          └────── render ──────┴──── .on('value') ────┘
                                    listener streams
```

The HTML variant uses a 6-character family code (stored in `localStorage.dh_family_code`) to scope Firebase reads and writes. See ADR-012 for reasoning.

Three layers in each case:
1. **UI layer** — React components (artifact) or vanilla DOM render functions (HTML)
2. **State layer** — DataProvider context (React) or `state` object + Firebase listeners (HTML)
3. **Storage layer** — localStorage (React) or Firebase Realtime Database scoped by family code (HTML)

There is no fourth layer. No custom server, no API, no WebSocket beyond what Firebase provides.

---

## 4. What's deliberately absent

Auditors often flag missing pieces as gaps. Some things are missing because we haven't built them yet. Others are missing *by design*. This section distinguishes the two.

**Not yet built (phase 2 work):**
- Firebase Auth for real identity-based access (currently the family code is the only gate — see ADR-012)
- Server-side push notifications
- Real analytics or telemetry
- Error reporting (Sentry / Crashlytics)
- Offline sync with write replay for the HTML variant (currently relies on Firebase's built-in offline cache, no explicit write queue)

**Absent by design (not roadmapped):**
- **Multi-family in one deployment.** Each family deploys their own instance.
- **Sibling comparison / leaderboards.** Deliberately excluded — see `CHILD-UX-PRINCIPLES.md` (TODO: write this — explain why comparative gamification between siblings is harmful for the ADHD audience specifically).
- **Chat / messaging.** Not a habits-app feature.
- **In-app currency / unlockable content.** Points are tracked but are not a tradable currency.
- **Parental-surveillance features.** We show a parent what the child has completed, not when or in what order. This is an executive-functioning aid, not a monitoring tool. Auditors from a parental-control background may want more granular reporting; the intentional absence of that is the design.

See `SECURITY-POSTURE.md` for the corresponding threat-model absences.

---

## 5. Component ownership

Components are grouped by audience — this determines who reads them, what they can do, and what the audit scrutiny should be.

### Child-facing (no privileged actions)
- **Picker** — family member selection screen
- **HabitList** — the primary daily surface
- **Avatar** — render helper

Child-facing components never call `setMembers`, never call `resetAll`, and never render anything from the parent habit list. They can read their own check state and toggle it.

### Parent-facing (PIN-gated, can modify)
- **Setup** — 4-step onboarding wizard (only shown once, pre-PIN)
- **Dashboard** — PIN-gated parent home
- **PinGate** — the authentication barrier itself
- **TodayTab, HistoryTab, PointsTab, EditTab** — dashboard subsurfaces

### Shared (used by both audiences)
- **ErrorBoundary** — class component, catches render errors
- **OfflineBanner** — top-of-screen indicator when `navigator.onLine === false`
- **InjectCSS** — one-time style injection

All components live in one JSX file currently (see §9).

---

## 6. Data flow

See `diagrams/data-flow.svg` for the full end-to-end diagram.

Summary of the three critical flows:

### First-time setup
Empty localStorage → app renders Setup component → user completes 4 steps (family, habits, rotation, PIN) → `finishSetup()` writes to storage → `setupDone = true` → Router renders Picker.

Setup state is draft-saved after every change (except PIN) so a closed browser doesn't lose progress — see ADR-010.

### Daily check-off
See the data-flow diagram. One tap produces:
1. Optimistic state update (immediate re-render)
2. localStorage write (synchronous, via useEffect)
3. Scheduled snapshot of today's habit count (150ms debounced — this is what anchors historic points math)

The snapshot step is subtle. It exists to prevent the retroactive-points-drift bug documented in ADR-007. Without it, adding a new habit today would silently re-score every past "100% day" as incomplete.

### PIN verification
See `diagrams/pin-verification-flow.svg`. Parent taps own name in Picker → Dashboard component renders with `unlocked=false` → PIN gate appears → user types 4 digits → `verifyPin()` hashes and compares → unlock or reject.

The PIN is intentionally a friction barrier, not a real authentication boundary. See ADR-004 and SECURITY-POSTURE.md §T-1 for the reasoning.

---

## 7. State model

See `diagrams/state-tree.svg` for the complete inventory.

Three categories of state:

**Provider-level state (DataProvider)** — `members`, `kidH`, `parentH`, `rot`, `checks`, `dayTotals`, `who`, `setupDone`, `pinHash`, `online`, `initialized`. Everything here is either persisted to localStorage (survives reload) or derived from something that is.

**Component-local state** — UI concerns that don't need to be shared (tab selection, PIN input while typing, setup draft fields). None of this is persisted except the setup draft.

**Refs (not state)** — debounce timers, unmount flags, first-run guards. Never cause re-renders.

The rule we apply: **if it needs to be shared across components, or if its lifetime exceeds the component's mount, it goes in the DataProvider.** Everything else is local.

---

## 8. Persistence model

### What lives where

| Data | Key | Persisted | Notes |
|---|---|---|---|
| Family members | `dh_members` | yes | array of `{id, name, role}` |
| Habits (kid/parent) | `dh_kidH`, `dh_parentH` | yes | grouped by category |
| Rotation chores | `dh_rot` | yes | |
| Daily check state | `dh_checks` | yes | keyed by member id (not name — see ADR-005 / v4 migration) |
| Per-day habit count snapshots | `dh_day_totals` | yes | |
| Current selection | `dh_who` | yes | a name string |
| Setup completed flag | `dh_setup` | yes | |
| PIN hash | `dh_pin` | yes | SHA-256 hex |
| Schema version | `dh_ver` | yes | currently 4 |
| Setup draft | `dh_setup_draft` | yes | everything except PIN |

### Schema versioning

Every boot, `runMigrations()` reads `dh_ver` and runs any pending migrations up to the current `VER` constant.

Version history:
- **v1**: flat useState-based state, name-keyed checks (pre-DataProvider)
- **v2**: DataProvider architecture
- **v3**: members get stable ids (for rotation — see ADR-005)
- **v4**: checks and dayTotals rekeyed from name → id (prevents rename orphaning history)

Orphaned data (from a member that no longer exists) is preserved under `__orphaned_*` keys rather than deleted, as a safety net. No UI surfaces this today — see L-013.

### Debouncing

See ADR-003. Two thresholds:
- **800ms for metadata writes** — batches typing bursts during setup/edit flows
- **150ms for toggle snapshot writes** — batches rapid check-off sequences

The toggle itself writes to `checks` immediately (for optimistic UI). Only the downstream `snapshotDayTotal` call is debounced.

---

## 9. Packaging

Currently: one `.jsx` file.

This is a deliberate constraint for the current deployment environment (Claude artifact). The file is internally structured with section markers (`// ─── SETUP WIZARD ───`) that map to the eventual folder layout documented in `AUDIT-SUBMISSION-FRAMEWORK.md` §2.

> **TODO (developer):** Add your own take on the single-file packaging here. The constraint-driven rationale is honest; the question is whether you'd have chosen this even without the artifact constraint. Auditors appreciate a direct answer.

When the app moves out of the artifact environment, the planned refactor is:
- `src/data/` — DataProvider, storage, migrations, defaults
- `src/logic/` — pure functions (streaks, points, rotation, dates, PIN)
- `src/components/{child,parent,shared}/` — grouped by audience
- `src/utils/` — id generation, sanitization

The current file's section markers match this layout one-to-one.

---

## 10. Dependencies

**Runtime:** React only. No third-party libraries.

**Build-time:** None currently (the artifact environment compiles in-place).

**Why this matters for the audit:** zero dependency graph means zero supply-chain surface. No `npm audit` output to scrutinize, no license compatibility to evaluate, no transitive dependencies that could introduce vulnerabilities. This simplifies the security posture substantially — see SECURITY-POSTURE.md.

The tradeoff: no third-party libraries means we've hand-rolled confetti, avatar generation, hashing, date math, and the CSS injection strategy. Each is simple enough that rolling our own is cheaper than the dependency hit. See each utility's inline comments for the reasoning.

---

## 11. Performance characteristics

### Read path
`getStreak`, `getPoints`, `getHistory`, `doneCount` — all `useCallback`-memoized. Recompute on any change to `checks`, `dayTotals`, `members`, `kidH`, `parentH`, or `rot`.

At current scale (4 members, ~15 habits each, ~90 days of history):
- Per-call cost: ~1–2ms on a 2019 MacBook, unmeasured on mobile
- Total calls per render of Picker: ~12 (3 functions × 4 members)
- Total time per render: ~12–24ms

> **TODO (developer):** Run the benchmark yourself on a real mid-range Android device and replace the unmeasured numbers above. Even rough numbers are dramatically better than none — see AUDIT-SUBMISSION-FRAMEWORK.md §5.

### Write path
Debounced. See §8.

### Memory
All state is JSON-serializable. Projected total per family at 1 year: ~150 KB. localStorage ceiling: 5 MB. Plenty of headroom.

---

## 12. Error handling and recovery

### Layers
1. **Storage functions** — `load`/`save`/`removeKey` wrap every localStorage call in try/catch. Failures are logged but don't crash.
2. **`runMigrations()`** — wrapped per-step; a failure in v3→v4 migration doesn't prevent v2→v3 from having succeeded.
3. **ErrorBoundary** — top-level class component that catches any render-time error and shows a recovery UI with "try again" and "reset all data and reload" buttons.
4. **Defensive guards** — every component that reads `who` checks for the member existing in the current members list; if not, it redirects to the Picker (see `HabitList` effect).

### What's not handled today
- No error telemetry (L-026) — errors are console-only
- No retry-with-backoff on storage failures (unnecessary for localStorage, will matter when we migrate to Firebase)
- No structured logging — `console.error` calls are ad-hoc

---

## 13. Accessibility

Current state: `aria-*` attributes present throughout (verifiable via grep), keyboard navigation supported (ESC closes PIN gate, tab order follows visual order), `prefers-reduced-motion` respected for confetti.

Not yet validated:
- Screen reader session (L-017) — highest-priority pre-beta item
- Color contrast measurement (L-018) — known to have some failing pairs
- Reading-level audit (L-019) — specific to the child audience

See `ACCESSIBILITY.md` (TODO: write this — inventory the aria attributes, contrast pairs, keyboard paths, and what screen readers should announce on each navigation).

---

## 14. Key behaviors and their rationale

Short reference table — for full reasoning, see `DECISIONS.md`.

| Behavior | Why | ADR |
|---|---|---|
| localStorage, not a backend | single-family, no network adversary | ADR-001 |
| Single JSX file | artifact environment constraint | ADR-002 |
| 800ms meta debounce, 150ms snapshot debounce | batch typing bursts, keep UI responsive | ADR-003 |
| SHA-256 with static salt, not bcrypt | PIN is friction, not a secret | ADR-004 |
| Rotation by `hashStr(member.id)` | survives reordering/renaming | ADR-005 |
| Streak excludes incomplete today | prevents morning-reset bug | ADR-006 |
| Day-total snapshots in storage | prevents retroactive bonus drift | ADR-007 |
| No auth in v1 | unnecessary for single-family use | ADR-008 |
| In-app nudge only (no push) | infrastructure cost too high for v1 | ADR-009 |
| Setup draft excludes PIN | never leak PIN through `localStorage.draft` | ADR-010 |
| Calendar + stats, parent-only back-fill | preserves streak meaning, enables parent makeups | ADR-011 |
| Family code for multi-device sync (HTML) | short-circuits need for real auth in v1 | ADR-012 |

---

## 15. What to read next

- **For code correctness:** `tests/logic.test.js` (32 tests, all passing — proves the streak/points/rotation fixes work)
- **For reasoning behind the choices:** `DECISIONS.md`
- **For known rough edges and why they're not fixed yet:** `KNOWN-LIMITATIONS.md`
- **For security model:** `SECURITY-POSTURE.md`
- **For what's tested and what isn't:** `TESTING.md`
- **For how this was prepared for audit:** `AUDIT-SUBMISSION-FRAMEWORK.md`

And eventually, `CHILD-UX-PRINCIPLES.md` and `ACCESSIBILITY.md` — both of which need your voice, not a template.
