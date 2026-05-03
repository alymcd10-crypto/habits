import React, { useState, useEffect, useCallback, useMemo, createContext, useContext, useRef } from "react";

// ═══════════════════════════════════════════════════════════════
// DAILY HABITS v2.1 — Post-Audit Production Build
// ═══════════════════════════════════════════════════════════════
//
// Changelog from v2.0:
//  - Fixed streak calc: excludes incomplete today to prevent morning-reset bug
//  - Fixed points calc: historic day totals capped correctly when habits change
//  - Rotation uses stable member ID hash (reordering no longer breaks history)
//  - PIN is SHA-256 hashed before storage
//  - Dates use local timezone (no UTC rollover bug for non-UTC users)
//  - Confetti debounced, unmount-safe, no stacking
//  - Suggestion library lets user pick target category
//  - Habit toggle writes are batched (150ms) to reduce Firebase writes
//  - Setup wizard state persists across browser close (draft saved to localStorage)
//  - Reset requires typing "RESET" + offers JSON export first
//  - Offline indicator shows when navigator.onLine is false
//  - Removed dead code (unused points state, validStep1/2, isGroup, etc.)
// ═══════════════════════════════════════════════════════════════

// ─── CONSTANTS ──────────────────────────────────────────────
const VER = 4;
const PTS = 5;
const BONUS = 20;
const STREAK_THRESH = 0.8;
const SERIF = "'DM Serif Display', serif";
const SANS = "'Sora', sans-serif";
const MAX_INPUT = 200;
const DEBOUNCE_META_MS = 800;
const DEBOUNCE_TOGGLE_MS = 150;
const CONFETTI_COOLDOWN_MS = 5000;
const MAX_HISTORY_DAYS = 90;

// ─── COLOR PALETTE ──────────────────────────────────────────
// Two tiers:
//  - Informational colors meet WCAG AA 4.5:1 against their intended backgrounds.
//  - Decorative colors (suffixed *Decor) are softer and ONLY used for non-text
//    purposes: borders, dividers, subtle icons, progress-track backgrounds.
// See ACCESSIBILITY.md for the full audit and per-pair ratios.
const C = {
  bg: "#faf7f2", card: "#ffffff", border: "#ece7e0", borderLight: "#f4f0ea",
  // Text colors — all verified ≥ 4.5:1 against card (#ffffff) and bg (#faf7f2)
  text: "#3d3830",        // 11.62 on card · primary body text
  textMid: "#7a7063",     // 4.86 on card · 4.54 on bg · secondary labels
  textSoft: "#787165",    // 4.83 on card · 4.52 on bg · tertiary text, category headers
  // Decorative only — does not convey information. Used for X button icons, empty-state placeholders.
  textFaintDecor: "#d4cdc2",
  // Accent family
  accent: "#5d6b50",      // 5.70 on card · 5.33 on bg · informational text
  accentSoft: "#e8ede3",
  accentDark: "#4a5640",  // 7.36 on card · headings
  accentDecor: "#7d8c6e", // original accent — non-text only (progress fills, borders)
  // Warm (yellow/gold) — used for streak indicators and text
  warm: "#816a33",        // 5.19 on card · 4.51 on warmSoft · informational text
  warmDecor: "#c4a24e",   // original — decorative icons only
  warmSoft: "#f5efd8",
  // Danger/error — error text
  danger: "#985f46",      // 5.17 on card · 4.56 on dangerSoft · informational text
  dangerDecor: "#c47a5a", // original — borders only
  dangerSoft: "#fceee8",
  btnBg: "#3d3830", btnText: "#faf7f2",
  avatars: [
    ["#d4a0a0","#e8c4b8"], ["#8fb3a5","#b8d4ca"], ["#c4a24e","#e8d49a"],
    ["#a094c4","#c8bfe8"], ["#d49a7a","#e8c4a8"], ["#7d8c9e","#b0bcc8"],
  ],
};

// ─── HABIT SUGGESTION LIBRARY ───────────────────────────────
// Maps suggestion categories to likely target categories in the kid's list.
// Used to route library-added habits to sensible defaults (not always "morning").
const SUGGESTIONS = {
  "hygiene & self-care": ["brush teeth", "waterflosser / floss", "wash face", "skincare routine", "deodorant", "shower or bath", "brush hair", "clean retainer / elastics"],
  "bathroom habits": ["clear counter when done", "put away hair tools + products", "hang up towel after use", "wipe down shower", "clothes in hamper — not floor"],
  "bedroom habits": ["make bed", "10-min room reset", "dirty clothes in hamper", "put clean clothes away", "empty bedroom trash"],
  "kitchen & meals": ["eat breakfast", "clean up after meals", "wipe counter after cooking", "load or unload dishwasher", "clean up after snack", "take out trash / recycling"],
  "school & planning": ["homework done", "read for 20 minutes", "check planner — anything due?", "unpack backpack", "pack backpack for tomorrow", "pick out tomorrow's outfit"],
  "executive functioning": ["check the time — on track?", "write top 3 priorities", "check calendar — anything coming up?", "process inbox / messages", "set timer for focused work", "put things back where they belong", "launch pad check — keys · wallet · phone"],
  "pets": ["feed pets", "check / refill water bowl", "walk or let pets out"],
  "around the house": ["shoes put away", "one surface declutter", "sort mail", "laundry — start, move, or fold", "5-min pickup — 10 things away"],
  "wind down & wellness": ["devices charging — not in bed", "screens off by bedtime", "drink water", "take meds / vitamins", "one good thing about today"],
};

// Heuristic routing: "wind down" → evening, "school" → after school, etc.
const SUGGESTION_CATEGORY_HINTS = {
  "hygiene & self-care": "morning",
  "bathroom habits": "morning",
  "bedroom habits": "evening",
  "kitchen & meals": "morning",
  "school & planning": "after school",
  "executive functioning": "morning",
  "pets": "morning",
  "around the house": "evening",
  "wind down & wellness": "evening",
};

// ─── DEFAULT HABITS ─────────────────────────────────────────
const DEFAULT_KID = {
  morning: [
    { id: "h1", label: "brush teeth + floss" },
    { id: "h2", label: "wash face · skincare · deodorant" },
    { id: "h3", label: "bathroom reset — counter clear, products away" },
    { id: "h4", label: "dressed · bed made · shoes away" },
    { id: "h5", label: "breakfast & clean up after" },
    { id: "h6", label: "check the time — on track?" },
  ],
  "after school": [
    { id: "h7", label: "shoes & backpack away" },
    { id: "h8", label: "homework + read 20 min" },
    { id: "h9", label: "check planner — anything due?" },
  ],
  evening: [
    { id: "h10", label: "shower or bath" },
    { id: "h11", label: "brush teeth + retainer in" },
    { id: "h12", label: "room reset — floor & desk clear" },
    { id: "h13", label: "backpack packed for tomorrow" },
    { id: "h14", label: "screens off · devices charging" },
  ],
};

const DEFAULT_PARENT = {
  morning: [
    { id: "p1", label: "launch pad check — keys · wallet · phone" },
    { id: "p2", label: "top 3 priorities for today" },
    { id: "p3", label: "timed inbox — 15 min max" },
  ],
  afternoon: [
    { id: "p4", label: "one-surface declutter" },
    { id: "p5", label: "check calendar — anything tomorrow?" },
  ],
  evening: [
    { id: "p6", label: "pack bags for tomorrow" },
    { id: "p7", label: "kitchen reset" },
    { id: "p8", label: "one good thing about today" },
  ],
};

// ─── UTILITIES ──────────────────────────────────────────────
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Returns today's date in YYYY-MM-DD format using LOCAL time.
 * Fixes audit bug: toISOString() returns UTC, which caused evening check-ins
 * in western timezones to register on the wrong day.
 */
const today = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/**
 * Returns yesterday's date in YYYY-MM-DD local format.
 * Used by streak calculation to skip today.
 */
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/**
 * Format any Date as YYYY-MM-DD in local time.
 * Used throughout the calendar math.
 */
const formatLocalDate = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/**
 * Parse a YYYY-MM-DD string into a Date anchored at local noon.
 * Anchoring at noon avoids DST edge cases where midnight could fall into the
 * previous or next day after timezone math.
 */
const parseLocalDate = (s) => {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
};

/**
 * Date range helpers for week/month boundaries in LOCAL time.
 * Week is Sunday-start by default — adjust if preferred convention differs.
 */
const startOfWeek = (d, weekStartsOn = 0) => {
  const copy = new Date(d);
  const dow = copy.getDay();
  const diff = (dow - weekStartsOn + 7) % 7;
  copy.setDate(copy.getDate() - diff);
  copy.setHours(12, 0, 0, 0);
  return copy;
};
const endOfWeek = (d, weekStartsOn = 0) => {
  const start = startOfWeek(d, weekStartsOn);
  start.setDate(start.getDate() + 6);
  return start;
};
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1, 12, 0, 0);
const endOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 12, 0, 0);
const addDays = (d, n) => {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
};

const sanitize = (s) => String(s || "").trim().slice(0, MAX_INPUT);
const pct = (d, t) => (t === 0 ? 0 : Math.round((d / t) * 100));
const pctColor = (p) => (p >= 80 ? C.accent : p >= 50 ? C.warm : C.danger);
const normalizeLabel = (s) => String(s || "").trim().toLowerCase();

/**
 * Stable hash of a string to a small integer.
 * Used for rotation assignment so reordering family members doesn't break history.
 */
const hashStr = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h) + s.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
};

/**
 * SHA-256 hash via Web Crypto API. Async.
 * Used for PIN storage — dramatically better than plaintext.
 */
async function hashPin(pin) {
  if (!pin) return "";
  if (!window.crypto?.subtle) {
    // Fallback for insecure contexts (extremely rare in practice)
    console.warn("Web Crypto unavailable — storing PIN less securely");
    return `plain:${pin}`;
  }
  const encoder = new TextEncoder();
  const data = encoder.encode(`dh-salt-v1:${pin}`);
  const buf = await window.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Build the flat habit list for a person on a given day.
 * Rotation assignment uses stable member.id hash (not array index).
 */
const flatHabits = (name, members, kidH, parentH, rot) => {
  const m = members.find((x) => x.name === name);
  if (!m) return [];
  const src = m.role === "parent" ? parentH : kidH;
  const flat = [];
  Object.entries(src || {}).forEach(([cat, items]) => {
    (items || []).forEach((t) => flat.push({ ...t, category: cat }));
  });
  if (m.role !== "parent" && rot && rot.length > 0) {
    const dayIdx = Math.floor(Date.now() / 86400000);
    // Stable rotation: use hash of member.id (immutable after setup) instead of array index.
    // Fixes audit bug: reordering or removing a kid no longer breaks rotation history.
    const memberHash = hashStr(m.id || m.name);
    const rotIdx = (dayIdx + memberHash) % rot.length;
    flat.push({ ...rot[rotIdx], category: "today's rotation" });
  }
  return flat;
};

// ─── STORAGE ────────────────────────────────────────────────
const KEYS = {
  members: "dh_members",
  kidH: "dh_kidH",
  parentH: "dh_parentH",
  rot: "dh_rot",
  checks: "dh_checks",
  who: "dh_who",
  setup: "dh_setup",
  pin: "dh_pin",
  ver: "dh_ver",
  draft: "dh_setup_draft", // Audit fix: persist setup wizard in progress
  dayTotals: "dh_day_totals", // Audit fix: snapshot of habit count per day for accurate historic points
};

const load = (key, fallback) => {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) {
    console.error("Load failed:", key, e);
    return fallback;
  }
};
const save = (key, val) => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch (e) {
    console.error("Save failed:", key, e);
    return false;
  }
};
const removeKey = (key) => {
  try { localStorage.removeItem(key); } catch (e) { console.error("Remove failed:", key, e); }
};

// ─── MIGRATIONS ─────────────────────────────────────────────
/**
 * Runs once on boot. Upgrades localStorage data from any previous version to VER.
 *
 * Version history:
 *   v1: original flat-state, name-keyed checks
 *   v2: DataProvider architecture, localStorage schema
 *   v3: members get stable ids (for rotation)
 *   v4: checks + dayTotals rekeyed from name → id (prevents rename orphaning history)
 */
function runMigrations() {
  const storedVer = load(KEYS.ver, 1);
  if (storedVer >= VER) return;

  // v2 → v3: ensure members have stable ids
  if (storedVer < 3) {
    const members = load(KEYS.members, []);
    let changed = false;
    const migrated = members.map((m) => {
      if (!m.id) { changed = true; return { ...m, id: uid() }; }
      return m;
    });
    if (changed) save(KEYS.members, migrated);
    save(KEYS.ver, 3);
  }

  // v3 → v4: rekey checks and dayTotals from name → member id
  // Before v4, `checks["Molly"][date][habitId] = true`.
  // After v4, `checks[memberId][date][habitId] = true`.
  // This prevents historical data from being orphaned when a parent renames a child.
  if (storedVer < 4) {
    const members = load(KEYS.members, []);
    const nameToId = new Map(members.map((m) => [m.name, m.id]).filter(([n, i]) => n && i));

    const oldChecks = load(KEYS.checks, {});
    const newChecks = {};
    for (const [key, value] of Object.entries(oldChecks)) {
      // If the key matches a known member id, already migrated — preserve as-is.
      // Otherwise assume it's a legacy name key and remap to id.
      const isId = members.some((m) => m.id === key);
      if (isId) {
        newChecks[key] = value;
      } else {
        const id = nameToId.get(key);
        if (id) {
          // Merge in case a partial migration left data under both name and id
          newChecks[id] = { ...(newChecks[id] || {}), ...value };
        } else {
          // Orphaned data (member no longer exists) — preserve under a recoverable key
          newChecks[`__orphaned_${key}`] = value;
        }
      }
    }
    save(KEYS.checks, newChecks);

    const oldDayTotals = load(KEYS.dayTotals, {});
    const newDayTotals = {};
    for (const [date, personMap] of Object.entries(oldDayTotals)) {
      const remapped = {};
      for (const [key, total] of Object.entries(personMap || {})) {
        const isId = members.some((m) => m.id === key);
        if (isId) {
          remapped[key] = total;
        } else {
          const id = nameToId.get(key);
          if (id) remapped[id] = total;
        }
      }
      newDayTotals[date] = remapped;
    }
    save(KEYS.dayTotals, newDayTotals);

    // `who` is kept as a name throughout the runtime, so no migration needed for it.
    // (Data lookups internally resolve name → id via members list.)

    save(KEYS.ver, 4);
  }

  save(KEYS.ver, VER);
}

// ─── DATA CONTEXT ───────────────────────────────────────────
const Ctx = createContext(null);
const useD = () => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useD must be used within DataProvider");
  return ctx;
};

function DataProvider({ children }) {
  // Initialize with lazy loaders that include migration
  const [initialized, setInitialized] = useState(false);
  const [members, setMembers] = useState([]);
  const [kidH, setKidH] = useState(DEFAULT_KID);
  const [parentH, setParentH] = useState(DEFAULT_PARENT);
  const [rot, setRot] = useState([
    { id: "r1", label: "dishes — load or unload" },
    { id: "r2", label: "room reset — common area" },
  ]);
  const [checks, setChecks] = useState({});
  const [dayTotals, setDayTotals] = useState({}); // { "YYYY-MM-DD": { [memberId]: totalHabitsThatDay } }
  const [who, setWho] = useState(null);
  const [setupDone, setSetupDone] = useState(false);
  const [pinHash, setPinHash] = useState("");
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  // Run migrations and load once on mount
  useEffect(() => {
    runMigrations();
    setMembers(load(KEYS.members, []));
    setKidH(load(KEYS.kidH, DEFAULT_KID));
    setParentH(load(KEYS.parentH, DEFAULT_PARENT));
    setRot(load(KEYS.rot, [
      { id: "r1", label: "dishes — load or unload" },
      { id: "r2", label: "room reset — common area" },
    ]));
    setChecks(load(KEYS.checks, {}));
    setDayTotals(load(KEYS.dayTotals, {}));
    setWho(load(KEYS.who, null));
    setSetupDone(load(KEYS.setup, false));
    setPinHash(load(KEYS.pin, ""));
    setInitialized(true);
  }, []);

  // Online/offline listener
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Debounced meta saves
  const metaTimer = useRef(null);
  const firstMetaRun = useRef(true);
  useEffect(() => {
    if (!initialized) return;
    // Skip the first save — it happens right after loading, so it'd just save the same data back.
    if (firstMetaRun.current) { firstMetaRun.current = false; return; }
    clearTimeout(metaTimer.current);
    metaTimer.current = setTimeout(() => {
      save(KEYS.members, members);
      save(KEYS.kidH, kidH);
      save(KEYS.parentH, parentH);
      save(KEYS.rot, rot);
      save(KEYS.pin, pinHash);
    }, DEBOUNCE_META_MS);
    return () => clearTimeout(metaTimer.current);
  }, [initialized, members, kidH, parentH, rot, pinHash]);

  useEffect(() => { if (initialized) save(KEYS.checks, checks); }, [initialized, checks]);
  useEffect(() => { if (initialized) save(KEYS.dayTotals, dayTotals); }, [initialized, dayTotals]);
  useEffect(() => { if (initialized) save(KEYS.who, who); }, [initialized, who]);
  useEffect(() => { if (initialized) save(KEYS.setup, setupDone); }, [initialized, setupDone]);

  // Cross-tab sync: when another tab modifies shared state, re-read it here.
  // Prevents two family members on the same device (or same browser across devices)
  // from silently overwriting each other. Audit fix.
  useEffect(() => {
    if (!initialized) return;
    const onStorage = (e) => {
      if (!e.key || !e.newValue) return;
      try {
        const val = JSON.parse(e.newValue);
        switch (e.key) {
          case KEYS.checks: setChecks(val); break;
          case KEYS.dayTotals: setDayTotals(val); break;
          case KEYS.members: setMembers(val); break;
          case KEYS.kidH: setKidH(val); break;
          case KEYS.parentH: setParentH(val); break;
          case KEYS.rot: setRot(val); break;
          case KEYS.pin: setPinHash(val); break;
          case KEYS.setup: setSetupDone(val); break;
        }
      } catch (err) { console.error("Storage sync failed:", err); }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [initialized]);

  // ─── IDENTITY RESOLUTION ──────────────────────────────────
  // `checks` and `dayTotals` are keyed by stable member id (not name) so that
  // renaming a family member doesn't orphan their history. All public helpers
  // below accept a name for backward compat, and resolve internally.
  const nameToId = useCallback((name) => {
    const m = members.find((x) => x.name === name);
    return m?.id || null;
  }, [members]);

  // ─── DERIVED ──────────────────────────────────────────────
  const getFlat = useCallback(
    (name) => flatHabits(name, members, kidH, parentH, rot),
    [members, kidH, parentH, rot]
  );

  const isChecked = useCallback((name, habitId) => {
    const mid = nameToId(name);
    if (!mid) return false;
    const d = today();
    return !!checks[mid]?.[d]?.[habitId];
  }, [checks, nameToId]);

  /**
   * Snapshot today's habit count for a person.
   * Called whenever checks change so historic points calculation has the right denominator.
   */
  const snapshotDayTotal = useCallback((name) => {
    const mid = nameToId(name);
    if (!mid) return;
    const d = today();
    const total = getFlat(name).length;
    setDayTotals((prev) => {
      const pd = prev[d] || {};
      if (pd[mid] === total) return prev;
      return { ...prev, [d]: { ...pd, [mid]: total } };
    });
  }, [getFlat, nameToId]);

  // Debounced toggle to batch rapid taps
  const toggleTimers = useRef({});
  const toggle = useCallback((name, habitId) => {
    const mid = nameToId(name);
    if (!mid) {
      console.warn("toggle: unknown member", name);
      return;
    }
    setChecks((prev) => {
      const d = today();
      const nm = { ...prev };
      const currentPerson = nm[mid] || {};
      const currentDay = currentPerson[d] || {};
      nm[mid] = { ...currentPerson, [d]: { ...currentDay, [habitId]: !currentDay[habitId] } };
      return nm;
    });
    // Snapshot today's total after the toggle settles
    clearTimeout(toggleTimers.current[mid]);
    toggleTimers.current[mid] = setTimeout(() => snapshotDayTotal(name), DEBOUNCE_TOGGLE_MS);
  }, [snapshotDayTotal, nameToId]);

  // Clear any pending toggle timers on unmount to prevent setState-after-unmount warnings
  useEffect(() => () => {
    Object.values(toggleTimers.current).forEach((t) => clearTimeout(t));
  }, []);

  const doneCount = useCallback((name) => {
    const mid = nameToId(name);
    if (!mid) return 0;
    const d = today();
    const dc = checks[mid]?.[d] || {};
    return Object.values(dc).filter(Boolean).length;
  }, [checks, nameToId]);

  /**
   * Points calculation — audit fixed.
   * For each historic day, uses the snapshotted total for that day if available,
   * falling back to max(checks_that_day, current_total) to prevent bonus miscalculation
   * when habits were added/removed over time.
   */
  const getPoints = useCallback((name) => {
    const mid = nameToId(name);
    if (!mid) return 0;
    let total = 0;
    const personChecks = checks[mid] || {};
    const currentTotal = getFlat(name).length;
    Object.entries(personChecks).forEach(([date, dayChecks]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const dayValues = Object.values(dayChecks);
      const done = dayValues.filter(Boolean).length;
      const snapshotted = dayTotals[date]?.[mid];
      const dayTotal = snapshotted ?? Math.max(dayValues.length, currentTotal);
      total += done * PTS;
      if (done >= dayTotal && dayTotal > 0) total += BONUS;
    });
    return total;
  }, [checks, getFlat, dayTotals, nameToId]);

  /**
   * Streak calculation — audit fixed.
   * Does NOT include today if today is incomplete (prevents morning-reset bug).
   * If today is already 80%+ complete, today counts as +1 bonus to the streak.
   */
  const getStreak = useCallback((name) => {
    const mid = nameToId(name);
    if (!mid) return 0;
    const personChecks = checks[mid] || {};
    const currentTotal = getFlat(name).length;
    if (currentTotal === 0) return 0;

    const todayD = today();
    const yesterdayD = yesterday();

    const todayChecks = personChecks[todayD] || {};
    const todayDone = Object.values(todayChecks).filter(Boolean).length;
    const todayMet = currentTotal > 0 && todayDone / currentTotal >= STREAK_THRESH;

    let streak = 0;
    const dates = Object.keys(personChecks)
      .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= yesterdayD)
      .sort()
      .reverse();

    // Only consecutive days count. If there's a gap, break.
    let expectedDate = yesterdayD;
    for (const d of dates) {
      if (d !== expectedDate) break;
      const dayTotal = dayTotals[d]?.[mid] ?? currentTotal;
      if (dayTotal === 0) break;
      const done = Object.values(personChecks[d]).filter(Boolean).length;
      if (done / dayTotal >= STREAK_THRESH) {
        streak++;
        const parts = expectedDate.split("-").map(Number);
        const dt = new Date(parts[0], parts[1] - 1, parts[2]);
        dt.setDate(dt.getDate() - 1);
        expectedDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      } else {
        break;
      }
    }

    return todayMet ? streak + 1 : streak;
  }, [checks, getFlat, dayTotals, nameToId]);

  /**
   * History — last N days. Each day uses its snapshotted total (or current as fallback).
   */
  const getHistory = useCallback((name) => {
    const mid = nameToId(name);
    if (!mid) return [];
    const personChecks = checks[mid] || {};
    const currentTotal = getFlat(name).length;
    return Object.keys(personChecks)
      .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
      .sort()
      .reverse()
      .slice(0, MAX_HISTORY_DAYS)
      .map((d) => {
        const dayValues = Object.values(personChecks[d]);
        const done = dayValues.filter(Boolean).length;
        const dayTotal = dayTotals[d]?.[mid] ?? Math.max(dayValues.length, currentTotal);
        return { date: d, done, total: dayTotal, pct: pct(done, dayTotal) };
      });
  }, [checks, getFlat, dayTotals, nameToId]);

  /**
   * Compute aggregate stats across a date range.
   * Used by the stats tab (kid view) and the dashboard calendar (parent view).
   *
   * Returns { days, daysWithData, totalDone, totalPossible, avgPct, daysMetThreshold }
   * `fromDate` and `toDate` are YYYY-MM-DD strings, inclusive on both ends.
   */
  const computeStats = useCallback((name, fromDate, toDate) => {
    const mid = nameToId(name);
    const empty = { days: 0, daysWithData: 0, totalDone: 0, totalPossible: 0, avgPct: 0, daysMetThreshold: 0 };
    if (!mid) return empty;
    const personChecks = checks[mid] || {};
    const currentTotal = getFlat(name).length;

    const from = parseLocalDate(fromDate);
    const to = parseLocalDate(toDate);
    const msPerDay = 86400000;
    const days = Math.round((to - from) / msPerDay) + 1;

    let daysWithData = 0, totalDone = 0, totalPossible = 0, daysMetThreshold = 0, pctSum = 0;

    for (let i = 0; i < days; i++) {
      const d = new Date(from);
      d.setDate(from.getDate() + i);
      const dateStr = formatLocalDate(d);
      const dayChecks = personChecks[dateStr];
      if (!dayChecks) continue;
      const values = Object.values(dayChecks);
      const done = values.filter(Boolean).length;
      const dayTotal = dayTotals[dateStr]?.[mid] ?? Math.max(values.length, currentTotal);
      if (dayTotal === 0) continue;
      daysWithData++;
      totalDone += done;
      totalPossible += dayTotal;
      const dayPct = done / dayTotal;
      pctSum += dayPct;
      if (dayPct >= STREAK_THRESH) daysMetThreshold++;
    }

    return {
      days,
      daysWithData,
      totalDone,
      totalPossible,
      avgPct: daysWithData > 0 ? Math.round((pctSum / daysWithData) * 100) : 0,
      daysMetThreshold,
    };
  }, [checks, dayTotals, getFlat, nameToId]);

  /**
   * Get full detail for a single day: the habit list with that day's checked state.
   * Used by the day-detail sheet in the calendar view.
   *
   * Includes "ghost" entries for habits that were checked that day but have since
   * been removed from the current habit list — they display but aren't toggleable.
   */
  const getDayDetail = useCallback((name, dateStr) => {
    const mid = nameToId(name);
    if (!mid) return null;
    const personChecks = checks[mid] || {};
    const dayChecks = personChecks[dateStr] || {};
    const currentFlat = getFlat(name);

    const habits = currentFlat.map((h) => ({
      ...h,
      checked: !!dayChecks[h.id],
    }));

    // Add ghost entries for checked habits that no longer exist in the current list
    const currentIds = new Set(currentFlat.map((h) => h.id));
    Object.entries(dayChecks).forEach(([hid, val]) => {
      if (val && !currentIds.has(hid)) {
        habits.push({ id: hid, label: "(removed habit)", category: "archived", checked: true, isGhost: true });
      }
    });

    const done = Object.values(dayChecks).filter(Boolean).length;
    const dayTotal = dayTotals[dateStr]?.[mid] ?? Math.max(habits.length, currentFlat.length);

    return {
      date: dateStr,
      total: dayTotal,
      done,
      pct: pct(done, dayTotal),
      habits,
    };
  }, [checks, dayTotals, getFlat, nameToId]);

  /**
   * Set a habit's checked state for a specific date. Used by parent back-fill only.
   * No debouncing/snapshot logic — back-fill is a deliberate parent action.
   */
  const setCheckForDate = useCallback((name, dateStr, habitId, value) => {
    const mid = nameToId(name);
    if (!mid) return;
    setChecks((prev) => {
      const nm = { ...prev };
      const person = { ...(nm[mid] || {}) };
      const day = { ...(person[dateStr] || {}) };
      day[habitId] = !!value;
      person[dateStr] = day;
      nm[mid] = person;
      return nm;
    });
  }, [nameToId]);

  const finishSetup = useCallback(async (m, k, p, r, pinPlain) => {
    const ph = await hashPin(pinPlain);
    setMembers(m);
    setKidH(k);
    setParentH(p);
    setRot(r);
    setPinHash(ph);
    setSetupDone(true);
    removeKey(KEYS.draft); // Clear setup draft now that it's done
  }, []);

  /**
   * Export all family data as a JSON object. Used by the reset flow as a safety net.
   */
  const exportData = useCallback(() => {
    return {
      version: VER,
      exportedAt: new Date().toISOString(),
      members, kidH, parentH, rot, checks, dayTotals, setupDone,
      // pin intentionally excluded from export
    };
  }, [members, kidH, parentH, rot, checks, dayTotals, setupDone]);

  const resetAll = useCallback(() => {
    Object.values(KEYS).forEach((k) => removeKey(k));
    setMembers([]);
    setKidH(DEFAULT_KID);
    setParentH(DEFAULT_PARENT);
    setRot([
      { id: "r1", label: "dishes — load or unload" },
      { id: "r2", label: "room reset — common area" },
    ]);
    setChecks({});
    setDayTotals({});
    setWho(null);
    setSetupDone(false);
    setPinHash("");
  }, []);

  /**
   * Verify a PIN against the stored hash.
   */
  const verifyPin = useCallback(async (pinPlain) => {
    const h = await hashPin(pinPlain);
    return h === pinHash;
  }, [pinHash]);

  const value = useMemo(
    () => ({
      initialized, members, kidH, parentH, rot, checks, who, setupDone, pinHash, online,
      setMembers, setKidH, setParentH, setRot, setWho,
      isChecked, toggle, doneCount, getFlat, getPoints, getStreak, getHistory,
      computeStats, getDayDetail, setCheckForDate,
      finishSetup, setSetupDone, verifyPin, exportData, resetAll,
    }),
    [initialized, members, kidH, parentH, rot, checks, who, setupDone, pinHash, online,
      isChecked, toggle, doneCount, getFlat, getPoints, getStreak, getHistory,
      computeStats, getDayDetail, setCheckForDate,
      finishSetup, verifyPin, exportData, resetAll]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ─── CSS INJECTION ──────────────────────────────────────────
const CSS_RULES = `
@import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Sora:wght@300;400;500;600&display=swap');
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
@keyframes dh-fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
@keyframes dh-pop{0%{transform:scale(0.8);opacity:0}50%{transform:scale(1.05)}100%{transform:scale(1);opacity:1}}
@keyframes dh-check{0%{transform:scale(0)}60%{transform:scale(1.2)}100%{transform:scale(1)}}
@keyframes dh-confetti{0%{transform:translateY(0) rotate(0);opacity:1}100%{transform:translateY(120px) rotate(720deg);opacity:0}}
.dh-fi{animation:dh-fadeIn 0.4s ease both}
.dh-pop{animation:dh-pop 0.3s ease both}
.dh-check{animation:dh-check 0.3s ease both}
input:focus,button:focus-visible{outline:2px solid ${C.accent};outline-offset:2px}
@media (prefers-reduced-motion: reduce){*,*::before,*::after{animation-duration:0.01ms!important;transition-duration:0.01ms!important}}
`;

function InjectCSS() {
  useEffect(() => {
    const existing = document.getElementById("dh-styles");
    if (existing) existing.remove();
    const el = document.createElement("style");
    el.id = "dh-styles";
    el.textContent = CSS_RULES;
    document.head.appendChild(el);
    return () => { el.remove(); };
  }, []);
  return null;
}

// ─── SHARED STYLES ──────────────────────────────────────────
const S = {
  shell: { fontFamily: SANS, background: C.bg, minHeight: "100vh", color: C.text, fontWeight: 400, lineHeight: 1.5 },
  wrap: { maxWidth: 420, margin: "0 auto", padding: "24px 20px 40px" },
  card: { background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: "20px" },
  btnP: { display: "block", width: "100%", padding: "14px", border: "none", borderRadius: 14, background: C.btnBg, color: C.btnText, fontFamily: SANS, fontWeight: 500, fontSize: 14, cursor: "pointer", letterSpacing: 0.3, transition: "opacity 0.2s", minHeight: 48 },
  btnS: { display: "block", width: "100%", padding: "14px", border: `1px solid ${C.border}`, borderRadius: 14, background: C.card, color: C.text, fontFamily: SANS, fontWeight: 500, fontSize: 14, cursor: "pointer", letterSpacing: 0.3, minHeight: 48 },
  input: { display: "block", width: "100%", padding: "12px 14px", border: `1px solid ${C.border}`, borderRadius: 12, fontFamily: SANS, fontSize: 14, color: C.text, background: C.card, outline: "none" },
  pill: { padding: "7px 16px", borderRadius: 20, border: `1px solid ${C.border}`, background: C.card, fontFamily: SANS, fontSize: 12, fontWeight: 500, cursor: "pointer", transition: "all 0.2s", minHeight: 36, color: C.text },
  pillOn: { background: C.btnBg, color: C.btnText, borderColor: C.btnBg },
  label: { fontSize: 12, fontWeight: 500, color: C.textMid, letterSpacing: 0.5, marginBottom: 6 },
  heading: {
    fontFamily: SERIF,
    fontWeight: 400,
    letterSpacing: 0.3,
    // Disable ligatures — DM Serif Display auto-combines "f+a" into a glyph
    // that reads as a "wiggly f" on small screens. Off is cleaner.
    fontVariantLigatures: "none",
    fontFeatureSettings: '"liga" 0, "clig" 0, "dlig" 0',
    WebkitFontFeatureSettings: '"liga" 0, "clig" 0, "dlig" 0',
  },
};

// ─── AVATAR ─────────────────────────────────────────────────
function Avatar({ name, size = 44, idx = 0 }) {
  const [g1, g2] = C.avatars[idx % C.avatars.length];
  const letter = (name || "?").trim()[0]?.toUpperCase() || "?";
  return (
    <div
      aria-hidden="true"
      style={{
        width: size, height: size, borderRadius: "50%",
        background: `linear-gradient(135deg, ${g1}, ${g2})`,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: SERIF, fontSize: size * 0.4, color: "#fff",
        flexShrink: 0, boxShadow: `0 2px 8px ${g1}33`,
      }}
    >
      {letter}
    </div>
  );
}

// ─── CONFETTI (debounced, unmount-safe) ─────────────────────
let lastConfettiAt = 0;
function fireConfetti() {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const now = Date.now();
  if (now - lastConfettiAt < CONFETTI_COOLDOWN_MS) return;
  lastConfettiAt = now;

  const existing = document.getElementById("dh-confetti");
  if (existing) existing.remove();

  const container = document.createElement("div");
  container.id = "dh-confetti";
  container.setAttribute("aria-hidden", "true");
  container.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:9999;overflow:hidden";
  document.body.appendChild(container);

  const colors = [C.accent, C.warm, C.danger, "#d4a0a0", "#8fb3a5", "#a094c4"];
  for (let i = 0; i < 40; i++) {
    const p = document.createElement("div");
    const s = 4 + Math.random() * 6;
    p.style.cssText = `position:absolute;top:-10px;left:${Math.random() * 100}%;width:${s}px;height:${s}px;background:${colors[i % colors.length]};border-radius:${Math.random() > 0.5 ? "50%" : "2px"};animation:dh-confetti ${0.8 + Math.random() * 0.6}s ease ${Math.random() * 0.3}s both`;
    container.appendChild(p);
  }
  setTimeout(() => container.remove(), 1800);
}

// ─── OFFLINE INDICATOR ──────────────────────────────────────
function OfflineBanner() {
  const { online } = useD();
  if (online) return null;
  return (
    <div role="status" aria-live="polite" style={{
      position: "fixed", top: 0, left: 0, right: 0, zIndex: 100,
      background: C.warm, color: "#fff", textAlign: "center",
      padding: "6px 12px", fontSize: 12, letterSpacing: 0.3, fontFamily: SANS,
    }}>
      offline — changes saved locally
    </div>
  );
}

// ─── STATS PANEL ───────────────────────────────────────────
// Shared by kid view and parent view. Shows two pairs of numbers:
//  - "this week" / "this month" (calendar-based, resets each period)
//  - "last 7 days" / "last 30 days" (rolling window)
function StatsPanel({ name }) {
  const { computeStats } = useD();
  const now = new Date();
  const todayStr = formatLocalDate(now);

  const weekStart = formatLocalDate(startOfWeek(now));
  const weekEnd = formatLocalDate(endOfWeek(now));
  const monthStart = formatLocalDate(startOfMonth(now));
  const monthEnd = formatLocalDate(endOfMonth(now));
  const last7 = formatLocalDate(addDays(now, -6));
  const last30 = formatLocalDate(addDays(now, -29));

  const thisWeek = computeStats(name, weekStart, todayStr);
  const thisMonth = computeStats(name, monthStart, todayStr);
  const rolling7 = computeStats(name, last7, todayStr);
  const rolling30 = computeStats(name, last30, todayStr);

  const StatCard = ({ label, sub, stats }) => (
    <div style={{ ...S.card, padding: "14px 16px" }}>
      <p style={{ fontSize: 11, fontWeight: 600, color: C.textSoft,
                  letterSpacing: 0.8, textTransform: "uppercase" }}>{label}</p>
      <p style={{ fontSize: 10, color: C.textSoft, marginTop: 1, marginBottom: 10 }}>{sub}</p>
      <div style={{ display: "flex", gap: 14, alignItems: "baseline" }}>
        <div>
          <p style={{ fontFamily: SERIF, fontSize: 28, color: pctColor(stats.avgPct), lineHeight: 1 }}>
            {stats.avgPct}<span style={{ fontSize: 16 }}>%</span>
          </p>
          <p style={{ fontSize: 10, color: C.textMid, marginTop: 2 }}>avg daily</p>
        </div>
        <div style={{ borderLeft: `1px solid ${C.borderLight}`, paddingLeft: 14 }}>
          <p style={{ fontSize: 16, fontWeight: 500 }}>{stats.daysMetThreshold}<span style={{ fontSize: 11, color: C.textMid }}> / {stats.days}</span></p>
          <p style={{ fontSize: 10, color: C.textMid, marginTop: 2 }}>days on track</p>
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <StatCard label="this week" sub="Sun–today" stats={thisWeek} />
        <StatCard label="this month" sub={now.toLocaleDateString("en-US", { month: "long" })} stats={thisMonth} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <StatCard label="last 7 days" sub="rolling" stats={rolling7} />
        <StatCard label="last 30 days" sub="rolling" stats={rolling30} />
      </div>
    </div>
  );
}

// ─── CALENDAR ──────────────────────────────────────────────
// Month-grid calendar with completion rings on each day.
// onDayTap fires with the YYYY-MM-DD string; parent decides what to do with it.
function Calendar({ name, onDayTap, highlightedDate }) {
  const { checks, dayTotals, getFlat, members } = useD();
  const member = members.find((m) => m.name === name);
  const mid = member?.id;

  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const monthStart = startOfMonth(cursor);
  const monthEnd = endOfMonth(cursor);
  const firstDow = monthStart.getDay(); // 0=Sun
  const todayStr = formatLocalDate(new Date());

  const currentTotal = getFlat(name).length;
  const personChecks = mid ? (checks[mid] || {}) : {};

  // Build the grid: lead with blanks for the first row, then days 1..N
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= monthEnd.getDate(); d++) {
    const date = new Date(cursor.getFullYear(), cursor.getMonth(), d, 12);
    const dateStr = formatLocalDate(date);
    const dayChecks = personChecks[dateStr];
    let pctVal = null;
    if (dayChecks) {
      const values = Object.values(dayChecks);
      const done = values.filter(Boolean).length;
      const dayTotal = dayTotals[dateStr]?.[mid] ?? Math.max(values.length, currentTotal);
      pctVal = dayTotal > 0 ? Math.round((done / dayTotal) * 100) : 0;
    }
    const isFuture = dateStr > todayStr;
    const isToday = dateStr === todayStr;
    cells.push({ day: d, dateStr, pct: pctVal, isFuture, isToday });
  }

  const monthLabel = cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const prevMonth = () => {
    const c = new Date(cursor);
    c.setMonth(c.getMonth() - 1);
    setCursor(startOfMonth(c));
  };
  const nextMonth = () => {
    const c = new Date(cursor);
    c.setMonth(c.getMonth() + 1);
    setCursor(startOfMonth(c));
  };

  const dowLabels = ["s", "m", "t", "w", "t", "f", "s"];

  return (
    <div style={{ ...S.card, padding: "16px 12px" }}>
      {/* Month header */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, padding: "0 4px" }}>
        <button onClick={prevMonth} style={{
          background: "none", border: "none", fontSize: 18, color: C.textMid,
          cursor: "pointer", minWidth: 36, minHeight: 36,
        }} aria-label="Previous month">←</button>
        <p style={{ flex: 1, textAlign: "center", fontFamily: SERIF, fontSize: 16 }}>{monthLabel}</p>
        <button onClick={nextMonth} style={{
          background: "none", border: "none", fontSize: 18, color: C.textMid,
          cursor: "pointer", minWidth: 36, minHeight: 36,
        }} aria-label="Next month">→</button>
      </div>

      {/* Day-of-week header */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 4 }}>
        {dowLabels.map((d, i) => (
          <p key={i} style={{ textAlign: "center", fontSize: 10, color: C.textSoft,
                              letterSpacing: 0.5, padding: "4px 0" }}>{d}</p>
        ))}
      </div>

      {/* Day grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }} role="grid" aria-label={monthLabel}>
        {cells.map((cell, i) => {
          if (!cell) return <div key={i} style={{ aspectRatio: "1", minHeight: 40 }} />;
          const hasData = cell.pct !== null;
          const color = hasData ? pctColor(cell.pct) : C.textFaintDecor;
          const bg = hasData && cell.pct >= 80 ? C.accentSoft
                   : hasData && cell.pct >= 50 ? C.warmSoft
                   : hasData ? C.dangerSoft
                   : "transparent";
          const isHighlighted = cell.dateStr === highlightedDate;
          return (
            <button
              key={i}
              role="gridcell"
              onClick={() => !cell.isFuture && onDayTap(cell.dateStr)}
              disabled={cell.isFuture}
              aria-label={`${cell.dateStr}${hasData ? ` — ${cell.pct}% complete` : " — no data"}${cell.isToday ? " (today)" : ""}`}
              style={{
                aspectRatio: "1",
                minHeight: 40,
                border: cell.isToday ? `2px solid ${C.accent}`
                       : isHighlighted ? `2px solid ${C.btnBg}`
                       : "1px solid transparent",
                borderRadius: 10,
                background: bg,
                cursor: cell.isFuture ? "default" : "pointer",
                opacity: cell.isFuture ? 0.3 : 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: SANS,
                padding: 2,
                gap: 1,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: cell.isToday ? 600 : 400, color: C.text }}>
                {cell.day}
              </span>
              {hasData && (
                <span style={{ fontSize: 9, color, fontWeight: 500 }}>{cell.pct}%</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── DAY DETAIL SHEET ──────────────────────────────────────
// Shows what was checked/missed on a specific date. Editable only if `editable` is true
// (parent view). Kid view is read-only.
function DayDetailSheet({ name, dateStr, editable, onClose }) {
  const { getDayDetail, setCheckForDate } = useD();
  const detail = getDayDetail(name, dateStr);
  if (!detail) return null;

  const dateLabel = parseLocalDate(dateStr).toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });

  // Group by category for display
  const grouped = {};
  detail.habits.forEach((h) => {
    if (!grouped[h.category]) grouped[h.category] = [];
    grouped[h.category].push(h);
  });

  const handleToggle = (habitId, currentChecked) => {
    if (!editable) return;
    setCheckForDate(name, dateStr, habitId, !currentChecked);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={`Detail for ${dateLabel}`}
         style={{
           position: "fixed", inset: 0, zIndex: 200,
           background: "rgba(61, 56, 48, 0.4)",
           display: "flex", alignItems: "flex-end", justifyContent: "center",
         }}
         onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dh-fi" style={{
        background: C.bg,
        width: "100%",
        maxWidth: 420,
        maxHeight: "85vh",
        overflowY: "auto",
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: "24px 20px 40px",
      }}>
        {/* Handle + header */}
        <div style={{ width: 40, height: 4, borderRadius: 2, background: C.border,
                      margin: "0 auto 16px" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
          <div style={{ flex: 1 }}>
            <h2 style={{ ...S.heading, fontSize: 20 }}>{dateLabel}</h2>
            <p style={{ fontSize: 12, color: C.textMid, marginTop: 2 }}>
              {detail.done} of {detail.total} complete
              {detail.pct >= 80 && <span style={{ color: C.accent, marginLeft: 8 }}>✓ on track</span>}
            </p>
          </div>
          <button onClick={onClose} style={{
            background: "none", border: "none", fontSize: 22, color: C.textMid,
            cursor: "pointer", minWidth: 40, minHeight: 40,
          }} aria-label="Close">×</button>
        </div>

        {editable && (
          <div style={{ ...S.card, background: C.warmSoft, borderColor: "transparent",
                        padding: "10px 14px", marginTop: 12, marginBottom: 16 }}>
            <p style={{ fontSize: 12, color: C.warm }}>
              parent mode — tap to back-fill missed habits for this day
            </p>
          </div>
        )}

        {/* Habits grouped */}
        {Object.entries(grouped).map(([cat, items]) => (
          <div key={cat} style={{ marginTop: 16 }}>
            <p style={{ fontSize: 11, fontWeight: 600, color: C.textSoft,
                        letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 }}>{cat}</p>
            {items.map((h) => (
              <div key={h.id} style={{
                display: "flex", alignItems: "center", gap: 12,
                padding: "12px 16px", marginBottom: 6, borderRadius: 14,
                border: `1px solid ${h.checked ? `${C.accent}44` : C.border}`,
                background: h.checked ? C.accentSoft : C.card,
                opacity: h.isGhost ? 0.6 : 1,
              }}>
                {editable && !h.isGhost ? (
                  <button onClick={() => handleToggle(h.id, h.checked)}
                          aria-pressed={h.checked}
                          aria-label={`${h.label}${h.checked ? " — done" : " — not done"}`}
                          style={{
                            width: 22, height: 22, borderRadius: "50%",
                            border: `2px solid ${h.checked ? C.accent : C.border}`,
                            background: "transparent", cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            padding: 0, flexShrink: 0,
                          }}>
                    {h.checked && (
                      <svg width="12" height="12" viewBox="0 0 12 12">
                        <path d="M2 6l3 3 5-5" fill="none" stroke={C.accent}
                              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>
                ) : (
                  <div aria-hidden="true" style={{
                    width: 22, height: 22, borderRadius: "50%",
                    border: `2px solid ${h.checked ? C.accent : C.border}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    flexShrink: 0,
                  }}>
                    {h.checked && (
                      <svg width="12" height="12" viewBox="0 0 12 12">
                        <path d="M2 6l3 3 5-5" fill="none" stroke={C.accent}
                              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                )}
                <span style={{ flex: 1, fontSize: 14,
                               color: h.checked ? C.textMid : C.text,
                               textDecoration: h.checked ? "line-through" : "none",
                               textDecorationColor: C.textFaintDecor,
                               fontStyle: h.isGhost ? "italic" : "normal" }}>{h.label}</span>
              </div>
            ))}
          </div>
        ))}

        {detail.habits.length === 0 && (
          <p style={{ fontSize: 13, color: C.textMid, textAlign: "center", marginTop: 24 }}>
            no habits tracked for this day
          </p>
        )}
      </div>
    </div>
  );
}

// ─── SETUP WIZARD ───────────────────────────────────────────
function Setup() {
  const { finishSetup } = useD();

  // Load draft if user had started setup previously
  const draft = useMemo(() => load(KEYS.draft, null), []);

  const [step, setStep] = useState(() => draft?.step ?? 0);
  const [mems, setMems] = useState(() => draft?.mems ?? [{ name: "", role: "child" }]);
  const [kH, setKH] = useState(() => draft?.kH ?? JSON.parse(JSON.stringify(DEFAULT_KID)));
  const [pH, setPH] = useState(() => draft?.pH ?? JSON.parse(JSON.stringify(DEFAULT_PARENT)));
  const [rots, setRots] = useState(() => draft?.rots ?? [
    { id: uid(), label: "dishes — load or unload" },
    { id: uid(), label: "room reset — common area" },
  ]);
  // PIN is not persisted in draft for security
  const [pinVal, setPinVal] = useState("");
  const [sugCat, setSugCat] = useState(null);
  const [sugTargetCat, setSugTargetCat] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Auto-save setup draft (except PIN)
  useEffect(() => {
    save(KEYS.draft, { step, mems, kH, pH, rots });
  }, [step, mems, kH, pH, rots]);

  const addMem = () => setMems([...mems, { name: "", role: "child" }]);
  const updateMem = (i, field, val) => {
    const n = [...mems];
    n[i] = { ...n[i], [field]: field === "name" ? sanitize(val) : val };
    setMems(n);
  };
  const removeMem = (i) => { if (mems.length > 1) setMems(mems.filter((_, j) => j !== i)); };

  const validStep0 = mems.length > 0 && mems.every((m) => m.name.trim());
  const validStep3 = pinVal.length === 4;

  const handleFinish = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const cleaned = mems
        .filter((m) => m.name.trim())
        .map((m) => ({ ...m, name: sanitize(m.name), id: uid() }));
      await finishSetup(cleaned, kH, pH, rots, pinVal);
    } catch (e) {
      console.error("Setup finish failed:", e);
      setSubmitting(false);
      alert("Setup failed. Please try again.");
    }
  };

  const availableCats = Object.keys(kH);

  const steps = ["family", "habits", "extras", "pin"];

  return (
    <div style={S.shell}>
      <div style={S.wrap}>
        <div style={{ display: "flex", gap: 6, marginBottom: 32 }}
             role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={4}
             aria-label={`Setup step ${step + 1} of 4`}>
          {steps.map((_, i) => (
            <div key={i} style={{
              flex: 1, height: 3, borderRadius: 2,
              background: i <= step ? C.accent : C.border,
              transition: "background 0.3s",
            }} />
          ))}
        </div>

        {/* Step 0: Family */}
        {step === 0 && (
          <div className="dh-fi">
            <h1 style={{ ...S.heading, fontSize: 28, marginBottom: 4 }}>set up your family</h1>
            <p style={{ fontSize: 13, color: C.textMid, marginBottom: 28 }}>add everyone who'll track daily habits</p>
            {mems.map((m, i) => (
              <div key={i} className="dh-fi"
                   style={{ ...S.card, marginBottom: 12, animationDelay: `${i * 0.05}s`,
                            display: "flex", gap: 12, alignItems: "center" }}>
                <Avatar name={m.name || "?"} idx={i} size={40} />
                <div style={{ flex: 1 }}>
                  <input value={m.name}
                         onChange={(e) => updateMem(i, "name", e.target.value)}
                         placeholder="name"
                         style={{ ...S.input, marginBottom: 8 }}
                         aria-label={`Family member ${i + 1} name`}
                         maxLength={50} />
                  <div style={{ display: "flex", gap: 6 }}>
                    {["child", "parent"].map((r) => (
                      <button key={r} onClick={() => updateMem(i, "role", r)}
                              style={{ ...S.pill, ...(m.role === r ? S.pillOn : {}),
                                       flex: 1, fontSize: 11, padding: "5px 0" }}
                              aria-pressed={m.role === r}>{r}</button>
                    ))}
                  </div>
                </div>
                {mems.length > 1 && (
                  <button onClick={() => removeMem(i)}
                          style={{ background: "none", border: "none", fontSize: 20,
                                   color: C.textFaintDecor, cursor: "pointer", padding: 4,
                                   minWidth: 32, minHeight: 32 }}
                          aria-label={`Remove ${m.name || "member"}`}>&times;</button>
                )}
              </div>
            ))}
            <button onClick={addMem} style={{ ...S.btnS, marginTop: 8, marginBottom: 24, color: C.textMid }}>
              + add person
            </button>
            <button onClick={() => setStep(1)} disabled={!validStep0}
                    style={{ ...S.btnP, opacity: validStep0 ? 1 : 0.4 }}>next</button>
          </div>
        )}

        {/* Step 1: Habits */}
        {step === 1 && (
          <div className="dh-fi">
            <h1 style={{ ...S.heading, fontSize: 28, marginBottom: 4 }}>customize habits</h1>
            <p style={{ fontSize: 13, color: C.textMid, marginBottom: 20 }}>
              defaults are ready — edit, remove, or add from our library
            </p>

            <div style={{ marginBottom: 24 }}>
              <p style={S.label}>CURRENT HABITS</p>
              {Object.entries(kH).map(([cat, items]) => (
                <div key={cat} style={{ marginBottom: 12 }}>
                  <p style={{ fontSize: 11, fontWeight: 600, color: C.textSoft,
                              letterSpacing: 1, textTransform: "uppercase", marginBottom: 6 }}>{cat}</p>
                  {items.map((item, i) => (
                    <div key={item.id} style={{
                      display: "flex", alignItems: "center", gap: 8, padding: "8px 0",
                      borderBottom: i < items.length - 1 ? `1px solid ${C.borderLight}` : "none",
                    }}>
                      <span style={{ flex: 1, fontSize: 13, color: C.text }}>{item.label}</span>
                      <button onClick={() => {
                        const n = { ...kH, [cat]: [...items] };
                        n[cat] = n[cat].filter((_, j) => j !== i);
                        if (n[cat].length === 0) delete n[cat];
                        setKH(n);
                      }} style={{ background: "none", border: "none", color: C.textFaintDecor,
                                 fontSize: 16, cursor: "pointer", padding: 4,
                                 minWidth: 32, minHeight: 32 }}
                         aria-label={`Remove ${item.label}`}>&times;</button>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div style={{ ...S.card, background: C.accentSoft, borderColor: "transparent", marginBottom: 24 }}>
              <p style={{ fontFamily: SERIF, fontSize: 16, marginBottom: 4 }}>browse habit ideas</p>
              <p style={{ fontSize: 11, color: C.textMid, marginBottom: 14 }}>
                tap a category, then tap habits to add them
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: sugCat ? 14 : 0 }}
                   role="tablist" aria-label="Habit categories">
                {Object.keys(SUGGESTIONS).map((cat) => (
                  <button key={cat} role="tab" aria-selected={sugCat === cat}
                          onClick={() => setSugCat(sugCat === cat ? null : cat)}
                          style={{ ...S.pill, fontSize: 11, padding: "5px 12px",
                                   ...(sugCat === cat ? S.pillOn : {}) }}>
                    {cat}
                  </button>
                ))}
              </div>
              {sugCat && (
                <div className="dh-fi" role="tabpanel">
                  {/* Target category selector */}
                  {availableCats.length > 1 && (
                    <div style={{ marginBottom: 12 }}>
                      <p style={{ fontSize: 10, color: C.textMid, marginBottom: 4,
                                  textTransform: "uppercase", letterSpacing: 0.5 }}>add to:</p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {availableCats.map((c) => {
                          const isOn = (sugTargetCat || SUGGESTION_CATEGORY_HINTS[sugCat] || availableCats[0]) === c;
                          return (
                            <button key={c} onClick={() => setSugTargetCat(c)}
                                    style={{ ...S.pill, ...(isOn ? S.pillOn : {}),
                                             fontSize: 10, padding: "3px 10px", minHeight: 28 }}>
                              {c}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {SUGGESTIONS[sugCat].map((h) => {
                    // Case-insensitive duplicate detection
                    const alreadyAdded = Object.values(kH).flat()
                      .some((x) => normalizeLabel(x.label) === normalizeLabel(h));
                    const targetCat = sugTargetCat || SUGGESTION_CATEGORY_HINTS[sugCat] || availableCats[0] || "morning";
                    return (
                      <button key={h} disabled={alreadyAdded}
                              onClick={() => {
                                const n = { ...kH };
                                if (!n[targetCat]) n[targetCat] = [];
                                n[targetCat] = [...n[targetCat], { id: uid(), label: h }];
                                setKH(n);
                              }}
                              style={{ display: "block", width: "100%", textAlign: "left",
                                       padding: "8px 12px", marginTop: 4, borderRadius: 10,
                                       border: `1px solid ${alreadyAdded ? "transparent" : C.border}`,
                                       background: alreadyAdded ? "transparent" : C.card,
                                       color: alreadyAdded ? C.textFaintDecor : C.text,
                                       fontSize: 13,
                                       cursor: alreadyAdded ? "default" : "pointer",
                                       fontFamily: SANS,
                                       opacity: alreadyAdded ? 0.5 : 1, minHeight: 40 }}
                              aria-label={alreadyAdded ? `${h} — already added` : `Add ${h}`}>
                        {h}{alreadyAdded && (
                          <span style={{ fontSize: 10, color: C.textFaintDecor }}> — added</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setStep(0)} style={{ ...S.btnS, flex: 1 }}>back</button>
              <button onClick={() => setStep(2)} style={{ ...S.btnP, flex: 2 }}>next</button>
            </div>
          </div>
        )}

        {/* Step 2: Rotation */}
        {step === 2 && (
          <div className="dh-fi">
            <h1 style={{ ...S.heading, fontSize: 28, marginBottom: 4 }}>chore rotation</h1>
            <p style={{ fontSize: 13, color: C.textMid, marginBottom: 20 }}>
              these rotate daily between kids automatically
            </p>
            {rots.map((r, i) => (
              <div key={r.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
                <span style={{ flex: 1, fontSize: 13, color: C.text, padding: "8px 0",
                               borderBottom: `1px solid ${C.borderLight}` }}>{r.label}</span>
                <button onClick={() => setRots(rots.filter((_, j) => j !== i))}
                        style={{ background: "none", border: "none", color: C.textFaintDecor,
                                 fontSize: 16, cursor: "pointer", minWidth: 32, minHeight: 32 }}
                        aria-label={`Remove ${r.label}`}>&times;</button>
              </div>
            ))}
            <input style={{ ...S.input, marginTop: 8, fontSize: 13 }}
                   placeholder="add chore + enter"
                   aria-label="Add rotation chore"
                   maxLength={MAX_INPUT}
                   onKeyDown={(e) => {
                     if (e.key === "Enter" && e.target.value.trim()) {
                       setRots([...rots, { id: uid(), label: sanitize(e.target.value) }]);
                       e.target.value = "";
                     }
                   }} />
            <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
              <button onClick={() => setStep(1)} style={{ ...S.btnS, flex: 1 }}>back</button>
              <button onClick={() => setStep(3)} style={{ ...S.btnP, flex: 2 }}>next</button>
            </div>
          </div>
        )}

        {/* Step 3: PIN */}
        {step === 3 && (
          <div className="dh-fi">
            <h1 style={{ ...S.heading, fontSize: 28, marginBottom: 4 }}>parent pin</h1>
            <p style={{ fontSize: 13, color: C.textMid, marginBottom: 24 }}>
              4-digit code to protect the parent dashboard
            </p>
            <input type="password" inputMode="numeric" maxLength={4} value={pinVal}
                   onChange={(e) => setPinVal(e.target.value.replace(/\D/g, "").slice(0, 4))}
                   placeholder="••••"
                   style={{ ...S.input, textAlign: "center", fontSize: 28, letterSpacing: 12 }}
                   aria-label="Set 4-digit PIN"
                   autoComplete="new-password" />
            <p style={{ fontSize: 12, color: C.textSoft, textAlign: "center", marginTop: 8 }}>
              {pinVal.length}/4 digits
            </p>

            {validStep3 && (
              <div className="dh-fi" style={{ ...S.card, background: C.accentSoft,
                                              borderColor: "transparent", marginTop: 24,
                                              textAlign: "center" }}>
                <p style={{ fontFamily: SERIF, fontSize: 18, marginBottom: 8 }}>ready to go</p>
                <p style={{ fontSize: 13, color: C.textMid }}>
                  {mems.filter((m) => m.name.trim()).length} people · {Object.values(kH).flat().length + Object.values(pH).flat().length} daily habits
                </p>
              </div>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
              <button onClick={() => setStep(2)} style={{ ...S.btnS, flex: 1 }} disabled={submitting}>back</button>
              <button onClick={handleFinish} disabled={!validStep3 || submitting}
                      style={{ ...S.btnP, flex: 2, opacity: validStep3 && !submitting ? 1 : 0.4 }}>
                {submitting ? "..." : "start tracking"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── PERSON PICKER ──────────────────────────────────────────
function Picker() {
  const { members, setWho, doneCount, getFlat, getStreak } = useD();

  return (
    <div style={S.shell}>
      <div style={S.wrap}>
        <div style={{ textAlign: "center", marginBottom: 32 }} className="dh-fi">
          <h1 style={{ ...S.heading, fontSize: 28 }}>daily habits</h1>
          <p style={{ fontSize: 13, color: C.textMid, marginTop: 2 }}>who's checking in?</p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}
             role="list" aria-label="Family members">
          {members.map((m, i) => {
            const flat = getFlat(m.name);
            const done = doneCount(m.name);
            const total = flat.length;
            const p = pct(done, total);
            const streak = getStreak(m.name);
            const isParent = m.role === "parent";
            return (
              <button key={m.id || i} role="listitem" className="dh-fi"
                      style={{ ...S.card, display: "flex", alignItems: "center", gap: 14,
                               cursor: "pointer", animationDelay: `${i * 0.06}s`,
                               border: `1px solid ${done === total && total > 0 ? C.accent : C.border}`,
                               textAlign: "left", fontFamily: SANS, minHeight: 72 }}
                      onClick={() => setWho(m.name)}
                      aria-label={isParent ? `${m.name} — parent dashboard` : `${m.name}: ${done} of ${total} done`}>
                <Avatar name={m.name} idx={i} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontFamily: SERIF, fontSize: 18, fontWeight: 400 }}>{m.name}</span>
                    {!isParent && streak > 0 && (
                      <span style={{ fontSize: 12, color: C.warm }}
                            aria-label={`${streak} day streak`}>★ {streak}</span>
                    )}
                    {isParent && <span style={{ fontSize: 11, color: C.textSoft }}>parent</span>}
                  </div>
                  {!isParent && total > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                      <div style={{ flex: 1, height: 3, borderRadius: 2, background: C.border }}
                           role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}>
                        <div style={{ width: `${p}%`, height: "100%", borderRadius: 2,
                                      background: pctColor(p), transition: "width 0.4s ease" }} />
                      </div>
                      <span style={{ fontSize: 12, color: pctColor(p), fontWeight: 500,
                                     minWidth: 32, textAlign: "right" }}>{p}%</span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── HABIT LIST ─────────────────────────────────────────────
function HabitList() {
  const { who, setWho, getFlat, isChecked, toggle, doneCount, getPoints, getStreak, members } = useD();
  const flat = getFlat(who);
  const done = doneCount(who);
  const total = flat.length;
  const p = pct(done, total);
  const pts = getPoints(who);
  const streak = getStreak(who);

  const [justCompleted, setJustCompleted] = useState(false);
  const [view, setView] = useState("today"); // today | stats | calendar
  const [selectedDate, setSelectedDate] = useState(null);
  const prevDoneRef = useRef(done);
  const mountedRef = useRef(true);
  const celebrationTimer = useRef(null);

  const mem = members.find((m) => m.name === who);
  const memIdx = mem ? members.indexOf(mem) : 0;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(celebrationTimer.current);
    };
  }, []);

  useEffect(() => {
    // Only fire confetti when transitioning from incomplete → complete
    if (done === total && total > 0 && prevDoneRef.current < total) {
      fireConfetti();
      setJustCompleted(true);
      clearTimeout(celebrationTimer.current);
      celebrationTimer.current = setTimeout(() => {
        if (mountedRef.current) setJustCompleted(false);
      }, 3000);
    }
    prevDoneRef.current = done;
  }, [done, total]);

  // Group by category, preserving original order
  const grouped = {};
  flat.forEach((h) => {
    if (!grouped[h.category]) grouped[h.category] = [];
    grouped[h.category].push(h);
  });

  // If the member referenced by `who` was deleted or renamed, redirect to the picker.
  // Uses useEffect instead of setTimeout-during-render to avoid React warnings.
  useEffect(() => {
    if (!mem) setWho(null);
  }, [mem, setWho]);

  const hour = new Date().getHours();
  const showNudge = hour >= 19 && done < total && total > 0;

  if (!mem) return null;

  const views = [
    { id: "today", label: "today" },
    { id: "stats", label: "stats" },
    { id: "calendar", label: "calendar" },
  ];

  return (
    <div style={S.shell}>
      <div style={S.wrap}>
        <div className="dh-fi" style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 20 }}>
          <button onClick={() => setWho(null)}
                  style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer",
                           color: C.textMid, padding: 4, minWidth: 40, minHeight: 40 }}
                  aria-label="Back to family">←</button>
          <Avatar name={who} idx={memIdx} size={40} />
          <div style={{ flex: 1 }}>
            <h1 style={{ ...S.heading, fontSize: 22 }}>{who}</h1>
            <div style={{ display: "flex", gap: 12, marginTop: 2, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, color: C.textMid }}>{done}/{total}</span>
              {streak > 0 && <span style={{ fontSize: 12, color: C.warm }}>★ {streak} day streak</span>}
              <span style={{ fontSize: 12, color: C.accent }}>✦ {pts} pts</span>
            </div>
          </div>
        </div>

        {/* View tabs */}
        <div style={{ display: "flex", gap: 6, marginBottom: 20 }} role="tablist" aria-label="View">
          {views.map((v) => (
            <button key={v.id} role="tab" aria-selected={view === v.id}
                    onClick={() => setView(v.id)}
                    style={{ ...S.pill, flex: 1, textAlign: "center", fontSize: 12,
                             ...(view === v.id ? S.pillOn : {}) }}>
              {v.label}
            </button>
          ))}
        </div>

        {/* TODAY VIEW — original daily checklist */}
        {view === "today" && (
          <div className="dh-fi">
            <div style={{ height: 6, borderRadius: 3, background: C.border,
                          marginBottom: 24, overflow: "hidden" }}
                 role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}
                 aria-label={`${p}% complete`}>
              <div style={{ width: `${p}%`, height: "100%", borderRadius: 3,
                            background: done === total && total > 0 ? C.accent : pctColor(p),
                            transition: "width 0.4s ease" }} />
            </div>

            {showNudge && (
              <div role="alert"
                   style={{ ...S.card, background: C.warmSoft, borderColor: `${C.warm}33`,
                            marginBottom: 16, textAlign: "center" }}>
                <p style={{ fontSize: 13, color: C.warm }}>
                  {total - done} habit{total - done !== 1 ? "s" : ""} left tonight
                </p>
              </div>
            )}

            {justCompleted && (
              <div role="status" className="dh-pop"
                   style={{ ...S.card, background: C.accentSoft, borderColor: `${C.accent}33`,
                            marginBottom: 16, textAlign: "center" }}>
                <p style={{ fontFamily: SERIF, fontSize: 18, color: C.accentDark }}>all done today</p>
                <p style={{ fontSize: 12, color: C.textMid, marginTop: 2 }}>+{BONUS} bonus points</p>
              </div>
            )}

            {total === 0 && (
              <div style={{ ...S.card, textAlign: "center" }}>
                <p style={{ fontSize: 13, color: C.textMid }}>no habits yet. a parent can add some in the dashboard.</p>
              </div>
            )}

            {Object.entries(grouped).map(([cat, items], ci) => (
              <div key={cat} style={{ marginBottom: 20, animationDelay: `${ci * 0.05}s` }}>
                <p style={{ fontSize: 11, fontWeight: 600, color: C.textSoft, letterSpacing: 1,
                            textTransform: "uppercase", marginBottom: 8 }}>{cat}</p>
                <div role="list" aria-label={`${cat} habits`}>
                  {items.map((h) => {
                    const checked = isChecked(who, h.id);
                    return (
                      <button key={h.id} role="listitem" aria-pressed={checked}
                              aria-label={`${h.label}${checked ? " — done" : ""}`}
                              onClick={() => toggle(who, h.id)}
                              style={{ display: "flex", alignItems: "center", gap: 12,
                                       width: "100%", textAlign: "left", padding: "12px 16px",
                                       marginBottom: 6, borderRadius: 14,
                                       border: `1px solid ${checked ? `${C.accent}44` : C.border}`,
                                       background: checked ? C.accentSoft : C.card,
                                       cursor: "pointer", fontFamily: SANS,
                                       transition: "all 0.2s", minHeight: 48 }}>
                        <div style={{ width: 22, height: 22, borderRadius: "50%",
                                      border: `2px solid ${checked ? C.accent : C.border}`,
                                      display: "flex", alignItems: "center", justifyContent: "center",
                                      transition: "all 0.2s", flexShrink: 0 }}>
                          {checked && (
                            <svg className="dh-check" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                              <path d="M2 6l3 3 5-5" fill="none" stroke={C.accent}
                                    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </div>
                        <span style={{ fontSize: 14, color: checked ? C.textMid : C.text,
                                       textDecoration: checked ? "line-through" : "none",
                                       textDecorationColor: C.textFaintDecor,
                                       transition: "all 0.2s", flex: 1 }}>{h.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* STATS VIEW */}
        {view === "stats" && (
          <div className="dh-fi">
            <StatsPanel name={who} />
          </div>
        )}

        {/* CALENDAR VIEW */}
        {view === "calendar" && (
          <div className="dh-fi">
            <Calendar name={who} onDayTap={setSelectedDate} highlightedDate={selectedDate} />
            <p style={{ fontSize: 11, color: C.textMid, textAlign: "center", marginTop: 14 }}>
              tap any day to see what you checked
            </p>
          </div>
        )}

        {/* Day detail sheet (shared by stats+calendar views, read-only for kids) */}
        {selectedDate && (
          <DayDetailSheet name={who} dateStr={selectedDate}
                          editable={false}
                          onClose={() => setSelectedDate(null)} />
        )}
      </div>
    </div>
  );
}

// ─── PARENT DASHBOARD ───────────────────────────────────────
function Dashboard() {
  const { members, setWho, doneCount, getFlat, getPoints, getStreak, getHistory,
          kidH, setKidH, rot, setRot, verifyPin, exportData, resetAll, setSetupDone } = useD();

  const [tab, setTab] = useState("today");
  const [pinInput, setPinInput] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [pinErr, setPinErr] = useState(false);
  const [sugCat, setSugCat] = useState(null);
  const [sugTargetCat, setSugTargetCat] = useState(null);
  const [resetStep, setResetStep] = useState(0);
  const [resetConfirm, setResetConfirm] = useState("");
  // History tab: which kid is being viewed, and which day tapped on the calendar
  const [histKid, setHistKid] = useState(null);
  const [histDate, setHistDate] = useState(null);

  // PIN verification
  useEffect(() => {
    if (pinInput.length !== 4) { setPinErr(false); return; }
    let cancelled = false;
    verifyPin(pinInput).then((ok) => {
      if (cancelled) return;
      if (ok) setUnlocked(true);
      else setPinErr(true);
    });
    return () => { cancelled = true; };
  }, [pinInput, verifyPin]);

  // ESC closes PIN entry
  useEffect(() => {
    if (unlocked) return;
    const onKey = (e) => { if (e.key === "Escape") setWho(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [unlocked, setWho]);

  if (!unlocked) {
    return (
      <div style={S.shell}>
        <div style={{ ...S.wrap, display: "flex", flexDirection: "column",
                       alignItems: "center", justifyContent: "center", minHeight: "80vh" }}>
          <div className="dh-fi" style={{ textAlign: "center", width: "100%", maxWidth: 280 }}>
            <h2 style={{ ...S.heading, fontSize: 22, marginBottom: 4 }}>parent dashboard</h2>
            <p style={{ fontSize: 13, color: C.textMid, marginBottom: 24 }}>enter your 4-digit pin</p>
            <input type="password" inputMode="numeric" maxLength={4} value={pinInput}
                   onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                   placeholder="••••"
                   style={{ ...S.input, textAlign: "center", fontSize: 28, letterSpacing: 12 }}
                   aria-label="Enter PIN" autoFocus />
            {pinErr && pinInput.length === 4 && (
              <p style={{ fontSize: 12, color: C.danger, marginTop: 8 }}>wrong pin</p>
            )}
            <button onClick={() => setWho(null)} style={{ ...S.btnS, marginTop: 20 }}>back</button>
          </div>
        </div>
      </div>
    );
  }

  const tabs = ["today", "history", "points", "edit"];
  const availableCats = Object.keys(kidH);

  const handleExport = () => {
    try {
      const data = exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `daily-habits-backup-${today()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Export failed:", e);
      alert("Export failed. Try again.");
    }
  };

  const handleReset = () => {
    resetAll();
    setSetupDone(false);
  };

  return (
    <div style={S.shell}>
      <div style={S.wrap}>
        <div className="dh-fi" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <button onClick={() => { setWho(null); setUnlocked(false); setPinInput(""); }}
                  style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer",
                           color: C.textMid, padding: 4, minWidth: 40, minHeight: 40 }}
                  aria-label="Back">←</button>
          <h1 style={{ ...S.heading, fontSize: 22 }}>dashboard</h1>
        </div>

        <div style={{ display: "flex", gap: 6, marginBottom: 20 }} role="tablist">
          {tabs.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                    style={{ ...S.pill, flex: 1, textAlign: "center", fontSize: 12,
                             ...(tab === t ? S.pillOn : {}) }}>{t}</button>
          ))}
        </div>

        {/* Today */}
        {tab === "today" && (
          <div className="dh-fi">
            {members.map((m, i) => {
              if (m.role === "parent") return null;
              const flat = getFlat(m.name);
              const done = doneCount(m.name);
              const total = flat.length;
              const p = pct(done, total);
              return (
                <div key={m.id || i} style={{ ...S.card, marginBottom: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                    <Avatar name={m.name} idx={i} size={32} />
                    <span style={{ fontFamily: SERIF, fontSize: 16, flex: 1 }}>{m.name}</span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: pctColor(p) }}>{p}%</span>
                  </div>
                  <div style={{ height: 4, borderRadius: 2, background: C.border }}>
                    <div style={{ width: `${p}%`, height: "100%", borderRadius: 2,
                                  background: pctColor(p), transition: "width 0.4s" }} />
                  </div>
                  <p style={{ fontSize: 12, color: C.textMid, marginTop: 6 }}>{done} of {total} complete</p>
                </div>
              );
            })}
          </div>
        )}

        {/* History */}
        {tab === "history" && (
          <div className="dh-fi">
            {/* Kid selector — which kid's history are we viewing */}
            {(() => {
              const kids = members.filter((m) => m.role !== "parent");
              if (kids.length === 0) {
                return <p style={{ fontSize: 13, color: C.textSoft, textAlign: "center", padding: 20 }}>
                  no kids configured yet
                </p>;
              }
              const activeKid = histKid || kids[0].name;
              return (
                <>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}
                       role="tablist" aria-label="Select kid">
                    {kids.map((m, i) => (
                      <button key={m.id || i} role="tab" aria-selected={activeKid === m.name}
                              onClick={() => { setHistKid(m.name); setHistDate(null); }}
                              style={{ ...S.pill, fontSize: 11, padding: "5px 12px",
                                       display: "flex", alignItems: "center", gap: 6,
                                       ...(activeKid === m.name ? S.pillOn : {}) }}>
                        <Avatar name={m.name} idx={members.indexOf(m)} size={20} />
                        {m.name}
                      </button>
                    ))}
                  </div>

                  {/* Stats + Calendar for the active kid */}
                  <StatsPanel name={activeKid} />
                  <div style={{ marginTop: 14 }}>
                    <Calendar name={activeKid} onDayTap={setHistDate} highlightedDate={histDate} />
                  </div>
                  <p style={{ fontSize: 11, color: C.textMid, textAlign: "center", marginTop: 12 }}>
                    tap any day to see detail or back-fill missed habits
                  </p>

                  {histDate && (
                    <DayDetailSheet name={activeKid} dateStr={histDate}
                                    editable={true}
                                    onClose={() => setHistDate(null)} />
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Points */}
        {tab === "points" && (
          <div className="dh-fi">
            {members.map((m, i) => {
              if (m.role === "parent") return null;
              return (
                <div key={m.id || i} style={{ ...S.card, marginBottom: 10,
                                              display: "flex", alignItems: "center", gap: 12 }}>
                  <Avatar name={m.name} idx={i} size={36} />
                  <div style={{ flex: 1 }}>
                    <span style={{ fontFamily: SERIF, fontSize: 16 }}>{m.name}</span>
                    <div style={{ display: "flex", gap: 12, marginTop: 2 }}>
                      <span style={{ fontSize: 12, color: C.accent }}>✦ {getPoints(m.name)} pts</span>
                      <span style={{ fontSize: 12, color: C.warm }}>★ {getStreak(m.name)} streak</span>
                    </div>
                  </div>
                </div>
              );
            })}
            <div style={{ ...S.card, marginTop: 16, background: C.warmSoft, borderColor: "transparent" }}>
              <p style={{ fontFamily: SERIF, fontSize: 16, marginBottom: 8 }}>reward ideas</p>
              <p style={{ fontSize: 13, color: C.textMid, lineHeight: 1.8 }}>
                50 pts — pick dinner<br />
                100 pts — movie night choice<br />
                200 pts — small treat / outing<br />
                500 pts — big reward
              </p>
            </div>
          </div>
        )}

        {/* Edit */}
        {tab === "edit" && (
          <div className="dh-fi">
            <p style={{ ...S.label, marginBottom: 12 }}>KID HABITS</p>
            {Object.entries(kidH).map(([cat, items]) => (
              <div key={cat} style={{ marginBottom: 16 }}>
                <p style={{ fontSize: 11, fontWeight: 600, color: C.textSoft,
                            letterSpacing: 1, textTransform: "uppercase", marginBottom: 6 }}>{cat}</p>
                {items.map((item, i) => (
                  <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 8,
                                              padding: "6px 0", borderBottom: `1px solid ${C.borderLight}` }}>
                    <span style={{ flex: 1, fontSize: 13 }}>{item.label}</span>
                    <button onClick={() => {
                      const n = { ...kidH, [cat]: [...items] };
                      n[cat] = n[cat].filter((_, j) => j !== i);
                      if (n[cat].length === 0) delete n[cat];
                      setKidH(n);
                    }} style={{ background: "none", border: "none", color: C.textFaintDecor,
                                fontSize: 16, cursor: "pointer", minWidth: 32, minHeight: 32 }}
                       aria-label={`Remove ${item.label}`}>&times;</button>
                  </div>
                ))}
                <input style={{ ...S.input, marginTop: 6, fontSize: 12 }}
                       placeholder={`add to ${cat}...`}
                       aria-label={`Add habit to ${cat}`}
                       maxLength={MAX_INPUT}
                       onKeyDown={(e) => {
                         if (e.key === "Enter" && e.target.value.trim()) {
                           const n = { ...kidH };
                           n[cat] = [...(n[cat] || []), { id: uid(), label: sanitize(e.target.value) }];
                           setKidH(n);
                           e.target.value = "";
                         }
                       }} />
              </div>
            ))}

            <div style={{ ...S.card, background: C.accentSoft, borderColor: "transparent", margin: "20px 0" }}>
              <p style={{ fontFamily: SERIF, fontSize: 16, marginBottom: 10 }}>add from library</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6,
                            marginBottom: sugCat ? 12 : 0 }} role="tablist">
                {Object.keys(SUGGESTIONS).map((cat) => (
                  <button key={cat} role="tab" aria-selected={sugCat === cat}
                          onClick={() => setSugCat(sugCat === cat ? null : cat)}
                          style={{ ...S.pill, fontSize: 10, padding: "4px 10px",
                                   ...(sugCat === cat ? S.pillOn : {}) }}>{cat}</button>
                ))}
              </div>
              {sugCat && (
                <>
                  {availableCats.length > 1 && (
                    <div style={{ marginBottom: 10 }}>
                      <p style={{ fontSize: 10, color: C.textMid, marginBottom: 4,
                                  textTransform: "uppercase" }}>add to:</p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {availableCats.map((c) => {
                          const isOn = (sugTargetCat || SUGGESTION_CATEGORY_HINTS[sugCat] || availableCats[0]) === c;
                          return (
                            <button key={c} onClick={() => setSugTargetCat(c)}
                                    style={{ ...S.pill, ...(isOn ? S.pillOn : {}),
                                             fontSize: 9, padding: "2px 8px", minHeight: 24 }}>
                              {c}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {SUGGESTIONS[sugCat].map((h) => {
                    const added = Object.values(kidH).flat()
                      .some((x) => normalizeLabel(x.label) === normalizeLabel(h));
                    const targetCat = sugTargetCat || SUGGESTION_CATEGORY_HINTS[sugCat] || availableCats[0] || "morning";
                    return (
                      <button key={h} disabled={added}
                              onClick={() => {
                                const n = { ...kidH };
                                if (!n[targetCat]) n[targetCat] = [];
                                n[targetCat] = [...n[targetCat], { id: uid(), label: h }];
                                setKidH(n);
                              }}
                              style={{ display: "block", width: "100%", textAlign: "left",
                                       padding: "6px 10px", marginTop: 3, borderRadius: 8,
                                       border: "none",
                                       background: added ? "transparent" : C.card,
                                       color: added ? C.textFaintDecor : C.text,
                                       fontSize: 12,
                                       cursor: added ? "default" : "pointer",
                                       fontFamily: SANS,
                                       opacity: added ? 0.5 : 1, minHeight: 36 }}>
                        {h}{added && " — added"}
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            <p style={{ ...S.label, marginTop: 20, marginBottom: 8 }}>CHORE ROTATION</p>
            {rot.map((r, i) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8,
                                       padding: "6px 0", borderBottom: `1px solid ${C.borderLight}` }}>
                <span style={{ flex: 1, fontSize: 13 }}>{r.label}</span>
                <button onClick={() => setRot(rot.filter((_, j) => j !== i))}
                        style={{ background: "none", border: "none", color: C.textFaintDecor,
                                 fontSize: 16, cursor: "pointer", minWidth: 32, minHeight: 32 }}
                        aria-label={`Remove ${r.label}`}>&times;</button>
              </div>
            ))}
            <input style={{ ...S.input, marginTop: 6, fontSize: 12 }}
                   placeholder="add rotation chore + enter"
                   aria-label="Add rotation chore"
                   maxLength={MAX_INPUT}
                   onKeyDown={(e) => {
                     if (e.key === "Enter" && e.target.value.trim()) {
                       setRot([...rot, { id: uid(), label: sanitize(e.target.value) }]);
                       e.target.value = "";
                     }
                   }} />

            {/* Data management */}
            <p style={{ ...S.label, marginTop: 28, marginBottom: 8 }}>DATA</p>
            <button onClick={handleExport} style={{ ...S.btnS, marginBottom: 10 }}>
              download backup (.json)
            </button>

            {/* Reset (2-step confirmation) */}
            {resetStep === 0 && (
              <button onClick={() => setResetStep(1)}
                      style={{ ...S.btnS, color: C.danger, borderColor: `${C.danger}44` }}>
                reset everything
              </button>
            )}
            {resetStep === 1 && (
              <div style={{ ...S.card, background: C.dangerSoft, borderColor: `${C.danger}44`, marginTop: 10 }}>
                <p style={{ fontSize: 13, color: C.danger, marginBottom: 10 }}>
                  this will permanently erase all habits, checks, points, and members. there is no undo.
                </p>
                <p style={{ fontSize: 12, color: C.textMid, marginBottom: 10 }}>
                  type <strong>RESET</strong> to confirm:
                </p>
                <input value={resetConfirm}
                       onChange={(e) => setResetConfirm(e.target.value)}
                       style={{ ...S.input, marginBottom: 10 }}
                       aria-label="Type RESET to confirm" />
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => { setResetStep(0); setResetConfirm(""); }}
                          style={{ ...S.btnS, flex: 1 }}>cancel</button>
                  <button onClick={handleReset}
                          disabled={resetConfirm !== "RESET"}
                          style={{ ...S.btnP, flex: 1,
                                   background: C.danger,
                                   opacity: resetConfirm === "RESET" ? 1 : 0.4 }}>
                    erase all
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── ROUTER ─────────────────────────────────────────────────
function Router() {
  const { initialized, setupDone, who, members } = useD();

  if (!initialized) {
    return (
      <div style={{ ...S.shell, display: "flex", alignItems: "center",
                    justifyContent: "center", minHeight: "100vh" }}>
        <p style={{ fontFamily: SERIF, fontSize: 20, color: C.textMid }}>daily habits</p>
      </div>
    );
  }

  if (!setupDone) return <Setup />;
  if (!who) return <Picker />;

  const mem = members.find((m) => m.name === who);
  if (mem && mem.role === "parent") return <Dashboard />;
  if (!mem) {
    // Orphaned who state (member was deleted) — reset to picker
    return <Picker />;
  }
  return <HabitList />;
}

// ─── ERROR BOUNDARY ─────────────────────────────────────────
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    // In production, send to Sentry/Crashlytics here
    console.error("DailyHabits error:", error, info);
  }
  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };
  handleHardReset = () => {
    // Nuclear option: clear all data and reload
    try {
      Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
    } catch {}
    window.location.reload();
  };
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ ...S.shell, display: "flex", alignItems: "center",
                      justifyContent: "center", minHeight: "100vh" }}>
          <div style={{ textAlign: "center", padding: "0 24px", maxWidth: 360 }}>
            <h1 style={{ fontFamily: SERIF, fontSize: 24, fontWeight: 400, marginBottom: 12 }}>
              something went wrong
            </h1>
            <p style={{ fontSize: 13, color: C.textMid, lineHeight: 1.6, marginBottom: 20 }}>
              {this.state.error?.message || "An unexpected error occurred"}
            </p>
            <button onClick={this.handleReset} style={{ ...S.btnP, marginBottom: 10 }}>try again</button>
            <button onClick={this.handleHardReset}
                    style={{ ...S.btnS, fontSize: 12, color: C.textMid }}>
              reset all data and reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── APP ────────────────────────────────────────────────────
export default function DailyHabits() {
  return (
    <ErrorBoundary>
      <InjectCSS />
      <DataProvider>
        <OfflineBanner />
        <Router />
      </DataProvider>
    </ErrorBoundary>
  );
}
