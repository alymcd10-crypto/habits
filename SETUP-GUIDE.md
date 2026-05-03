# daily habits — setup guide

A step-by-step walkthrough to get the app live on your family's phones.
Total time: about 10–15 minutes.

---

## what you'll do

1. Create a free Firebase project (for cross-device sync)
2. Paste config values into `family-tasks.html`
3. Deploy to Netlify (drag-and-drop, free)
4. Add to home screen on each phone
5. Lock down the database with security rules

---

## part 1 — firebase (5 min)

### step 1: create a project
1. Go to [console.firebase.google.com](https://console.firebase.google.com)
2. Click **Add project** → give it a name like `daily-habits-family` → Continue
3. When asked about Google Analytics: you can leave it on or off, it doesn't affect the app. Continue.
4. Wait ~30 seconds for the project to be created

### step 2: add a web app
1. On your project dashboard, click the **web icon** `</>` ("Add an app to get started")
2. Nickname: `daily habits web` → click **Register app**
3. You'll see a code snippet with a `firebaseConfig` object — **keep this tab open**, you'll need these values

### step 3: enable the realtime database
1. In the left sidebar: **Build → Realtime Database**
2. Click **Create Database**
3. Location: pick one near you (e.g., `us-central1`)
4. Start in **test mode** for now (we'll lock it down later) → Enable

### step 4: paste your config
1. Open `family-tasks.html` in any text editor (TextEdit, Notepad, VS Code)
2. Near the top you'll see the `FIREBASE_CONFIG` block:
   ```js
   const FIREBASE_CONFIG = {
     apiKey: "YOUR_API_KEY_HERE",
     authDomain: "YOUR_PROJECT.firebaseapp.com",
     databaseURL: "https://YOUR_PROJECT-default-rtdb.firebaseio.com",
     ...
   };
   ```
3. Replace each value with the matching one from the Firebase tab. That's the only thing you need to edit — family codes are generated automatically by the app now, so you don't need to set `FAMILY_ID` manually.

### step 5: rename the file
Rename `family-tasks.html` → `index.html` so Netlify serves it automatically.

---

## part 2 — netlify (3 min)

1. Go to [app.netlify.com/drop](https://app.netlify.com/drop)
2. Drag the folder containing `index.html` and `manifest.json` onto the page
3. You'll get a URL like `https://stellar-panda-abc123.netlify.app`
4. (Optional) Sign up and rename the site to something memorable like `smith-daily-habits.netlify.app`

---

## part 3 — connect every phone (2 min per phone)

### on your phone (set it up first)
1. Open the Netlify URL in Safari (iPhone) or Chrome (Android)
2. You'll see a screen asking to **create a new family** or **join an existing family**. Tap **create a new family**.
3. The app will show you a 6-character code (e.g., `K7FJM2`). **Write this down or screenshot it** — you'll need it for the kids' phones.
4. Walk through the 4-step setup wizard: family → habits → rotation → PIN
5. **Add to home screen:**
   - **iPhone:** tap the share icon (box with arrow up) → "Add to Home Screen"
   - **Android:** tap the three-dot menu → "Add to Home Screen"

### on the kids' phones
1. Open the same Netlify URL in their browser
2. On the create-or-join screen, tap **join an existing family**
3. Enter the 6-character code you wrote down
4. The app should sync up immediately — they'll see the family setup you did on your phone
5. Add to home screen the same way

> 💡 **Lost the code?** Open your own app → tap your name → enter PIN → dashboard → edit tab. The code is displayed under "FAMILY CODE" with a copy button.

> 💡 **Tip:** Do the Firebase config step on your computer, then just share the URL and your family code to the kids. They won't see the config screen because you already set it up.

---

## part 4 — lock down the database (important!)

Test mode expires after 30 days. Before then, replace the rules:

1. Firebase console → **Realtime Database → Rules** tab
2. Paste the contents of `firebase-rules.json`
3. Click **Publish**

This restricts data to the `families` path only, validates dates and habit values, and caps family ID length — still simple, but much safer than wide-open test mode.

---

## part 5 — daily use

- **Kids:** open the app → tap their name → check off habits throughout the day
- **You:** open the app → tap your name → enter your 4-digit PIN → dashboard
- **Tasks reset at midnight automatically** (tracked by date)
- **Streaks** count consecutive days at 80%+ completion
- **Points** accumulate: 5 per task, 20 bonus for a 100% day

---

## troubleshooting

**"setup required" screen appears on the live site**
→ Firebase config still has placeholder values. Re-check `family-tasks.html` — every `YOUR_*` must be replaced.

**"Permission denied" errors in the console**
→ You're past 30 days and test mode expired. Paste the security rules from `firebase-rules.json`.

**Kids' phones show different data than yours**
→ Each device has its own stored family code. On each kid's phone, open the dashboard → edit tab → "leave family on this device" → re-enter with the correct code.

**Kid's phone says "no family found with that code"**
→ Double-check the code with the parent — codes are 6 characters, no zeros, no ones. Also make sure the parent has completed the setup wizard on their phone first (kids can only join after setup is complete).

**Family code screen keeps appearing on the kid's phone**
→ Their browser cleared localStorage (happens on iOS after 7 days of non-use). Just have them rejoin with the code.

**Changes aren't syncing**
→ Refresh the page on the phone. If still broken, check Firebase console → Realtime Database — is the data there under `families/YOUR-CODE`?

**"Can't add to home screen"**
→ On iPhone, make sure you're using Safari, not Chrome. Chrome on iOS can't add PWAs to the home screen.

---

## what's next

When you're ready to expand, these are the natural next steps (in the roadmap doc):
- Firebase Auth (real accounts so family codes become passwordless invites instead of the only barrier)
- Push notifications via Firebase Cloud Messaging
- Analytics to see what habits are working
- A landing page to share with other families

Enjoy it!
