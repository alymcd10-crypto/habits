# Known Limitations

Current as of daily-habits.jsx v4 schema. Maintained by the development team.

This document inventories what we already know is imperfect, suboptimal, or deliberately scoped-out. The purpose is twofold: (1) to direct audit attention to unknown issues rather than rehashing known ones, and (2) to make the development team's own understanding of the codebase visible to reviewers.

Severity reflects the team's honest assessment, not what a worst-case interpretation would say. Fix triggers are the events that would cause us to address each item.

---

## Architecture & storage

### L-001 · No multi-device sync
**Severity:** Medium
**Where:** Storage layer (`load`/`save` wrap `localStorage` only)
**Why not fixed:** Intentional. Current scope is single-household, single-browser. Multi-device sync requires authentication infrastructure (Firebase Auth or equivalent) plus conflict resolution, both of which belong in phase 2 of the roadmap.
**Fix trigger:** First external beta family. At that point, we ship Firebase Realtime Database + Firebase Auth as designed.
**Mitigation today:** Family uses the app on a single device (parent's phone or shared iPad).

### L-002 · Single-file React artifact, no build step
**Severity:** Low (for the current audience)
**Where:** Entire codebase
**Why not fixed:** The app is currently deployed as a Claude artifact. A proper Vite/CRA build with modules and tree-shaking is deferred until the app leaves the artifact environment.
**Fix trigger:** Migration to standalone deployment (Netlify/Vercel with a real build pipeline). The recommended folder structure is documented in AUDIT-SUBMISSION-FRAMEWORK.md §2.

### L-003 · No server-side anything
**Severity:** Low (scope-dependent)
**Where:** N/A
**Why not fixed:** Deliberate — current threat model does not include network-based adversaries. See SECURITY-POSTURE.md.
**Fix trigger:** Adding features that can't be client-only (push notifications, server-side streak protection, parental controls that survive device reset).

### L-004 · localStorage 5MB ceiling
**Severity:** Low
**Where:** All persistent state
**Why not fixed:** Current data size for a single family over one year is projected at ~150KB. Ceiling is ~30× projected usage.
**Fix trigger:** When average family data exceeds 2MB (highly unlikely before IndexedDB migration).

---

## Authentication & authorization

### L-005 · PIN stored in localStorage (not Secure Enclave)
**Severity:** Low (threat model appropriate)
**Where:** `KEYS.pin`, `hashPin`, `verifyPin`
**Why not fixed:** PIN is a friction barrier to protect the parent dashboard from casual child tampering, not a cryptographic secret. SHA-256 with static salt is sufficient for this threat model.
**Fix trigger:** If PIN ever gates access to something with real security implications (financial data, messaging, external API credentials). Would migrate to bcrypt/argon2 at that point.

### L-006 · No rate limiting on PIN attempts
**Severity:** Low (threat model appropriate)
**Where:** Dashboard PIN gate
**Why not fixed:** 10,000-space brute force is not meaningfully prevented by client-side rate limiting when an attacker has devtools access to localStorage. Rate limiting is theater in this architecture.
**Fix trigger:** Migration to server-side auth (Firebase Auth handles this natively).

### L-007 · Devtools bypass of PIN
**Severity:** Acknowledged
**Where:** Dashboard component's `unlocked` state
**Why not fixed:** Client-side state is inherently inspectable. Any user with technical capability to open devtools can set `unlocked = true` and skip the PIN gate.
**Fix trigger:** Not a fix target — this is a fundamental property of client-side apps. Documented to prevent auditor from flagging it as a discovery. Real auth barrier requires server-side enforcement.

### L-008 · crypto.subtle fallback is unmarked in UI
**Severity:** Low
**Where:** `hashPin` fallback branch
**Why not fixed:** In practice, `crypto.subtle` is available in every browser that would run this app (it requires HTTPS, but the app targets HTTPS deployment). Fallback exists for defensiveness, not expected use.
**Fix trigger:** If `console.warn` output appears in any real session telemetry after monitoring is added.

---

## Data correctness

### L-009 · Member editing limited to setup wizard
**Severity:** Medium (UX)
**Where:** No dashboard UI for add/remove/rename member
**Why not fixed:** Haven't designed the rename-handles-history UX yet. With the v4 id-keyed schema, renaming is now data-safe (history follows the id), but the interaction flow for a parent to rename a child isn't built.
**Fix trigger:** First user feedback request to rename a member, or v1 public release (whichever first).

### L-010 · Historical data capped at 90 days for history display
**Severity:** Low
**Where:** `getHistory` uses `MAX_HISTORY_DAYS`
**Why not fixed:** 90 days is enough for most motivational use cases and keeps render cost bounded. Full history is still stored in localStorage; only the display is capped.
**Fix trigger:** User request for longer history view, or analytics ambitions requiring full corpus.

### L-011 · Rotation assumes daily granularity
**Severity:** Low
**Where:** `flatHabits` rotation logic
**Why not fixed:** `Math.floor(Date.now() / 86400000)` rotates at UTC midnight, which for many users is mid-evening local time. A parent might notice the "rotation switched while I was still cleaning up dinner."
**Fix trigger:** If a user reports rotation-feels-off. Fix is to compute day index from local-timezone midnight instead.

### L-012 · Chore rotation can miss days if skipped
**Severity:** Low
**Where:** `flatHabits`
**Why not fixed:** Rotation is deterministic by date, not by previous-completion-state. If a kid skips their rotation day, the chore doesn't carry over to the next day — they just get a different rotation task tomorrow.
**Fix trigger:** User feedback. An alternative design (carry-over on skip) adds complexity and may not match parent intent.

### L-013 · Orphaned check data preserved but not garbage-collected
**Severity:** Low
**Where:** Migration runner v3→v4, prefix `__orphaned_`
**Why not fixed:** Intentional safety net — legacy data that can't be auto-remapped is preserved under an `__orphaned_` key rather than deleted. No UI surfaces this data today.
**Fix trigger:** If family data starts to bloat noticeably from orphans, add a dashboard "recover orphaned data" tool or a timed GC.

---

## Performance

### L-014 · No memoization of per-person computed values
**Severity:** Low (at current scale)
**Where:** `getPoints`, `getStreak`, `getHistory` in DataProvider
**Why not fixed:** `useCallback` memoizes the function reference but recomputes on every call with different `name`. For a 6-member family calling these 3 times each per render on the picker screen, that's 54 function calls re-scanning historic data per render.
**Fix trigger:** Measured performance concern at 6+ members with 1+ year of data on a <2019 mobile device. Fix would be a `useMemo`-backed map keyed by `[mid, checks-version, dayTotals-version]`.

### L-015 · localStorage writes are synchronous
**Severity:** Low
**Where:** `save()` wrapper
**Why not fixed:** localStorage is synchronous by spec. Writes are debounced (800ms for meta, 150ms for toggle snapshots) but still block the main thread on execution.
**Fix trigger:** Migration to IndexedDB (async) or Firebase (async network). Not a concern at current data sizes.

### L-016 · Confetti DOM nodes injected outside React
**Severity:** Low
**Where:** `fireConfetti`
**Why not fixed:** Intentional — React's reconciliation for 40 short-lived particles would be wasteful. Imperative DOM injection with cleanup timer is the cheap path.
**Fix trigger:** If CSS `@keyframes` and React transforms mature enough to match performance without imperative DOM.

---

## Accessibility

### L-017 · Screen reader testing not conducted
**Severity:** Medium
**Where:** All components
**Why not fixed:** `aria-*` attributes are present throughout, but no real screen reader session (NVDA, JAWS, VoiceOver) has validated the flow end-to-end. This is the gap between "coded for accessibility" and "validated for accessibility."
**Fix trigger:** Before any public release. Audit recommendation.

### L-018 · Color contrast not formally measured
**Severity:** Resolved (was Medium)
**Where:** All text/background combinations
**Resolution:** All 14 informational text/background pairs now meet WCAG AA (≥4.5:1). Measured with the WCAG 2.1 relative-luminance formula. Palette split into informational tokens (AA-compliant) and `*Decor` tokens (for non-text uses only). Full ratio table and methodology documented in ACCESSIBILITY.md §3.
**Date closed:** 2026-04-18
**Follow-up:** Deuteranopia/protanopia simulation walkthrough is still on the pre-beta list.

### L-019 · No reading-level audit of UI copy
**Severity:** Medium (child-specific)
**Where:** All user-facing strings
**Why not fixed:** Copy was written for a general audience. Terms like "dashboard," "rotation," "streak," "threshold" assume middle-school+ reading comprehension. The 6-year-old edge of the target age range likely struggles.
**Fix trigger:** Before any marketing to the 6–8 age segment. Fix is alternate copy that can be toggled per-kid (or age-band-driven at setup).

### L-020 · Focus management on view transitions
**Severity:** Low
**Where:** Navigation between Picker → HabitList, PIN gate → Dashboard, etc.
**Why not fixed:** Focus is not programmatically moved to the new view's heading on transition. Screen reader users experience silent navigation.
**Fix trigger:** Concurrent with L-017 screen reader testing.

### L-021 · Child UX guardrails minimal
**Severity:** Medium
**Where:** General
**Why not fixed:** No reading-aloud mode, no picture-based navigation for non-readers, no undo for misclicks. The app currently assumes a literate, coordinated user.
**Fix trigger:** If the 6–8 age band becomes a meaningful user segment.

---

## Testing

### L-022 · No automated test suite
**Severity:** Resolved (was Medium)
**Where:** All code
**Resolution:** 50 Vitest unit tests covering pure logic (streak, points, rotation, date helpers, computeStats, reconstructDayDetail) plus a 23-scenario jsdom render harness that exercises every screen of the HTML build (fresh-install gate, picker, kid today/stats/calendar tabs, day-detail sheet read-only and editable modes, dashboard history, ghost habits, family-code display). Tests run in under 2 seconds.
**Date closed:** 2026-04-20
**Remaining gaps:** No component-level tests for the React artifact (only logic tests). No end-to-end test that wires Setup + Router + DataProvider together. No cross-browser matrix test. These are tracked separately as future work.

**Files:**
- `tests/logic.test.js` — Vitest, 50 tests
- `tests/render-test.js` — jsdom harness, 23 scenarios

### L-023 · Migration runner not tested
**Severity:** Medium
**Where:** `runMigrations`
**Why not fixed:** Manually tested once (v3→v4). Would benefit from fixture-based tests exercising each version transition with representative data.
**Fix trigger:** Concurrent with L-022. Migration bugs are hard to reproduce after deployment (users don't send us their state), so test coverage here is disproportionately valuable.

### L-024 · No cross-browser matrix validation
**Severity:** Low
**Where:** All code
**Why not fixed:** Tested on Chrome desktop and iOS Safari. Android Chrome, desktop Safari, Firefox, Edge — not exercised.
**Fix trigger:** Pre-beta. BrowserStack session of 30 minutes would close this.

### L-025 · No tests around storage-event sync
**Severity:** Low
**Where:** Cross-tab sync useEffect
**Why not fixed:** Added in v4 fixes, not yet exercised in automated testing. Hand-tested with two tabs open.
**Fix trigger:** Concurrent with L-022.

---

## Error handling & observability

### L-026 · No error telemetry
**Severity:** Medium (for production)
**Where:** `ErrorBoundary.componentDidCatch`, all try/catch blocks
**Why not fixed:** Errors log to `console.error` only. No Sentry, Crashlytics, or equivalent.
**Fix trigger:** Before any deployment beyond single-family use. Sentry free tier is adequate. Estimated effort: 1 hour.

### L-027 · No analytics
**Severity:** Low (for production readiness)
**Where:** Throughout
**Why not fixed:** Deliberately deferred — no user behavior data is collected. This is good for privacy, bad for understanding what's working.
**Fix trigger:** Pre-beta. Plausible/PostHog with explicit user consent. Measure setup funnel, day-7 retention, day-30 retention.

### L-028 · Error boundary doesn't persist error state
**Severity:** Low
**Where:** `ErrorBoundary` class
**Why not fixed:** Error state is in-memory only. A crash-reload loop would repeat without capture.
**Fix trigger:** If users report repeated crashes. Fix is to write last error to localStorage and surface a "we saw this crash before" notice.

---

## UX friction points

### L-029 · Setup draft excludes PIN by design
**Severity:** Low (intentional)
**Where:** Setup wizard draft save
**Why not fixed:** Intentional — saving PIN to the draft would leak it through `localStorage.getItem(KEYS.draft)`. Current behavior: parent must re-enter PIN if they close the browser mid-setup.
**Fix trigger:** Not a fix target.

### L-030 · No undo for accidental habit check
**Severity:** Low
**Where:** HabitList
**Why not fixed:** Toggles are already reversible (tap again to uncheck). The "undo" affordance is implicit rather than explicit.
**Fix trigger:** User report of confusion. Not expected — checkmark toggling is familiar UX.

### L-031 · Evening nudge fires even on weekends / off days
**Severity:** Low
**Where:** `showNudge` logic in HabitList
**Why not fixed:** No concept of "off days" or school-vs-weekend differentiation. An 8 PM prompt on a Saturday when the family is at dinner out might feel wrong.
**Fix trigger:** User feedback. Fix would be configurable quiet hours or day-of-week overrides.

### L-032 · Rotation list empty state is silent
**Severity:** Low
**Where:** Setup wizard step 2, Dashboard edit tab
**Why not fixed:** If a parent deletes all rotation chores, rotation simply doesn't appear anywhere. There's no "rotation is currently empty" indicator.
**Fix trigger:** Low-priority polish. Would add a subtle empty-state line.

### L-033 · No way to pause the app (vacation, sickness)
**Severity:** Low
**Where:** Entire app
**Why not fixed:** Not scoped. If a kid is sick for a week, the streak break is hard to recover from.
**Fix trigger:** User feedback. Fix is a parent dashboard "pause from-to" date range that excludes those days from streak math.

**Partial workaround:** ADR-011's parent back-fill lets a parent manually check missed habits for a sick day, granting credit without needing a separate pause feature. Not as clean as true pause, but functional.

### L-034 · Back-fill leaves no audit trail
**Severity:** Low
**Where:** `setCheckForDate` in DataProvider, called from DayDetailSheet (parent edit mode)
**Why not fixed:** We store `{ [habitId]: boolean }` per day. A back-fill just sets the value to true — there's no record of who set it, when, or that it was a retroactive edit rather than a same-day check.
**Fix trigger:** If multiple parents sharing the app start disagreeing about what got back-filled, or if we add a "kids can self-back-fill with restrictions" feature that requires distinguishing the two paths. Fix is to store `{ [habitId]: { value, backfilled, at } }` and migrate the schema.

### L-035 · Calendar shows `%` on every day with data — potentially crowded
**Severity:** Low (visual)
**Where:** Calendar component
**Why not fixed:** Each day shows the day number plus the completion percentage. On a narrow phone (≤ 360 px), this can get tight. Current implementation uses a small font (9px for the percentage); legibility was verified at that size but may be an issue for some users.
**Fix trigger:** If users report difficulty reading the percentage. Alternatives: show only the color ring (no number), or switch to a dot-density indicator.

### L-036 · Calendar has no year navigation
**Severity:** Low
**Where:** Calendar component, prev/next month buttons only
**Why not fixed:** You can tap `←` 12 times to go back a year. Good enough for current use case (families just started tracking, no need to go far back).
**Fix trigger:** When families have 6+ months of history and want to scroll quickly. Fix is a month/year dropdown in the header.

### L-037 · StatsPanel doesn't distinguish "no data" from "0%"
**Severity:** Low (cognitive)
**Where:** `StatsPanel` in DataProvider, `computeStats`
**Why not fixed:** If a family just started using the app, "last 30 days" shows `0%` because nothing has been tracked yet. Visually identical to "we tracked for 30 days and did terribly."
**Fix trigger:** Early user confusion. Fix is to show "no data yet" when `daysWithData === 0`, and show the real average only when there's ≥1 day of data.

---

## Out of scope (by design)

These are listed so auditors don't flag them as missing:

- **Multiple families in one deployment** — each family is meant to deploy their own instance
- **Sibling comparison / leaderboards** — deliberately excluded for UX reasons (see CHILD-UX-PRINCIPLES.md)
- **Social features / sharing** — out of scope for a habits app
- **In-app purchase / monetization** — roadmap phase 2+
- **Parental control integrations** (Screen Time, Family Link) — future consideration
- **Chat / messaging between family members** — not a habits-app feature
- **Calendar integration** — considered, deferred
- **Voice input** — not scoped

---

## Inventory summary

| Severity | Count | Notable items |
|---|---|---|
| Medium | 9 | L-009 (member editing), L-017 (SR testing), L-019 (reading level), L-021 (child guardrails), L-023 (migration tests), L-026 (telemetry) |
| Low | 26 | Rest, including new calendar-feature items L-034 through L-037 |
| Resolved | 2 | L-018 (contrast, 2026-04-18), L-022 (test suite, 2026-04-20) |

Medium-count is the actual pre-beta work list. The calendar feature (ADR-011) closed one user request while adding four small low-severity tech-debt items, a reasonable tradeoff. Test coverage has moved from zero to a real suite: 50 unit tests + 23-scenario render harness, closing the largest single gap on the pre-beta checklist.
