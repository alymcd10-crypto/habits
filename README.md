# daily habits — deploy guide

A simple, fast habit tracker for families. Single HTML file + service worker = installs as a PWA on any phone.

## What's in this folder

```
Daily Habits.html      ← the app (rename to index.html when deploying)
firebase-config.js     ← paste your Firebase config here for multi-device sync
manifest.json          ← PWA manifest (app name, icons)
sw.js                  ← service worker (offline + installable)
icons/                 ← app icons (192, 512, maskable, apple-touch, favicon)
```

## Step 1 — Set up Firebase (15 min, optional but strongly recommended)

Without Firebase the app still works, but each device has its own data — kids on their own phone won't see what you see.

1. Go to **https://console.firebase.google.com/**
2. Click **Add project**, name it (e.g. "daily-habits-yourname"), accept defaults
3. In the left nav: **Build → Realtime Database → Create Database**
   - Choose your region (the closest one)
   - Start in **test mode** (we'll lock it down in step 4)
4. Click the gear icon → **Project settings**
5. Scroll down to **Your apps**, click the `</>` (web) icon
6. Give it a nickname ("habits"), skip Firebase Hosting for now, click **Register app**
7. Copy the `firebaseConfig` object that appears
8. Open `firebase-config.js` in this folder, paste the values, save

That's it for sync to work.

### Step 1b — Lock down the database (do this before sharing with kids)

Test-mode rules expire after 30 days and are world-readable. Replace them:

In Firebase Console → Realtime Database → **Rules** tab, paste:

```json
{
  "rules": {
    "families": {
      "$code": {
        ".read": "auth != null",
        ".write": "auth != null && newData.child('state/updatedAt').val() > (data.child('state/updatedAt').val() || 0)",
        ".validate": "$code.matches(/^[A-Z2-9]{6}$/)"
      }
    }
  }
}
```

This:
- Requires anonymous auth (the app does this automatically)
- Validates family codes are exactly 6 chars from the safe alphabet
- Prevents stale writes from clobbering newer data

Then enable **Authentication → Sign-in method → Anonymous → Enable**.

## Step 2 — Deploy

The app is just static files. Pick whichever deploy is easiest:

### Option A: Firebase Hosting (recommended if you used Firebase)

```bash
npm install -g firebase-tools
firebase login
cd <this-folder>
firebase init hosting
# - Use existing project, pick the one you made
# - Public directory: . (current directory)
# - Single-page app: Yes
# - Don't overwrite Daily Habits.html

# Rename the entry file so Firebase serves it as the default:
mv "Daily Habits.html" index.html

firebase deploy
```

You'll get a URL like `https://your-project.web.app`. That's the URL kids tap to install.

### Option B: Netlify (drag-and-drop)

1. Rename `Daily Habits.html` to `index.html`
2. Go to https://app.netlify.com/drop
3. Drag this whole folder onto the page
4. Done. You'll get a URL.

### Option C: Vercel

```bash
npm install -g vercel
mv "Daily Habits.html" index.html
vercel
```

## Step 3 — Install on phones

On each phone, open the deployed URL in the default browser:

- **iOS (Safari):** Share button → Add to Home Screen
- **Android (Chrome):** menu (⋮) → Install app / Add to Home screen

The app icon goes on the home screen and opens fullscreen, no browser bar.

### Sharing with kids

1. **You first:** install on your phone, open the app, tap **start a new family**, complete setup. The dashboard will show your 6-character family code.
2. **Each kid:** open the URL on their phone, install, then on the launch screen tap **join with a code** and enter your code.
3. They'll see the same household — habits stay in sync, parent mode requires the PIN.

## Updating

Edit, redeploy. Bump `CACHE` in `sw.js` (e.g. `daily-habits-v1` → `daily-habits-v2`) so the service worker evicts old assets. Users will get the new version on their next launch.

## Troubleshooting

- **"running in offline-only mode" appears on launch:** `firebase-config.js` still has placeholder values. Paste real ones and redeploy.
- **Kids see different data than you:** they joined before you set up Firebase, or they're on a different family code. In parent mode → settings, copy the code; have them tap **leave family** and re-join.
- **Notifications don't fire:** iOS only supports web push in installed PWAs running iOS 16.4+. The in-app evening reminder still works while the app is open.
- **Service worker not updating:** hard-reload (Cmd+Shift+R / Ctrl+Shift+R), or in DevTools → Application → Service Workers → Unregister.

## What's stored where

- **Firebase Realtime DB** (`families/<CODE>/state`): all family data — members, habits, checks, day totals, hashed PIN.
- **Each device's localStorage** (`daily-habits-v5::<CODE>`): a cache of the same state, used when offline.
- **PIN:** SHA-256 hashed with salt before storage. Plaintext PIN never leaves the device.

## Privacy

This app collects no analytics, no telemetry, no third-party trackers. Your family's data goes to your Firebase project (which you own) and nowhere else. If you skip Firebase, data never leaves the device.
