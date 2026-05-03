# Security Posture

The purpose of this document is to make the security model explicit. Auditors should evaluate the app against this stated model, not against an unwritten ideal.

If you are auditing this codebase and something worries you that isn't addressed here, flag it as a discovery. But also consider whether the threat is in scope — many items are deliberately out of scope for the current deployment context, and flagging them as vulnerabilities would miss the design intent.

---

## Deployment context

- **Single-family use**, local-only storage
- **Web app (PWA)**, deployed via Netlify or served as a Claude artifact
- **No backend**, no network calls after initial page load beyond font/asset fetches
- **Audience**: one family per deployment. Parents and children ages 6–18.
- **Development stage**: personal use and pre-beta. Not yet shipped to external users.

---

## Threat model

### ✅ In scope — the app should resist

**T-1: Child tampers with parent dashboard**
A curious child opens the app, tries to access the parent-only dashboard to see sibling data, modify their own points, or trigger the reset.
**Mitigation:** 4-digit PIN gate (ADR-004). Blocks casual access. Does not block devtools access (acknowledged in L-007).

**T-2: Child accidentally wipes data**
Child reaches the dashboard (either with the PIN, legitimately, or via devtools), clicks the reset button accidentally.
**Mitigation:** Two-step reset requiring typing "RESET" to confirm. Also offers JSON export before the reset confirmation.

**T-3: Data loss from storage exhaustion or quota eviction**
Browser localStorage quota is hit or the browser evicts the app's storage.
**Mitigation:** Storage wrapper has try/catch on every write and logs failures. User can export their data manually via the dashboard. Data size is currently well under quotas.

**T-4: Data corruption via incomplete writes or crashes**
Browser crashes mid-write or tab is killed before debounced writes flush.
**Mitigation:** Writes are debounced to short windows (800ms meta, immediate for checks). Data is structured such that partial state is always a valid superset (never half-updates a record). Worst case: last 800ms of metadata edits are lost, recoverable by redoing them.

**T-5: Input injection (habit labels, member names)**
A user (child or parent) enters a malicious-looking string. Since the app is the only consumer of this data, "malicious" here means breaking the app, not network attacks.
**Mitigation:** All user input is passed through `sanitize()` which trims and caps length at 200 chars. React's auto-escaping prevents XSS in the JSX rendering. Storage uses `JSON.stringify` with standard escaping.

**T-6: Schema corruption across app versions**
User upgrades the app (new version deployed), old localStorage data needs to be readable.
**Mitigation:** Schema version is stored in `KEYS.ver`. `runMigrations()` upgrades old data on app load. Current version is 4.

**T-7: Same-browser cross-tab collisions**
Two tabs of the app open simultaneously, writing to the same localStorage keys, silently clobbering each other.
**Mitigation:** `storage` event listener in DataProvider (added v4). Changes in one tab propagate to other tabs via the browser's cross-tab storage event.

---

### ❌ Out of scope — the app is NOT designed to resist these

**T-8: Network-based adversary**
An attacker on the network who wants to read, tamper with, or deny service to the app.
**Out of scope because:** app is local-only, no backend. The only network traffic is asset fetches at page load (fonts from Google Fonts). We recommend HTTPS deployment (which Netlify provides by default).

**T-9: Malicious same-origin code**
XSS or malicious third-party library that gets access to localStorage.
**Out of scope because:** app has zero runtime dependencies (React is the only import). No third-party scripts, no ads, no analytics, no embedded content. If a future version adds dependencies, this threat re-enters scope and needs review.

**T-10: Devtools bypass of PIN**
A technical user (or a child with technical curiosity) opens devtools and sets `unlocked = true` directly in component state, or reads the hashed PIN from localStorage.
**Out of scope because:** client-side state is inherently inspectable. No client-side protection addresses this. Real protection requires server-side auth, which is the phase-2 plan.

**T-11: Device theft or parental-control evasion**
Device is stolen or a child gets around parental controls to change app state.
**Out of scope because:** this is a device-security concern, not an app concern. The app stores no secrets worth stealing and has no account to compromise.

**T-12: Side-channel attacks**
Timing attacks on PIN verification, power-analysis, cache-timing, etc.
**Out of scope because:** the threat model above does not admit adversaries sophisticated enough for these to matter. PIN verification is fast-path SHA-256, no iteration counter, no constant-time compare — and correctly so: constant-time compare against a hex string is a non-issue when the attacker could just read the hash and brute force it offline in milliseconds.

**T-13: Data exfiltration via clipboard or export abuse**
A child exports the family data via the dashboard's backup feature.
**Out of scope because:** backup is gated by the parent PIN. If a child has gotten past the PIN, they have full access anyway — exfiltration isn't the bottleneck.

**T-14: Physical-device shoulder-surfing of PIN**
A child watches a parent enter the PIN and memorizes it.
**Out of scope because:** this is a physical-world concern. Mitigation is parent behavior (enter PIN out of sight), not app code.

**T-15: Supply-chain attack on React or Google Fonts**
The React CDN or Google Fonts CDN serves malicious code.
**Out of scope because:** we trust these providers for this deployment context. If we move to a dependency-inventoried production environment, this threat joins scope and we'd consider pinning, SRI hashes, and self-hosting.

---

## Data handling

### What data the app stores

All data is stored in the browser's localStorage, keyed under the `dh_` prefix.

| Key | Contents | Sensitivity |
|---|---|---|
| `dh_members` | Array of `{id, name, role}` | Names only, no PII |
| `dh_kidH`, `dh_parentH` | Habit lists by category | User-defined, no PII unless user adds it |
| `dh_rot` | Rotation chores | Same |
| `dh_checks` | Daily check-off state by member id | Behavioral data — sensitive in aggregate |
| `dh_day_totals` | Daily habit count snapshots | Non-sensitive |
| `dh_who` | Currently selected member name | Transient |
| `dh_setup` | Boolean: has setup completed | Non-sensitive |
| `dh_pin` | SHA-256 hash of 4-digit PIN | Partially sensitive (see ADR-004) |
| `dh_ver` | Schema version integer | Non-sensitive |
| `dh_setup_draft` | In-progress setup wizard state (no PIN) | See ADR-010 |

### What data the app does NOT store

- No email, phone, address, date of birth
- No external account linkages
- No photos or uploaded media
- No location data
- No device identifiers
- No analytics data, page-view counts, or behavioral events sent anywhere
- No payment information
- No chat or message history

### What data the app transmits

Nothing, after the initial page load. All family data stays in the browser. The only outbound requests are:

1. Font files from `fonts.googleapis.com` on page load
2. React and other vendor bundles from the app's host (Netlify/Claude artifact)
3. Nothing else

---

## Security-adjacent design choices

### Why no analytics

Deliberate. Analytics would require telemetry infrastructure, consent UX, and privacy policy complexity. We've chosen to defer all of this until we actually need the data. This has downstream implications (no visibility into real user behavior, documented in L-027).

### Why no user accounts

Deliberate, documented in ADR-008. Single-family deployments don't need accounts. The phase-2 roadmap explicitly introduces Firebase Auth when multi-device sync becomes necessary.

### Why no server-side anything

Deliberate, documented in ADR-001. The app is designed as a local-first PWA. Adding a server expands the threat surface substantially (network adversaries join scope, server compromise becomes possible, data breach becomes possible, all of this requires privacy policy disclosures and breach notification infrastructure).

### Why the PIN hash approach is what it is

Documented in ADR-004. Short version: the PIN is friction, not security. Making it "more secure" without addressing the devtools bypass would be security theater.

---

## Known residual risks

Listed honestly. None of these are show-stoppers for the current deployment context, but they should be re-evaluated when the deployment context changes.

### R-1: Shared devices
Multiple family members using the same device and same browser share the same localStorage. The app's "who is currently active" state (`dh_who`) is a single value, not per-member. A child could theoretically see another child's data if they tap through quickly enough. Mitigation is weak: the app is designed for honest use within a family, not adversarial use.

### R-2: Browser eviction
iOS Safari aggressively evicts localStorage for infrequently-used web apps (7 days without user interaction = potential eviction). A family that doesn't use the app for a week and a half could lose all data. No mitigation in v1. Future versions will offer cloud sync as the durability answer.

### R-3: Multiple browsers on the same device
Safari and Chrome on the same phone have separate localStorage. A family that uses both browsers has two disconnected instances. No mitigation — user must pick one browser.

### R-4: Export file security
The JSON export (backup feature) contains all family data in plaintext. Where the user saves this file is their responsibility. We do not encrypt the export.

### R-5: No audit log
There's no record of who did what, when. A parent can't see "kid A checked off X at 2pm." This is by design — executive-functioning support, not surveillance. Acknowledged as a limitation for users who want more visibility.

---

## Pre-beta security checklist

Before any external user (beyond the original family) uses this app, the following must be addressed:

- [ ] Resolve L-017 (screen reader testing) — security considerations for assistive technologies
- [ ] Resolve L-018 (contrast) — accessibility is a safety issue for visual differences
- [ ] Add telemetry (L-026) — can't respond to security issues you can't detect
- [ ] Write a privacy policy matching the "Data handling" section above
- [ ] Add explicit consent UX if any analytics are added
- [ ] Review and harden the Firebase security rules (documented separately in `firebase-rules.json`) before any backend migration
- [ ] Add Subresource Integrity (SRI) to font and vendor CDN loads
- [ ] Set a Content Security Policy header via Netlify
- [ ] Consider pinning React to a specific version with integrity hash

---

## If you find a vulnerability

Email the project maintainer. Do not open a public issue.

If the vulnerability is in scope per the above threat model and not already listed in R-1 through R-5, we'll treat it as a real finding and prioritize it according to its severity. If it's out of scope, we'll still thank you and document it here, but we won't necessarily fix it.
