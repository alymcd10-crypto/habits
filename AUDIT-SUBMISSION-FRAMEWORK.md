# Audit Submission Framework
## Daily Habits — Child-Focused Executive Functioning App

A practical guide for organizing your codebase for external technical audit.

---

## TL;DR

You're presenting **one React file (~1,600 lines)** that handles auth, state, setup, tracking, and dashboard for a PWA used by children ages 6–18. The auditor's deepest questions will land on three areas:

1. **Child safety & data handling** (not a malicious-actor threat model, but a "what happens when an 11-year-old pokes at this for 40 minutes" model)
2. **Correctness of the motivational math** (streaks, points, rotation — the entire UX depends on this being trustworthy)
3. **Single-file architecture justification** (why this isn't split into modules — the auditor needs to understand the deliberate scoping)

Everything else is secondary. Structure your submission around enabling deep answers to those three.

---

## 1. Phase Sequencing

### Why phase at all?
Large single-file artifacts trigger a common auditor failure mode: they skim, miss nuance, flag surface issues, miss deep ones. Phasing forces sequential attention. Three phases is the sweet spot — fewer under-uses the auditor's time, more creates coordination overhead.

### Phase 1 — Foundation (send first, wait for initial review before Phase 2)
**What:** Architecture context, data flow diagram, the data layer in isolation (DataProvider + utility functions + storage layer), and the test strategy doc.

**Why first:** The auditor needs the mental model before the code. Sending UI code first invites line-by-line styling nits that eat audit budget. Sending the data layer first forces the auditor to engage with the hard parts: streak math, points calculation, rotation hashing, PIN security. These are where real findings live.

**Deliverables:**
- `ARCHITECTURE.md`
- `DATA-FLOW.md` (with diagram)
- `DECISIONS.md` (ADRs — why localStorage, why single-file, why these debounce values)
- `src/data/` folder containing extracted data layer (see §2)
- `TESTING.md`
- `KNOWN-LIMITATIONS.md`

**Expected auditor output:** Questions about architecture, findings on data correctness, verdict on whether single-file is defensible.

### Phase 2 — User-facing surfaces
**What:** UI components split by audience (child-facing vs. parent-facing vs. shared), CSS/styling approach, accessibility doc.

**Why second:** Once data correctness is validated, UI audit is much faster. The auditor can focus on interaction patterns, accessibility, and child-UX specifically — not whether the underlying data is sound.

**Deliverables:**
- `src/components/child/` (HabitList, Picker for child view, Avatar)
- `src/components/parent/` (Setup wizard, Dashboard, PIN gate)
- `src/components/shared/` (ErrorBoundary, OfflineBanner, InjectCSS)
- `ACCESSIBILITY.md`
- `CHILD-UX-PRINCIPLES.md` (specific to ages 6–18 — this is your differentiator)

**Expected auditor output:** Accessibility findings, UX friction points, mobile responsiveness issues, suggestions for age-appropriate interaction patterns.

### Phase 3 — Operations & scaling
**What:** Deployment configuration, PWA manifest, Firebase security rules (if you end up there), monitoring/error reporting plans, migration path to auth.

**Why last:** These are forward-looking. Auditor gives strategic advice once they fully understand the current system.

**Deliverables:**
- `DEPLOYMENT.md`
- `MIGRATION-PATH.md` (localStorage → Firebase Auth, schema migrations)
- `MONITORING.md` (what telemetry you'd add and why you haven't yet)
- `SECURITY-POSTURE.md` (threat model, what's in scope, what's explicitly out)

**Expected auditor output:** Strategic recommendations, pre-launch gaps, post-launch monitoring plan.

---

## 2. Folder & File Organization

### Problem with the current shape
A single 1,600-line `.jsx` file forces the auditor to hold the entire mental model in their head. They'll miss things. You want the file layout to *encode* the architecture so the auditor sees the intent before they read the code.

### Recommended structure

```
daily-habits/
├── README.md                           # 1-page entry point — see §3
├── ARCHITECTURE.md
├── DATA-FLOW.md
├── DECISIONS.md                         # ADRs
├── TESTING.md
├── ACCESSIBILITY.md
├── CHILD-UX-PRINCIPLES.md
├── KNOWN-LIMITATIONS.md
├── SECURITY-POSTURE.md
├── MIGRATION-PATH.md
├── diagrams/
│   ├── data-flow.svg                   # setup → dashboard → tracking
│   ├── state-tree.svg                  # what lives where
│   ├── component-hierarchy.svg
│   └── pin-verification-flow.svg       # critical path — dedicated diagram
├── src/
│   ├── index.jsx                       # entry point, ErrorBoundary, top-level wiring
│   ├── constants.js                    # VER, PTS, BONUS, debounce values, colors
│   ├── data/
│   │   ├── DataProvider.jsx            # ONLY state management, no UI
│   │   ├── storage.js                  # localStorage wrapper with try/catch
│   │   ├── migrations.js               # schema version migrations
│   │   └── defaults.js                 # DEFAULT_KID, DEFAULT_PARENT, SUGGESTIONS
│   ├── logic/
│   │   ├── streaks.js                  # getStreak — audit target #1
│   │   ├── points.js                   # getPoints — audit target #2
│   │   ├── rotation.js                 # flatHabits rotation logic — audit target #3
│   │   ├── dates.js                    # today(), yesterday() — local TZ handling
│   │   └── pin.js                      # hashPin, verifyPin — audit target #4
│   ├── components/
│   │   ├── child/
│   │   │   ├── Picker.jsx              # family member selection
│   │   │   ├── HabitList.jsx           # the primary child-facing view
│   │   │   └── Celebration.jsx         # confetti + justCompleted state
│   │   ├── parent/
│   │   │   ├── Setup.jsx               # 4-step wizard
│   │   │   ├── Dashboard.jsx           # PIN-gated dashboard shell
│   │   │   ├── PinGate.jsx             # authentication barrier
│   │   │   ├── TodayTab.jsx
│   │   │   ├── HistoryTab.jsx
│   │   │   ├── PointsTab.jsx
│   │   │   └── EditTab.jsx             # includes reset flow
│   │   └── shared/
│   │       ├── Avatar.jsx
│   │       ├── ErrorBoundary.jsx
│   │       ├── OfflineBanner.jsx
│   │       ├── InjectCSS.jsx
│   │       └── styles.js               # shared style tokens
│   └── utils/
│       ├── id.js                       # uid(), hashStr()
│       └── sanitize.js                 # sanitize, normalizeLabel
└── tests/                              # see §4 on testing strategy
    ├── logic/
    │   ├── streaks.test.js
    │   ├── points.test.js
    │   ├── rotation.test.js
    │   └── dates.test.js
    └── integration/
        └── setup-flow.test.jsx
```

### Naming conventions worth explaining in the README

| Convention | Meaning | Why it matters for audit |
|---|---|---|
| `src/logic/` | Pure functions, no React, no side effects | Audit these in isolation for correctness |
| `src/data/` | State management and persistence only | Storage security + migration safety live here |
| `src/components/child/` | Used by users ages 6–18, no privileged actions | Child-safety audit target |
| `src/components/parent/` | Requires PIN, can modify data | Authentication + privilege boundary |
| `src/components/shared/` | Used by both audiences | Must be safe for both |
| `*.test.js` next to `*.js` optional | Pure-logic tests sit alongside code | Audit coverage at a glance |

### Enforcement note
If you're not literally refactoring the file (which is a lot of work), you can still *present* it as if it were structured this way — annotate sections of the single file with `// ─── src/logic/streaks.js ───` style markers. The auditor can navigate by section, and the mental model maps to the eventual refactor.

---

## 3. Critical Documentation

Six documents matter. Skip the rest for Phase 1. Each has a specific auditor question it's designed to answer.

### README.md (1 page, the entry point)
**Answers:** "What am I looking at and where do I start?"

Contents:
- One-paragraph product description (who uses it, what problem)
- Current deployment status (family-use, pre-beta, pre-launch — be precise)
- Submission phase indicator (Phase 1 of 3)
- Reading order for this phase's documents
- Line-by-line link to where each architectural claim lives in code (e.g., "Streak calculation: `src/logic/streaks.js:getStreak`")

### ARCHITECTURE.md
**Answers:** "Why is this shaped this way?"

Contents:
- **System diagram** showing: browser → React → DataProvider → localStorage
- **What's deliberately NOT here**: no backend, no auth server, no websockets, no analytics, no notifications beyond in-app
- **The "why" for each absence** — an auditor will flag every missing piece as a gap; you want to preempt this by distinguishing "missing because not built yet" from "absent by design for threat model X"
- **Component ownership** — which components read from/write to which state slices
- **The single-file packaging justification** — why this isn't a multi-module build. If your answer is "Claude artifact constraint" or "solo developer velocity," say so. Don't pretend there was an architectural reason when there wasn't — auditors respect honesty and punish rationalization.

### DATA-FLOW.md (with diagram)
**Answers:** "How does a check-off actually happen, end to end?"

This is the most important document. Walk through three critical flows step by step:

1. **First-time setup**: empty localStorage → user opens app → setup wizard → draft auto-save → PIN hash → finishSetup → first render of Picker
2. **Daily check-off**: user taps habit → optimistic state update → debounced localStorage write → streak recomputation → confetti trigger logic
3. **PIN verification**: parent taps own name → PIN entry → SHA-256 hash → compare with stored hash → unlock → render Dashboard

For each flow, identify:
- State inputs
- State outputs
- Side effects
- Failure modes (what happens if localStorage is full, if crypto.subtle is unavailable, if the user force-closes mid-setup)

### DECISIONS.md (Architecture Decision Records)
**Answers:** "Why did you make this specific choice instead of the obvious alternative?"

Format: one ADR per decision. Keep each under half a page. Include:

- **ADR-001: localStorage over IndexedDB/Firebase for v1**
  - Context, decision, consequences, revisit-when
- **ADR-002: Single React file, no build step**
- **ADR-003: 800ms meta debounce, 150ms toggle debounce**
  - Explain how you chose these numbers — "felt right" is fine if that's the truth, auditor will recommend a measurement approach
- **ADR-004: SHA-256 PIN hash with static salt**
  - Acknowledge this is not bcrypt/argon2 — explain why the threat model doesn't require them (PIN is a friction layer, not a secret)
- **ADR-005: Stable member ID hash for rotation**
  - Explain why array index was wrong
- **ADR-006: Exclude today from streak when incomplete**
  - The "morning reset" bug story — this is the one that shows you understand your user
- **ADR-007: Day-total snapshots for points stability**
  - Explain the retroactive-devaluation problem you fixed
- **ADR-008: No authentication in v1**
  - Threat model: shared family device, no network adversary assumption

### KNOWN-LIMITATIONS.md
**Answers:** "What are you aware of that's suboptimal, and what's your plan?"

Purpose: auditors consistently over-weight findings that the developer didn't already know about. If you list it, it becomes a "validated known issue" rather than a "the team didn't catch this." This doc is the cheapest way to raise your audit score.

Format: one row per limitation:
- What it is
- Severity (your honest call)
- Why it's not fixed yet (bandwidth, architectural, waiting-for-data)
- Trigger for fixing it (user count, report, scheduled phase)

Include at minimum:
- No multi-device sync (single-browser only)
- PIN stored in localStorage (not Secure Enclave)
- No server-side rate limiting (not applicable to current architecture, but flag for auth migration)
- No telemetry/crash reporting
- No automated tests for UI components (logic tests only, per TESTING.md)
- Shared-device collision risk (same browser, same family)
- Confetti relies on DOM injection outside React's lifecycle
- Setup draft includes habit labels but not PIN (explain why)

### TESTING.md
**Answers:** "What have you tested and what remains untested?"

Be explicit. Auditors hate vague coverage claims.

- **What's tested**: pure logic functions if any (streaks, points, rotation, dates) — provide the test file
- **What's manually verified**: happy-path setup, check-offs, PIN flow, rotation assignment
- **What's NOT tested**: UI components, error boundary paths, offline behavior, migration runner, crypto.subtle fallback
- **Why**: be honest — "solo dev, bandwidth prioritized feature work over test infra"
- **Planned**: what you'd add before beta, before public launch

Including a minimal Vitest or Jest config with even five passing tests on the logic layer dramatically improves audit perception. It signals the codebase *could* be tested, and the untested parts are a schedule choice, not an architectural one.

### ACCESSIBILITY.md
**Answers:** "What accessibility work has been done and what's known missing?"

- Inventory of `aria-*` attributes currently in code (auditor can verify)
- Keyboard navigation: tested? (ESC on PIN gate, tab order, enter-to-submit)
- Screen reader testing: done? what device/SR? (if not done, say so)
- Color contrast ratios: measured? (provide for the key combinations — accent on background, text on cards)
- Motion sensitivity: `prefers-reduced-motion` handled for confetti — audit should verify it's handled everywhere
- Child-specific accessibility: reading level of copy (is "dashboard" too abstract for 6yo?), tap target size (48px minimum — audit should verify), text scaling

### CHILD-UX-PRINCIPLES.md (this is your differentiator)
**Answers:** "How did you design for your specific audience?"

Most auditors are not pediatric UX experts. Give them the framework you used so they can evaluate your choices against your stated principles, not against their personal opinions.

Include:
- **Age range thinking** — a 6yo and an 18yo are different users. Is this app for both? How?
- **ADHD-friendly design patterns** you deliberately used (single-screen visibility, minimal decision load, immediate positive feedback, no nagging)
- **Executive functioning scaffolds** (categorization by time of day, explicit transitions, chore rotation)
- **What you deliberately avoided** (gamification dark patterns, streak-break anxiety, comparative leaderboards between siblings)

This is the document that changes the audit from "generic todo app review" to "reviewing against stated design goals."

---

## 4. High-Scrutiny Areas

Here's what an experienced auditor will spend 70% of their time on. Prepare for these specifically.

### Tier 1 — Correctness-critical (will be examined line by line)

**Streak calculation (`getStreak`)**
- Does it handle timezone changes mid-streak? (user travels)
- Does it handle DST transitions?
- Does it handle a member added to a family mid-month? (no historical data)
- Does "consecutive days" break cleanly on gaps, or does it silently skip missing days?
- Is the "today is 80%+" bonus symmetric with historical day logic?

**Points calculation (`getPoints`)**
- If dayTotals snapshot is missing for a date, what's the fallback? Is it stable?
- Does it recompute on every render or memoize?
- What happens when a member is renamed? (name is the key — see below)
- Performance at 2 years of daily data: benchmark provided?

**PIN flow (`hashPin`, `verifyPin`)**
- What happens on devices without `crypto.subtle` (insecure context)?
- Is the fallback marked clearly?
- Is the salt versioned for future rotation?
- Can a user with devtools bypass the PIN gate by setting `unlocked = true`? (answer: yes — acknowledge this)

**Member identity**
- Members are keyed by `name` in `checks`, but identified by `id` for rotation. This split is a footgun. If a parent renames a child, historical checks become orphaned. Auditor will flag this hard. Prepare the explanation and migration plan.

### Tier 2 — Security posture (will be examined for threat model coherence)

**What's the threat model?**
Write this down explicitly in SECURITY-POSTURE.md:
- ✅ In scope: kid poking at browser devtools, accidental data loss, device theft where data sensitivity is low
- ❌ Out of scope: network-based attacker, XSS via malicious library, malicious family member

Auditors flag things as vulnerabilities when they don't understand the threat model. Write it down and most "vulnerabilities" become "accepted risks."

**Specific questions to preempt:**
- Why is the PIN 4 digits, not 6?
- Why no rate limiting on PIN attempts?
- Why is rebuilding the hash on every keystroke safe? (performance and timing attack concern)
- Why is the reset flow client-side only?

### Tier 3 — Performance at projected scale

Auditor will ask: "What happens at 2 years of data, 6 family members, 20 habits each?"

Prepare:
- **Benchmark numbers** for `getPoints`, `getStreak`, `getHistory` at representative data size. Even rough numbers — "~15ms at 90 days × 15 habits × 4 members on a 2019 iPad" — are dramatically better than none.
- **Memory footprint estimate** — localStorage has a ~5MB cap, estimate your usage trajectory
- **Render cost** — do any of these compute functions run per-habit render?

### Tier 4 — Accessibility with child-specific lens

The auditor may default to WCAG AA compliance as a checklist. Your doc should expand scope:
- Reading level (is "chore rotation" understood by an 8yo?)
- Error messaging tone (is "wrong pin" too abrupt?)
- Celebration without sensory overload
- Tap target sizing for smaller hands
- Font size for developing readers

### Tier 5 — State management coherence

- Why is some state in DataProvider and some in component useState? (setup wizard state, tab state, PIN input state)
- What's the source of truth during optimistic updates?
- What happens to in-flight debounced writes when the user navigates away?

---

## 5. Supplementary Materials

Produce these before submission. They 3x your audit findings quality.

### Required diagrams

**1. Data flow diagram (critical)**
Show the full path: user action → component handler → DataProvider method → state update → localStorage write → re-render → child component update. Annotate the debounce points and the optimistic update pattern.

**2. State tree diagram**
Every piece of state in the app, where it lives (DataProvider, component local, ref, localStorage), and its lifetime. This single diagram preempts 10 auditor questions.

**3. Component hierarchy**
Standard tree, but annotate each component with: audience (child/parent/shared), requires-PIN (yes/no), pure-render (yes/no).

**4. PIN verification flow diagram**
Sequence diagram from user tap → PIN input → hash → compare → unlock → render. Highlight the failure branches.

**5. Setup wizard state machine**
4 steps, with transitions, validation gates, and draft-save points. This one is for your benefit too — flaws in setup flows are often revealed by drawing them.

### Required written artifacts

**THREAT-MODEL.md** (one page)
STRIDE-light. What threats did you consider, which are in scope, which are out, what mitigations exist. Keep it tight.

**BENCHMARKS.md**
Numbers for the computation-heavy paths. Measured on a real device, not theoretical.

**BROWSER-COMPAT.md**
What you've tested on (iOS Safari, Chrome Android, desktop Safari, Chrome, Firefox). What you haven't. Known issues by browser.

**DEPENDENCY-INVENTORY.md**
You import from 'react' only — note that. Explicitly call out you have zero third-party runtime dependencies. This is a major security posture win, make sure the auditor notices.

### Optional but high-value

**ERROR-SCENARIOS.md**
A table: error condition → current behavior → ideal behavior → gap. Examples: localStorage full, crypto.subtle unavailable, Firebase rules denial (if applicable), system clock wrong, network offline, two tabs editing simultaneously.

**USER-JOURNEY-RECORDINGS.md**
If you've watched actual kids use it, summarize observations. Even one session transcript is gold — it prevents auditor theorizing about UX problems that aren't real.

---

## 6. What to Do Right Now

In order:

1. **Decide on phased vs. single submission.** Phased is better for quality, single is better for time. Recommend phased if the auditor has capacity.

2. **Write KNOWN-LIMITATIONS.md first.** Before any other doc. Getting this on paper forces you to honestly inventory what's rough — and everything you list there stops being an "audit finding" and becomes "confirmed known, tracked item."

3. **Write DECISIONS.md second.** Specifically the ADRs for streak exclusion, points snapshotting, stable rotation hashing, and PIN approach. These are your strongest defensive documents.

4. **Refactor (or annotate) the single file to match the proposed folder structure.** Even if you don't split the file, add section markers that map to the folder layout.

5. **Write the three critical diagrams** (data flow, state tree, PIN flow). These are faster to produce than you think and dramatically improve audit density.

6. **Decide your threat model explicitly.** Write SECURITY-POSTURE.md. Half of what auditors flag as security issues are scope mismatches, not real problems.

7. **Produce one benchmark run.** Even rough. Measured beats estimated every time.

8. **Only then**: package and submit Phase 1.

---

## What Not to Do

- **Don't oversell test coverage.** If you have 5 tests on logic functions, say so. Don't claim "comprehensive testing."
- **Don't hide the single-file packaging.** Lead with it. Auditors respect directness.
- **Don't list features in marketing language.** "Streak tracking with 80% completion threshold" is clear. "Delightful habit tracking that keeps kids motivated" reads as dodging.
- **Don't send code without diagrams.** Auditors asked to reconstruct architecture from code consistently produce worse findings than auditors handed a diagram.
- **Don't defensively explain every decision.** Some were constraint-driven ("Claude artifact limitation"), some were speed-driven ("solo dev, shipped what worked"). Both are valid. Pretending everything was principled erodes trust.
- **Don't skip KNOWN-LIMITATIONS.md.** This is the cheapest document and the highest leverage.

---

## Expected Outcome by Phase

**After Phase 1**: Auditor validates or challenges your architectural claims, finds correctness bugs in logic layer (expect 2–5), forms an opinion on whether to audit deeply or flag for rearchitecture.

**After Phase 2**: UX/accessibility findings (expect 10–20 items), mobile-specific issues, child-appropriateness commentary.

**After Phase 3**: Strategic roadmap — what to fix before beta, before launch, after launch, and what's acceptable to defer.

If Phase 1 results in a rearchitecture recommendation, do not proceed to Phase 2 with the current shape. Absorb the recommendation and restart.
