# daily habits — product roadmap

From family tool → beta → sellable product.

---

## where you are now

You have a working prototype with:
- Real-time sync across devices (Firebase)
- 4-step setup wizard with 70+ habit suggestions
- Daily habit tracking, history, points, streaks, chore rotation
- PIN-gated parent dashboard
- Clean, teen-appropriate aesthetic (DM Serif Display + Sora, muted earth tones)
- Production-grade architecture (DataProvider context, error boundary, accessibility, schema versioning)

This is further along than 95% of app ideas ever get. Most stall at "I should build this." You have a thing people can use.

---

## phase 0 — family use (now)

**Goal:** Make it work for your family for 30 days. Learn what breaks.

**What to track during this phase:**
- What habits get added/removed most? (hint: the default list is probably slightly wrong)
- What's confusing at setup? Any step where someone gives up?
- Does anyone try to "game" the points? What would make it better?
- Does the 7PM nudge feel useful or annoying?
- What do the kids ask for? (reward types, visual tweaks, new features)

**Success metric:** the girls still use it voluntarily at day 30.

**Don't do during this phase:** build more features. Use what you have. Take notes.

---

## phase 1 — private beta (weeks 4–8)

**Goal:** 5–10 other families test it. You learn whether your problem is their problem.

### who to recruit
- ADHD parenting groups (Facebook groups are gold here)
- Friends who've complained about family chaos
- One or two parents of neurotypical kids (to test generalizability)

### how to recruit
- A personal note, not a form. "Hey — I made this for our family and it's been really helpful. Would you try it? No pressure, and I'd love feedback."
- Keep it private. No app store yet. Just a shared Netlify URL with unique FAMILY_IDs.

### what to add before inviting others
- **Firebase Auth** (finally). Right now anyone can read anyone's data if they guess the family ID. For your own family, fine. For strangers, not fine.
  - Email + password minimum. "Sign in with Apple/Google" ideally.
  - Each family has an owner account; owner invites kids via email or one-time code.
- **Onboarding polish.** First screen should say what the app is in 6 words. Not a wall of text.
- **A way to give feedback.** A button in the app → "give feedback" → opens a Google Form. Don't overthink it.
- **A kill switch.** You'll want to push fixes without redeploying. Firebase Remote Config handles this for free.

### what to measure
- Setup completion rate (how many people finish the wizard vs drop off)
- Day 7 retention (still using it a week in)
- Day 30 retention (still using it a month in)
- Habits/family (are people customizing or using defaults?)
- Qualitative: what do they love? what frustrates them?

---

## phase 2 — public beta (months 2–4)

**Goal:** 100–500 families. Validate monetization.

### features needed
- **Proper accounts + billing.** Stripe or RevenueCat (RevenueCat if you plan to ship native apps later).
- **Freemium tiers:**
  - **Free:** 1 family, up to 4 members, default habits only
  - **Family ($4.99/mo or $39/yr):** unlimited members up to 6, full habit library, history, photo rewards
  - **Group ($9.99/mo or $79/yr):** 7+ members, designed for larger families, shared caregivers, organizations
- **Parent/kid auth separation.** Kid accounts can't edit habits or see points of other kids. Currently everything is shared — needs a real permission model.
- **Push notifications that actually work.** Current setInterval is unreliable. Needs Firebase Cloud Messaging + a cloud function scheduled at 7PM per user's timezone.
- **Analytics.** PostHog or Firebase Analytics. Track: signup funnel, setup completion, habit completion rate, streak distribution, churn trigger events.
- **Landing page.** Single page. Video of the app in use. 3 testimonials. One CTA: start free trial.

### distribution
- TikTok is your unfair advantage. ADHD parent TikTok is a real community and they trust people who actually live it.
- Content angle: "I built a habit tracker for my ADHD family after nothing else worked" (the build story IS the marketing)
- Do not run paid ads until you have organic traction. Ads without product-market-fit just burn money.

### pricing intuition
- Family tier feels cheap enough to try without asking a spouse ($5/mo)
- Group tier is deliberately higher to protect family-tier margin and capture organizations/larger households
- Annual discount (~30% off monthly) because families budget annually

---

## phase 3 — app store launch (months 4–8)

**Goal:** Native iOS + Android apps. Sustainable revenue.

### why native (eventually)
- Better notifications (push is a first-class citizen, not fighting against browsers)
- "Add to home screen" friction is real — most families won't do it from a browser
- App Store discovery (people actually search for this)
- Widgets on iOS (home screen habit tracker = huge retention lever)
- Apple Family Sharing integration (subscriptions across kids' devices)

### how to do it without rewriting everything
- **React Native + Expo.** Your existing React code translates ~80%. Native UI lives in a thin layer.
- **Or: ship as a PWA-first iOS app via tools like Capacitor.** Faster but worse feel.
- **Don't hand-code Swift + Kotlin separately.** You're a team of one (for now). Don't duplicate work.

### legal / compliance homework
- **Privacy policy** — required for App Store. A generator like termsfeed.com gets you 80% there.
- **COPPA compliance** — if kids under 13 use it (they will), you need parental consent flows, no ad targeting to kids, limited data collection from kids. This is non-trivial; budget a week.
- **Apple's guidelines on kids apps** — if you market to kids, stricter review.
- **GDPR** — EU users require a data deletion flow, cookie consent, and clear data-use disclosures.
- **Tax nexus** — Stripe handles US sales tax. International requires more care.

### estimated cost to get here
- Firebase (free tier handles first ~1000 families)
- Netlify (free tier is fine until meaningful traffic)
- Apple Developer account ($99/yr)
- Google Play Developer ($25 one-time)
- Domain ($12/yr)
- Privacy policy generator ($10)
- RevenueCat (free until $10k/mo revenue)
- **Total to launch: <$200**

The big cost isn't money — it's time. Plan 10–15 hrs/week for 6 months.

---

## phase 4 — growth & retention (month 8+)

**Goal:** Compounding growth without you grinding content.

### growth levers
- **Referral program.** Give a family 1 free month for each family they invite. Kids love this — they'll text their friends.
- **School partnerships.** ADHD-friendly schools love tools like this. Offer a free "group tier" for the classroom in exchange for a testimonial.
- **Content partnerships.** ADHD coaches, occupational therapists — they already recommend tools. Be their recommendation.
- **Press.** The founder story ("ADHD mom builds for her family") is pitchable to Today Show, parenting blogs, Scary Mommy.

### retention levers
- **Weekly family summary email.** "This week Molly had an 85% completion rate. Maddy's streak is at 6 days." Parents love this.
- **Seasonal habits.** "Back to school" habit packs, summer routines, holiday-specific lists.
- **Milestones.** "30 days of morning routine" → celebratory animation + share card for TikTok.
- **Customization.** Themes, avatars, widget styles. Teens especially love personalization.

---

## your unfair advantages

1. **You're the customer.** You actually have this problem. Every feature decision gets a gut check.
2. **ADHD authenticity.** You can speak to this community in a way a neurotypical founder can't. Don't let a marketing agency write your copy later — your voice IS the brand.
3. **Family feedback loop.** You get real-time signal from your own kids using the app daily. Most founders dream of this.
4. **Teen-friendly design.** Most family task apps look like they were made for 6-year-olds. Yours doesn't. That's a positioning wedge.

---

## things that could kill it

- **Scope creep.** Resist adding calendar, chores-for-pay, chat, social features. Stay ruthlessly focused on "daily habits, kid-friendly, parent-visible."
- **Copying the competition.** Look at Stupendous, Rooster Money, Greenlight, OurHome — they've all built the wrong thing. Your instinct is right; don't dilute it.
- **Launching before you're ready.** Day 30 retention from 10 families is more valuable than 1000 signups that churn at day 7. Go slow, then fast.
- **Burnout.** You have two kids, ADHD, and a life. Build in 2-hour sprints, not 12-hour marathons. Ship small, ship often.

---

## immediate next steps (next 2 weeks)

1. ✅ Deploy current version for your family (this week)
2. ✅ Use it daily, take notes in a doc titled "frustrations" and "delights"
3. ✅ Show it to 2–3 friends informally, watch them click through — don't give them instructions. See where they get stuck.
4. ✅ Keep a list of "someday" features — don't build them yet
5. ✅ Start a simple landing page (even just a "join the beta" form) to build an email list for phase 1

That's it. Protect the prototype. Let it grow legs before you put a saddle on it.
