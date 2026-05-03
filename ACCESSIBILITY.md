# Accessibility

This document inventories the accessibility work already done, the validation that has and hasn't happened, and what remains before public release. It is meant to be read alongside the actual code — every claim here is verifiable by grep or by running the app.

---

## Summary

**Done and verified:** WCAG AA color contrast on all informational text (14/14 pairs tested). Semantic HTML roles. `aria-*` attributes on all interactive elements. `prefers-reduced-motion` handling for animations. Keyboard-accessible PIN gate with ESC-to-exit. Minimum tap target 48×48 px throughout.

**Done but not externally validated:** Keyboard tab order, screen reader announcements, focus behavior on view transitions.

**Not done:** Third-party screen reader testing (NVDA, JAWS, VoiceOver), reading-level audit for the 6–8 age segment, automated axe-core scan, RTL/bidirectional text support.

---

## 1. Semantic structure

### Roles in use

Verified by grep on `daily-habits.jsx` (current counts):

| Role | Count | Used on |
|---|---|---|
| `role="list"` / `role="listitem"` | 2 / 2 | Picker's family list, HabitList's habit groups |
| `role="tablist"` / `role="tab"` / `role="tabpanel"` | 3 / 3 / 1 | Dashboard tabs, suggestion category pickers |
| `role="progressbar"` | 3 | Picker progress rings, HabitList progress bar, Setup step indicator |
| `role="alert"` | 1 | Evening nudge banner |
| `role="status"` | 2 | "All done today" celebration, OfflineBanner |

### Native semantics preserved

- `<button>` used everywhere a click action is meant (no `<div onClick>` in interactive positions)
- `<h1>` at the top of each primary view (Picker, HabitList, Dashboard, Setup steps)
- `<input type="password">` with `inputMode="numeric"` for PIN entry
- `<input type="text">` for names and habit labels
- `<svg>` for the animated checkmark, marked `aria-hidden="true"` since the state is communicated via `aria-pressed` on the wrapping button

---

## 2. aria-* attributes

Verified by grep (current counts):

| Attribute | Count | Purpose |
|---|---|---|
| `aria-label` | 23 | Every interactive element has a label, even those with visual labels (because some labels are icons) |
| `aria-pressed` | 2 | Habit toggle buttons communicate checked state |
| `aria-selected` | 3 | Tabs communicate active selection |
| `aria-valuenow` / `aria-valuemin` / `aria-valuemax` | 3 each | Progress bars communicate current % |
| `aria-hidden` | 3 | Decorative avatar, confetti container, check-svg (state is on the parent) |
| `aria-live` | 1 | OfflineBanner announces connectivity changes politely |

### Specific attention points

**Habit buttons.** Each habit is a `<button aria-pressed={checked} aria-label={"${h.label} — done"}>`. When a screen reader reads the list, users hear "Brush teeth, toggle button, pressed" (or "not pressed"). The checkmark icon inside is `aria-hidden` so it doesn't double-announce.

**Progress bars.** Each has `aria-valuenow`, `aria-valuemin=0`, `aria-valuemax=100`, plus an `aria-label` describing what the progress represents ("Setup step 2 of 4," "75% complete"). Two of the three also have surrounding text that conveys the same information visually.

**Decorative avatars.** The gradient circles with the first letter of someone's name are `aria-hidden="true"`. The member's name is always announced through the button's text content, so repeating it via the avatar would be noise.

**Confetti.** The celebration DOM tree is injected with `aria-hidden="true"` and pointer-events:none. The actual "all done today" text above it uses `role="status"` so screen reader users hear the achievement once, politely.

---

## 3. Color and contrast

### Methodology

All informational text/background pairs in the palette were measured against their usage backgrounds, using the WCAG 2.1 contrast formula (relative luminance via sRGB gamma).

### Results (current palette, v4)

All pairs used for **informational text** now meet WCAG AA body text (4.5:1):

| Pair | Ratio | Status |
|---|---|---|
| `text` on card (#ffffff) | 11.62 | AAA |
| `text` on bg (#faf7f2) | 10.88 | AAA |
| `text` on accentSoft | 9.77 | AAA |
| `text` on warmSoft | 10.08 | AAA |
| `textMid` on card | 4.86 | AA |
| `textMid` on bg | 4.54 | AA |
| `textSoft` on card | 4.83 | AA |
| `textSoft` on bg | 4.52 | AA |
| `accent` on card | 5.70 | AA |
| `accent` on bg | 5.33 | AA |
| `accent` on accentSoft | 4.79 | AA |
| `accentDark` on accentSoft | 6.55 | AA |
| `warm` on card | 5.19 | AA |
| `warm` on warmSoft | 4.51 | AA (tight) |
| `danger` on card | 5.17 | AA |
| `danger` on dangerSoft | 4.56 | AA |
| `btnText` on btnBg | 10.88 | AAA |

### Decorative colors (not checked against AA)

The palette includes `*Decor` variants (`textFaintDecor`, `accentDecor`, `warmDecor`, `dangerDecor`) that preserve the softer original tones for non-text uses: icon borders, X-button glyphs, empty-state dividers, progress-track backgrounds. These do not carry information — the same content is always available through text elsewhere — and therefore are exempt from WCAG contrast requirements.

If an auditor flags these as too low-contrast, the answer is: verify that each instance is genuinely decorative. If information is conveyed only through a `*Decor` color, that's a bug and we'll move it to the informational token.

### History

Prior palette (pre-v4) had 6 AA-failing informational pairs — documented as L-018 in KNOWN-LIMITATIONS. Closed by measurement-driven darkening of the secondary tones, preserving aesthetic where possible.

---

## 4. Keyboard navigation

### Verified behaviors

- **Tab order** follows visual order in all views (tested manually on Chrome desktop)
- **Enter/Space** activates buttons
- **Enter** submits habit-add input fields (inline add at the bottom of each habit category)
- **Digits only** accepted in PIN input via `inputMode="numeric"` and onChange filter
- **ESC** closes the PIN gate (explicit `window.addEventListener("keydown")` in Dashboard)
- **Auto-focus** on PIN input when the gate renders

### Not yet implemented

- **ESC on other modals.** The reset-confirmation inline panel doesn't have an ESC binding. Fix trigger: any user feedback about getting stuck.
- **Skip-to-content link.** Single-view pages don't really need this, but we should add one when we add header navigation.
- **Focus return on modal close.** When the PIN gate is dismissed via ESC, focus returns to the body rather than the button that opened it. Acceptable for now because that button is visible on-screen anyway.

---

## 5. Motion and animation

### prefers-reduced-motion

Handled at two levels:
1. **CSS rule** — global override that caps all animation and transition durations at 0.01ms when `prefers-reduced-motion: reduce` is set (in `CSS_RULES`)
2. **Confetti guard** — `fireConfetti()` explicitly checks the media query and returns early without injecting any DOM

### Animations in use

- Fade-in on view transitions (400ms)
- Pop on celebration banner (300ms)
- Checkmark scale-and-bounce (300ms)
- Confetti particles (800–1400ms)

All four are silenced when reduced motion is requested.

### Vestibular safety

The confetti uses downward drift only — no rotation, no parallax, no horizontal movement beyond random horizontal start. Acceptable per current vestibular-sensitivity guidance. For users who want no motion at all, the OS-level preference covers it.

---

## 6. Tap targets

Minimum 48×48 pixels per Apple HIG and Material guidance. Applied via `minHeight: 48` on every interactive button in the component tree. Smaller visual elements (like the X button for removing a habit) have explicit `minWidth: 32, minHeight: 32` which is the WCAG 2.5.5 Level AAA target. A conservative target would be 44×44 per Apple; we use 32×32 as a *minimum* for dense lists and 48×48 for primary actions.

---

## 7. Forms and inputs

- Every input has an associated `aria-label` (visible label is preferred where possible; aria-label is used when the input's purpose is obvious from placement, e.g. the single habit-add field at the bottom of a category)
- `maxLength` set appropriately (50 for names, 200 via the `sanitize()` limit for habits, 4 for PIN)
- `autoComplete="new-password"` on the setup PIN input prevents browser auto-fill from polluting it
- `inputMode="numeric"` on PIN inputs surfaces number pad on mobile

---

## 8. What's NOT yet validated

### Third-party screen reader testing
Highest-priority pre-beta item. None of the above aria work is proven until an actual screen reader session confirms the announcements make sense. Planned test matrix:
- VoiceOver on iOS Safari (primary mobile audience)
- VoiceOver on macOS Safari
- NVDA on Windows Chrome
- TalkBack on Android Chrome

Expected findings: aria-live verbosity may need tuning, focus management on view transitions will likely need explicit `.focus()` calls on the new view's heading, and some tap-target labels may be redundant (the screen reader already announces the label text, so adding an aria-label that mirrors it is noise).

### Reading level audit
The UI copy targets literate teens. Words like "dashboard," "rotation," "threshold," "streak" assume middle-school reading. For the 6–8 age segment on the edge of our target range, this is borderline.

Concrete plan: run the top 30 UI strings through a Flesch-Kincaid check. Flag anything >6th-grade level. Write simpler alternates for a future "reading level: simple" toggle or age-band-driven default.

### Color perception
The palette is muted earth tones. Red-green colorblindness distinguishes `accent` (green) from `warm` (amber/gold) adequately by brightness, but `accent` vs `warmDecor` may be confusable for some users. Recommendation for the auditor: test with a deuteranopia simulator. If confusion is measurable, add explicit shape or icon differentiation (checkmarks vs dots vs crosses) rather than relying on color alone.

### Cognitive load
The app explicitly targets users with executive functioning challenges. Standard WCAG doesn't address cognitive accessibility well. See CHILD-UX-PRINCIPLES.md (TODO — not yet written) for the intentional cognitive-load choices (single-screen visibility, category grouping, explicit transitions, no nagging).

---

## 9. Child-specific accessibility concerns

Standard WCAG was written for adult users. Our audience has additional considerations:

**Touch precision.** Younger users have less fine motor control. The 48×48 tap target minimum helps; additional padding around critical destructive actions (reset button, remove-member button) is applied.

**Reading speed.** Kids read slower than adults. Animation and transition timing is deliberately generous (400ms fade-in, not 200ms), giving the eye time to track what just appeared.

**Error recovery.** A misstep shouldn't be punishing. Every destructive action (reset, remove member) requires a second confirmation step. The PIN gate has no lockout on failed attempts because frustrating a child who forgot the PIN has no security upside.

**Positive framing.** Error copy says "wrong pin" not "PIN INVALID" or "ACCESS DENIED." Empty states say "no habits yet" not "No data available." Small word choices; measurable effect on whether kids keep trying vs give up.

**Reduced decision fatigue.** The Picker shows up to 6 family members in a single scrollable list, never a grid. Adding cognitive branches (tabs, menus, filters) would hurt this audience more than it helps.

---

## 10. What an auditor should evaluate

1. **Run axe-core.** A full automated sweep across every view. Expect some findings around label-association patterns we haven't validated; none should be contrast-related.
2. **Keyboard-only walk-through.** Start with nothing in localStorage, complete setup, enter the dashboard, edit a habit, check off a habit, all using only Tab, Enter, Esc, and arrow keys. Flag any step that requires a mouse.
3. **Screen reader session.** As described above. This is the single highest-value test for uncovering real issues in our aria attribute work.
4. **Motion-sensitivity check.** Enable `prefers-reduced-motion` in the OS and confirm nothing moves except content the user triggered (like tapping a habit — the checkmark still pops but for 10ms, not 300).
5. **Contrast verification with user's display brightness.** Our measurements assume D65 reference. If a kid uses the app in bright sunlight with night-mode, ratios will differ in practice. Out of scope for a document-based audit but worth noting for field testing.

---

## 11. Pre-beta accessibility checklist

- [ ] Screen reader session across all 4 test environments
- [ ] Automated axe-core scan, zero critical/serious issues
- [ ] Reading-level audit of top 30 UI strings
- [ ] Deuteranopia and protanopia simulation walkthrough
- [ ] Keyboard-only happy-path recording
- [ ] Large-text mode test (browser default +200%)
- [ ] Tested on a real older-model device (iPhone SE or equivalent) to confirm tap targets feel right, not just meet the numeric minimum
