// daily habits — render test harness
//
// Loads Daily Habits.html in jsdom, stubs Firebase + service worker,
// then drives the app through each major screen and asserts key
// elements appear. Run with `node render-test.js` (requires jsdom).
//
// Schema target: v5 (post-Firebase, family-code-gated)

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('/tmp/node_modules/jsdom');

const HTML_PATH = path.resolve(__dirname, '..', 'Daily Habits.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

// ─── BUILD A DOM WITH STUBS ────────────────────────────────
const stubDb = {
  _data: {},
  ref(p) {
    const self = this;
    return {
      child: (sub) => self.ref(p + '/' + sub),
      on: (evt, cb) => { setTimeout(() => cb({ val: () => null }), 0); return cb; },
      off: () => {},
      set: (v) => { self._data[p] = v; return Promise.resolve(); },
      remove: () => { delete self._data[p]; return Promise.resolve(); },
      once: () => Promise.resolve({ val: () => self._data[p] || null }),
    };
  },
};

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'http://localhost/',
  resources: undefined, // skip external CSS / fonts
  beforeParse(window) {
    // Stub Firebase before the inline scripts run
    window.firebase = {
      initializeApp: () => {},
      database: () => stubDb,
      auth: () => ({
        onAuthStateChanged: () => {},
        signInAnonymously: () => Promise.resolve(),
      }),
    };
    window.HAS_FIREBASE_CONFIG = false;
    window.__db = stubDb;
    window.__fbReady = true;
    window.alert = () => {};
    window.confirm = () => true;
    window.matchMedia = () => ({ matches: false, addListener: () => {}, removeListener: () => {} });
    // Stub service worker registration
    Object.defineProperty(window.navigator, 'serviceWorker', {
      value: { register: () => Promise.resolve() },
      writable: true,
    });
    // Stub crypto.subtle for PIN hashing in older jsdom
    if (!window.crypto || !window.crypto.subtle) {
      const cryptoStub = require('crypto');
      window.crypto = {
        subtle: {
          digest: async (algo, data) => {
            const buf = Buffer.from(data);
            return cryptoStub.createHash('sha256').update(buf).digest();
          },
        },
        getRandomValues: (a) => cryptoStub.randomFillSync(a),
      };
    }
  },
});

// Wait for Babel to compile the inline JSX. Babel-standalone runs synchronously
// once parsed, but React effects run on next tick.
async function ready() {
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 50));
    if (dom.window.document.querySelector('#root *')) return;
  }
  throw new Error('app never rendered');
}

const { window } = dom;
const { document } = window;
const root = () => document.getElementById('root');
const text = () => root() ? root().textContent : '';
const html_ = () => root() ? root().innerHTML : '';

// ─── ASSERT HELPER ─────────────────────────────────────────
let pass = 0, fail = 0;
function assert(label, cond) {
  if (cond) { console.log('  ✓ ' + label); pass++; }
  else { console.log('  ✗ ' + label); fail++; }
}

function findButton(label) {
  const btns = [...document.querySelectorAll('button')];
  return btns.find(b => b.textContent.trim().toLowerCase() === label.toLowerCase());
}

function clickByLabel(label) {
  const b = findButton(label);
  if (!b) throw new Error(`button "${label}" not found`);
  b.click();
}

async function tick(ms = 100) { await new Promise(r => setTimeout(r, ms)); }

// ─── MAIN ──────────────────────────────────────────────────
(async () => {
  await ready();

  // ─── SCENARIO 1: FAMILY CODE GATE ────────────────────────
  console.log('\n[1] family code gate');
  assert('shows app name "daily habits"', text().includes('daily habits'));
  assert('offers "start a new family"', !!findButton('start a new family'));
  assert('offers "join with a code"', !!findButton('join with a code'));
  assert('shows offline-only banner (no firebase config)', text().toLowerCase().includes('offline-only'));

  // ─── SCENARIO 2: JOIN FLOW VALIDATION ────────────────────
  console.log('\n[2] join flow');
  clickByLabel('join with a code');
  await tick();
  assert('join screen has code input', !!document.querySelector('input[aria-label="Family code"]'));
  assert('join button disabled before 6 chars', findButton('join')?.disabled);
  // type 6 chars
  const codeInput = document.querySelector('input[aria-label="Family code"]');
  codeInput.value = 'TEST23';
  codeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  // back out
  clickByLabel('back');
  await tick();

  // ─── SCENARIO 3: CREATE FAMILY → SETUP ───────────────────
  console.log('\n[3] create family');
  clickByLabel('start a new family');
  await tick();
  clickByLabel('create family');
  await tick(200);
  assert('setup wizard step 1 shows', text().toLowerCase().includes("who's in the family"));
  assert('setup has child/parent role pills', text().includes('child') && text().includes('parent'));

  // Fill in a member
  const nameInput = document.querySelector('input[aria-label="Family member 1 name"]');
  nameInput.value = 'Sam';
  nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await tick();
  clickByLabel('next');
  await tick();
  assert('step 2: shape the daily list', text().toLowerCase().includes('shape the daily list'));
  clickByLabel('next');
  await tick();
  assert('step 3: shared chores / rotation', text().toLowerCase().includes('shared chores') || text().toLowerCase().includes('rotation'));
  clickByLabel('next');
  await tick();
  assert('step 4: parent pin', text().toLowerCase().includes('parent pin'));
  const pinInput = document.querySelector('input[type="password"]');
  pinInput.value = '1234';
  pinInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await tick();

  // ─── SCENARIO 4: MAJOR-FEATURE STRING CHECKS ─────────────
  // Don't drive the whole app; just confirm key features are present in source.
  console.log('\n[4] feature presence (source-level)');
  const src = html;
  assert('Firebase sync layer present', src.includes('createFamily') && src.includes('joinFamily'));
  assert('PIN hashed with SHA-256', src.includes('sha256') && src.includes('PIN_SALT'));
  assert('stable member-id rotation', src.includes('hashStr') && src.includes('localDayIndex'));
  assert('day-total snapshots', src.includes('dayTotals'));
  assert('back-fill audit trail (b/at fields)', src.includes('backFill') && src.includes(' b:true'));
  assert('orphaned data recovery', src.includes('orphaned') && src.includes('restoreOrphan'));
  assert('reading-level toggle', src.includes('simpleCopy') && src.includes('SIMPLE_COPY'));
  assert('quiet hours', src.includes('quietHours'));
  assert('pause periods', src.includes('pauseCovers') && src.includes('addPause'));
  assert('per-kid color picker', src.includes('updateMember(member.id, {color'));
  assert('yesterday recap card', src.includes('yesterday') && src.includes("hour < 12"));
  assert('sound + haptic feedback', src.includes('playTone') && src.includes('navigator.vibrate'));
  assert('evening notification scheduler', src.includes('scheduleEveningNudge') && src.includes('Notification'));
  assert('service worker registration', src.includes("serviceWorker.register('sw.js')"));
  assert('PWA manifest linked', src.includes('rel="manifest"'));
  assert('apple-touch-icon linked', src.includes('apple-touch-icon'));
  assert('family-code-scoped storage', src.includes('storeKey') && src.includes('KEY_PREFIX'));

  // ─── SCENARIO 5: EXTERNAL FILES ─────────────────────────
  console.log('\n[5] companion files');
  const projRoot = path.resolve(__dirname, '..');
  assert('manifest.json exists', fs.existsSync(path.join(projRoot, 'manifest.json')));
  assert('sw.js exists', fs.existsSync(path.join(projRoot, 'sw.js')));
  assert('firebase-config.js exists', fs.existsSync(path.join(projRoot, 'firebase-config.js')));
  assert('icon-192 exists', fs.existsSync(path.join(projRoot, 'icons/icon-192.png')));
  assert('icon-512 exists', fs.existsSync(path.join(projRoot, 'icons/icon-512.png')));
  assert('maskable icon exists', fs.existsSync(path.join(projRoot, 'icons/icon-maskable-512.png')));
  assert('apple-touch-icon exists', fs.existsSync(path.join(projRoot, 'icons/apple-touch-icon.png')));
  assert('README.md exists', fs.existsSync(path.join(projRoot, 'README.md')));

  // ─── SUMMARY ────────────────────────────────────────────
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => {
  console.error('TEST HARNESS ERROR:', e);
  process.exit(1);
});
