// daily habits — firebase config
// Replace the placeholder values below with your actual Firebase project config.
//
// HOW TO GET THESE VALUES:
//   1. Go to https://console.firebase.google.com/
//   2. Create a new project (or open an existing one)
//   3. Build → Realtime Database → Create database (start in test mode for now)
//   4. Project Settings (gear icon) → Your apps → Add Web app (</> icon)
//   5. Copy the config object that appears
//   6. Paste the values below
//
// IF YOU LEAVE THESE AS PLACEHOLDERS:
//   The app still works — it just runs in single-device mode (localStorage only).
//   No multi-device sync between phones. This is fine for testing.

window.FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  databaseURL: "https://YOUR_PROJECT-default-rtdb.firebaseio.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};

// Detect whether the config has been filled in.
window.HAS_FIREBASE_CONFIG = !Object.values(window.FIREBASE_CONFIG).some(
  (v) => typeof v === "string" && v.startsWith("YOUR_")
);
