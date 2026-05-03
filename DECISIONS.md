# Architecture Decision Records

One record per significant decision. Format: context, decision, consequences, revisit-when. Sorted by date, oldest first.

Team convention: ADRs are immutable once written. When a decision is revisited, a new ADR supersedes the old one (with an explicit "Supersedes ADR-NNN" line).

---

## ADR-001: localStorage over IndexedDB or a backend for v1

**Status:** Accepted
**Date:** 2026-04-10

**Context:**
The app needs persistent storage for family configuration, habit definitions, and daily check-off state. Three viable options: localStorage (simple key-value, ~5MB cap, synchronous), IndexedDB (async, much larger cap, more complex API), or a backend sync service (Firebase Realtime Database being the obvious pick given our team's familiarity).

Current constraints: solo developer, single-family use, no external users, deployed as a Claude artifact with no build pipeline, target audience has low to moderate technical sophistication.

**Decision:**
localStorage for v1. Storage schema is versioned from day one (via `KEYS.ver` and `runMigrations`) to make future migration to IndexedDB or Firebase straightforward.

**Consequences:**
- Positive: zero setup cost, no network dependency, trivial debugging (data visible in devtools), no privacy or GDPR surface
- Negative: no multi-device sync (documented in L-001), synchronous writes (L-015), 5MB ceiling (L-004), no cross-session protection beyond localStorage's origin isolation
- Neutral: storage schema migration path is functional but untested at scale (see L-023)

**Revisit when:**
- First external beta family (auth becomes necessary — see ADR-008)
- Projected data size exceeds 2MB per family (unlikely given current usage)
- Android Chrome's aggressive localStorage eviction begins causing user-visible data loss

---

## ADR-002: Single-file React artifact, no build step

**Status:** Accepted (constrained)
**Date:** 2026-04-10

**Context:**
The app is currently deployed as a Claude artifact. This environment constrains us to a single `.jsx` file that gets compiled in-place. There's no webpack, no module resolution, no tree-shaking, no separate CSS files.

A typical React application would be broken into 10-30 files with clear separation of concerns (state management, UI components, utilities, styles). The proposed folder structure is documented in AUDIT-SUBMISSION-FRAMEWORK.md §2.

**Decision:**
Accept the single-file constraint for the current deployment environment. Structure the file internally with clear section markers that map to the eventual folder layout. Do not prematurely refactor until the app leaves the artifact environment.

**Consequences:**
- Positive: zero build complexity, deployment is literally copying the file, no dependency graph to audit
- Negative: code navigation requires scrolling or search, no lazy loading, all styles are inline or CSS-in-JS injected at runtime, harder to unit test (see ADR-003 on testing strategy), newcomers to the codebase must hold the entire mental model
- Neutral: bundle size is effectively the file size (no minification, but no dead code either)

**Revisit when:**
- App moves to a standalone deployment (Netlify/Vercel). At that point, we ship a proper Vite build with the folder structure documented in AUDIT-SUBMISSION-FRAMEWORK.md.

**Honest note:**
This decision is partially constraint-driven (Claude artifact limitation) and partially velocity-driven (solo dev, shipping beats refactoring). The audit-friendly framing is "deliberate for current deployment environment" — both factors are real.

---

## ADR-003: 800ms meta debounce, 150ms toggle debounce

**Status:** Accepted
**Date:** 2026-04-13

**Context:**
Writes to localStorage are synchronous and, though fast, produce UI jank if triggered on every keystroke or every tap. There are two categories of writes: metadata (member edits, habit list changes, settings) and checks (toggle on/off). They have different usage patterns.

Metadata changes during setup/edit flows come in rapid bursts — a parent typing a habit name triggers a write per keystroke without debouncing. Check toggles can also burst when a child rapidly taps through their morning routine.

**Decision:**
Two separate debounce thresholds:
- **800ms for metadata writes** (`DEBOUNCE_META_MS`). Long enough to batch a typing burst into a single write; short enough that the user never has to wait when they navigate away.
- **150ms for toggle snapshot writes** (`DEBOUNCE_TOGGLE_MS`). Much shorter because toggles themselves write immediately (for optimistic UI) — this debounce only governs the daily-total snapshot side effect.

The main toggle `setChecks` call writes immediately (via `useEffect` on checks). Only the dependent `snapshotDayTotal` is debounced.

**Consequences:**
- Positive: sub-perceptible UI latency on all user interactions, batched writes on meta changes reduce quota pressure (if we eventually move to Firebase)
- Negative: up to 800ms of data loss if the browser is killed between a meta change and the debounce firing. Acceptable trade-off given the likely recovery path (re-enter the change).
- Neutral: the two values are intuition-driven, not measurement-driven. They haven't been benchmarked on low-end devices.

**Revisit when:**
- Performance measurement program begins (see L-022 on testing). At that point, measure actual write latency on target devices and tune empirically.
- Migration to Firebase makes meta debounce more valuable (network round-trips, rate limits).

---

## ADR-004: SHA-256 PIN hash with static salt, no bcrypt/argon2

**Status:** Accepted
**Date:** 2026-04-13

**Context:**
The parent dashboard is gated by a 4-digit PIN. The purpose of this PIN is to prevent a curious child from opening the dashboard and seeing sibling data or clicking the "reset everything" button. It is not protecting financial information, PII, or anything with real security weight.

A 4-digit PIN has 10,000 possible values. On modern hardware, 10,000 SHA-256 operations take less than a millisecond — the hash provides essentially zero computational resistance to brute force. However, an attacker with localStorage access (via devtools) can simply set `unlocked = true` directly and bypass the hash entirely (documented in L-007).

Given both of these facts, the question is: what does the hash actually accomplish?

**Decision:**
Use SHA-256 with a static salt (`dh-salt-v1:`). Store the hex digest in localStorage. The salt is versioned in case we need to rotate it.

The purpose of hashing is not to resist brute force — it's to prevent the most common bypass, which is a non-technical family member opening devtools, seeing the stored PIN in cleartext, and memorizing it. Hashing converts cleartext memorization into "I'd have to Google how to reverse this."

**Consequences:**
- Positive: zero additional dependencies (crypto.subtle is standard), PIN not readable by casual inspection, clean migration path if we ever need real auth
- Negative: cryptographically meaningless against a determined attacker, no rate limiting, no lockout
- Neutral: adequate for the stated threat model (see SECURITY-POSTURE.md)

**Alternatives considered:**
- bcrypt/argon2: appropriate for real secrets, overkill for a child-curiosity barrier, and would require a dependency (no Web Crypto equivalent)
- Plain text: rejected because of the devtools-inspection failure mode above
- Web Crypto PBKDF2 with many iterations: considered, rejected as theater — doesn't address the devtools bypass

**Revisit when:**
PIN ever gates access to something that actually requires security (financial features, external API credentials, messaging). At that point, we're also migrating to server-side auth, and the question becomes moot.

---

## ADR-005: Stable member ID hash for rotation, not array index

**Status:** Accepted
**Date:** 2026-04-15

**Context:**
Chore rotation assigns one rotating task per kid per day. The original implementation computed rotation via array index: `kidIdx = members.filter(r => r.role !== "parent").findIndex(x => x.name === name)`, then `rotIdx = (dayIdx + kidIdx) % rot.length`.

This works until the family changes. If a kid is added, reordered, or removed, the index of every other kid can shift, which silently changes their rotation assignment. Worse, historical check-off data for "today's rotation" is stored under the rotation chore's id — if the rotation assignment changes retroactively for past days, history appears to be orphaned.

**Decision:**
Use a stable hash of `member.id` instead of array index. `hashStr(m.id)` produces a deterministic integer from the immutable member id, so `(dayIdx + memberHash) % rot.length` is stable across family changes.

**Consequences:**
- Positive: adding, removing, or reordering family members no longer affects existing kids' rotation assignments or orphans their history
- Negative: the initial rotation distribution is slightly less even than indexed rotation (hash collisions could cluster two kids on the same rotation), but with a small rotation list (2–4 items) and small kid count (2–6), the distribution is visually balanced
- Neutral: the hash function is a simple polynomial hash (`hashStr`), not cryptographically strong — which is fine here because we don't need cryptographic properties

**Revisit when:**
- Family size exceeds 6 (group mode). At that point, distribution evenness matters more.
- If we add rotation-customization-per-kid (e.g., parent assigns specific tasks to specific kids), rotation math becomes explicit and hashing becomes moot.

---

## ADR-006: Exclude today from streak when incomplete, bonus when complete

**Status:** Accepted
**Date:** 2026-04-18

**Context:**
The original streak calculation walked backwards through all dates, including today. At 7 AM on a school day with zero habits checked off, a child with a 30-day streak saw it reported as zero — the "morning reset bug." By evening, as they checked things off, the streak would "reappear." This was the worst possible UX bug for the target audience: kids with executive functioning challenges, who are specifically motivated by visible streaks.

**Decision:**
The streak calculation walks backwards starting from *yesterday*. Today is evaluated separately: if today is already 80%+ complete, the streak is reported as `baseStreak + 1`. If today is partial or empty, the streak is just `baseStreak`.

Concretely: a child with a 30-day streak sees "30" all morning until they hit 80% today, at which point they see "31." They never see their streak artificially "break" and then "unbreak."

**Consequences:**
- Positive: streak behavior matches user intuition — "I'm still on my streak even if I haven't done today yet"
- Positive: crossing the 80% threshold today produces a visible +1, which is its own small reward
- Negative: streaks can briefly show "30" at 11 PM when the child has done nothing that day, which technically mis-represents future streak viability — they're about to have their streak break at midnight. Considered acceptable because (a) at 11 PM they're usually asleep, (b) the evening nudge is a separate reminder surface, (c) catastrophizing about tomorrow at 11 PM is worse UX than showing the current reality.

**Revisit when:**
- If users report confusion about "why does my streak say 30 but I haven't done anything today"
- If we add a "streak at risk" warning, which would require separate tracking of "threshold not yet met today, but streak still intact"

---

## ADR-007: Day-total snapshots for historic points stability

**Status:** Accepted
**Date:** 2026-04-18

**Context:**
Points are accumulated: 5 per habit, 20 bonus for a 100% day. The bonus calculation requires knowing how many habits existed on that day — the denominator for "100% complete."

The original implementation used the *current* habit count as the denominator for every historic day. This meant: if a parent added three new habits today, yesterday's bonus calculation would now use today's higher total, and yesterday's 100% day might retroactively stop qualifying for the bonus. Removing habits had the opposite effect — past partial days could retroactively become 100% days.

**Decision:**
Introduce a `dayTotals` storage map of shape `{ "YYYY-MM-DD": { [memberId]: totalHabitsThatDay } }`. On every habit toggle, snapshot today's habit count into `dayTotals`. Historic points calculation uses the snapshotted value for each day, falling back to `max(checks_that_day, current_total)` if no snapshot exists (for days before the snapshotting feature was added).

**Consequences:**
- Positive: historic points are stable. Past days' bonus status never retroactively changes when current habit list changes.
- Positive: history display ("yesterday: 12/14 (86%)") is now correct even if today's habit count is different.
- Negative: additional storage (one integer per member per day — trivial)
- Neutral: retrofit for days before snapshotting is heuristic (the `max()` fallback). A small number of very old days will still show imprecise historical percentages.

**Revisit when:**
- If users report confusion about historical point totals
- If analytics are added and historical point accuracy becomes important for engagement metrics

---

## ADR-008: No authentication in v1

**Status:** Accepted
**Date:** 2026-04-10 (revisited 2026-04-18)

**Context:**
Every serious family app has accounts. Ours doesn't. The cost of "proper" auth (email/password + invite flow + session management + password reset + 2FA consideration + GDPR-compliant data handling + account deletion) is substantial. The benefit, for the current use case (one family, one device, parent present during setup), is essentially zero.

**Decision:**
No authentication in v1. The parent PIN is a child-tampering barrier, not an identity system. Each deployed instance is inherently single-family because each family deploys their own (or uses their own localStorage).

**Consequences:**
- Positive: onboarding is trivial (open app → setup wizard → use), no password reset flow to build, no email infrastructure, no session security to audit, no auth provider lock-in
- Negative: no multi-device sync (see L-001), no remote management, no way to share data across devices without sharing localStorage (which isn't a thing)
- Neutral: roadmap phase 2 explicitly plans Firebase Auth migration. The schema is already designed to support family-scoped data once the auth layer exists.

**Revisit when:**
First external beta family. At that point, we ship Firebase Auth.

**Threat model implications:**
Documented in SECURITY-POSTURE.md. The absence of auth is a deliberate choice for the current threat model, not a gap.

---

## ADR-009: In-app evening nudge instead of web push notifications

**Status:** Accepted
**Date:** 2026-04-13

**Context:**
A good habits app reminds users to check in. The obvious implementation is web push notifications (Service Worker + Push API + FCM). This is a significant engineering effort: service worker registration, notification permission UX, subscription management, server infrastructure for sending pushes, timezone handling for per-user delivery.

**Decision:**
Ship an in-app nudge only: if it's past 7 PM and habits are incomplete, show a banner in the UI. No system-level notification. No service worker.

**Consequences:**
- Positive: zero infrastructure, no permission prompt to disrupt onboarding, no service worker lifecycle bugs
- Negative: the nudge only fires when the user has the app open, which is exactly when they least need a reminder. A child who hasn't thought about the app all evening gets no nudge.
- Neutral: this is a known phase-2 feature upgrade (documented in PRODUCT-ROADMAP.md). The current nudge is a placeholder that captures the design intent without the infrastructure cost.

**Revisit when:**
Phase 2 scope includes notifications. Recommend Firebase Cloud Messaging + a scheduled Cloud Function for timezone-aware delivery.

---

## ADR-010: Setup wizard draft excludes PIN from persisted state

**Status:** Accepted
**Date:** 2026-04-18

**Context:**
The setup wizard auto-saves progress to localStorage so a parent who closes the browser mid-setup doesn't lose their work. The wizard collects four things: family members, habits, chore rotation, and parent PIN.

The PIN is part of the wizard state. Auto-saving it to localStorage would leak it through `localStorage.getItem(KEYS.draft)` to any code running in the same origin.

**Decision:**
Persist everything in the setup draft *except* the PIN. If the parent closes the browser on step 3 (PIN entry), they must re-enter the PIN when they return. The other three steps are preserved.

**Consequences:**
- Positive: PIN never exists in localStorage in any form except as the hashed final value after setup completes
- Negative: small UX friction for parents who interrupt setup mid-PIN-entry (rare — PIN is the last step before finish)
- Neutral: the tradeoff is explicit in the code (`// PIN is not persisted in draft for security`)

---

## ADR-011: Calendar + stats views, parent-only back-fill of missed habits

**Status:** Accepted
**Date:** 2026-04-18

**Context:**
The original app showed only today's habits and a simple last-14-days history list in the parent dashboard. A user request came in for (a) weekly/monthly rolling tallies visible to both kids and parents, (b) a month calendar view to visually spot patterns and pick any day, and (c) the ability to review what was checked/missed on any past day with an option to retroactively check off missed habits.

The third piece is a design decision with real consequences. Letting a kid back-fill yesterday's missed habits at 9 AM the next day is great for recovery-from-a-bad-day. It also means streaks become nearly unbreakable, which changes what a streak actually represents.

**Decision:**
Three changes:

1. **Both audiences get stats and calendar.** Kids see a three-tab nav on their screen (today / stats / calendar). Parents see a redesigned "history" tab in the dashboard with the same stats + calendar for any kid they select.

2. **"Both numbers" for tallies.** StatsPanel shows four cards: this week (calendar), this month (calendar), last 7 days (rolling), last 30 days (rolling). Users can interpret either lens depending on what they're thinking about — calendar resets match the "start fresh Monday" mental model; rolling windows are more statistically honest.

3. **Back-fill is parent-only.** The DayDetailSheet accepts an `editable` prop. Kid view passes `editable={false}` (read-only, preserves the meaning of streaks). Parent view passes `editable={true}` (can back-fill any habit for any past day, with a visible "parent mode — tap to back-fill missed habits for this day" banner).

**Consequences:**
- Positive: streaks retain their meaning. A kid can't retroactively complete a week of missed days. A parent can grant makeups (e.g., "she was sick Tuesday, let's count it") as a deliberate, visible act.
- Positive: the calendar makes pattern-spotting obvious — a month of mostly-green with a cluster of red days right before tests is a useful conversation.
- Positive: the back-fill respects day-total snapshots (uses the actual habit count from that day), so back-filling doesn't skew historic points.
- Negative: no audit log. A back-fill edit leaves no trace saying "parent added this on date X." If this ever matters, we'd add a `meta` field alongside each check: `{ value: true, backfilled: true, at: timestamp }`.
- Negative: a kid with PIN access can back-fill for themselves. The PIN is still a friction barrier, not a real boundary (see ADR-004).

**Ghost habits:**
A related edge case: what happens if a parent deletes a habit, then views a day when that habit was checked? The `getDayDetail` function includes "ghost" entries for checked-but-now-deleted habits. They display with a `(removed habit)` label in italics, so history remains faithful even when the habit list evolves.

**Revisit when:**
- If streaks start feeling "too easy" in practice (i.e. parents are over-generous with back-fills)
- If families ask for a back-fill audit log
- If kids request the ability to back-fill their own days with limitations (e.g., "only within 24 hours of the missed day") — a reasonable future feature

**Related tests:** `computeStats` suite and `reconstructDayDetail` suite in `tests/logic.test.js`.

---

## ADR-012: Family-code system for multi-device sync (HTML deploy)

**Status:** Accepted
**Date:** 2026-04-19

**Context:**
The HTML/Firebase deploy version of the app originally used a hardcoded `FAMILY_ID = "my-family"` at the top of the script. Every device running the app read from and wrote to the same Firebase path, so multiple families deploying the same `index.html` would collide, and within a single family, there was no mechanism to control who joined.

This was fine for the original scope (one family, pre-configured). It broke the moment the real users (four people across four devices) tried to use it: every device was actually writing to the same account, which is what the user reported as "no way to save a family so they are all using the same acct."

The right long-term answer is Firebase Auth with invite flows (see ADR-008 and PRODUCT-ROADMAP.md phase 2). But that's a week of work, and the immediate need is a family that can use the app tonight.

**Decision:**
Introduce a **family code** system:

1. Each device stores a 6-character code in localStorage under `dh_family_code`
2. On first load with no stored code, the app shows a create-or-join gate before anything else
3. "Create a new family" generates a random code using an unambiguous alphabet (`ABCDEFGHJKMNPQRSTUVWXYZ23456789` — no 0/O/1/I/L)
4. "Join existing family" validates the code exists in Firebase with `meta.setupDone === true`, then stores it locally
5. All Firebase reads/writes go to `families/{code}/...` paths — each family is isolated by code
6. The code is visible in the parent dashboard's edit tab with a copy button and a "leave family on this device" action

**Consequences:**
- Positive: the immediate user-facing problem is solved. Four people, four devices, one family.
- Positive: the code is easy to share verbally ("K-7-F-J-M-2") and memorable enough for a parent to recall
- Positive: one deployed `index.html` now serves many families without collision
- Negative: the code IS the authentication. Anyone who obtains the code can join and see/edit family data. Acceptable for trust-within-family use; not acceptable for a public product.
- Negative: no recovery if the code is forgotten and no device still holds it. Mitigation: code is also visible in Firebase console to a project admin.
- Negative: "leaving" on a device only clears local state — data stays in Firebase indefinitely, and anyone re-entering the code rejoins. There's no "revoke code" action.

**Alphabet rationale:**
6 characters × 31-char alphabet = 887 million possibilities. Brute-force guessing against Firebase would take decades at realistic rates (Realtime Database caps at ~100 reads/sec per connection). Social leakage (kid screenshots, overheard, written on a whiteboard) is the real risk — not cryptographic compromise.

**Revisit when:**
- Firebase Auth is introduced (phase 2). At that point, the family code becomes an invite token rather than the auth mechanism itself.
- Any user reports that the code leaked. Fix is to add a "rotate family code" action in the dashboard that generates a new code and removes the old one.
- Code collision ever actually happens (near-zero probability at current scale, but possible). Fix is to retry code generation on `meta.setupDone === true` during create.

**Related:**
- SECURITY-POSTURE.md §T-1 documents the trust model this relies on
- KNOWN-LIMITATIONS.md does not currently track the "leaving doesn't revoke" gap — should add if this becomes a real concern
