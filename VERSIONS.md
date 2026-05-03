# Versions

**Canonical source of truth: `app/Daily Habits.html`** and the rest of the `app/` folder.

This is the file you deploy. This is the file you edit. This is the file that goes to the App Store eventually.

Everything else in the outputs is either historical or supporting documentation.

---

## What's where

```
outputs/
├── app/                     ← THE APP (deploy this folder)
│   ├── Daily Habits.html    ← rename to index.html when deploying
│   ├── firebase-config.js   ← paste your Firebase config here
│   ├── manifest.json
│   ├── sw.js                ← service worker (offline + installable PWA)
│   ├── icons/               ← all sizes including maskable
│   ├── screenshots/         ← reference for what each screen looks like
│   ├── tests/               ← render-test.js for verifying app shape
│   └── README.md            ← deploy guide for end users
│
├── ARCHITECTURE.md          ← still useful, but partially out of date
├── DECISIONS.md             ← ADR-001 through ADR-012, partially out of date
├── KNOWN-LIMITATIONS.md     ← partially obsolete (several items now resolved by v5)
├── ACCESSIBILITY.md         ← still accurate, palette is similar
├── SECURITY-POSTURE.md      ← needs update for Firebase Auth being added
├── AUDIT-SUBMISSION-FRAMEWORK.md  ← still accurate as audit prep guide
├── TESTING.md               ← still accurate
├── PRODUCT-ROADMAP.md       ← still accurate
├── ONBOARDING-SCRIPT.md     ← still accurate
├── SETUP-GUIDE.md           ← obsolete; use app/README.md instead
├── tests/
│   ├── logic.test.js        ← 50 unit tests, still pass against shared logic
│   └── render-test.js       ← obsolete (was for old family-tasks.html)
├── diagrams/                ← still accurate enough
├── daily-habits.jsx         ← OBSOLETE — earlier React artifact version
└── family-tasks.html        ← OBSOLETE — earlier deploy version
```

---

## What changed in the canonical version (vs. the old `family-tasks.html`)

The version in `app/` is a substantial rewrite. Major differences:

**Architecture:**
- Real React via UMD + Babel-standalone (was hand-rolled vanilla JS)
- Anonymous Firebase auth (was no-auth — anyone with the family code could write)
- Database security rules require `auth != null`
- Database rules also enforce `updatedAt` monotonicity to prevent stale-write clobbering
- Schema v5 (was v2)
- Service worker with cache versioning, network-first for HTML, never intercepts Firebase
- Real maskable icon set + apple-touch-icon
- One-shot deploy folder structure

**Features (new in v5):**
- Vacation/sickness pauses with optional notes
- Quiet hours for the evening nudge (no more 8pm Saturday alerts)
- "Simpler copy" mode for younger readers ("streak" → "days in a row", "points" → "stars")
- Per-kid color picker
- Sound + vibration on check-off (toggleable)
- OS-level share sheet for the family code (Web Share API)
- Members tab in the dashboard (rename, recolor, role-change)
- App is properly installable to home screen, runs fullscreen

**Visual / UX:**
- Fraunces serif (was DM Serif Display) — fixes the "wiggly f" issue
- Inter sans (was Sora)
- New muted color palette — slightly warmer
- Better focus management (focus-visible rings, focused headings on view change)
- Cleaner kid view (color picker prominent, fewer numbers up top for kids)

---

## What was lost / not yet ported

If you cared about any of these from the old `family-tasks.html`, they may need a second pass:

- The "ghost habit" rendering in the day-detail sheet (when a habit was checked then deleted) — needs verification in the v5 code
- Specific copy strings I'd written for kid-empathy edge cases — likely rewritten differently
- The toast-based error surfacing I added in the bug-audit session — replaced or restructured
- Day-total snapshots (`dh_day_totals`) — present in v5 but needs verification that the math matches

---

## Rule of thumb

**If you're deploying:** use `app/`. Ignore everything else.

**If you're reading docs:** start with `ARCHITECTURE.md`, but mentally substitute "Firebase Auth" wherever it says "no auth," and treat the schema sections as describing v4 (the v5 changes are documented above).

**If you're editing code:** edit `app/Daily Habits.html`. Don't touch `daily-habits.jsx` or `family-tasks.html` — they're historical artifacts.
