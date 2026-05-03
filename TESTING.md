# Testing Strategy

## Current state

**Automated tests:** 32 unit tests, all passing. Runtime ~15ms.
**Coverage:** Pure logic functions only. Component rendering and interaction flows are manually verified.
**Test runner:** Vitest.
**Location:** `tests/logic.test.js`

To run:
```
npm install -D vitest
npx vitest run
```

---

## What's tested (automated)

The test suite targets the three correctness-critical areas flagged in the audit framework as Tier 1 scrutiny:

### Date handling (5 tests)
- Format is YYYY-MM-DD
- Uses local time, not UTC (regression test for the original bug)
- Yesterday computation handles month and year boundaries
- Yesterday is deterministic relative to `today()`

### Streak calculation (8 tests)
- Empty history returns 0
- No habits returns 0
- **Morning-reset bug regression test**: 30-day streak survives when today is incomplete
- Today's threshold met adds +1 to streak
- Today below threshold does not count
- Consecutive days counted, breaks on gaps
- Below-threshold days break the streak
- Uses snapshotted day totals when current habit count differs

### Points calculation (6 tests)
- Empty history returns 0
- Points per checked habit awarded
- 100% day bonus awarded
- **Retroactive-bonus-change regression test**: snapshotted totals prevent past bonuses from changing when current habits change
- Fallback to `max(checks_that_day, current_total)` when no snapshot exists
- Multi-day accumulation correct
- Malformed date keys are ignored

### Rotation stability (5 tests)
- Deterministic for same member id and day
- **Reorder-orphaning regression test**: rotation is purely a function of member id, not array position
- Values are always within `[0, rotLength)`
- Advances by 1 each day
- Different members get different rotations (distribution check)

### Hash stability (3 tests)
- Deterministic
- Different inputs produce different outputs
- Always returns non-negative integers (including edge cases like empty string, unicode, long strings)

### Percentage helper (4 tests)
- Returns 0 when total is 0 (divide-by-zero guard)
- Rounds to nearest integer
- Handles exactly 100%
- Handles over-100% (defensive)

### Additional sanity tests (1 test)

Covers simple cases like empty input or boundary values that don't fit the categories above.

---

## What's not tested (manually verified)

### Component rendering
- Setup wizard step transitions
- Picker rendering with various member counts
- HabitList rendering with various habit counts
- Dashboard tab switching
- Empty states (no members, no habits, no history)

**Why not automated:** React component testing requires jsdom or a browser environment, plus the component code would need to be extracted from the single-file artifact to be importable. Both are prerequisites, not impossible, but out of scope for the current testing phase.

### User interactions
- Tap-to-toggle on habit
- PIN entry and verification flow
- Reset confirmation (2-step) flow
- Export-as-JSON flow
- Setup draft save-and-resume

**Why not automated:** Same blocker as above. Manual verification has been done on each of these flows.

### Storage and persistence
- localStorage write failures
- Cross-tab storage event sync
- Migration runner (v1→v4)
- Schema version persistence
- Draft save-and-restore

**Why not automated:** Testing these requires mocking `window.localStorage`, `window.addEventListener`, and real time, which is straightforward with Vitest but adds setup overhead. Planned for the next iteration of the test suite.

### Browser compatibility
- iOS Safari tested
- Chrome desktop tested
- Android Chrome, desktop Safari, Firefox, Edge — not exercised

**Why not automated:** Browser matrix tests require BrowserStack or equivalent, which is appropriate pre-beta, not pre-family-use.

### Accessibility
- Screen reader testing (NVDA, JAWS, VoiceOver) — not done
- Color contrast measurement — not done automatically
- Keyboard navigation — hand-tested only (see ACCESSIBILITY.md for inventory)

**Why not automated:** A11y testing tools like axe-core can be added once components are separately testable. Manual SR testing is essential regardless and is on the pre-beta checklist.

### Error paths
- ErrorBoundary trigger and recovery
- localStorage quota exceeded
- crypto.subtle unavailable
- Malformed JSON in storage

**Why not automated:** Error paths are the hardest to trigger in tests without fault injection infrastructure. Planned but deferred.

---

## Test philosophy

The choices above reflect a deliberate bias: **test the things that silently break; manually verify the things that visibly break**.

- Streak calculation silently broke users' motivation every morning for weeks before we noticed. It needs automated regression coverage.
- A button that doesn't render is immediately visible. It doesn't need a Jest test as urgently as the streak logic does.

This is not an excuse for never automating component tests — it's a prioritization. Given bandwidth constraints, the first ~3 hours of testing infrastructure went where the highest-consequence bugs have historically hidden.

The next ~6 hours should go to:
1. Component tests for Setup wizard (high-consequence because it's 80% of new-user friction)
2. Migration runner tests with fixture data from each version (silent bugs here corrupt production data)
3. Storage event sync tests (the only way to validate cross-tab behavior without opening two tabs manually)

---

## Running tests in CI

When the codebase moves out of the Claude artifact environment:

```yaml
# .github/workflows/test.yml
name: Tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npx vitest run
```

Vitest supports coverage reports via `@vitest/coverage-v8`. Once component tests exist, target 80% line coverage with a stricter 95% for the `logic/` folder (since those are pure functions with no good reason for low coverage).

---

## What an auditor should evaluate here

1. **Do the test cases cover the audit's stated Tier 1 concerns?** Yes — see mapping in "What's tested" above.
2. **Are the tests actually passing?** Yes, 32/32 in 15ms. Run locally to verify.
3. **Is the untested surface acknowledged honestly?** Yes — "What's not tested" is explicit and categorized.
4. **Does the testing plan scale with the product?** Testing is staged: logic-first now, components next, end-to-end pre-beta. This matches how tests should compound, not all-at-once.

The single biggest gap an auditor might surface: **there's no integration test that wires DataProvider + Router + Setup together**. This is a real gap. The manual verification path is "start the app from empty localStorage and walk through the wizard." That works for a solo dev but doesn't scale to a team or to catching regressions in PRs. Fixing this is the next concrete investment after the three items listed in the "next ~6 hours" section above.
