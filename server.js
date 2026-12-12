// Real Estate & Construction Multi-Site Inventory & Workforce Management Server
// Zero-dependency pure Node.js server with REST API, Static Asset Serving, Workforce & Salary Tracking

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');
const crypto = require('crypto');

// Zero-dependency .env loader (for local cloud DB testing without external packages)
if (process.env.DISABLE_DOTENV !== 'true') {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    try {
      const lines = fs.readFileSync(envFile, 'utf-8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (key && process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    } catch (err) {
      console.error('Warning loading .env:', err.message);
    }
  }
}

const { createStorageEngine } = require('./lib/cloudStorage');
const { createBackupManager, sanitizeBackupPayload } = require('./lib/backupManager');

const PORT = process.env.PORT || 3000;
const SEED_DATA_DIR = path.join(__dirname, 'data');
const DATA_DIR = process.env.DATA_DIR || SEED_DATA_DIR;
const DB_FILE = path.join(DATA_DIR, 'inventory_db.json');
const PRESETS_FILE = path.join(DATA_DIR, 'presets.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const storage = createStorageEngine({
  dataDir: DATA_DIR,
  seedDir: SEED_DATA_DIR,
  dbFile: DB_FILE,
  presetsFile: PRESETS_FILE,
  sessionsFile: SESSIONS_FILE
});
storage.bootstrapDataDir();

let dbCache = null;
let presetsCache = null;

const backupManager = createBackupManager({
  dataDir: DATA_DIR,
  storage,
  sanitizeEmployeeFn: (emp) => sanitizeEmployeeForDirector(emp),
  getDb: () => dbCache,
  onDatabaseRestored: (restoredDb) => {
    dbCache = restoredDb;
    ensureDbCollections();
    saveDatabase(false);
  }
});

const activeSessions = new Map();
const loginAttempts = new Map();
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function serializeSessionsObj() {
  const obj = {};
  const now = Date.now();
  activeSessions.forEach((sess, token) => {
    if (sess && sess.loginTime && (now - sess.loginTime <= SESSION_TTL_MS)) {
      obj[token] = sess;
    }
  });
  return obj;
}

function hydrateSessionsFromObj(parsed) {
  const now = Date.now();
  Object.entries(parsed || {}).forEach(([token, sess]) => {
    if (sess && sess.loginTime && (now - sess.loginTime <= SESSION_TTL_MS)) {
      activeSessions.set(token, sess);
    }
  });
}

function loadSessions() {
  try {
    if (fs.existsSync(SESSIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf-8'));
      hydrateSessionsFromObj(parsed);
    }
  } catch (err) {
    console.error('Error loading sessions:', err);
  }
}

function saveSessions() {
  try {
    const obj = serializeSessionsObj();
    storage.writeJsonAtomic(SESSIONS_FILE, obj);
    storage.queueCloudWrite('sessions', obj);
  } catch (err) {
    console.error('Error saving sessions:', err);
  }
}

loadSessions();

function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifySecret(plain, stored) {
  if (!plain || !stored) return false;
  const candidate = String(plain).trim();
  const target = String(stored).trim();
  if (target.startsWith('scrypt:')) {
    const parts = target.split(':');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(candidate, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(target, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseGoogleEmailList(raw) {
  return String(raw || '')
    .split(/[\s,;]+/)
    .map(e => e.trim().toLowerCase())
    .filter(e => e && e.includes('@'));
}

function getResolvedGoogleClientId(authConfig) {
  return String((authConfig && authConfig.googleClientId) || process.env.GOOGLE_CLIENT_ID || '').trim();
}

let lastHealthDbPingAt = 0;
let lastHealthDbPingResult = null;
const HEALTH_DB_PING_INTERVAL_MS = 6 * 60 * 60 * 1000;

function verifyGoogleIdToken(idToken, expectedClientId) {
  return new Promise((resolve, reject) => {
    const endpoint = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
    https.get(endpoint, (resp) => {
      let raw = '';
      resp.on('data', chunk => { raw += chunk; });
      resp.on('end', () => {
        try {
          if (resp.statusCode !== 200) {
            return reject(new Error('Invalid or expired Google Sign-In token'));
          }
          const payload = JSON.parse(raw);
          if (expectedClientId && payload.aud !== expectedClientId) {
            return reject(new Error('Google Client ID mismatch'));
          }
          if (payload.email_verified !== 'true' && payload.email_verified !== true) {
            return reject(new Error('Google account email is not verified'));
          }
          resolve(payload);
        } catch (err) {
          reject(new Error('Failed to parse Google verification response'));
        }
      });
    }).on('error', () => reject(new Error('Unable to reach Google authentication servers')));
  });
}

// OWASP Recommended Security Headers
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'
};

const WEAK_PINS = new Set([
  '0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999',
  '1234', '4321', '12345', '54321', '00000', '11111', '123456', '654321', '000000', '111111'
]);

function isWeakPin(pinStr) {
  const s = String(pinStr || '').trim();
  if (!s) return true;
  if (WEAK_PINS.has(s.toLowerCase())) return true;
  if (/^(.)\1+$/.test(s)) return true;
  if (s.length >= 4 && ('0123456789'.includes(s) || '9876543210'.includes(s))) return true;
  return false;
}

function getSessionId(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex').slice(0, 16);
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers['cookie'] || '';
  raw.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try {
        out[k] = decodeURIComponent(v);
      } catch (_) {
        out[k] = v;
      }
    }
  });
  return out;
}

function extractRequestToken(req) {
  const authHeader = req.headers['authorization'] || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req);
  return cookies.amitus_session || '';
}

function buildSessionCookie(req, token, remember = true) {
  const proto = (req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isSecure = proto === 'https';
  const parts = [
    `amitus_session=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/'
  ];
  if (remember) {
    parts.push(`Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
  }
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function buildClearCookie(req) {
  const proto = (req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isSecure = proto === 'https';
  return `amitus_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${isSecure ? '; Secure' : ''}`;
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function getRateLimitKeys(ip, accountIdentifier = '') {
  const keys = [];
  if (ip) keys.push(`ip:${ip}`);
  const acct = String(accountIdentifier || '').trim().toLowerCase();
  if (acct) keys.push(`acct:${acct}`);
  return keys;
}

function checkRateLimit(ip, accountIdentifier = '') {
  const now = Date.now();
  const keys = getRateLimitKeys(ip, accountIdentifier);

  for (const key of keys) {
    const record = loginAttempts.get(key);
    if (!record) continue;

    if (record.blockedUntil && now < record.blockedUntil) {
      const remainingSeconds = Math.ceil((record.blockedUntil - now) / 1000);
      return {
        allowed: false,
        message: `Too many failed attempts. Login locked for ${remainingSeconds}s.`
      };
    }

    if (now - record.lastAttempt > 15 * 60 * 1000) {
      loginAttempts.delete(key);
    }
  }

  return { allowed: true };
}

function recordFailedLogin(ip, accountIdentifier = '') {
  const now = Date.now();
  const keys = getRateLimitKeys(ip, accountIdentifier);

  for (const key of keys) {
    const record = loginAttempts.get(key) || { attempts: 0, lastAttempt: now };
    record.attempts += 1;
    record.lastAttempt = now;

    if (record.attempts >= 5) {
      record.blockedUntil = now + 15 * 60 * 1000; // 15 min lock
    }
    loginAttempts.set(key, record);
  }
}

function resetFailedLogins(ip, accountIdentifier = '') {
  getRateLimitKeys(ip, accountIdentifier).forEach(k => loginAttempts.delete(k));
}

function getAuthenticatedUser(req) {
  const token = extractRequestToken(req);
  if (token && activeSessions.has(token)) {
    const session = activeSessions.get(token);
    if (Date.now() - session.loginTime > SESSION_TTL_MS) {
      activeSessions.delete(token);
      saveSessions();
      return null;
    }
    session.lastSeen = Date.now();
    return session;
  }
  return null;
}


function ensureDbCollections() {
  if (!dbCache) {
    dbCache = { settings: {}, projects: [], inventory: [], transactions: [], employees: [], salaryPayments: [] };
  }
  dbCache.settings = dbCache.settings || {};
  if (dbCache.settings.businessName === 'Amitus Infra') {
    dbCache.settings.businessName = 'Amitus Construction';
  }
  dbCache.projects = dbCache.projects || [];
  dbCache.inventory = dbCache.inventory || [];
  dbCache.transactions = dbCache.transactions || [];
  dbCache.employees = dbCache.employees || [];
  dbCache.salaryPayments = dbCache.salaryPayments || [];
  dbCache.flats = dbCache.flats || [];
  dbCache.suppliers = dbCache.suppliers || [];
  dbCache.vendorBills = dbCache.vendorBills || [];
  dbCache.attendance = dbCache.attendance || [];
  dbCache.sitePhotos = dbCache.sitePhotos || [];
  dbCache.siteExpenses = dbCache.siteExpenses || [];
  dbCache.cashFlowEntries = dbCache.cashFlowEntries || [];
}

function loadDatabase(forceDiskReload = false) {
  if (!dbCache || forceDiskReload) {
    try {
      if (fs.existsSync(DB_FILE)) {
        const content = fs.readFileSync(DB_FILE, 'utf-8');
        dbCache = JSON.parse(content);
      } else {
        dbCache = { settings: {}, projects: [], inventory: [], transactions: [], employees: [], salaryPayments: [] };
        saveDatabase(false);
      }
    } catch (err) {
      console.error('Error loading database:', err);
      dbCache = { settings: {}, projects: [], inventory: [], transactions: [], employees: [], salaryPayments: [] };
    }
  }

  ensureDbCollections();

  if (!presetsCache || forceDiskReload) {
    try {
      if (fs.existsSync(PRESETS_FILE)) {
        presetsCache = JSON.parse(fs.readFileSync(PRESETS_FILE, 'utf-8'));
      } else {
        presetsCache = [];
      }
    } catch (err) {
      console.error('Error loading presets:', err);
      presetsCache = [];
    }
  }
}

function saveDatabase(triggerPreEditSnapshot = true) {
  try {
    if (triggerPreEditSnapshot) {
      backupManager.maybePreEditSnapshot('auto-edit');
    }
    storage.writeJsonAtomic(DB_FILE, dbCache);
    storage.queueCloudWrite('inventory_db', dbCache);
  } catch (err) {
    console.error('Error saving database:', err);
  }
}

/** Compute spherical Haversine distance in integer meters between two WGS84 points. */
function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const la1 = Number(lat1);
  const lo1 = Number(lng1);
  const la2 = Number(lat2);
  const lo2 = Number(lng2);
  if (![la1, lo1, la2, lo2].every(Number.isFinite)) return null;
  if (Math.abs(la1) > 90 || Math.abs(la2) > 90 || Math.abs(lo1) > 180 || Math.abs(lo2) > 180) return null;

  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(la2 - la1);
  const dLng = toRad(lo2 - lo1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(la1)) * Math.cos(toRad(la2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/** Validate device coordinates and check geofence boundary for a project site. */
function evaluateGeoAttendance(project, lat, lng, accuracy) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (lat === undefined || lat === null || lng === undefined || lng === null || lat === '' || lng === '') {
    return null;
  }
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || Math.abs(latNum) > 90 || Math.abs(lngNum) > 180) {
    return null;
  }

  const accNum = accuracy !== undefined && accuracy !== null && accuracy !== '' && Number.isFinite(Number(accuracy))
    ? Math.max(0, Math.round(Number(accuracy)))
    : null;

  const hasSiteFence = project && Number.isFinite(Number(project.geoLat)) && Number.isFinite(Number(project.geoLng));
  const radiusMeters = project && Number(project.geoRadiusMeters) > 0 ? Math.round(Number(project.geoRadiusMeters)) : 200;
  const distanceMeters = hasSiteFence ? calculateDistanceMeters(latNum, lngNum, project.geoLat, project.geoLng) : null;

  let geoStatus = 'no-geofence';
  if (distanceMeters !== null) {
    geoStatus = distanceMeters <= radiusMeters ? 'verified' : 'outside';
  }

  return {
    lat: Number(latNum.toFixed(6)),
    lng: Number(lngNum.toFixed(6)),
    accuracy: accNum,
    distanceMeters,
    radiusMeters: hasSiteFence ? radiusMeters : null,
    geoStatus,
    capturedAt: new Date().toISOString()
  };
}

/** Compute effective daily rate for daily wage workers and salaried staff alike. */
function resolveEmployeeDailyRate(emp, explicitRate) {
  const raw = Number(explicitRate);
  if (Number.isFinite(raw) && raw > 0) return raw;
  if (!emp) return 650;
  if (emp.wageType === 'Monthly Salary') {
    const monthly = Number(emp.wageRate) || 0;
    return monthly > 0 ? Math.round(monthly / 30) : 650;
  }
  return Number(emp.dailyWage || emp.wageRate) || 650;
}

/** Format current clock in IST hh:mm AM/PM. */
function formatIstTime(dateObj = new Date()) {
  return dateObj.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

/** Strip wage amounts from attendance rows for non-director roles (supervisor & staff). */
function sanitizeAttendanceForRole(list, role) {
  if (role === 'director') return list || [];
  return (list || []).map(({ wageRate, earned, ...rest }) => rest);
}

/** Never expose hashed employee personal PINs in API responses; expose boolean indicator only. */
function sanitizeEmployeeForDirector(emp) {
  if (!emp) return emp;
  const { staffPin, ...rest } = emp;
  return { ...rest, hasCustomPin: Boolean(staffPin) };
}

/** Match an active employee strictly by Employee ID (e.g. emp_1) or normalized mobile digits. */
function findActiveEmployeeByIdentifier(employees, identifier) {
  const raw = String(identifier || '').trim().toLowerCase();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  const last10 = digits.length >= 10 ? digits.slice(-10) : digits;

  return (employees || []).find(e => {
    if (e.status && e.status !== 'Active') return false;
    if (String(e.id || '').toLowerCase() === raw) return true;
    const empDigits = String(e.phone || '').replace(/\D/g, '');
    if (!empDigits || !digits) return false;
    const empLast10 = empDigits.length >= 10 ? empDigits.slice(-10) : empDigits;
    return empDigits === digits || (last10.length >= 8 && empLast10 === last10);
  }) || null;
}

const MATERIAL_DIVISIONS = ['Civil Items', 'Plumbing', 'Electrical', 'Colours', 'Hardware', 'CP & Sanitary'];

/** Map item category/name/division onto the 6 canonical construction divisions. */
function resolveMaterialDivision(division, category, name) {
  if (division && MATERIAL_DIVISIONS.includes(division)) return division;
  const d = String(division || '').toLowerCase();
  if (d.includes('cp') || d.includes('sanitary')) return 'CP & Sanitary';
  if (d.includes('plumb')) return 'Plumbing';
  if (d.includes('elect')) return 'Electrical';
  if (d.includes('colour') || d.includes('color') || d.includes('paint')) return 'Colours';
  if (d.includes('hardware') || d.includes('tool')) return 'Hardware';
  if (d.includes('civil')) return 'Civil Items';

  const c = String(category || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  if (c.includes('cp') || (c.includes('sanitary') && !n.includes('pipe')) || n.includes('mixer') || n.includes('basin') || n.includes('commode') || n.includes('wc')) {
    return n.includes('pipe') ? 'Plumbing' : 'CP & Sanitary';
  }
  if (c.includes('plumb') || n.includes('cpvc') || n.includes('upvc') || n.includes('pipe')) return 'Plumbing';
  if (c.includes('elect') || n.includes('wire') || n.includes('mcb') || n.includes('switch')) return 'Electrical';
  if (c.includes('colour') || (c.includes('paint') && !n.includes('dr. fixit') && !n.includes('waterproof'))) return 'Colours';
  if (c.includes('hardware') || n.includes('binding wire') || n.includes('safety') || n.includes('lock') || n.includes('hinge') || n.includes('nail')) return 'Hardware';
  return 'Civil Items';
}

/**
 * Compute Opening Stock -> Dealing/Movements -> Closing Stock ledger per inventory item.
 * Works consistently across any date window [fromDate, toDate] by stepping backward from live stock.
 */
function computeStockLedger(db, { projectId = 'all', division = 'all', fromDate = '', toDate = '' } = {}) {
  let items = [...(db.inventory || [])];
  if (projectId && projectId !== 'all') {
    items = items.filter(i => i.projectId === projectId);
  }

  const allTx = [...(db.transactions || [])];
  const fromKey = fromDate || '';
  const toKey = toDate || '';

  const rows = items.map(item => {
    const div = resolveMaterialDivision(item.division, item.category, item.name);
    const rate = Number(item.unitRate ?? item.subsidizedPrice ?? item.standardPrice) || 0;
    const currentQty = Number(item.quantity) || 0;

    // Match transactions affecting this inventory item
    const matchingTx = allTx.filter(tx => {
      if (tx.itemId === item.id) return true;
      if (tx.type === 'TRANSFER' && tx.toItemId === item.id) return true;
      if (tx.type === 'TRANSFER' && !tx.toItemId && tx.toProjectId === item.projectId &&
          String(tx.itemName || '').toLowerCase() === String(item.name || '').toLowerCase()) {
        return true;
      }
      return false;
    });

    const getDeltaForItem = (tx) => {
      const q = Number(tx.quantity) || 0;
      if (tx.type === 'INWARD' || tx.type === 'RETURN') return { delta: q, kind: 'inward' };
      if (tx.type === 'OUTWARD' || tx.type === 'DEALING') return { delta: -q, kind: 'dealing' };
      if (tx.type === 'TRANSFER') {
        const isIncoming = tx.toItemId === item.id ||
          (!tx.toItemId && tx.toProjectId === item.projectId && tx.projectId !== item.projectId);
        const isOutgoing = tx.itemId === item.id && tx.projectId === item.projectId && tx.toProjectId !== item.projectId;
        if (isIncoming) return { delta: q, kind: 'transferIn' };
        if (isOutgoing) return { delta: -q, kind: 'transferOut' };
      }
      return { delta: 0, kind: 'none' };
    };

    let afterToDelta = 0;
    let inwardQty = 0;
    let dealingQty = 0;
    let transferInQty = 0;
    let transferOutQty = 0;

    matchingTx.forEach(tx => {
      const txDay = String(tx.date || '').slice(0, 10);
      const { delta, kind } = getDeltaForItem(tx);
      if (!delta || kind === 'none') return;

      if (toKey && txDay > toKey) {
        afterToDelta += delta;
        return;
      }
      if (fromKey && txDay < fromKey) {
        return;
      }

      if (kind === 'inward') inwardQty += Math.abs(delta);
      if (kind === 'dealing') dealingQty += Math.abs(delta);
      if (kind === 'transferIn') transferInQty += Math.abs(delta);
      if (kind === 'transferOut') transferOutQty += Math.abs(delta);
    });

    const periodNetDelta = inwardQty + transferInQty - dealingQty - transferOutQty;
    const closingStock = Math.max(0, Number((currentQty - afterToDelta).toFixed(2)));
    const openingStock = !fromKey && !toKey && item.openingStock !== undefined && periodNetDelta === 0
      ? Number(item.openingStock)
      : Math.max(0, Number((closingStock - periodNetDelta).toFixed(2)));

    const proj = (db.projects || []).find(p => p.id === item.projectId);

    return {
      itemId: item.id,
      projectId: item.projectId,
      projectCode: proj ? proj.code : item.projectId,
      projectName: proj ? proj.name : item.projectId,
      isGodown: Boolean(proj?.isGodown || proj?.type?.toLowerCase().includes('yard') || proj?.type?.toLowerCase().includes('godown')),
      name: item.name,
      sku: item.sku || '',
      category: item.category || 'General',
      division: div,
      unit: item.unit || 'Units',
      unitRate: rate,
      openingStock,
      inwardQty: Number(inwardQty.toFixed(2)),
      transferInQty: Number(transferInQty.toFixed(2)),
      dealingQty: Number(dealingQty.toFixed(2)),
      transferOutQty: Number(transferOutQty.toFixed(2)),
      closingStock,
      openingValue: Math.round(openingStock * rate),
      dealingValue: Math.round(dealingQty * rate),
      closingValue: Math.round(closingStock * rate)
    };
  }).filter(r => !division || division === 'all' || r.division === division);

  const summary = rows.reduce((acc, r) => {
    acc.itemCount += 1;
    acc.openingValue += r.openingValue;
    acc.dealingValue += r.dealingValue;
    acc.closingValue += r.closingValue;
    return acc;
  }, { itemCount: 0, openingValue: 0, dealingValue: 0, closingValue: 0 });

  return { summary, rows };
}

/**
 * Aggregate unified Cash Flow (Inflows vs Outflows) plus Site-Wise Expense & Stock metrics.
 * Combines Flat Milestone receipts, Manual Cash Flow entries, Payroll, Supplier Payments,
 * and Site-Wise Extra Labour / Extra Misc expenses without double counting.
 */
function computeSiteExpensesAndCashFlow(db, { projectId = 'all', fromDate = '', toDate = '' } = {}) {
  const projects = db.projects || [];
  const ledgerEvents = [];

  const inRange = (d) => {
    const day = String(d || '').slice(0, 10);
    if (fromDate && day < fromDate) return false;
    if (toDate && day > toDate) return false;
    return true;
  };

  // 1. Flat Booking Paid Milestones -> INFLOW
  (db.flats || []).forEach(flat => {
    if (!flat.buyer) return;
    (flat.milestones || []).forEach(m => {
      if (m.status === 'paid' && Number(m.amount) > 0) {
        const payDate = m.paidDate || flat.buyer.bookingDate || '2026-11-01';
        if (!inRange(payDate)) return;
        ledgerEvents.push({
          id: `flat_${flat.id}_${m.id}`,
          date: payDate,
          projectId: flat.projectId,
          flowType: 'INFLOW',
          source: 'Flat Booking Milestone',
          category: 'Client Installment Receipt',
          description: `Flat ${flat.flatNumber} (${flat.buyer.name}) — ${m.stage || m.title || 'Installment'}`,
          partyName: flat.buyer.name,
          amount: Number(m.amount) || 0,
          paymentMode: 'Bank / Booking',
          editable: false
        });
      }
    });
  });

  // 2. Manual Cash Flow Entries -> INFLOW or OUTFLOW
  (db.cashFlowEntries || []).forEach(cf => {
    if (!inRange(cf.date)) return;
    ledgerEvents.push({
      id: cf.id,
      date: cf.date,
      projectId: cf.projectId || 'all',
      flowType: cf.flowType === 'INFLOW' ? 'INFLOW' : 'OUTFLOW',
      source: 'Direct Cash Ledger',
      category: cf.category || 'Cash Movement',
      description: cf.description || '',
      partyName: cf.partyName || '',
      amount: Number(cf.amount) || 0,
      paymentMode: cf.paymentMode || 'Cash',
      refNo: cf.refNo || '',
      editable: true,
      collection: 'cashFlowEntries'
    });
  });

  // 3. Salary & Wage Disbursements -> OUTFLOW
  (db.salaryPayments || []).forEach(pay => {
    if (!inRange(pay.date)) return;
    ledgerEvents.push({
      id: `pay_${pay.id}`,
      date: pay.date,
      projectId: pay.projectId || 'all',
      flowType: 'OUTFLOW',
      source: 'Staff Payroll',
      category: pay.type || 'Salary / Wage Payout',
      description: `${pay.employeeName}${pay.period ? ` (${pay.period})` : ''}`,
      partyName: pay.employeeName,
      amount: Number(pay.amount) || 0,
      paymentMode: pay.paymentMode || 'Cash',
      refNo: pay.transactionRef || '',
      editable: false
    });
  });

  // 4. Supplier Vendor Bill Payments -> OUTFLOW
  (db.vendorBills || []).forEach(bill => {
    const payments = bill.payments || [];
    if (payments.length > 0) {
      payments.forEach((p, idx) => {
        const payDate = p.date || bill.billDate;
        if (!inRange(payDate)) return;
        ledgerEvents.push({
          id: `vpay_${bill.id}_${idx}`,
          date: payDate,
          projectId: bill.projectId || 'all',
          flowType: 'OUTFLOW',
          source: 'Supplier Khata Payment',
          category: 'Material Supplier Payment',
          description: `${bill.supplierName} (${bill.invoiceNumber})`,
          partyName: bill.supplierName,
          amount: Number(p.amount) || 0,
          paymentMode: p.mode || 'Bank Transfer',
          refNo: bill.invoiceNumber || '',
          editable: false
        });
      });
    } else if (Number(bill.paidAmount) > 0 && inRange(bill.billDate)) {
      ledgerEvents.push({
        id: `vbill_${bill.id}`,
        date: bill.billDate,
        projectId: bill.projectId || 'all',
        flowType: 'OUTFLOW',
        source: 'Supplier Khata Payment',
        category: 'Material Supplier Payment',
        description: `${bill.supplierName} (${bill.invoiceNumber})`,
        partyName: bill.supplierName,
        amount: Number(bill.paidAmount) || 0,
        paymentMode: 'Bank Transfer',
        refNo: bill.invoiceNumber || '',
        editable: false
      });
    }
  });

  // 5. Site-Wise Extra Labour & Extra Misc Expenses -> OUTFLOW
  (db.siteExpenses || []).forEach(exp => {
    if (!inRange(exp.date)) return;
    ledgerEvents.push({
      id: exp.id,
      date: exp.date,
      projectId: exp.projectId || 'all',
      flowType: 'OUTFLOW',
      source: exp.expenseType === 'Extra Labour' ? 'Site Extra Labour' : 'Site Extra Misc',
      category: exp.expenseType || 'Extra Misc',
      description: `${exp.title}${exp.workerCount > 0 ? ` (${exp.workerCount} workers)` : ''}`,
      partyName: exp.paidTo || '',
      amount: Number(exp.amount) || 0,
      paymentMode: exp.paymentMode || 'Cash',
      refNo: exp.receiptNo || '',
      editable: true,
      collection: 'siteExpenses'
    });
  });

  const filteredEvents = (projectId && projectId !== 'all')
    ? ledgerEvents.filter(e => e.projectId === projectId)
    : ledgerEvents;

  filteredEvents.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  let totalInflow = 0;
  let totalOutflow = 0;
  filteredEvents.forEach(e => {
    if (e.flowType === 'INFLOW') totalInflow += e.amount;
    else totalOutflow += e.amount;
  });

  // Per-Site Breakdown (Expense + Stock Management + Extra Labour + Extra Misc)
  const siteBreakdown = projects.map(p => {
    const siteItems = (db.inventory || []).filter(i => i.projectId === p.id);
    const closingStockValue = siteItems.reduce((acc, i) => acc + ((Number(i.quantity) || 0) * (Number(i.unitRate ?? i.subsidizedPrice ?? i.standardPrice) || 0)), 0);
    const siteExps = (db.siteExpenses || []).filter(e => e.projectId === p.id && inRange(e.date));
    const extraLabourTotal = siteExps.filter(e => e.expenseType === 'Extra Labour').reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
    const extraMiscTotal = siteExps.filter(e => e.expenseType !== 'Extra Labour').reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

    const payrollPaid = ledgerEvents
      .filter(e => e.projectId === p.id && e.source === 'Staff Payroll')
      .reduce((acc, e) => acc + e.amount, 0);
    const supplierPaid = ledgerEvents
      .filter(e => e.projectId === p.id && e.source === 'Supplier Khata Payment')
      .reduce((acc, e) => acc + e.amount, 0);
    const directOutflow = ledgerEvents
      .filter(e => e.projectId === p.id && e.source === 'Direct Cash Ledger' && e.flowType === 'OUTFLOW')
      .reduce((acc, e) => acc + e.amount, 0);
    const siteInflow = ledgerEvents
      .filter(e => e.projectId === p.id && e.flowType === 'INFLOW')
      .reduce((acc, e) => acc + e.amount, 0);

    const totalSiteExpense = payrollPaid + supplierPaid + extraLabourTotal + extraMiscTotal + directOutflow;

    return {
      projectId: p.id,
      code: p.code,
      name: p.name,
      isGodown: Boolean(p.isGodown || p.type?.toLowerCase().includes('yard') || p.type?.toLowerCase().includes('godown')),
      stockItemCount: siteItems.length,
      closingStockValue: Math.round(closingStockValue),
      payrollPaid: Math.round(payrollPaid),
      supplierPaid: Math.round(supplierPaid),
      extraLabourTotal: Math.round(extraLabourTotal),
      extraMiscTotal: Math.round(extraMiscTotal),
      directOutflow: Math.round(directOutflow),
      totalSiteExpense: Math.round(totalSiteExpense),
      siteInflow: Math.round(siteInflow),
      netCashPosition: Math.round(siteInflow - totalSiteExpense)
    };
  });

  const extraLabourGrandTotal = siteBreakdown.reduce((acc, s) => acc + s.extraLabourTotal, 0);
  const extraMiscGrandTotal = siteBreakdown.reduce((acc, s) => acc + s.extraMiscTotal, 0);

  return {
    summary: {
      totalInflow: Math.round(totalInflow),
      totalOutflow: Math.round(totalOutflow),
      netCashFlow: Math.round(totalInflow - totalOutflow),
      extraLabourTotal: Math.round(extraLabourGrandTotal),
      extraMiscTotal: Math.round(extraMiscGrandTotal),
      totalExtraSiteExpenses: Math.round(extraLabourGrandTotal + extraMiscGrandTotal)
    },
    siteBreakdown,
    events: filteredEvents
  };
}

// Compute comprehensive real-time statistics including workforce, salary burn, and materials
function computeStats(db) {
  let totalStockValue = 0;
  let totalItemsCount = db.inventory.length;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  let totalStaffNeeded = 0;
  let totalStaffDeployed = 0;
  let totalDailyLabourWage = 0;

  const projectMap = {};
  db.projects.forEach(p => {
    const needed = Number(p.staffNeeded) || 0;
    const deployed = Number(p.staffDeployed) || 0;
    const wageRate = Number(p.dailyWageRate) || 650;

    totalStaffNeeded += needed;
    totalStaffDeployed += deployed;
    totalDailyLabourWage += (deployed * wageRate);

    projectMap[p.id] = {
      ...p,
      itemCount: 0,
      totalStockValue: 0,
      lowStockCount: 0,
      categories: {},
      employeeCount: 0,
      monthlySalaryBurn: 0,
      dailyWageBurn: 0
    };
  });

  const overallStaffingRatio = totalStaffNeeded > 0
    ? Math.round((totalStaffDeployed / totalStaffNeeded) * 100)
    : 100;

  const categoryMap = {};

  db.inventory.forEach(item => {
    const qty = Number(item.quantity) || 0;
    const rate = Number(item.unitRate ?? item.subsidizedPrice ?? item.standardPrice) || 0;
    const minAlert = Number(item.minStockAlert) || 0;

    const itemVal = qty * rate;
    totalStockValue += itemVal;

    if (qty <= 0) {
      outOfStockCount++;
      lowStockCount++;
    } else if (qty <= minAlert) {
      lowStockCount++;
    }

    const cat = item.category || 'General';
    if (!categoryMap[cat]) {
      categoryMap[cat] = {
        name: cat,
        itemCount: 0,
        totalValue: 0
      };
    }
    categoryMap[cat].itemCount++;
    categoryMap[cat].totalValue += itemVal;

    if (projectMap[item.projectId]) {
      const p = projectMap[item.projectId];
      p.itemCount++;
      p.totalStockValue += itemVal;
      if (qty <= minAlert) p.lowStockCount++;
      p.categories[cat] = (p.categories[cat] || 0) + itemVal;
    }
  });

  // Employee & Salary Aggregations
  const employees = db.employees || [];
  const salaryPayments = db.salaryPayments || [];

  let totalActiveEmployees = 0;
  let totalMonthlySalaryLiability = 0;
  let totalDailyWageCommitment = 0;

  employees.forEach(emp => {
    if (emp.status === 'Active') {
      totalActiveEmployees++;
      const rate = Number(emp.wageRate) || 0;
      if (emp.wageType === 'Monthly Salary') {
        totalMonthlySalaryLiability += rate;
      } else if (emp.wageType === 'Daily Wage') {
        totalDailyWageCommitment += rate;
      }

      if (projectMap[emp.assignedProjectId]) {
        const p = projectMap[emp.assignedProjectId];
        p.employeeCount++;
        if (emp.wageType === 'Monthly Salary') p.monthlySalaryBurn += rate;
        if (emp.wageType === 'Daily Wage') p.dailyWageBurn += rate;
      }
    }
  });

  let totalPaidOverall = 0;
  let totalAdvanceGiven = 0;
  salaryPayments.forEach(pay => {
    const amt = Number(pay.amount) || 0;
    totalPaidOverall += amt;
    if (pay.type === 'Advance Payout') {
      totalAdvanceGiven += amt;
    }
  });

  return {
    totalStockValue,
    totalItemsCount,
    lowStockCount,
    outOfStockCount,
    totalStaffNeeded,
    totalStaffDeployed,
    overallStaffingRatio,
    totalDailyLabourWage,
    totalActiveEmployees,
    totalMonthlySalaryLiability,
    totalDailyWageCommitment,
    totalPaidOverall,
    totalAdvanceGiven,
    activeSitesCount: db.projects.filter(p => p.status === 'Active' || p.status === 'Finishing').length,
    totalSitesCount: db.projects.length,
    projectStats: Object.values(projectMap),
    categoryStats: Object.values(categoryMap)
  };
}

// 9:00 PM Daily WhatsApp Operations Briefing Generator
function generateDailyWhatsAppBrief(db, customDate = null, portalUrl = null) {
  const dateObj = customDate ? new Date(customDate) : new Date();
  const dateStr = dateObj.toISOString().split('T')[0];
  const formattedDate = dateObj.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  const employees = db.employees || [];
  const salaryPayments = db.salaryPayments || [];
  const inventory = db.inventory || [];
  const transactions = db.transactions || [];
  const projects = db.projects || [];

  const activeEmps = employees.filter(e => e.status === 'Active');
  const dailyLabor = activeEmps.filter(e => e.wageType === 'Daily Wage');
  const salariedStaff = activeEmps.filter(e => e.wageType === 'Monthly Salary');
  const dailyWageCommitment = dailyLabor.reduce((acc, e) => acc + (Number(e.wageRate) || 0), 0);
  const todayAtt = (db.attendance || []).filter(a => a.date === dateStr);
  const todayPresent = todayAtt.filter(a => a.status === 'present' || a.status === 'half').length;
  const todayGeoVerified = todayAtt.filter(a => a.geoStatus === 'verified').length;

  const todayPayments = salaryPayments.filter(p => p.date === dateStr || (p.date && p.date.startsWith(dateStr)));
  const todayPaidAmt = todayPayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const totalPaidAllTime = salaryPayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const totalAdvances = salaryPayments.filter(p => p.type === 'Advance Payout').reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  const todayTx = transactions.filter(t => t.date && t.date.startsWith(dateStr));
  const todayInward = todayTx.filter(t => t.type === 'INWARD');
  const todayTransfers = todayTx.filter(t => t.type === 'TRANSFER');

  const lowStockItems = inventory.filter(i => i.quantity <= i.minStockAlert);

  const siteStaffLines = projects.map(p => {
    const siteEmps = activeEmps.filter(e => e.assignedProjectId === p.id);
    const siteDailyWage = siteEmps.filter(e => e.wageType === 'Daily Wage').reduce((acc, e) => acc + (Number(e.wageRate) || 0), 0);
    return '  • ' + p.name + ' [' + p.code + ']: ' + siteEmps.length + ' Workers (₹ ' + siteDailyWage.toLocaleString('en-IN') + '/day)';
  }).join('\n');

  let msg = '🏗️ *AMITUS CONSTRUCTION — DAILY OPERATIONS BRIEF*\n';
  msg += '📅 *Date:* ' + formattedDate + ' | *Update:* 9:00 PM IST\n';
  msg += '📍 *Registered Office:* Shibnagar, Agartala\n';
  msg += '------------------------------------------\n';
  msg += '👷 *MANPOWER & ATTENDANCE SUMMARY*\n';
  msg += '• Total Active Workforce: ' + activeEmps.length + ' Personnel\n';
  msg += '• Daily Attendance Marked: ' + todayPresent + ' / ' + activeEmps.length + ' (📍 ' + todayGeoVerified + ' GPS Geofence Verified)\n';
  msg += '• Daily Wage Laborers: ' + dailyLabor.length + ' on-site (Wage Burn: ₹ ' + dailyWageCommitment.toLocaleString('en-IN') + '/day)\n';
  msg += '• Permanent Staff: ' + salariedStaff.length + ' (Supervisors & Engineers)\n';
  msg += '*Site Roster Breakdown:*\n' + siteStaffLines + '\n\n';

  msg += '💰 *TODAY\'S PAYROLL DISBURSEMENTS*\n';
  if (todayPayments.length > 0) {
    msg += '• Total Disbursed Today: ₹ ' + todayPaidAmt.toLocaleString('en-IN') + '\n';
    todayPayments.slice(0, 3).forEach(p => {
      msg += '  - ' + p.employeeName + ': ₹ ' + (Number(p.amount) || 0).toLocaleString('en-IN') + ' (' + p.type + ', ' + p.paymentMode + ')\n';
    });
  } else {
    msg += '• Total Disbursed Today: ₹ 0 (No payouts logged today)\n';
  }
  msg += '• Total Paid to Date: ₹ ' + totalPaidAllTime.toLocaleString('en-IN') + '\n';
  msg += '• Active Advances to Recover: ₹ ' + totalAdvances.toLocaleString('en-IN') + '\n\n';

  msg += '📦 *MATERIAL INWARD & MOVEMENTS*\n';
  if (todayInward.length > 0) {
    todayInward.forEach(t => {
      const p = projects.find(pr => pr.id === t.projectId);
      msg += '• Received: ' + t.quantity + ' ' + t.unit + ' ' + t.itemName + ' (' + (p ? p.code : 'Site') + (t.challanNo ? ' Slip #' + t.challanNo : '') + ')\n';
    });
  } else {
    msg += '• Inward Deliveries Today: None logged today\n';
  }
  if (todayTransfers.length > 0) {
    todayTransfers.forEach(t => {
      msg += '• Transferred: ' + t.quantity + ' ' + t.unit + ' ' + t.itemName + '\n';
    });
  }

  msg += '\n⚠️ *CRITICAL LOW STOCK WARNINGS*\n';
  if (lowStockItems.length > 0) {
    lowStockItems.slice(0, 5).forEach(i => {
      const p = projects.find(pr => pr.id === i.projectId);
      msg += '• ' + i.name + ': *' + i.quantity + ' ' + i.unit + '* left (Min Alert: ' + i.minStockAlert + ') [' + (p ? p.code : 'Site') + ']\n';
    });
    msg += '👉 *Action:* Review reorder requirements for tomorrow morning.\n';
  } else {
    msg += '• All inventory levels healthy across all sites.\n';
  }

  const configuredOrigin = (process.env.PORTAL_ORIGIN || '').trim().replace(/\/+$/, '');
  const resolvedPortalUrl = configuredOrigin || portalUrl || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`;
  msg += '------------------------------------------\n';
  msg += '_Generated automatically by Amitus Construction Site Command System_\n';
  msg += `🌐 Portal: ${resolvedPortalUrl}`;

  const targetPhone = (db.settings && db.settings.phone ? db.settings.phone.replace(/[^0-9]/g, '') : '919863177877');
  const cleanPhone = targetPhone.startsWith('91') ? targetPhone : ('91' + targetPhone.replace(/^0+/, ''));
  const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;

  return {
    date: dateStr,
    generatedAt: new Date().toISOString(),
    messageText: msg,
    whatsappUrl: whatsappUrl,
    phone: cleanPhone,
    stats: {
      activeWorkers: activeEmps.length,
      dailyWageBurn: dailyWageCommitment,
      todayDisbursed: todayPaidAmt,
      todayInwardCount: todayInward.length,
      lowStockCount: lowStockItems.length
    }
  };
}

// In-process 9:00 PM IST scheduler
function setupEveningReportScheduler() {
  const timer = setInterval(() => {
    try {
      const now = new Date();
      // Calculate IST time (UTC + 5:30)
      const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
      const istTime = new Date(utc + (3600000 * 5.5));
      const hours = istTime.getHours();
      const minutes = istTime.getMinutes();
      const dateStr = istTime.toISOString().split('T')[0];

      if (hours === 21 && minutes === 0) {
        const reportDir = path.join(DATA_DIR, 'daily_reports');
        if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });
        const reportFile = path.join(reportDir, `report_${dateStr}.json`);
        if (!fs.existsSync(reportFile)) {
          const report = generateDailyWhatsAppBrief(dbCache, dateStr);
          fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf-8');
          console.log(`[AUTOMATION] Generated and saved 9:00 PM Evening Daily Report for ${dateStr}`);
        }
      }
    } catch (err) {
      console.error('Error in evening report scheduler:', err);
    }
  }, 60000);
  if (timer.unref) timer.unref();
}

loadDatabase();
setupEveningReportScheduler();
backupManager.runStartupAndSchedule();

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
      if (body.length > 10 * 1024 * 1024) {
        reject(new Error('Payload Too Large'));
      }
    });
    req.on('end', () => {
      if (!body.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    ...SECURITY_HEADERS,
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const method = req.method;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    res.end();
    return;
  }

  // Optional Cloud Deployment Security
  const ADMIN_USER = process.env.ADMIN_USER || 'admin';
  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

  if (ADMIN_PASSWORD) {
    const authHeader = req.headers['authorization'];
    if (!authHeader) {
      res.writeHead(401, {
        'WWW-Authenticate': 'Basic realm="Construction Inventory System"',
        'Content-Type': 'text/plain; charset=utf-8'
      });
      return res.end('Access Denied: Authentication required');
    }
    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Basic') {
      res.writeHead(401, {
        'WWW-Authenticate': 'Basic realm="Construction Inventory System"',
        'Content-Type': 'text/plain; charset=utf-8'
      });
      return res.end('Access Denied: Invalid authorization format');
    }
    const credentials = Buffer.from(parts[1], 'base64').toString('utf-8').split(':');
    if (credentials[0] !== ADMIN_USER || credentials[1] !== ADMIN_PASSWORD) {
      res.writeHead(401, {
        'WWW-Authenticate': 'Basic realm="Construction Inventory System"',
        'Content-Type': 'text/plain; charset=utf-8'
      });
      return res.end('Access Denied: Invalid credentials');
    }
  }

  try {
    // Optional Custom Canonical Domain Redirect (enabled only when REDIRECT_TO_CANONICAL=true & CANONICAL_HOST is set)
    const canonicalHost = (process.env.CANONICAL_HOST || '').trim().toLowerCase();
    const reqHostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(':')[0].toLowerCase();
    if (
      canonicalHost &&
      process.env.REDIRECT_TO_CANONICAL === 'true' &&
      method === 'GET' &&
      !pathname.startsWith('/api/') &&
      reqHostHeader &&
      reqHostHeader !== canonicalHost &&
      reqHostHeader !== 'localhost' &&
      reqHostHeader !== '127.0.0.1'
    ) {
      res.writeHead(301, { Location: `https://${canonicalHost}${req.url}` });
      return res.end();
    }

    if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
      const st = storage.getStatus();
      const forceDeep = parsedUrl.query.deep === '1' || parsedUrl.query.deep === 'true';
      if (st.supabaseConfigured && (forceDeep || (Date.now() - lastHealthDbPingAt > HEALTH_DB_PING_INTERVAL_MS))) {
        lastHealthDbPingAt = Date.now();
        lastHealthDbPingResult = await storage.touchCloudKeepAlive();
      }
      if (method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS });
        return res.end();
      }
      return sendJson(res, 200, {
        status: 'ok',
        service: 'amitus-construction',
        storageMode: st.mode,
        uptimeSeconds: Math.round(process.uptime()),
        supabaseKeepAlive: st.supabaseConfigured ? {
          configured: true,
          ok: lastHealthDbPingResult ? Boolean(lastHealthDbPingResult.ok) : true,
          lastPingAt: lastHealthDbPingAt ? new Date(lastHealthDbPingAt).toISOString() : st.lastCloudSyncAt,
          error: lastHealthDbPingResult && lastHealthDbPingResult.error ? lastHealthDbPingResult.error : null
        } : { configured: false },
        timestamp: new Date().toISOString()
      });
    }

    if (pathname.startsWith('/api/')) {

      // 1. Universal Authentication Guard for all protected GET & Mutation API routes
      const isPublicEndpoint = (
        (pathname === '/api/data' && method === 'GET') ||
        (pathname === '/api/presets' && method === 'GET') ||
        (['/api/auth/login', '/api/auth/google', '/api/auth/verify', '/api/auth/logout', '/api/auth/recover'].includes(pathname) && method === 'POST')
      );

      let currentSession = null;
      if (!isPublicEndpoint) {
        currentSession = getAuthenticatedUser(req);
        if (!currentSession) {
          return sendJson(res, 401, { success: false, error: 'Authentication required to access site operations' });
        }

        // 2. Role-Based Access Control
        // Staff accounts are strictly confined to self-only attendance AND uploading/viewing site progress photos.
        if (currentSession.role === 'staff') {
          const isAllowedForStaff = (
            (pathname === '/api/attendance' && (method === 'GET' || method === 'POST')) ||
            (pathname === '/api/attendance/geo-checkin' && method === 'POST') ||
            (pathname === '/api/site-photos' && (method === 'GET' || method === 'POST'))
          );
          if (!isAllowedForStaff) {
            return sendJson(res, 403, {
              success: false,
              error: 'Staff accounts can only mark own attendance and upload site progress photos.'
            });
          }
        }

        // Strict Director-Only Endpoints (Blocked for both Supervisor and Staff)
        const isDirectorOnly = (
          pathname === '/api/auth/update-credentials' ||
          pathname === '/api/auth/sessions' || pathname.startsWith('/api/auth/sessions/') ||
          pathname === '/api/auth/logout-all' ||
          pathname === '/api/backup' ||
          pathname === '/api/backups' || pathname.startsWith('/api/backups/') ||
          pathname === '/api/system/status' || pathname === '/api/system/cloud-sync' ||
          pathname === '/api/settings' ||
          pathname === '/api/employees' || pathname.startsWith('/api/employees/') ||
          pathname === '/api/payroll' || pathname.startsWith('/api/payroll/') ||
          pathname === '/api/flats' || pathname.startsWith('/api/flats/') ||
          pathname === '/api/suppliers' || pathname.startsWith('/api/suppliers/') ||
          pathname === '/api/vendor-bills' || pathname.startsWith('/api/vendor-bills/') ||
          pathname === '/api/site-expenses' || pathname.startsWith('/api/site-expenses/') ||
          pathname === '/api/cash-flow' || pathname.startsWith('/api/cash-flow/') ||
          pathname === '/api/stock/set-opening' ||
          (pathname === '/api/projects' && method !== 'GET') ||
          (pathname.startsWith('/api/projects/') && !pathname.endsWith('/quick-staff') && method !== 'GET') ||
          (pathname.startsWith('/api/attendance/') && method === 'DELETE') ||
          (pathname.startsWith('/api/inventory/') && method === 'DELETE') ||
          (pathname === '/api/export/csv' && ['employees', 'payroll', 'cash-flow', 'site-expenses'].includes(parsedUrl.query.type))
        );

        if (isDirectorOnly && currentSession.role !== 'director') {
          return sendJson(res, 403, { success: false, error: 'Director authorization required for this action' });
        }
      }

      // 0. Authentication API
      if (pathname === '/api/auth/login' && method === 'POST') {
        loadDatabase();
        const body = await parseJsonBody(req);
        const clientIp = getClientIp(req);
        const u = (body.username || '').trim().toLowerCase();
        const p = (body.password || body.pin || '').trim();
        const reqRole = (body.role || '').trim().toLowerCase();
        const remember = body.remember !== false;
        const rateAcctKey = u || (reqRole ? `role:${reqRole}` : '');

        const rateCheck = checkRateLimit(clientIp, rateAcctKey);
        if (!rateCheck.allowed) {
          return sendJson(res, 429, {
            success: false,
            error: rateCheck.message
          });
        }

        if (!u || !p) {
          recordFailedLogin(clientIp, rateAcctKey);
          return sendJson(res, 401, {
            success: false,
            error: 'Username/Phone and Password/PIN are both required'
          });
        }

        const authConfig = dbCache.settings.auth || {
          enabled: true,
          mode: 'hybrid',
          username: 'amitus',
          phone: '09863177877',
          password: 'amitus2001',
          pin: '77877',
          supervisorPin: '1234',
          directorName: 'Santanu Bhaumik',
          supervisorName: 'Site Supervisor (Munshi)'
        };

        const storedDirPin = authConfig.pin !== undefined ? authConfig.pin : '77877';
        const storedDirPass = authConfig.password !== undefined ? authConfig.password : 'amitus2001';
        const directorUser = (authConfig.username || 'amitus').trim().toLowerCase();
        const storedSupPin = authConfig.supervisorPin !== undefined ? authConfig.supervisorPin : '1234';
        const storedStaffPin = authConfig.staffPin !== undefined ? authConfig.staffPin : '4321';
        const ownerPasswordOnly = Boolean(authConfig.ownerPasswordOnly);
        const ua = String(req.headers['user-agent'] || '').slice(0, 90);

        // 1. Check Owner / Managing Director Credentials (explicit username/phone required — no blank/hardcoded alias)
        const validDirectorUser = u === directorUser ||
                                  (authConfig.phone && u === authConfig.phone.replace(/\D/g, ''));

        const validDirectorPass = ownerPasswordOnly
          ? verifySecret(p, storedDirPass)
          : (verifySecret(p, storedDirPass) || (Boolean(storedDirPin) && verifySecret(p, storedDirPin)));

        if ((!reqRole || reqRole === 'director' || reqRole === 'owner') && validDirectorUser && validDirectorPass) {
          resetFailedLogins(clientIp, rateAcctKey);
          const token = crypto.randomBytes(32).toString('hex');
          const nowTs = Date.now();
          const session = {
            token,
            user: authConfig.directorName || 'Santanu Bhaumik (Owner)',
            role: 'director',
            ip: clientIp,
            userAgent: ua,
            loginTime: nowTs,
            lastSeen: nowTs
          };
          activeSessions.set(token, session);
          saveSessions();
          return sendJson(res, 200, {
            success: true,
            token,
            user: session.user,
            role: 'director',
            mode: authConfig.mode || 'hybrid',
            idleTimeoutMinutes: authConfig.idleTimeoutMinutes ?? 30,
            message: 'Owner / Director authentication successful'
          }, { 'Set-Cookie': buildSessionCookie(req, token, remember) });
        }

        // 2. Check Site Supervisor Credentials (explicit configured supervisor username required)
        const supUser = (authConfig.supervisorUsername || 'supervisor').trim().toLowerCase();
        const validSupervisorUser = u === supUser;
        const validSupervisorPin = verifySecret(p, storedSupPin);

        if ((!reqRole || reqRole === 'supervisor') && validSupervisorUser && validSupervisorPin) {
          resetFailedLogins(clientIp, rateAcctKey);
          const token = crypto.randomBytes(32).toString('hex');
          const nowTs = Date.now();
          const session = {
            token,
            user: authConfig.supervisorName || 'Site Supervisor (Munshi)',
            role: 'supervisor',
            ip: clientIp,
            userAgent: ua,
            loginTime: nowTs,
            lastSeen: nowTs
          };
          activeSessions.set(token, session);
          saveSessions();
          return sendJson(res, 200, {
            success: true,
            token,
            user: session.user,
            role: 'supervisor',
            mode: authConfig.mode || 'hybrid',
            idleTimeoutMinutes: authConfig.idleTimeoutMinutes ?? 30,
            message: 'Site Supervisor authentication successful'
          }, { 'Set-Cookie': buildSessionCookie(req, token, remember) });
        }

        // 3. Check Individual Staff Self-Attendance Credentials (Phone or Employee ID + PIN)
        if ((!reqRole || reqRole === 'staff') && u && p) {
          const matchedEmp = findActiveEmployeeByIdentifier(dbCache.employees, u);
          if (matchedEmp) {
            const expectedStaffSecret = matchedEmp.staffPin ? matchedEmp.staffPin : storedStaffPin;
            if (verifySecret(p, expectedStaffSecret)) {
              resetFailedLogins(clientIp, rateAcctKey);
              const token = crypto.randomBytes(32).toString('hex');
              const nowTs = Date.now();
              const session = {
                token,
                user: matchedEmp.name,
                role: 'staff',
                employeeId: matchedEmp.id,
                projectId: matchedEmp.assignedProjectId || matchedEmp.projectId || '',
                ip: clientIp,
                userAgent: ua,
                loginTime: nowTs,
                lastSeen: nowTs
              };
              activeSessions.set(token, session);
              saveSessions();
              return sendJson(res, 200, {
                success: true,
                token,
                user: matchedEmp.name,
                role: 'staff',
                employeeId: matchedEmp.id,
                projectId: session.projectId,
                mode: authConfig.mode || 'hybrid',
                idleTimeoutMinutes: authConfig.idleTimeoutMinutes ?? 30,
                message: `Staff self-attendance login verified for ${matchedEmp.name}`
              }, { 'Set-Cookie': buildSessionCookie(req, token, remember) });
            }
          }
        }

        recordFailedLogin(clientIp, rateAcctKey);
        return sendJson(res, 401, {
          success: false,
          error: ownerPasswordOnly && (!reqRole || reqRole === 'director' || reqRole === 'owner') && validDirectorUser && verifySecret(p, storedDirPin)
            ? 'Owner PIN login is disabled (Password-Only security policy enabled)'
            : 'Invalid Username, Password, or PIN'
        });
      }

      // 0b. Google Sign-In Authentication (Role-Aware for Owner, Supervisor & Staff)
      if (pathname === '/api/auth/google' && method === 'POST') {
        const clientIp = getClientIp(req);
        const rateCheck = checkRateLimit(clientIp, 'google-oauth');
        if (!rateCheck.allowed) {
          return sendJson(res, 429, { success: false, error: rateCheck.message });
        }

        loadDatabase();
        const body = await parseJsonBody(req);
        const { credential, role: requestedRole } = body;
        const reqRole = String(requestedRole || '').trim().toLowerCase();
        const authConfig = dbCache.settings.auth || {};
        const resolvedClientId = getResolvedGoogleClientId(authConfig);

        if (!credential || typeof credential !== 'string') {
          recordFailedLogin(clientIp, 'google-oauth');
          return sendJson(res, 400, {
            success: false,
            error: 'Verified Google Sign-In token is required. Configure Google OAuth Client ID in Owner Settings.'
          });
        }

        let payload;
        try {
          payload = await verifyGoogleIdToken(credential, resolvedClientId);
        } catch (err) {
          recordFailedLogin(clientIp, 'google-oauth');
          return sendJson(res, 401, {
            success: false,
            error: err.message || 'Google token verification failed'
          });
        }

        const userEmail = (payload.email || '').toLowerCase().trim();
        const ownerEmails = [
          (authConfig.googleEmail || '').toLowerCase().trim(),
          'amitusinfra2014@gmail.com',
          'anubhabbhaumik@gmail.com'
        ].filter(Boolean);
        const supervisorEmails = parseGoogleEmailList(authConfig.supervisorGoogleEmail);
        const matchedStaff = userEmail
          ? (dbCache.employees || []).find(e =>
              (!e.status || e.status === 'Active') &&
              String(e.email || '').trim().toLowerCase() === userEmail
            )
          : null;

        const isOwnerEmail = Boolean(userEmail && ownerEmails.includes(userEmail));
        const isSupervisorEmail = Boolean(userEmail && supervisorEmails.includes(userEmail));
        const isStaffEmail = Boolean(matchedStaff);

        let grantedRole = '';
        if (reqRole === 'staff' && isStaffEmail) grantedRole = 'staff';
        else if (reqRole === 'supervisor' && isSupervisorEmail) grantedRole = 'supervisor';
        else if ((reqRole === 'director' || reqRole === 'owner') && isOwnerEmail) grantedRole = 'director';
        else if (isOwnerEmail) grantedRole = 'director';
        else if (isSupervisorEmail) grantedRole = 'supervisor';
        else if (isStaffEmail) grantedRole = 'staff';

        if (grantedRole) {
          resetFailedLogins(clientIp, 'google-oauth');
          if (grantedRole === 'director') {
            resetFailedLogins(clientIp, authConfig.username || 'amitus');
            if (authConfig.phone) resetFailedLogins(clientIp, authConfig.phone);
          } else if (grantedRole === 'supervisor') {
            resetFailedLogins(clientIp, authConfig.supervisorUsername || 'supervisor');
          }
          const token = crypto.randomBytes(32).toString('hex');
          const nowTs = Date.now();
          const session = {
            token,
            user: grantedRole === 'staff'
              ? matchedStaff.name
              : (grantedRole === 'supervisor'
                ? (payload.name || `Site Supervisor (${userEmail})`)
                : (payload.name || authConfig.directorName || `Director (${userEmail})`)),
            email: userEmail,
            role: grantedRole,
            authMethod: 'google',
            ...(grantedRole === 'staff' ? {
              employeeId: matchedStaff.id,
              projectId: matchedStaff.assignedProjectId || matchedStaff.projectId || ''
            } : {}),
            ip: clientIp,
            userAgent: String(req.headers['user-agent'] || '').slice(0, 90),
            loginTime: nowTs,
            lastSeen: nowTs
          };
          activeSessions.set(token, session);
          saveSessions();
          return sendJson(res, 200, {
            success: true,
            token,
            user: session.user,
            role: grantedRole,
            ...(grantedRole === 'staff' ? {
              employeeId: matchedStaff.id,
              projectId: session.projectId
            } : {}),
            mode: authConfig.mode || 'hybrid',
            idleTimeoutMinutes: authConfig.idleTimeoutMinutes ?? 30,
            message: `Google Sign-In verified (${grantedRole === 'director' ? 'Owner' : (grantedRole === 'supervisor' ? 'Site Supervisor' : 'Staff')})`
          }, { 'Set-Cookie': buildSessionCookie(req, token, true) });
        }

        recordFailedLogin(clientIp, 'google-oauth');
        return sendJson(res, 403, {
          success: false,
          error: `Google account (${userEmail || 'unknown'}) is not authorized yet. Ask Owner to link your Gmail under Settings or Workers & Payroll.`
        });
      }

      if (pathname === '/api/auth/verify' && method === 'POST') {
        const session = getAuthenticatedUser(req);
        if (session) {
          return sendJson(res, 200, {
            success: true,
            authenticated: true,
            user: session.user,
            role: session.role,
            employeeId: session.employeeId || null
          });
        }
        return sendJson(res, 401, { success: false, authenticated: false, error: 'Session expired or invalid' });
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const token = extractRequestToken(req);
        if (token) {
          activeSessions.delete(token);
          saveSessions();
        }
        return sendJson(res, 200, { success: true, message: 'Logged out successfully' }, {
          'Set-Cookie': buildClearCookie(req)
        });
      }

      if (pathname === '/api/auth/sessions' && method === 'GET') {
        const currentToken = extractRequestToken(req);
        const list = [];
        activeSessions.forEach((sess, token) => {
          list.push({
            sessionId: getSessionId(token),
            user: sess.user,
            role: sess.role,
            ip: sess.ip || 'unknown',
            userAgent: sess.userAgent || 'Browser / API',
            loginTime: sess.loginTime,
            lastSeen: sess.lastSeen || sess.loginTime,
            isCurrent: token === currentToken
          });
        });
        list.sort((a, b) => (b.lastSeen || b.loginTime) - (a.lastSeen || a.loginTime));
        return sendJson(res, 200, { success: true, sessions: list });
      }

      if (pathname === '/api/auth/logout-all' && method === 'POST') {
        const body = await parseJsonBody(req);
        const currentToken = extractRequestToken(req);
        const includeSelf = Boolean(body.includeSelf);
        let revokedCount = 0;

        for (const token of Array.from(activeSessions.keys())) {
          if (includeSelf || token !== currentToken) {
            activeSessions.delete(token);
            revokedCount++;
          }
        }
        saveSessions();

        const extraHeaders = includeSelf ? { 'Set-Cookie': buildClearCookie(req) } : {};
        return sendJson(res, 200, {
          success: true,
          revokedCount,
          message: includeSelf
            ? `Logged out all ${revokedCount} active sessions.`
            : `Revoked ${revokedCount} other active session(s).`
        }, extraHeaders);
      }

      if (pathname.startsWith('/api/auth/sessions/') && method === 'DELETE') {
        const targetSessId = pathname.replace('/api/auth/sessions/', '').trim();
        const currentToken = extractRequestToken(req);
        let foundToken = null;
        for (const token of activeSessions.keys()) {
          if (getSessionId(token) === targetSessId) {
            foundToken = token;
            break;
          }
        }
        if (!foundToken) {
          return sendJson(res, 404, { error: 'Session not found' });
        }
        activeSessions.delete(foundToken);
        saveSessions();
        const extra = foundToken === currentToken ? { 'Set-Cookie': buildClearCookie(req) } : {};
        return sendJson(res, 200, { success: true, message: 'Session revoked cleanly' }, extra);
      }

      if (pathname === '/api/auth/recover' && method === 'POST') {
        const clientIp = getClientIp(req);
        const rateCheck = checkRateLimit(clientIp, 'auth-recover');
        if (!rateCheck.allowed) {
          return sendJson(res, 429, { success: false, error: rateCheck.message });
        }

        loadDatabase();
        const body = await parseJsonBody(req);
        const rawCode = String(body.recoveryCode || '').trim();
        const newPass = String(body.newPassword || '').trim();
        const newPin = String(body.newPin || '').trim();

        if (!rawCode) {
          return sendJson(res, 400, { error: 'Security Recovery Code is required.' });
        }
        if (!newPass || newPass.length < 8) {
          return sendJson(res, 400, { error: 'New Owner Password must be at least 8 characters long.' });
        }
        if (newPin && (newPin.length < 6 || isWeakPin(newPin))) {
          return sendJson(res, 400, { error: 'New Owner Quick PIN must be at least 6 non-sequential digits/characters.' });
        }

        dbCache.settings.auth = dbCache.settings.auth || {};
        const authCfg = dbCache.settings.auth;
        const envKey = String(process.env.PORTAL_RECOVERY_KEY || '').trim();
        const matchesEnvKey = Boolean(envKey && verifySecret(rawCode, envKey));
        const matchesSavedHash = Boolean(
          authCfg.recoveryCodeHash &&
          (verifySecret(rawCode, authCfg.recoveryCodeHash) || verifySecret(rawCode.toUpperCase(), authCfg.recoveryCodeHash))
        );

        if (!matchesEnvKey && !matchesSavedHash) {
          recordFailedLogin(clientIp, 'auth-recover');
          return sendJson(res, 401, {
            error: authCfg.recoveryCodeHash || envKey
              ? 'Invalid Security Recovery Code.'
              : 'No Recovery Code has been generated yet. Sign in with Google as Owner or set PORTAL_RECOVERY_KEY on Render.'
          });
        }

        resetFailedLogins(clientIp, 'auth-recover');
        resetFailedLogins(clientIp, authCfg.username || 'amitus');
        if (authCfg.phone) resetFailedLogins(clientIp, authCfg.phone);
        authCfg.password = hashSecret(newPass);
        if (newPin) {
          authCfg.pin = hashSecret(newPin);
        } else if (authCfg.pin && verifySecret('77877', authCfg.pin)) {
          authCfg.pin = '';
          authCfg.ownerPasswordOnly = true;
        }
        // Force re-login on all devices after emergency password recovery
        activeSessions.clear();
        saveSessions();
        saveDatabase();
        return sendJson(res, 200, {
          success: true,
          username: authCfg.username || 'amitus',
          message: 'Owner password reset cleanly! All old sessions signed out — please sign in with your new password.'
        });
      }

      if (pathname === '/api/auth/update-credentials' && method === 'POST') {
        const session = currentSession || getAuthenticatedUser(req);
        if (!session) return sendJson(res, 401, { error: 'Authentication required to update credentials' });
        if (session.role !== 'director') return sendJson(res, 403, { error: 'Only Director can update portal credentials' });

        const body = await parseJsonBody(req);
        dbCache.settings.auth = dbCache.settings.auth || {};
        const authCfg = dbCache.settings.auth;

        // Require current Owner password/PIN, OR a fresh Google Sign-In verified Director session
        const curSecret = String(body.currentPassword || '').trim();
        const validCurrent = curSecret && (verifySecret(curSecret, authCfg.password) || verifySecret(curSecret, authCfg.pin));
        const googleVerified = session.authMethod === 'google';
        if (!validCurrent && !googleVerified) {
          return sendJson(res, 401, { error: 'Current Owner password or PIN is required to update security credentials' });
        }

        if (body.password && body.password.trim()) {
          const newPass = body.password.trim();
          if (newPass.length < 8) {
            return sendJson(res, 400, { error: 'Owner Password must be at least 8 characters long' });
          }
        }

        for (const [field, label] of [
          ['pin', 'Owner Quick PIN'],
          ['supervisorPin', 'Supervisor PIN'],
          ['staffPin', 'Default Staff PIN']
        ]) {
          if (body[field] && body[field].trim()) {
            const val = body[field].trim();
            if (val.length < 6) {
              return sendJson(res, 400, { error: `${label} must be at least 6 digits/characters for strong security` });
            }
            if (isWeakPin(val)) {
              return sendJson(res, 400, { error: `${label} is too predictable (avoid sequential or repeated digits like 123456 or 000000)` });
            }
          }
        }

        const hadNewPassword = Boolean(body.password && body.password.trim());
        const hadNewPin = Boolean(body.pin && body.pin.trim());
        let disabledDefaultPin = false;

        if (body.supervisorUsername !== undefined) {
          const nextSupUser = String(body.supervisorUsername || '').trim();
          if (nextSupUser.length < 3) {
            return sendJson(res, 400, { error: 'Supervisor username must be at least 3 characters long' });
          }
          const resolvedDirUser = String(body.username || authCfg.username || 'amitus').trim().toLowerCase();
          if (nextSupUser.toLowerCase() === resolvedDirUser) {
            return sendJson(res, 400, { error: 'Supervisor username cannot be the same as Owner username' });
          }
          authCfg.supervisorUsername = nextSupUser;
        }

        if (body.username && body.username.trim()) authCfg.username = body.username.trim();
        if (hadNewPassword) authCfg.password = hashSecret(body.password.trim());
        if (hadNewPin) {
          authCfg.pin = hashSecret(body.pin.trim());
        } else if (body.clearOwnerPin === true) {
          authCfg.pin = '';
          authCfg.ownerPasswordOnly = true;
        }
        if (body.supervisorPin && body.supervisorPin.trim()) authCfg.supervisorPin = hashSecret(body.supervisorPin.trim());
        if (body.staffPin && body.staffPin.trim()) authCfg.staffPin = hashSecret(body.staffPin.trim());

        if (body.ownerPasswordOnly !== undefined) {
          authCfg.ownerPasswordOnly = Boolean(body.ownerPasswordOnly);
        }

        // Security guard: if Owner updates password without changing/setting a new Quick PIN
        // and the insecure default PIN (77877) is still active, disable 77877 automatically!
        if (hadNewPassword && !hadNewPin && authCfg.pin && verifySecret('77877', authCfg.pin)) {
          authCfg.pin = '';
          authCfg.ownerPasswordOnly = true;
          disabledDefaultPin = true;
        }
        if (body.idleTimeoutMinutes !== undefined) {
          const idleMins = Math.max(0, Math.min(240, Number(body.idleTimeoutMinutes) || 0));
          authCfg.idleTimeoutMinutes = idleMins;
        }
        if (body.googleClientId !== undefined) authCfg.googleClientId = body.googleClientId.trim();
        if (body.googleEmail && body.googleEmail.trim()) authCfg.googleEmail = body.googleEmail.trim().toLowerCase();
        if (body.supervisorGoogleEmail !== undefined) authCfg.supervisorGoogleEmail = String(body.supervisorGoogleEmail || '').trim().toLowerCase();
        if (body.mode) authCfg.mode = body.mode;

        let generatedRecoveryCode = null;
        if (body.generateRecoveryCode === true) {
          generatedRecoveryCode = `AMITUS-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
          authCfg.recoveryCodeHash = hashSecret(generatedRecoveryCode);
        }

        saveDatabase();
        return sendJson(res, 200, {
          success: true,
          disabledDefaultPin,
          ...(generatedRecoveryCode ? { generatedRecoveryCode } : {}),
          message: generatedRecoveryCode
            ? 'New Owner Security Recovery Code generated! Copy and store it safely offline.'
            : (disabledDefaultPin
              ? 'Password updated! Default Quick PIN (77877) was automatically disabled so old credentials can no longer sign in.'
              : 'Security credentials and PINs updated & hashed successfully!')
        });
      }

      // 1. Full Data + Stats
      if (pathname === '/api/data' && method === 'GET') {
        loadDatabase();
        const session = getAuthenticatedUser(req);
        const authConfig = dbCache.settings.auth || { enabled: true, mode: 'hybrid' };

        if (!session) {
          if (authConfig.mode === 'full') {
            return sendJson(res, 401, { success: false, authenticated: false, error: 'Director authentication required' });
          }

          const publicSettings = { ...dbCache.settings };
          publicSettings.auth = {
            enabled: true,
            mode: authConfig.mode || 'hybrid',
            ownerPasswordOnly: Boolean(authConfig.ownerPasswordOnly),
            idleTimeoutMinutes: authConfig.idleTimeoutMinutes ?? 30,
            googleClientId: getResolvedGoogleClientId(authConfig)
          };

          const publicFlats = (dbCache.flats || []).map(f => ({
            id: f.id,
            projectId: f.projectId,
            flatNumber: f.flatNumber,
            floor: f.floor,
            bhk: f.bhk,
            areaSqFt: f.areaSqFt,
            basePrice: f.basePrice,
            facing: f.facing,
            status: f.status
          }));

          return sendJson(res, 200, {
            success: true,
            authenticated: false,
            settings: publicSettings,
            projects: dbCache.projects,
            sitePhotos: dbCache.sitePhotos || [],
            flats: publicFlats,
            inventory: [],
            transactions: [],
            employees: [],
            salaryPayments: [],
            suppliers: [],
            vendorBills: [],
            attendance: [],
            presets: presetsCache,
            stats: {}
          });
        }

        const safeSettings = { ...dbCache.settings };
        safeSettings.auth = {
          enabled: true,
          mode: authConfig.mode || 'hybrid',
          ownerPasswordOnly: Boolean(authConfig.ownerPasswordOnly),
          idleTimeoutMinutes: authConfig.idleTimeoutMinutes ?? 30,
          username: authConfig.username || 'amitus',
          ...(session.role === 'director' ? {
            supervisorUsername: authConfig.supervisorUsername || 'supervisor',
            supervisorGoogleEmail: authConfig.supervisorGoogleEmail || '',
            hasRecoveryCode: Boolean(authConfig.recoveryCodeHash),
            signedInViaGoogle: session.authMethod === 'google'
          } : {}),
          googleClientId: getResolvedGoogleClientId(authConfig),
          googleEmail: authConfig.googleEmail || 'amitusinfra2014@gmail.com'
        };

        if (session.role === 'supervisor') {
          return sendJson(res, 200, {
            success: true,
            authenticated: true,
            role: 'supervisor',
            user: session.user || 'Site Supervisor (Munshi)',
            settings: safeSettings,
            projects: dbCache.projects,
            inventory: dbCache.inventory,
            transactions: dbCache.transactions,
            employees: (dbCache.employees || []).map(e => ({
              id: e.id,
              name: e.name,
              phone: e.phone,
              role: e.role,
              trade: e.trade || e.role,
              assignedProjectId: e.assignedProjectId || e.projectId,
              siteId: e.assignedProjectId || e.siteId || e.projectId,
              wageType: e.wageType,
              status: e.status
            })),
            salaryPayments: [],
            flats: (dbCache.flats || []).map(f => ({
              id: f.id,
              projectId: f.projectId,
              flatNumber: f.flatNumber,
              floor: f.floor,
              bhk: f.bhk,
              areaSqFt: f.areaSqFt,
              status: f.status
            })),
            suppliers: (dbCache.suppliers || []).map(s => ({
              id: s.id,
              name: s.name,
              material: s.material,
              phone: s.phone
            })),
            vendorBills: [],
            siteExpenses: [],
            cashFlowEntries: [],
            attendance: sanitizeAttendanceForRole(dbCache.attendance || [], 'supervisor'),
            sitePhotos: dbCache.sitePhotos || [],
            presets: presetsCache,
            stats: {
              totalMaterials: (dbCache.inventory || []).length,
              activeWorkers: (dbCache.employees || []).filter(e => e.status === 'Active').length,
              activeSites: (dbCache.projects || []).length
            }
          });
        }

        if (session.role === 'staff') {
          const selfEmp = (dbCache.employees || []).find(e => e.id === session.employeeId);
          const ownAttendance = sanitizeAttendanceForRole(
            (dbCache.attendance || []).filter(a => a.employeeId === session.employeeId),
            'staff'
          );
          const safeSelfSettings = {
            businessName: dbCache.settings.businessName,
            tagline: dbCache.settings.tagline,
            phone: dbCache.settings.phone,
            address: dbCache.settings.address,
            logoUrl: dbCache.settings.logoUrl,
            founderName: dbCache.settings.founderName,
            auth: {
              enabled: true,
              mode: authConfig.mode || 'hybrid',
              googleClientId: getResolvedGoogleClientId(authConfig)
            }
          };
          return sendJson(res, 200, {
            success: true,
            authenticated: true,
            role: 'staff',
            user: selfEmp ? selfEmp.name : session.user,
            employeeId: session.employeeId,
            settings: safeSelfSettings,
            projects: (dbCache.projects || []).map(p => ({
              id: p.id,
              name: p.name,
              code: p.code,
              location: p.location,
              status: p.status,
              isGodown: Boolean(p.isGodown),
              geoLat: p.geoLat,
              geoLng: p.geoLng,
              geoRadiusMeters: p.geoRadiusMeters
            })),
            inventory: [],
            transactions: [],
            employees: selfEmp ? [{
              id: selfEmp.id,
              name: selfEmp.name,
              phone: selfEmp.phone,
              role: selfEmp.role,
              trade: selfEmp.trade || selfEmp.role,
              assignedProjectId: selfEmp.assignedProjectId || selfEmp.projectId,
              wageType: selfEmp.wageType,
              status: selfEmp.status
            }] : [],
            salaryPayments: [],
            flats: [],
            suppliers: [],
            vendorBills: [],
            siteExpenses: [],
            cashFlowEntries: [],
            attendance: ownAttendance,
            sitePhotos: dbCache.sitePhotos || [],
            presets: [],
            stats: {
              activeSites: (dbCache.projects || []).length
            }
          });
        }

        const stats = computeStats(dbCache);

        return sendJson(res, 200, {
          success: true,
          authenticated: true,
          role: 'director',
          user: session.user || 'Santanu Bhaumik (Director)',
          settings: safeSettings,
          projects: dbCache.projects,
          inventory: dbCache.inventory,
          transactions: dbCache.transactions,
          employees: (dbCache.employees || []).map(sanitizeEmployeeForDirector),
          salaryPayments: dbCache.salaryPayments,
          flats: dbCache.flats || [],
          suppliers: dbCache.suppliers || [],
          vendorBills: dbCache.vendorBills || [],
          siteExpenses: dbCache.siteExpenses || [],
          cashFlowEntries: dbCache.cashFlowEntries || [],
          cashFlowSummary: computeSiteExpensesAndCashFlow(dbCache).summary,
          attendance: dbCache.attendance || [],
          sitePhotos: dbCache.sitePhotos || [],
          presets: presetsCache,
          stats
        });
      }

      // 1b. 9:00 PM WhatsApp Daily Operations Brief
      if (pathname === '/api/daily-report') {
        const reqProto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
        const reqHost = req.headers['x-forwarded-host'] || req.headers.host;
        const dynamicPortalUrl = reqHost ? `${reqProto}://${reqHost}` : null;
        if (method === 'GET') {
          loadDatabase();
          const targetDate = parsedUrl.query.date || null;
          const report = generateDailyWhatsAppBrief(dbCache, targetDate, dynamicPortalUrl);
          return sendJson(res, 200, { success: true, report });
        }
        if (method === 'POST') {
          loadDatabase();
          const body = await parseJsonBody(req);
          const targetDate = body.date || null;
          const report = generateDailyWhatsAppBrief(dbCache, targetDate, dynamicPortalUrl);
          const reportDir = path.join(DATA_DIR, 'daily_reports');
          if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });
          const reportFile = path.join(reportDir, `report_${report.date}.json`);
          fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf-8');
          return sendJson(res, 200, { success: true, report, saved: true });
        }
      }

      if (pathname === '/api/daily-report/history' && method === 'GET') {
        const reportDir = path.join(DATA_DIR, 'daily_reports');
        if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });
        const files = fs.readdirSync(reportDir).filter(f => f.endsWith('.json')).sort().reverse();
        const history = files.slice(0, 14).map(f => {
          try {
            return JSON.parse(fs.readFileSync(path.join(reportDir, f), 'utf-8'));
          } catch (e) {
            return null;
          }
        }).filter(Boolean);
        return sendJson(res, 200, { success: true, history });
      }

      // 2. Presets
      if (pathname === '/api/presets' && method === 'GET') {
        return sendJson(res, 200, presetsCache);
      }

      // 3. Projects CRUD & Quick Staff Adjustment
      if (pathname.match(/^\/api\/projects\/([^/]+)\/quick-staff$/) && method === 'POST') {
        const matches = pathname.match(/^\/api\/projects\/([^/]+)\/quick-staff$/);
        const projId = matches[1];
        const body = await parseJsonBody(req);
        const proj = dbCache.projects.find(p => p.id === projId);

        if (!proj) {
          return sendJson(res, 404, { error: 'Project not found' });
        }

        if (body.delta !== undefined) {
          const delta = Number(body.delta) || 0;
          proj.staffDeployed = Math.max(0, (Number(proj.staffDeployed) || 0) + delta);
        } else if (body.staffDeployed !== undefined) {
          proj.staffDeployed = Math.max(0, Number(body.staffDeployed) || 0);
        }

        if (body.staffNeeded !== undefined) {
          proj.staffNeeded = Math.max(0, Number(body.staffNeeded) || 0);
        }

        saveDatabase();
        return sendJson(res, 200, {
          success: true,
          project: proj,
          message: `Staff updated for ${proj.name}: ${proj.staffDeployed} / ${proj.staffNeeded} deployed`
        });
      }

      if (pathname === '/api/projects') {
        if (method === 'GET') {
          return sendJson(res, 200, dbCache.projects);
        }
        if (method === 'POST') {
          const body = await parseJsonBody(req);
          if (!body.name) {
            return sendJson(res, 400, { error: 'Project name is required' });
          }
          const newProject = {
            id: 'proj_' + crypto.randomUUID().slice(0, 8),
            name: body.name.trim(),
            code: (body.code || body.name.slice(0, 4).toUpperCase()).trim(),
            type: body.type || 'Residential High-Rise',
            location: body.location || '',
            status: body.status || 'Active',
            constructionPhase: body.constructionPhase || 'Foundation & Raft',
            progressPct: Number(body.progressPct) || 0,
            supervisorName: body.supervisorName || '',
            supervisorPhone: body.supervisorPhone || '',
            staffNeeded: Number(body.staffNeeded) || 0,
            staffDeployed: Number(body.staffDeployed) || 0,
            staffRoles: body.staffRoles || '',
            dailyWageRate: Number(body.dailyWageRate) || 650,
            startDate: body.startDate || new Date().toISOString().split('T')[0],
            targetCompletion: body.targetCompletion || '',
            budget: Number(body.budget) || 0,
            color: body.color || '#2563eb',
            geoLat: Number.isFinite(Number(body.geoLat)) && body.geoLat !== '' ? Number(body.geoLat) : null,
            geoLng: Number.isFinite(Number(body.geoLng)) && body.geoLng !== '' ? Number(body.geoLng) : null,
            geoRadiusMeters: Number(body.geoRadiusMeters) > 0 ? Math.round(Number(body.geoRadiusMeters)) : 200,
            notes: body.notes || ''
          };
          dbCache.projects.unshift(newProject);
          saveDatabase();
          return sendJson(res, 201, { success: true, project: newProject });
        }
      }

      if (pathname.startsWith('/api/projects/')) {
        const projId = pathname.replace('/api/projects/', '');
        const projIndex = dbCache.projects.findIndex(p => p.id === projId);

        if (projIndex === -1) {
          return sendJson(res, 404, { error: 'Project not found' });
        }

        if (method === 'PUT') {
          const body = await parseJsonBody(req);
          const nextProj = {
            ...dbCache.projects[projIndex],
            ...body,
            id: projId
          };
          if (body.geoLat !== undefined) {
            nextProj.geoLat = Number.isFinite(Number(body.geoLat)) && body.geoLat !== '' ? Number(body.geoLat) : null;
          }
          if (body.geoLng !== undefined) {
            nextProj.geoLng = Number.isFinite(Number(body.geoLng)) && body.geoLng !== '' ? Number(body.geoLng) : null;
          }
          if (body.geoRadiusMeters !== undefined) {
            nextProj.geoRadiusMeters = Number(body.geoRadiusMeters) > 0 ? Math.round(Number(body.geoRadiusMeters)) : 200;
          }
          dbCache.projects[projIndex] = nextProj;
          saveDatabase();
          return sendJson(res, 200, { success: true, project: dbCache.projects[projIndex] });
        }

        if (method === 'DELETE') {
          const hasItems = dbCache.inventory.some(i => i.projectId === projId);
          if (hasItems && parsedUrl.query.force !== 'true') {
            return sendJson(res, 400, {
              error: 'Project has inventory items. Reassign items or pass ?force=true to delete all.'
            });
          }
          if (parsedUrl.query.force === 'true') {
            dbCache.inventory = dbCache.inventory.filter(i => i.projectId !== projId);
          }
          dbCache.projects.splice(projIndex, 1);
          saveDatabase();
          return sendJson(res, 200, { success: true, message: 'Project deleted' });
        }
      }

      // 4. Employee / Worker CRUD
      if (pathname === '/api/employees') {
        if (method === 'GET') {
          let list = [...dbCache.employees];
          if (parsedUrl.query.projectId) {
            list = list.filter(e => e.assignedProjectId === parsedUrl.query.projectId);
          }
          if (parsedUrl.query.role) {
            list = list.filter(e => e.role === parsedUrl.query.role);
          }
          if (parsedUrl.query.status) {
            list = list.filter(e => e.status === parsedUrl.query.status);
          }
          return sendJson(res, 200, list.map(sanitizeEmployeeForDirector));
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          if (!body.name) {
            return sendJson(res, 400, { error: 'Worker/Employee name is required' });
          }

          const newEmp = {
            id: 'emp_' + crypto.randomUUID().slice(0, 8),
            name: body.name.trim(),
            phone: body.phone ? body.phone.trim() : '',
            email: body.email ? String(body.email).trim().toLowerCase() : '',
            role: body.role || 'General Laborer',
            wageType: body.wageType || 'Daily Wage',
            wageRate: Number(body.wageRate) || 650,
            assignedProjectId: body.assignedProjectId || (dbCache.projects[0]?.id || ''),
            status: body.status || 'Active',
            joiningDate: body.joiningDate || new Date().toISOString().split('T')[0],
            idProof: body.idProof || '',
            emergencyContact: body.emergencyContact || '',
            notes: body.notes || ''
          };
          if (body.staffPin && String(body.staffPin).trim()) {
            const pVal = String(body.staffPin).trim();
            if (pVal.length < 6 || isWeakPin(pVal)) {
              return sendJson(res, 400, { error: 'Personal Staff PIN must be at least 6 non-sequential digits/characters' });
            }
            newEmp.staffPin = hashSecret(pVal);
          }

          dbCache.employees.unshift(newEmp);
          saveDatabase();
          return sendJson(res, 201, { success: true, employee: sanitizeEmployeeForDirector(newEmp) });
        }
      }

      if (pathname.startsWith('/api/employees/')) {
        const empId = pathname.replace('/api/employees/', '');
        const empIndex = dbCache.employees.findIndex(e => e.id === empId);

        if (empIndex === -1) {
          return sendJson(res, 404, { error: 'Employee not found' });
        }

        if (method === 'PUT') {
          const body = await parseJsonBody(req);
          const { staffPin: rawStaffPin, clearStaffPin, hasCustomPin: _ignoreCustomPin, ...restBody } = body;
          const nextEmp = {
            ...dbCache.employees[empIndex],
            ...restBody,
            id: empId
          };
          if (restBody.email !== undefined) {
            nextEmp.email = String(restBody.email || '').trim().toLowerCase();
          }
          if (clearStaffPin) {
            delete nextEmp.staffPin;
          } else if (rawStaffPin && String(rawStaffPin).trim()) {
            const pVal = String(rawStaffPin).trim();
            if (pVal.length < 6 || isWeakPin(pVal)) {
              return sendJson(res, 400, { error: 'Personal Staff PIN must be at least 6 non-sequential digits/characters' });
            }
            nextEmp.staffPin = hashSecret(pVal);
          }
          dbCache.employees[empIndex] = nextEmp;
          if (nextEmp.status && nextEmp.status !== 'Active') {
            let kicked = false;
            for (const [tok, sess] of Array.from(activeSessions.entries())) {
              if (sess && sess.employeeId === empId) {
                activeSessions.delete(tok);
                kicked = true;
              }
            }
            if (kicked) saveSessions();
          }
          saveDatabase();
          return sendJson(res, 200, { success: true, employee: sanitizeEmployeeForDirector(dbCache.employees[empIndex]) });
        }

        if (method === 'DELETE') {
          for (const [tok, sess] of Array.from(activeSessions.entries())) {
            if (sess && sess.employeeId === empId) {
              activeSessions.delete(tok);
            }
          }
          saveSessions();
          dbCache.employees.splice(empIndex, 1);
          saveDatabase();
          return sendJson(res, 200, { success: true, message: 'Employee removed' });
        }
      }

      // 5. Salary & Wage Payments (Payroll)
      if (pathname === '/api/payroll') {
        if (method === 'GET') {
          let list = [...dbCache.salaryPayments];
          if (parsedUrl.query.employeeId) {
            list = list.filter(p => p.employeeId === parsedUrl.query.employeeId);
          }
          if (parsedUrl.query.projectId) {
            list = list.filter(p => p.projectId === parsedUrl.query.projectId);
          }
          return sendJson(res, 200, list);
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          const emp = dbCache.employees.find(e => e.id === body.employeeId);

          if (!emp && !body.employeeName) {
            return sendJson(res, 400, { error: 'Valid employee selection is required' });
          }

          const amount = Number(body.amount);
          if (isNaN(amount) || amount <= 0) {
            return sendJson(res, 400, { error: 'Valid positive amount required' });
          }

          const newPayment = {
            id: 'pay_' + crypto.randomUUID().slice(0, 8),
            employeeId: emp ? emp.id : '',
            employeeName: emp ? emp.name : body.employeeName,
            projectId: body.projectId || (emp ? emp.assignedProjectId : (dbCache.projects[0]?.id || '')),
            date: body.date || new Date().toISOString().split('T')[0],
            type: body.type || 'Salary Payout', // 'Salary Payout' | 'Daily Wage Payment' | 'Advance Payout' | 'Bonus / Incentive'
            amount: amount,
            period: body.period || 'Current Payout',
            paymentMode: body.paymentMode || 'Cash', // 'Cash' | 'UPI / PhonePe' | 'Bank Transfer' | 'Cheque'
            transactionRef: body.transactionRef || 'VOUCHER-' + Math.floor(1000 + Math.random() * 9000),
            notes: body.notes || ''
          };

          dbCache.salaryPayments.unshift(newPayment);
          saveDatabase();
          return sendJson(res, 201, { success: true, payment: newPayment });
        }
      }

      if (pathname.startsWith('/api/payroll/')) {
        const payId = pathname.replace('/api/payroll/', '');
        const payIndex = dbCache.salaryPayments.findIndex(p => p.id === payId);

        if (payIndex === -1) {
          return sendJson(res, 404, { error: 'Payment record not found' });
        }

        if (method === 'DELETE') {
          dbCache.salaryPayments.splice(payIndex, 1);
          saveDatabase();
          return sendJson(res, 200, { success: true, message: 'Payment record deleted' });
        }
      }


      // 5b. Daily Labor & Staff Geo-Tracked Attendance (হাজিরা / Hazira)
      if (pathname === '/api/attendance') {
        if (method === 'GET') {
          let list = [...(dbCache.attendance || [])];
          if (currentSession.role === 'staff') {
            list = list.filter(a => a.employeeId === currentSession.employeeId);
          }
          if (parsedUrl.query.date) {
            list = list.filter(a => a.date === parsedUrl.query.date);
          }
          if (parsedUrl.query.projectId && parsedUrl.query.projectId !== 'all') {
            list = list.filter(a => a.projectId === parsedUrl.query.projectId);
          }
          if (parsedUrl.query.geoStatus && parsedUrl.query.geoStatus !== 'all') {
            list = list.filter(a => (a.geoStatus || 'untracked') === parsedUrl.query.geoStatus);
          }
          list = sanitizeAttendanceForRole(list, currentSession.role);
          return sendJson(res, 200, { success: true, count: list.length, attendance: list });
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          const date = body.date || new Date().toISOString().slice(0, 10);
          const records = body.records || [];
          const sharedGeo = body.deviceLocation || null;

          // Strict self-only guard for Staff accounts
          if (currentSession.role === 'staff') {
            if (!Array.isArray(records) || records.length === 0 || records.some(r => r.employeeId !== currentSession.employeeId)) {
              return sendJson(res, 403, {
                success: false,
                error: 'Staff accounts can only mark attendance for themselves.'
              });
            }
          }

          dbCache.attendance = dbCache.attendance || [];
          const empIds = new Set(records.map(r => r.employeeId));
          const existingByEmp = new Map();
          dbCache.attendance.forEach(a => {
            if (a.date === date && empIds.has(a.employeeId)) {
              existingByEmp.set(a.employeeId, a);
            }
          });
          dbCache.attendance = dbCache.attendance.filter(a => !(a.date === date && empIds.has(a.employeeId)));

          const nowIst = formatIstTime();

          records.forEach(r => {
            const emp = dbCache.employees.find(e => e.id === r.employeeId);
            const prev = existingByEmp.get(r.employeeId);
            const projId = r.projectId || (emp ? (emp.assignedProjectId || emp.projectId) : 'proj_horizon');
            const proj = dbCache.projects.find(p => p.id === projId);

            const status = r.status || 'present';
            const factor = status === 'present' ? 1.0 : (status === 'half' ? 0.5 : 0.0);
            const rate = resolveEmployeeDailyRate(emp, r.wageRate);
            const ot = Number(r.overtimeHours) || 0;
            const otRate = (rate / 8) * 1.5;
            const earned = Math.round((rate * factor) + (ot * otRate));

            const rawGeo = r.geo || (r.lat !== undefined && r.lng !== undefined ? r : sharedGeo);
            const evaluatedGeo = rawGeo ? evaluateGeoAttendance(proj, rawGeo.lat, rawGeo.lng, rawGeo.accuracy) : null;
            const checkInGeo = evaluatedGeo || (prev && prev.checkInGeo ? prev.checkInGeo : null);
            const geoStatus = checkInGeo ? checkInGeo.geoStatus : (prev?.geoStatus || 'untracked');
            const distanceMeters = checkInGeo ? checkInGeo.distanceMeters : (prev?.distanceMeters ?? null);

            dbCache.attendance.push({
              id: prev ? prev.id : ('att_' + crypto.randomBytes(4).toString('hex')),
              date,
              projectId: projId,
              employeeId: r.employeeId,
              employeeName: emp ? emp.name : (r.employeeName || 'Worker'),
              trade: emp ? (emp.role || emp.trade) : (r.trade || 'Worker'),
              wageType: emp ? emp.wageType : 'Daily Wage',
              status,
              factor,
              wageRate: rate,
              overtimeHours: ot,
              earned,
              remarks: r.remarks !== undefined ? r.remarks : (prev ? prev.remarks : ''),
              checkInTime: (prev && prev.checkInTime) || (status !== 'absent' && checkInGeo ? nowIst : (prev?.checkInTime || null)),
              checkInIso: (prev && prev.checkInIso) || (status !== 'absent' && checkInGeo ? new Date().toISOString() : null),
              checkInGeo,
              checkOutTime: prev?.checkOutTime || null,
              checkOutIso: prev?.checkOutIso || null,
              checkOutGeo: prev?.checkOutGeo || null,
              geoStatus,
              distanceMeters,
              recordedBy: currentSession.user || currentSession.role
            });
          });

          saveDatabase();
          const savedList = dbCache.attendance.filter(a => a.date === date && empIds.has(a.employeeId));
          return sendJson(res, 200, {
            success: true,
            message: `Saved attendance for ${records.length} employees on ${date}`,
            attendance: sanitizeAttendanceForRole(savedList, currentSession.role)
          });
        }
      }

      if (pathname === '/api/attendance/geo-checkin' && method === 'POST') {
        const body = await parseJsonBody(req);
        const { action = 'checkin', lat, lng, accuracy } = body;
        let employeeId = body.employeeId;

        if (currentSession.role === 'staff') {
          if (employeeId && employeeId !== currentSession.employeeId) {
            return sendJson(res, 403, {
              success: false,
              error: 'Staff accounts can only mark attendance for themselves.'
            });
          }
          employeeId = currentSession.employeeId;
        }

        if (!employeeId) {
          return sendJson(res, 400, { success: false, error: 'employeeId is required' });
        }

        const emp = (dbCache.employees || []).find(e => e.id === employeeId);
        if (!emp) {
          return sendJson(res, 404, { success: false, error: 'Employee not found' });
        }

        const projId = body.projectId || emp.assignedProjectId || emp.projectId || 'proj_horizon';
        const proj = (dbCache.projects || []).find(p => p.id === projId);
        const geoInfo = evaluateGeoAttendance(proj, lat, lng, accuracy);

        if (!geoInfo) {
          return sendJson(res, 400, {
            success: false,
            error: 'Valid GPS latitude and longitude are required for geo-tracked attendance'
          });
        }

        const date = body.date || new Date().toISOString().slice(0, 10);
        const nowIso = new Date().toISOString();
        const nowIst = formatIstTime();

        dbCache.attendance = dbCache.attendance || [];
        const existingIdx = dbCache.attendance.findIndex(a => a.date === date && a.employeeId === employeeId);
        const prev = existingIdx >= 0 ? dbCache.attendance[existingIdx] : null;

        const nextStatus = action === 'checkout'
          ? (prev ? prev.status : (body.status || 'present'))
          : (body.status || 'present');
        const factor = nextStatus === 'present' ? 1.0 : (nextStatus === 'half' ? 0.5 : 0.0);
        const rate = resolveEmployeeDailyRate(emp, body.wageRate);
        const ot = body.overtimeHours !== undefined ? (Number(body.overtimeHours) || 0) : (prev ? (Number(prev.overtimeHours) || 0) : 0);
        const otRate = (rate / 8) * 1.5;
        const earned = Math.round((rate * factor) + (ot * otRate));

        const updatedRecord = {
          id: prev ? prev.id : ('att_' + crypto.randomBytes(4).toString('hex')),
          date,
          projectId: projId,
          employeeId: emp.id,
          employeeName: emp.name,
          trade: emp.role || emp.trade || 'Worker',
          wageType: emp.wageType || 'Daily Wage',
          status: nextStatus,
          factor,
          wageRate: rate,
          overtimeHours: ot,
          earned,
          remarks: body.remarks !== undefined ? body.remarks : (prev ? prev.remarks : ''),
          checkInTime: action === 'checkin' ? nowIst : (prev?.checkInTime || nowIst),
          checkInIso: action === 'checkin' ? nowIso : (prev?.checkInIso || nowIso),
          checkInGeo: action === 'checkin' ? geoInfo : (prev?.checkInGeo || geoInfo),
          checkOutTime: action === 'checkout' ? nowIst : (prev?.checkOutTime || null),
          checkOutIso: action === 'checkout' ? nowIso : (prev?.checkOutIso || null),
          checkOutGeo: action === 'checkout' ? geoInfo : (prev?.checkOutGeo || null),
          geoStatus: action === 'checkin' ? geoInfo.geoStatus : (prev?.geoStatus || geoInfo.geoStatus),
          distanceMeters: action === 'checkin' ? geoInfo.distanceMeters : (prev?.distanceMeters ?? geoInfo.distanceMeters),
          recordedBy: currentSession.user || currentSession.role
        };

        if (existingIdx >= 0) {
          dbCache.attendance[existingIdx] = updatedRecord;
        } else {
          dbCache.attendance.push(updatedRecord);
        }

        saveDatabase();
        const safeRec = sanitizeAttendanceForRole([updatedRecord], currentSession.role)[0];

        return sendJson(res, 200, {
          success: true,
          action,
          record: safeRec,
          geo: geoInfo,
          projectName: proj ? proj.name : projId,
          message: `${emp.name} ${action === 'checkout' ? 'Geo Checked-Out' : 'Geo Checked-In'} at ${nowIst} (${geoInfo.geoStatus === 'verified' ? `Inside Geofence • ${geoInfo.distanceMeters}m` : geoInfo.geoStatus === 'outside' ? `Outside Geofence • ${geoInfo.distanceMeters}m` : 'GPS Logged'})`
        });
      }

      if (pathname.startsWith('/api/attendance/') && method === 'DELETE') {
        const attId = pathname.replace('/api/attendance/', '');
        const idx = (dbCache.attendance || []).findIndex(a => a.id === attId);
        if (idx === -1) {
          return sendJson(res, 404, { error: 'Attendance record not found' });
        }
        dbCache.attendance.splice(idx, 1);
        saveDatabase();
        return sendJson(res, 200, { success: true, message: 'Attendance record deleted' });
      }

      // 5c. Flat Units & Booking Management (G+4 Shibnagar & Damini)
      if (pathname === '/api/flats') {
        if (method === 'GET') {
          let list = [...(dbCache.flats || [])];
          if (parsedUrl.query.projectId && parsedUrl.query.projectId !== 'all') {
            list = list.filter(f => f.projectId === parsedUrl.query.projectId);
          }
          return sendJson(res, 200, { success: true, flats: list });
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          if (!body.flatNumber || !body.projectId) {
            return sendJson(res, 400, { error: 'Project site and Flat/Unit number are required' });
          }
          dbCache.flats = dbCache.flats || [];
          if (body.id) {
            const idx = dbCache.flats.findIndex(f => f.id === body.id);
            if (idx !== -1) {
              dbCache.flats[idx] = { ...dbCache.flats[idx], ...body, updatedAt: new Date().toISOString() };
              saveDatabase();
              return sendJson(res, 200, { success: true, flat: dbCache.flats[idx] });
            }
          }
          const newFlat = {
            id: 'flat_' + crypto.randomBytes(4).toString('hex'),
            projectId: body.projectId,
            flatNumber: String(body.flatNumber).trim(),
            floor: body.floor || '1st Floor',
            bhk: body.bhk || '2BHK',
            areaSqFt: Number(body.areaSqFt) || 1000,
            basePrice: Number(body.basePrice) || 4000000,
            facing: body.facing || 'East',
            status: body.status || 'available',
            buyer: body.buyer || null,
            milestones: body.milestones || [],
            createdAt: new Date().toISOString()
          };
          dbCache.flats.push(newFlat);
          saveDatabase();
          return sendJson(res, 201, { success: true, flat: newFlat });
        }
      }

      if (pathname.startsWith('/api/flats/') && method === 'DELETE' && !pathname.endsWith('/book') && !pathname.endsWith('/milestone')) {
        const flatId = pathname.replace('/api/flats/', '');
        const idx = (dbCache.flats || []).findIndex(f => f.id === flatId);
        if (idx === -1) return sendJson(res, 404, { error: 'Flat not found' });
        dbCache.flats.splice(idx, 1);
        saveDatabase();
        return sendJson(res, 200, { success: true, message: 'Flat unit removed' });
      }

      if (pathname.match(/^\/api\/flats\/([^/]+)\/book$/) && method === 'POST') {
        const flatId = pathname.split('/')[3];
        const flat = (dbCache.flats || []).find(f => f.id === flatId);
        if (!flat) return sendJson(res, 404, { error: 'Flat not found' });

        const body = await parseJsonBody(req);
        flat.status = 'booked';
        flat.buyer = {
          name: body.buyerName || 'Client',
          phone: body.buyerPhone || '',
          email: body.buyerEmail || '',
          bookingDate: body.bookingDate || new Date().toISOString().slice(0, 10),
          agreedPrice: Number(body.agreedPrice) || flat.basePrice,
          advancePaid: Number(body.advancePaid) || 0
        };

        const total = flat.buyer.agreedPrice;
        flat.milestones = [
          { id: 'm1', stage: 'Booking Advance (10%)', pct: 10, amount: Math.round(total * 0.10), status: flat.buyer.advancePaid >= Math.round(total * 0.10) ? 'paid' : 'invoiced', paidDate: flat.buyer.bookingDate, ref: 'Booking Token' },
          { id: 'm2', stage: 'Foundation & Plinth Beam (20%)', pct: 20, amount: Math.round(total * 0.20), status: 'pending' },
          { id: 'm3', stage: '1st & 2nd Floor Roof Slab Casting (20%)', pct: 20, amount: Math.round(total * 0.20), status: 'pending' },
          { id: 'm4', stage: 'Brickwork & External Plaster (20%)', pct: 20, amount: Math.round(total * 0.20), status: 'pending' },
          { id: 'm5', stage: 'Flooring, Tiles, Electrical & Plumbing (15%)', pct: 15, amount: Math.round(total * 0.15), status: 'pending' },
          { id: 'm6', stage: 'Final Handover & Registry (15%)', pct: 15, amount: Math.round(total * 0.15), status: 'pending' }
        ];

        saveDatabase();
        return sendJson(res, 200, { success: true, message: `Flat ${flat.flatNumber} booked for ${flat.buyer.name}`, flat });
      }

      if (pathname.match(/^\/api\/flats\/([^/]+)\/milestone$/) && method === 'POST') {
        const flatId = pathname.split('/')[3];
        const flat = (dbCache.flats || []).find(f => f.id === flatId);
        if (!flat) return sendJson(res, 404, { error: 'Flat not found' });

        const body = await parseJsonBody(req);
        const milestone = (flat.milestones || []).find(m => m.id === body.milestoneId);
        if (!milestone) return sendJson(res, 404, { error: 'Milestone not found' });

        milestone.status = body.status || 'paid';
        if (body.status === 'paid') {
          milestone.paidDate = body.paidDate || new Date().toISOString().slice(0, 10);
          milestone.ref = body.ref || 'Direct Bank / Voucher';
        }
        saveDatabase();
        return sendJson(res, 200, { success: true, message: `Milestone updated for Flat ${flat.flatNumber}`, flat });
      }

      // 5d. Suppliers Directory
      if (pathname === '/api/suppliers') {
        if (method === 'GET') {
          const bills = dbCache.vendorBills || [];
          const suppliers = (dbCache.suppliers || []).map(s => {
            const sBills = bills.filter(b => b.supplierId === s.id);
            const totalBilled = sBills.reduce((acc, b) => acc + (Number(b.totalAmount) || 0), 0);
            const totalPaid = sBills.reduce((acc, b) => acc + (Number(b.paidAmount) || 0), 0);
            return {
              ...s,
              totalBilled,
              totalPaid,
              balance: Math.max(0, totalBilled - totalPaid)
            };
          });
          return sendJson(res, 200, { success: true, suppliers });
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          dbCache.suppliers = dbCache.suppliers || [];
          if (body.id) {
            const idx = dbCache.suppliers.findIndex(s => s.id === body.id);
            if (idx !== -1) {
              dbCache.suppliers[idx] = { ...dbCache.suppliers[idx], ...body };
              saveDatabase();
              return sendJson(res, 200, { success: true, supplier: dbCache.suppliers[idx] });
            }
          }
          const newSup = {
            id: 'sup_' + crypto.randomBytes(4).toString('hex'),
            name: body.name || 'New Supplier',
            category: body.category || 'General Building Materials',
            contactPerson: body.contactPerson || '',
            phone: body.phone || '',
            address: body.address || 'Agartala, Tripura',
            gstin: body.gstin || '',
            totalBilled: 0,
            totalPaid: 0,
            balance: 0,
            createdAt: new Date().toISOString()
          };
          dbCache.suppliers.push(newSup);
          saveDatabase();
          return sendJson(res, 201, { success: true, supplier: newSup });
        }
      }

      if (pathname.startsWith('/api/suppliers/') && method === 'DELETE') {
        const supId = pathname.replace('/api/suppliers/', '');
        const idx = (dbCache.suppliers || []).findIndex(s => s.id === supId);
        if (idx !== -1) {
          dbCache.suppliers.splice(idx, 1);
          saveDatabase();
          return sendJson(res, 200, { success: true, message: 'Supplier removed' });
        }
        return sendJson(res, 404, { error: 'Supplier not found' });
      }

      // 5e. Vendor Bills & Ledger
      if (pathname === '/api/vendor-bills') {
        if (method === 'GET') {
          let list = [...(dbCache.vendorBills || [])];
          if (parsedUrl.query.supplierId) {
            list = list.filter(b => b.supplierId === parsedUrl.query.supplierId);
          }
          if (parsedUrl.query.projectId && parsedUrl.query.projectId !== 'all') {
            list = list.filter(b => b.projectId === parsedUrl.query.projectId);
          }
          return sendJson(res, 200, { success: true, bills: list });
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          const totalAmt = Number(body.totalAmount) || 0;
          const paidAmt = Number(body.paidAmount) || 0;
          const balance = Math.max(0, totalAmt - paidAmt);
          const sup = (dbCache.suppliers || []).find(s => s.id === body.supplierId);

          const newBill = {
            id: 'bill_' + crypto.randomBytes(4).toString('hex'),
            supplierId: body.supplierId,
            supplierName: sup ? sup.name : (body.supplierName || 'Vendor'),
            projectId: body.projectId || 'proj_horizon',
            invoiceNumber: body.invoiceNumber || ('INV-' + Math.floor(1000 + Math.random() * 9000)),
            billDate: body.billDate || new Date().toISOString().slice(0, 10),
            dueDate: body.dueDate || '',
            totalAmount: totalAmt,
            paidAmount: paidAmt,
            balanceAmount: balance,
            status: balance === 0 ? 'paid' : (paidAmt > 0 ? 'partial' : 'unpaid'),
            itemsDescription: body.itemsDescription || '',
            payments: paidAmt > 0 ? [{ id: 'p1', date: body.billDate || new Date().toISOString().slice(0, 10), amount: paidAmt, mode: body.paymentMode || 'Bank', ref: body.paymentRef || '' }] : [],
            createdAt: new Date().toISOString()
          };

          dbCache.vendorBills = dbCache.vendorBills || [];
          dbCache.vendorBills.unshift(newBill);
          saveDatabase();
          return sendJson(res, 201, { success: true, bill: newBill });
        }
      }

      if (pathname.match(/^\/api\/vendor-bills\/([^/]+)\/pay$/) && method === 'POST') {
        const billId = pathname.split('/')[3];
        const bill = (dbCache.vendorBills || []).find(b => b.id === billId);
        if (!bill) return sendJson(res, 404, { error: 'Bill not found' });

        const body = await parseJsonBody(req);
        const payAmt = Number(body.amount) || 0;
        if (payAmt <= 0) return sendJson(res, 400, { error: 'Invalid payment amount' });

        bill.payments = bill.payments || [];
        bill.payments.push({
          id: 'pay_' + crypto.randomBytes(3).toString('hex'),
          date: body.date || new Date().toISOString().slice(0, 10),
          amount: payAmt,
          mode: body.mode || 'Bank / UPI',
          ref: body.ref || ''
        });

        bill.paidAmount = (Number(bill.paidAmount) || 0) + payAmt;
        bill.balanceAmount = Math.max(0, bill.totalAmount - bill.paidAmount);
        bill.status = bill.balanceAmount === 0 ? 'paid' : 'partial';

        saveDatabase();
        return sendJson(res, 200, { success: true, message: `Recorded payment of ₹${payAmt.toLocaleString('en-IN')}`, bill });
      }

      // 5f. Site Progress Photos
      if (pathname === '/api/site-photos') {
        if (method === 'GET') {
          let list = [...(dbCache.sitePhotos || [])];
          if (parsedUrl.query.projectId && parsedUrl.query.projectId !== 'all') {
            list = list.filter(p => p.projectId === parsedUrl.query.projectId);
          }
          return sendJson(res, 200, { success: true, photos: list });
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          const proj = (dbCache.projects || []).find(p => p.id === body.projectId);
          const rawImageUrl = String(body.imageUrl || '').trim();
          const isSafeImage = !rawImageUrl ||
            rawImageUrl.startsWith('data:image/') ||
            rawImageUrl.startsWith('http://') ||
            rawImageUrl.startsWith('https://') ||
            !rawImageUrl.includes(':');
          if (!isSafeImage) {
            return sendJson(res, 400, { error: 'Invalid image format' });
          }
          const newPhoto = {
            id: 'photo_' + crypto.randomBytes(4).toString('hex'),
            projectId: body.projectId || (currentSession.projectId || 'proj_horizon'),
            projectName: proj ? proj.name : (body.projectName || 'Site Project'),
            title: String(body.title || 'Site Construction Progress').trim(),
            phase: body.phase || (proj ? proj.constructionPhase : 'RCC Structure'),
            date: body.date || new Date().toISOString().slice(0, 10),
            imageUrl: rawImageUrl || 'logo.jpg',
            caption: body.caption || '',
            showcaseOnHome: currentSession.role === 'staff' ? false : (body.showcaseOnHome !== false),
            uploadedBy: currentSession.user || currentSession.role,
            uploadedByRole: currentSession.role,
            createdAt: new Date().toISOString()
          };

          dbCache.sitePhotos = dbCache.sitePhotos || [];
          dbCache.sitePhotos.unshift(newPhoto);
          saveDatabase();
          return sendJson(res, 201, { success: true, photo: newPhoto });
        }
      }

      if (pathname.startsWith('/api/site-photos/') && method === 'DELETE') {
        const photoId = pathname.replace('/api/site-photos/', '');
        const idx = (dbCache.sitePhotos || []).findIndex(p => p.id === photoId);
        if (idx !== -1) {
          dbCache.sitePhotos.splice(idx, 1);
          saveDatabase();
          return sendJson(res, 200, { success: true, message: 'Photo removed' });
        }
        return sendJson(res, 404, { error: 'Photo not found' });
      }

      // 6. Inventory CRUD
      if (pathname === '/api/inventory') {
        if (method === 'GET') {
          let items = [...dbCache.inventory];
          if (parsedUrl.query.projectId) {
            items = items.filter(i => i.projectId === parsedUrl.query.projectId);
          }
          if (parsedUrl.query.category) {
            items = items.filter(i => i.category === parsedUrl.query.category);
          }
          if (parsedUrl.query.lowStock === 'true') {
            items = items.filter(i => Number(i.quantity) <= Number(i.minStockAlert));
          }
          return sendJson(res, 200, items);
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          if (!body.name || !body.projectId) {
            return sendJson(res, 400, { error: 'Material name and project are required' });
          }

          const unitRate = Number(body.unitRate ?? body.purchaseRate ?? body.subsidizedPrice ?? body.standardPrice) || 0;
          const division = resolveMaterialDivision(body.division, body.category, body.name);
          const qty = Number(body.quantity) || 0;
          const openingStock = body.openingStock !== undefined && body.openingStock !== ''
            ? Math.max(0, Number(body.openingStock) || 0)
            : qty;

          const newItem = {
            id: 'item_' + crypto.randomUUID().slice(0, 8),
            projectId: body.projectId,
            name: body.name.trim(),
            sku: (body.sku || 'MAT-' + Math.floor(1000 + Math.random() * 9000)).trim(),
            category: body.category || division,
            division,
            unit: body.unit || 'Pieces/Nos',
            openingStock,
            quantity: qty,
            minStockAlert: Number(body.minStockAlert) || 10,
            unitRate,
            deliveryETA: body.deliveryETA || 'In Stock',
            supplier: body.supplier || '',
            supplierContact: body.supplierContact || '',
            locationInSite: body.locationInSite || '',
            lastRestocked: new Date().toISOString(),
            notes: body.notes || ''
          };

          dbCache.inventory.unshift(newItem);

          if (newItem.quantity > 0) {
            dbCache.transactions.unshift({
              id: 'tx_' + crypto.randomUUID().slice(0, 8),
              date: new Date().toISOString(),
              type: 'INWARD',
              itemId: newItem.id,
              itemName: newItem.name,
              projectId: newItem.projectId,
              quantity: newItem.quantity,
              unit: newItem.unit,
              unitRate: newItem.unitRate,
              totalValue: newItem.quantity * newItem.unitRate,
              challanNo: body.challanNo || 'INITIAL-STOCK',
              vehicleNo: body.vehicleNo || 'Direct Entry',
              receivedBy: body.receivedBy || 'System Admin',
              notes: 'Initial material stock entry'
            });
          }

          saveDatabase();
          return sendJson(res, 201, { success: true, item: newItem });
        }
      }

      if (pathname.startsWith('/api/inventory/') && !pathname.includes('/quick-')) {
        const itemId = pathname.replace('/api/inventory/', '');
        const itemIndex = dbCache.inventory.findIndex(i => i.id === itemId);

        if (itemIndex === -1) {
          return sendJson(res, 404, { error: 'Item not found' });
        }

        if (method === 'PUT') {
          const body = await parseJsonBody(req);
          const oldQty = dbCache.inventory[itemIndex].quantity;
          const newQty = body.quantity !== undefined ? Number(body.quantity) : oldQty;
          const resolvedRate = Number(body.unitRate ?? body.purchaseRate ?? dbCache.inventory[itemIndex].unitRate ?? dbCache.inventory[itemIndex].subsidizedPrice ?? dbCache.inventory[itemIndex].standardPrice) || 0;

          const { standardPrice, subsidizedPrice, subsidyType, subsidyValue, subsidyScheme, subsidyStatus, ...cleanBody } = body;
          const { standardPrice: _sp, subsidizedPrice: _subp, subsidyType: _st, subsidyValue: _sv, subsidyScheme: _ss, subsidyStatus: _sst, ...cleanExisting } = dbCache.inventory[itemIndex];

          const nextCat = cleanBody.category || cleanExisting.category;
          const nextName = cleanBody.name || cleanExisting.name;
          const nextDiv = resolveMaterialDivision(cleanBody.division ?? cleanExisting.division, nextCat, nextName);

          dbCache.inventory[itemIndex] = {
            ...cleanExisting,
            ...cleanBody,
            division: nextDiv,
            openingStock: body.openingStock !== undefined && body.openingStock !== ''
              ? Math.max(0, Number(body.openingStock) || 0)
              : (cleanExisting.openingStock ?? oldQty),
            unitRate: resolvedRate,
            id: itemId
          };

          if (newQty !== oldQty) {
            const diff = newQty - oldQty;
            dbCache.transactions.unshift({
              id: 'tx_' + crypto.randomUUID().slice(0, 8),
              date: new Date().toISOString(),
              type: diff > 0 ? 'INWARD' : 'OUTWARD',
              itemId: itemId,
              itemName: dbCache.inventory[itemIndex].name,
              projectId: dbCache.inventory[itemIndex].projectId,
              quantity: Math.abs(diff),
              unit: dbCache.inventory[itemIndex].unit,
              unitRate: resolvedRate,
              totalValue: Math.abs(diff) * resolvedRate,
              challanNo: 'MANUAL-EDIT',
              vehicleNo: 'N/A',
              receivedBy: 'Manual Adjustment',
              notes: `Stock quantity edited from ${oldQty} to ${newQty}`
            });
          }

          saveDatabase();
          return sendJson(res, 200, { success: true, item: dbCache.inventory[itemIndex] });
        }

        if (method === 'DELETE') {
          dbCache.inventory.splice(itemIndex, 1);
          saveDatabase();
          return sendJson(res, 200, { success: true, message: 'Item deleted' });
        }
      }

      // 7. SHORTCUT: Fast Stock Delta Adjustment
      if (pathname.match(/^\/api\/inventory\/([^/]+)\/quick-adjust$/) && method === 'POST') {
        const matches = pathname.match(/^\/api\/inventory\/([^/]+)\/quick-adjust$/);
        const itemId = matches[1];
        const body = await parseJsonBody(req);
        const delta = Number(body.delta);

        if (isNaN(delta) || delta === 0) {
          return sendJson(res, 400, { error: 'Valid numeric delta is required' });
        }

        const item = dbCache.inventory.find(i => i.id === itemId);
        if (!item) {
          return sendJson(res, 404, { error: 'Item not found' });
        }

        const previousQty = Number(item.quantity) || 0;
        const newQty = Math.max(0, previousQty + delta);
        const itemRate = Number(item.unitRate ?? item.subsidizedPrice ?? item.standardPrice) || 0;
        item.quantity = newQty;
        item.lastRestocked = new Date().toISOString();

        const txType = delta > 0 ? 'INWARD' : 'OUTWARD';
        dbCache.transactions.unshift({
          id: 'tx_' + crypto.randomUUID().slice(0, 8),
          date: new Date().toISOString(),
          type: txType,
          itemId: item.id,
          itemName: item.name,
          projectId: item.projectId,
          quantity: Math.abs(delta),
          unit: item.unit,
          unitRate: itemRate,
          totalValue: Math.abs(delta) * itemRate,
          challanNo: body.challanNo || (delta > 0 ? 'QUICK-ADD' : 'QUICK-ISSUE'),
          vehicleNo: body.vehicleNo || 'Quick Shortcut',
          receivedBy: body.receivedBy || 'Site Operator',
          notes: body.reason || `Quick shortcut adjustment (${delta > 0 ? '+' : ''}${delta})`
        });

        saveDatabase();
        return sendJson(res, 200, {
          success: true,
          item,
          previousQty,
          newQty,
          delta
        });
      }

      // 8. SHORTCUT: 1-Click Quick Add From Presets Catalog
      if (pathname === '/api/inventory/quick-add-preset' && method === 'POST') {
        const body = await parseJsonBody(req);
        const { presetId, projectId, quantity } = body;

        if (!presetId || !projectId) {
          return sendJson(res, 400, { error: 'presetId and projectId are required' });
        }

        const preset = presetsCache.find(p => p.id === presetId);
        if (!preset) {
          return sendJson(res, 404, { error: 'Preset material not found' });
        }

        const unitRate = Number(
          body.customRate ?? body.customUnitRate ?? preset.defaultRate ?? preset.defaultSubsidizedPrice ?? preset.defaultStandardPrice
        ) || 0;

        const qty = Number(quantity) || 10;

        const existing = dbCache.inventory.find(
          i => i.projectId === projectId && i.name.toLowerCase() === preset.name.toLowerCase()
        );

        if (existing) {
          existing.quantity = Number(existing.quantity) + qty;
          existing.lastRestocked = new Date().toISOString();
          existing.unitRate = unitRate;

          dbCache.transactions.unshift({
            id: 'tx_' + crypto.randomUUID().slice(0, 8),
            date: new Date().toISOString(),
            type: 'INWARD',
            itemId: existing.id,
            itemName: existing.name,
            projectId: projectId,
            quantity: qty,
            unit: existing.unit,
            unitRate: unitRate,
            totalValue: qty * unitRate,
            challanNo: body.challanNo || 'PRESET-ADD',
            vehicleNo: 'Supplier Direct',
            receivedBy: body.receivedBy || 'Site Supervisor',
            notes: `Added ${qty} ${existing.unit} via Catalog Quick-Add`
          });

          saveDatabase();
          return sendJson(res, 200, {
            success: true,
            item: existing,
            isNew: false,
            message: `Updated existing stock of ${preset.name} (+${qty})`
          });
        }

        const newItem = {
          id: 'item_' + crypto.randomUUID().slice(0, 8),
          projectId,
          name: preset.name,
          sku: preset.id.replace('pre_', '').toUpperCase() + '-' + Math.floor(100 + Math.random() * 900),
          category: preset.category,
          division: preset.division || resolveMaterialDivision(null, preset.category, preset.name),
          unit: preset.unit,
          openingStock: 0,
          quantity: qty,
          minStockAlert: preset.defaultMinAlert || 10,
          unitRate: unitRate,
          deliveryETA: 'In Stock',
          supplier: body.supplier || 'Authorized Manufacturer Dealer',
          supplierContact: body.supplierContact || '',
          locationInSite: body.locationInSite || 'Main Site Storage Bay',
          lastRestocked: new Date().toISOString(),
          notes: preset.description || ''
        };

        dbCache.inventory.unshift(newItem);

        dbCache.transactions.unshift({
          id: 'tx_' + crypto.randomUUID().slice(0, 8),
          date: new Date().toISOString(),
          type: 'INWARD',
          itemId: newItem.id,
          itemName: newItem.name,
          projectId: projectId,
          quantity: qty,
          unit: newItem.unit,
          unitRate: unitRate,
          totalValue: qty * unitRate,
          challanNo: body.challanNo || 'PRESET-INIT',
          vehicleNo: 'Supplier Direct',
          receivedBy: body.receivedBy || 'Site Supervisor',
          notes: `Added new material from catalog (${preset.name})`
        });

        saveDatabase();
        return sendJson(res, 201, {
          success: true,
          item: newItem,
          isNew: true,
          message: `Added new material: ${preset.name}`
        });
      }

      // 9. SHORTCUT: Site-to-Site Stock Transfer
      if (pathname === '/api/transactions/transfer' && method === 'POST') {
        const body = await parseJsonBody(req);
        const { sourceItemId, targetProjectId, transferQty } = body;
        const qty = Number(transferQty);

        if (!sourceItemId || !targetProjectId || isNaN(qty) || qty <= 0) {
          return sendJson(res, 400, { error: 'Valid source item, destination project, and positive quantity required' });
        }

        const sourceItem = dbCache.inventory.find(i => i.id === sourceItemId);
        if (!sourceItem) {
          return sendJson(res, 404, { error: 'Source inventory item not found' });
        }

        if (sourceItem.quantity < qty) {
          return sendJson(res, 400, {
            error: `Insufficient stock. Only ${sourceItem.quantity} ${sourceItem.unit} available at source site.`
          });
        }

        const targetProj = dbCache.projects.find(p => p.id === targetProjectId);
        if (!targetProj) {
          return sendJson(res, 404, { error: 'Destination project site not found' });
        }

        const sourceRate = Number(sourceItem.unitRate ?? sourceItem.subsidizedPrice ?? sourceItem.standardPrice) || 0;
        sourceItem.quantity = Number(sourceItem.quantity) - qty;

        let targetItem = dbCache.inventory.find(
          i => i.projectId === targetProjectId && i.name.toLowerCase() === sourceItem.name.toLowerCase()
        );

        if (targetItem) {
          targetItem.quantity = Number(targetItem.quantity) + qty;
          targetItem.lastRestocked = new Date().toISOString();
        } else {
          targetItem = {
            id: 'item_' + crypto.randomUUID().slice(0, 8),
            projectId: targetProjectId,
            name: sourceItem.name,
            sku: sourceItem.sku,
            category: sourceItem.category,
            division: resolveMaterialDivision(sourceItem.division, sourceItem.category, sourceItem.name),
            unit: sourceItem.unit,
            openingStock: 0,
            quantity: qty,
            minStockAlert: sourceItem.minStockAlert,
            unitRate: sourceRate,
            deliveryETA: 'Transferred',
            supplier: sourceItem.supplier,
            supplierContact: sourceItem.supplierContact,
            locationInSite: body.targetLocation || (targetProj.isGodown ? 'Central Godown Storage' : 'Site Receiving Bay'),
            lastRestocked: new Date().toISOString(),
            notes: `Transferred from ${sourceItem.projectId}`
          };
          dbCache.inventory.unshift(targetItem);
        }

        const tx = {
          id: 'tx_' + crypto.randomUUID().slice(0, 8),
          date: new Date().toISOString(),
          type: 'TRANSFER',
          itemId: sourceItem.id,
          toItemId: targetItem.id,
          itemName: sourceItem.name,
          projectId: sourceItem.projectId,
          toProjectId: targetProjectId,
          quantity: qty,
          unit: sourceItem.unit,
          unitRate: sourceRate,
          totalValue: qty * sourceRate,
          challanNo: body.challanNo || 'TRF-' + Math.floor(1000 + Math.random() * 9000),
          vehicleNo: body.vehicleNo || 'Site Logistics Truck',
          receivedBy: body.receivedBy || targetProj.supervisorName || 'Site Incharge',
          notes: body.notes || `Stock transfer (${qty} ${sourceItem.unit}) to ${targetProj.name}`
        };

        dbCache.transactions.unshift(tx);
        saveDatabase();

        return sendJson(res, 200, {
          success: true,
          message: `Successfully transferred ${qty} ${sourceItem.unit} to ${targetProj.name}`,
          sourceItem,
          targetItem,
          transaction: tx
        });
      }

      // 10. Quick Inward & Outward
      if (pathname === '/api/transactions/inward' && method === 'POST') {
        const body = await parseJsonBody(req);
        const { itemId, quantity, challanNo, vehicleNo, receivedBy, notes } = body;
        const qty = Number(quantity);

        if (!itemId || isNaN(qty) || qty <= 0) {
          return sendJson(res, 400, { error: 'Valid item and positive quantity required' });
        }

        const item = dbCache.inventory.find(i => i.id === itemId);
        if (!item) {
          return sendJson(res, 404, { error: 'Material item not found' });
        }

        item.quantity = Number(item.quantity) + qty;
        item.lastRestocked = new Date().toISOString();

        if (body.unitRate) item.unitRate = Number(body.unitRate);
        const itemRate = Number(item.unitRate ?? item.subsidizedPrice ?? item.standardPrice) || 0;

        const tx = {
          id: 'tx_' + crypto.randomUUID().slice(0, 8),
          date: new Date().toISOString(),
          type: 'INWARD',
          itemId: item.id,
          itemName: item.name,
          projectId: item.projectId,
          quantity: qty,
          unit: item.unit,
          unitRate: itemRate,
          totalValue: qty * itemRate,
          challanNo: challanNo || 'INW-' + Math.floor(1000 + Math.random() * 9000),
          vehicleNo: vehicleNo || 'Supplier Delivery',
          receivedBy: receivedBy || 'Store Incharge',
          notes: notes || 'Stock received'
        };

        dbCache.transactions.unshift(tx);
        saveDatabase();

        return sendJson(res, 200, { success: true, item, transaction: tx });
      }

      if ((pathname === '/api/transactions/outward' || pathname === '/api/transactions/dealing') && method === 'POST') {
        const body = await parseJsonBody(req);
        const { itemId, quantity, challanNo, receivedBy, notes, dealType, partyName } = body;
        const qty = Number(quantity);

        if (!itemId || isNaN(qty) || qty <= 0) {
          return sendJson(res, 400, { error: 'Valid item and positive quantity required' });
        }

        const item = dbCache.inventory.find(i => i.id === itemId);
        if (!item) {
          return sendJson(res, 404, { error: 'Material item not found' });
        }

        if (item.quantity < qty) {
          return sendJson(res, 400, { error: `Cannot deal/issue ${qty}. Current stock is only ${item.quantity} ${item.unit}.` });
        }

        item.quantity = Number(item.quantity) - qty;
        const itemRate = Number(item.unitRate ?? item.subsidizedPrice ?? item.standardPrice) || 0;
        const resolvedDealType = dealType || (pathname.endsWith('/dealing') ? 'Subcontractor / Party Dealing' : 'Site Consumption');

        const tx = {
          id: 'tx_' + crypto.randomUUID().slice(0, 8),
          date: new Date().toISOString(),
          type: pathname.endsWith('/dealing') ? 'DEALING' : 'OUTWARD',
          dealType: resolvedDealType,
          partyName: partyName || receivedBy || '',
          itemId: item.id,
          itemName: item.name,
          projectId: item.projectId,
          quantity: qty,
          unit: item.unit,
          unitRate: itemRate,
          totalValue: qty * itemRate,
          challanNo: challanNo || (pathname.endsWith('/dealing') ? 'DEAL-' : 'ISSUE-') + Math.floor(1000 + Math.random() * 9000),
          vehicleNo: resolvedDealType,
          receivedBy: partyName || receivedBy || 'Work Foreman',
          notes: notes || `${resolvedDealType} (${qty} ${item.unit})`
        };

        dbCache.transactions.unshift(tx);
        saveDatabase();

        return sendJson(res, 200, { success: true, item, transaction: tx });
      }

      // 10b. Opening / Dealing / Closing Stock Register Ledger
      if (pathname === '/api/stock-ledger' && method === 'GET') {
        const ledger = computeStockLedger(dbCache, {
          projectId: parsedUrl.query.projectId || 'all',
          division: parsedUrl.query.division || 'all',
          fromDate: parsedUrl.query.from || '',
          toDate: parsedUrl.query.to || ''
        });
        return sendJson(res, 200, {
          success: true,
          divisions: MATERIAL_DIVISIONS,
          summary: ledger.summary,
          rows: ledger.rows
        });
      }

      if (pathname === '/api/stock/set-opening' && method === 'POST') {
        const body = await parseJsonBody(req);
        const item = (dbCache.inventory || []).find(i => i.id === body.itemId);
        if (!item) return sendJson(res, 404, { error: 'Inventory item not found' });
        const opening = Number(body.openingStock);
        if (!Number.isFinite(opening) || opening < 0) {
          return sendJson(res, 400, { error: 'Valid non-negative openingStock required' });
        }
        item.openingStock = opening;
        saveDatabase();
        return sendJson(res, 200, { success: true, item, message: `Updated opening stock for ${item.name} to ${opening} ${item.unit}` });
      }

      // 10c. Site-Wise Extra Labour & Extra Misc Expenses
      if (pathname === '/api/site-expenses') {
        if (method === 'GET') {
          let list = [...(dbCache.siteExpenses || [])];
          if (parsedUrl.query.projectId && parsedUrl.query.projectId !== 'all') {
            list = list.filter(e => e.projectId === parsedUrl.query.projectId);
          }
          if (parsedUrl.query.expenseType && parsedUrl.query.expenseType !== 'all') {
            list = list.filter(e => e.expenseType === parsedUrl.query.expenseType);
          }
          list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          const extraLabourTotal = list.filter(e => e.expenseType === 'Extra Labour').reduce((s, e) => s + (Number(e.amount) || 0), 0);
          const extraMiscTotal = list.filter(e => e.expenseType !== 'Extra Labour').reduce((s, e) => s + (Number(e.amount) || 0), 0);
          return sendJson(res, 200, {
            success: true,
            expenses: list,
            totals: {
              extraLabourTotal: Math.round(extraLabourTotal),
              extraMiscTotal: Math.round(extraMiscTotal),
              grandTotal: Math.round(extraLabourTotal + extraMiscTotal)
            }
          });
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          if (!body.projectId || !body.title || Number(body.amount) <= 0) {
            return sendJson(res, 400, { error: 'projectId, title, and positive amount are required' });
          }
          const proj = (dbCache.projects || []).find(p => p.id === body.projectId);
          if (!proj) return sendJson(res, 404, { error: 'Site project not found' });

          const entry = {
            id: 'exp_' + crypto.randomBytes(4).toString('hex'),
            date: body.date || new Date().toISOString().slice(0, 10),
            projectId: body.projectId,
            expenseType: body.expenseType || 'Extra Misc',
            categoryDetail: body.categoryDetail || body.expenseType || 'Site Expense',
            title: body.title.trim(),
            workerCount: Number(body.workerCount) || 0,
            ratePerWorker: Number(body.ratePerWorker) || 0,
            amount: Math.round(Number(body.amount)),
            paymentMode: body.paymentMode || 'Cash',
            paidTo: body.paidTo || '',
            receiptNo: body.receiptNo || ('EXP-' + Math.floor(1000 + Math.random() * 9000)),
            remarks: body.remarks || '',
            recordedBy: currentSession.user || 'Director',
            createdAt: new Date().toISOString()
          };
          dbCache.siteExpenses = dbCache.siteExpenses || [];
          dbCache.siteExpenses.unshift(entry);
          saveDatabase();
          return sendJson(res, 201, { success: true, expense: entry, message: `Saved ${entry.expenseType} (₹ ${entry.amount.toLocaleString('en-IN')}) for ${proj.code}` });
        }
      }

      if (pathname.startsWith('/api/site-expenses/') && method === 'DELETE') {
        const expId = pathname.replace('/api/site-expenses/', '');
        const idx = (dbCache.siteExpenses || []).findIndex(e => e.id === expId);
        if (idx === -1) return sendJson(res, 404, { error: 'Site expense not found' });
        dbCache.siteExpenses.splice(idx, 1);
        saveDatabase();
        return sendJson(res, 200, { success: true, message: 'Site expense deleted' });
      }

      // 10d. Cash Flow & Site Expense Aggregation
      if (pathname === '/api/cash-flow') {
        if (method === 'GET') {
          const result = computeSiteExpensesAndCashFlow(dbCache, {
            projectId: parsedUrl.query.projectId || 'all',
            fromDate: parsedUrl.query.from || '',
            toDate: parsedUrl.query.to || ''
          });
          return sendJson(res, 200, { success: true, ...result });
        }

        if (method === 'POST') {
          const body = await parseJsonBody(req);
          if (!body.description || Number(body.amount) <= 0) {
            return sendJson(res, 400, { error: 'Description and positive amount are required' });
          }
          const entry = {
            id: 'cf_' + crypto.randomBytes(4).toString('hex'),
            date: body.date || new Date().toISOString().slice(0, 10),
            projectId: body.projectId || 'all',
            flowType: body.flowType === 'INFLOW' ? 'INFLOW' : 'OUTFLOW',
            category: body.category || (body.flowType === 'INFLOW' ? 'Cash Receipt' : 'Direct Outflow'),
            description: body.description.trim(),
            partyName: body.partyName || '',
            amount: Math.round(Number(body.amount)),
            paymentMode: body.paymentMode || 'Cash',
            refNo: body.refNo || ('CF-' + Math.floor(1000 + Math.random() * 9000)),
            recordedBy: currentSession.user || 'Director',
            createdAt: new Date().toISOString()
          };
          dbCache.cashFlowEntries = dbCache.cashFlowEntries || [];
          dbCache.cashFlowEntries.unshift(entry);
          saveDatabase();
          return sendJson(res, 201, { success: true, entry, message: `Logged ${entry.flowType} of ₹ ${entry.amount.toLocaleString('en-IN')}` });
        }
      }

      if (pathname.startsWith('/api/cash-flow/') && method === 'DELETE') {
        const cfId = pathname.replace('/api/cash-flow/', '');
        const idx = (dbCache.cashFlowEntries || []).findIndex(c => c.id === cfId);
        if (idx === -1) return sendJson(res, 404, { error: 'Cash flow entry not found' });
        dbCache.cashFlowEntries.splice(idx, 1);
        saveDatabase();
        return sendJson(res, 200, { success: true, message: 'Cash flow entry removed' });
      }

      // 11. Settings update
      if (pathname === '/api/settings' && method === 'POST') {
        const body = await parseJsonBody(req);
        const { auth: _ignoreAuth, ...safeUpdates } = body;
        dbCache.settings = { ...dbCache.settings, ...safeUpdates };
        saveDatabase();
        return sendJson(res, 200, { success: true, settings: dbCache.settings });
      }

      // 12. Export to CSV (Inventory, Transactions, Employees, Payroll)
      if (pathname === '/api/export/csv') {
        const type = parsedUrl.query.type || 'inventory';
        let csv = '';

        if (type === 'inventory') {
          csv = 'Project ID,Project Name,Item ID,Item Name,Category,Unit,Quantity,Min Alert,Unit Rate,Total Stock Value,Delivery Status,Supplier,Location in Site\n';
          dbCache.inventory.forEach(item => {
            const proj = dbCache.projects.find(p => p.id === item.projectId);
            const projName = proj ? proj.name : item.projectId;
            const rate = Number(item.unitRate ?? item.subsidizedPrice ?? item.standardPrice) || 0;
            const totalVal = (Number(item.quantity) || 0) * rate;

            csv += `"${item.projectId}","${projName}","${item.id}","${item.name}","${item.category}","${item.unit}",${item.quantity},${item.minStockAlert},${rate},${totalVal},"${item.deliveryETA || 'In Stock'}","${item.supplier || ''}","${item.locationInSite || ''}"\n`;
          });

          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="inventory_report_${new Date().toISOString().split('T')[0]}.csv"`,
            ...SECURITY_HEADERS
          });
          return res.end(csv);
        }

        if (type === 'transactions') {
          csv = 'Date,Type,Challan No,Material Name,Project,To Project,Quantity,Unit,Unit Rate,Total Value,Vehicle No,Received By,Notes\n';
          dbCache.transactions.forEach(tx => {
            const p = dbCache.projects.find(proj => proj.id === tx.projectId);
            const toP = tx.toProjectId ? dbCache.projects.find(proj => proj.id === tx.toProjectId) : null;
            const rate = Number(tx.unitRate ?? tx.subsidizedRate) || 0;
            csv += `"${tx.date}","${tx.type}","${tx.challanNo || ''}","${tx.itemName}","${p ? p.name : tx.projectId}","${toP ? toP.name : (tx.toProjectId || '')}",${tx.quantity},"${tx.unit}",${rate},${tx.totalValue},"${tx.vehicleNo || ''}","${tx.receivedBy || ''}","${tx.notes || ''}"\n`;
          });

          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="transactions_log_${new Date().toISOString().split('T')[0]}.csv"`,
            ...SECURITY_HEADERS
          });
          return res.end(csv);
        }

        if (type === 'employees') {
          csv = 'Employee ID,Name,Phone,Role,Wage Type,Wage Rate,Assigned Site,Status,Joining Date,ID Proof,Emergency Contact,Notes\n';
          dbCache.employees.forEach(emp => {
            const p = dbCache.projects.find(proj => proj.id === emp.assignedProjectId);
            csv += `"${emp.id}","${emp.name}","${emp.phone}","${emp.role}","${emp.wageType}",${emp.wageRate},"${p ? p.name : (emp.assignedProjectId || 'Unassigned')}","${emp.status}","${emp.joiningDate || ''}","${emp.idProof || ''}","${emp.emergencyContact || ''}","${emp.notes || ''}"\n`;
          });

          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="workforce_directory_${new Date().toISOString().split('T')[0]}.csv"`,
            ...SECURITY_HEADERS
          });
          return res.end(csv);
        }

        if (type === 'payroll') {
          csv = 'Payment ID,Date,Employee Name,Site Project,Payment Type,Amount,Period,Payment Mode,Transaction Ref,Notes\n';
          dbCache.salaryPayments.forEach(pay => {
            const p = dbCache.projects.find(proj => proj.id === pay.projectId);
            csv += `"${pay.id}","${pay.date}","${pay.employeeName}","${p ? p.name : (pay.projectId || '')}","${pay.type}",${pay.amount},"${pay.period || ''}","${pay.paymentMode || ''}","${pay.transactionRef || ''}","${pay.notes || ''}"\n`;
          });

          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="salary_payroll_report_${new Date().toISOString().split('T')[0]}.csv"`,
            ...SECURITY_HEADERS
          });
          return res.end(csv);
        }

        if (type === 'attendance') {
          const includeWages = currentSession.role === 'director';
          let rows = [...(dbCache.attendance || [])];
          if (parsedUrl.query.date) {
            rows = rows.filter(a => a.date === parsedUrl.query.date);
          }
          if (parsedUrl.query.projectId && parsedUrl.query.projectId !== 'all') {
            rows = rows.filter(a => a.projectId === parsedUrl.query.projectId);
          }

          csv = 'Date,Employee ID,Employee Name,Role,Wage Type,Site Name,Status,Check-In Time,Check-In Lat,Check-In Lng,Distance From Site (m),Geofence Verification,Check-Out Time,Check-Out Lat,Check-Out Lng,Remarks'
            + (includeWages ? ',Overtime Hrs,Daily Earned (INR)' : '')
            + '\n';

          rows.forEach(a => {
            const p = dbCache.projects.find(proj => proj.id === a.projectId);
            const inGeo = a.checkInGeo || {};
            const outGeo = a.checkOutGeo || {};
            const dist = a.distanceMeters !== null && a.distanceMeters !== undefined ? a.distanceMeters : '';
            const safeRem = String(a.remarks || '').replace(/"/g, '""');
            csv += `"${a.date}","${a.employeeId}","${a.employeeName || ''}","${a.trade || ''}","${a.wageType || 'Daily Wage'}","${p ? p.name : (a.projectId || '')}","${a.status}","${a.checkInTime || ''}","${inGeo.lat ?? ''}","${inGeo.lng ?? ''}","${dist}","${a.geoStatus || 'untracked'}","${a.checkOutTime || ''}","${outGeo.lat ?? ''}","${outGeo.lng ?? ''}","${safeRem}"`
              + (includeWages ? `,${Number(a.overtimeHours) || 0},${Number(a.earned) || 0}` : '')
              + '\n';
          });

          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="geo_attendance_report_${new Date().toISOString().split('T')[0]}.csv"`,
            ...SECURITY_HEADERS
          });
          return res.end(csv);
        }

        if (type === 'stock-ledger') {
          const ledger = computeStockLedger(dbCache, {
            projectId: parsedUrl.query.projectId || 'all',
            division: parsedUrl.query.division || 'all',
            fromDate: parsedUrl.query.from || '',
            toDate: parsedUrl.query.to || ''
          });
          csv = 'Site/Godown,Location Type,Material Division,Category,Item Name,Unit,Opening Stock,Inward (+),Transfer In (+),Dealing/Issued (-),Transfer Out (-),Closing Stock,Unit Rate,Closing Value\n';
          ledger.rows.forEach(r => {
            csv += `"${r.projectName}","${r.isGodown ? 'Godown' : 'Site'}","${r.division}","${r.category}","${r.name}","${r.unit}",${r.openingStock},${r.inwardQty},${r.transferInQty},${r.dealingQty},${r.transferOutQty},${r.closingStock},${r.unitRate},${r.closingValue}\n`;
          });
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="stock_ledger_opening_closing_${new Date().toISOString().split('T')[0]}.csv"`,
            ...SECURITY_HEADERS
          });
          return res.end(csv);
        }

        if (type === 'site-expenses') {
          const list = [...(dbCache.siteExpenses || [])];
          csv = 'Date,Site Name,Expense Type,Category,Title,Workers,Rate/Worker,Amount,Payment Mode,Paid To,Receipt No,Remarks\n';
          list.forEach(e => {
            const p = (dbCache.projects || []).find(pr => pr.id === e.projectId);
            csv += `"${e.date}","${p ? p.name : e.projectId}","${e.expenseType}","${e.categoryDetail || ''}","${String(e.title || '').replace(/"/g, '""')}",${e.workerCount || 0},${e.ratePerWorker || 0},${e.amount || 0},"${e.paymentMode || ''}","${e.paidTo || ''}","${e.receiptNo || ''}","${String(e.remarks || '').replace(/"/g, '""')}"\n`;
          });
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="site_extra_expenses_${new Date().toISOString().split('T')[0]}.csv"`,
            ...SECURITY_HEADERS
          });
          return res.end(csv);
        }

        if (type === 'cash-flow') {
          const cf = computeSiteExpensesAndCashFlow(dbCache, {
            projectId: parsedUrl.query.projectId || 'all',
            fromDate: parsedUrl.query.from || '',
            toDate: parsedUrl.query.to || ''
          });
          csv = 'Date,Flow Type,Site,Source,Category,Description,Party,Amount,Payment Mode,Ref No\n';
          cf.events.forEach(e => {
            const p = (dbCache.projects || []).find(pr => pr.id === e.projectId);
            csv += `"${e.date}","${e.flowType}","${p ? p.name : (e.projectId === 'all' ? 'All Sites' : e.projectId)}","${e.source}","${e.category}","${String(e.description || '').replace(/"/g, '""')}","${e.partyName || ''}",${e.amount || 0},"${e.paymentMode || ''}","${e.refNo || ''}"\n`;
          });
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="cash_flow_statement_${new Date().toISOString().split('T')[0]}.csv"`,
            ...SECURITY_HEADERS
          });
          return res.end(csv);
        }
      }

      // 13. Backup, Scheduled Snapshots, Cloud Storage & Custom Domain APIs
      if (pathname === '/api/backup') {
        if (method === 'GET') {
          const safeBackup = sanitizeBackupPayload(dbCache, sanitizeEmployeeForDirector);
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Content-Disposition': `attachment; filename="amitus_construction_backup_${new Date().toISOString().split('T')[0]}.json"`,
            ...SECURITY_HEADERS
          });
          return res.end(JSON.stringify(safeBackup, null, 2));
        }
        if (method === 'POST') {
          const body = await parseJsonBody(req);
          try {
            const counts = backupManager.restoreFromPayload(body);
            return sendJson(res, 200, { success: true, message: 'Database restored successfully', counts });
          } catch (err) {
            return sendJson(res, 400, { error: err.message || 'Invalid backup structure' });
          }
        }
      }

      if (pathname === '/api/backups' && method === 'GET') {
        return sendJson(res, 200, {
          success: true,
          snapshots: backupManager.listSnapshots(),
          scheduleInfo: 'Automatic snapshots on startup, daily at 02:00 AM & 09:05 PM IST, and pre-edit hourly safety points (max 30 local / 7 cloud daily).'
        });
      }

      if (pathname === '/api/backups/create' && method === 'POST') {
        const body = await parseJsonBody(req);
        const snapshot = backupManager.createSnapshot('manual', body.label || '');
        if (body.syncToCloud !== false && storage.getStatus().supabaseConfigured) {
          const todayIst = new Date(Date.now() + 3600000 * 5.5).toISOString().slice(0, 10);
          backupManager.syncDailyBackupToCloud(todayIst);
        }
        return sendJson(res, 201, {
          success: true,
          snapshot,
          snapshots: backupManager.listSnapshots(),
          message: `Snapshot saved (${snapshot.filename})`
        });
      }

      if (pathname === '/api/backups/restore' && method === 'POST') {
        const body = await parseJsonBody(req);
        let payloadToRestore = body.data || null;
        if (!payloadToRestore && body.snapshotFilename) {
          const snapPath = backupManager.resolveSnapshotPath(body.snapshotFilename);
          if (!snapPath) {
            return sendJson(res, 404, { error: 'Backup snapshot not found' });
          }
          payloadToRestore = JSON.parse(fs.readFileSync(snapPath, 'utf-8'));
        }
        try {
          const counts = backupManager.restoreFromPayload(payloadToRestore);
          return sendJson(res, 200, {
            success: true,
            message: 'Database restored cleanly (pre-restore safety snapshot preserved).',
            counts
          });
        } catch (err) {
          return sendJson(res, 400, { error: err.message || 'Invalid restore payload' });
        }
      }

      if (pathname.startsWith('/api/backups/download/') && method === 'GET') {
        const fname = pathname.replace('/api/backups/download/', '');
        const snapPath = backupManager.resolveSnapshotPath(fname);
        if (!snapPath) {
          return sendJson(res, 404, { error: 'Snapshot not found' });
        }
        const safeName = path.basename(snapPath);
        const content = fs.readFileSync(snapPath, 'utf-8');
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${safeName}"`,
          ...SECURITY_HEADERS
        });
        return res.end(content);
      }

      if (pathname.startsWith('/api/backups/') && method === 'DELETE') {
        const fname = pathname.replace('/api/backups/', '');
        const removed = backupManager.deleteSnapshot(fname);
        if (!removed) return sendJson(res, 404, { error: 'Snapshot not found' });
        return sendJson(res, 200, { success: true, snapshots: backupManager.listSnapshots() });
      }

      if (pathname === '/api/system/status' && method === 'GET') {
        const reqProto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
        const reqHost = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
        return sendJson(res, 200, {
          success: true,
          storage: storage.getStatus(),
          backups: backupManager.listSnapshots(),
          domain: {
            activeOrigin: `${reqProto}://${reqHost}`,
            activeHost: reqHost.split(':')[0],
            portalOriginEnv: (process.env.PORTAL_ORIGIN || '').trim() || null,
            canonicalHost: (process.env.CANONICAL_HOST || '').trim() || null,
            redirectToCanonical: process.env.REDIRECT_TO_CANONICAL === 'true',
            renderExternalUrl: process.env.RENDER_EXTERNAL_URL || null
          }
        });
      }

      if (pathname === '/api/system/cloud-sync' && method === 'POST') {
        const result = await storage.testAndSyncCloud(dbCache, serializeSessionsObj());
        return sendJson(res, result.ok ? 200 : 400, {
          success: result.ok,
          ...result,
          storage: storage.getStatus()
        });
      }

      return sendJson(res, 404, { error: 'API route not found' });
    }

    // Static Asset Serving
    let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);

    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Access denied');
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(500);
        return res.end('Server Error loading file');
      }
      res.writeHead(200, { 'Content-Type': contentType, ...SECURITY_HEADERS });
      res.end(content);
    });

  } catch (err) {
    console.error('Unhandled server error:', err);
    sendJson(res, 500, { error: 'Internal Server Error', message: err.message });
  }
});

async function startServer() {
  if (storage.getStatus().supabaseConfigured) {
    const cloudResult = await storage.hydrateFromCloud(dbCache, serializeSessionsObj());
    if (cloudResult.db) {
      dbCache = cloudResult.db;
      ensureDbCollections();
      console.log('☁️  Hydrated operational database from Supabase Cloud PostgreSQL');
    } else if (cloudResult.seeded) {
      console.log('☁️  Seeded initial database to Supabase Cloud PostgreSQL');
    }
    if (cloudResult.sessions) {
      hydrateSessionsFromObj(cloudResult.sessions);
    }

    // Periodic 6-hour lightweight Supabase heartbeat so free-tier DB never pauses during idle periods
    lastHealthDbPingAt = Date.now();
    lastHealthDbPingResult = { ok: true, pingedAt: new Date(lastHealthDbPingAt).toISOString() };
    const dbKeepAliveTimer = setInterval(async () => {
      try {
        lastHealthDbPingAt = Date.now();
        lastHealthDbPingResult = await storage.touchCloudKeepAlive();
      } catch (_) {}
    }, HEALTH_DB_PING_INTERVAL_MS);
    if (typeof dbKeepAliveTimer.unref === 'function') dbKeepAliveTimer.unref();
  }

  // Optional external self-ping loop (set ENABLE_SELF_PING=true with PORTAL_ORIGIN / RENDER_EXTERNAL_URL)
  const selfPingTarget = (process.env.PORTAL_ORIGIN || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
  if (process.env.ENABLE_SELF_PING === 'true' && selfPingTarget) {
    const selfPingTimer = setInterval(() => {
      try {
        const client = selfPingTarget.startsWith('http://') ? http : https;
        const reqPing = client.get(`${selfPingTarget}/api/health`, (r) => { r.resume(); });
        reqPing.on('error', () => {});
        reqPing.setTimeout(8000, () => reqPing.destroy());
      } catch (_) {}
    }, 10 * 60 * 1000);
    if (typeof selfPingTimer.unref === 'function') selfPingTimer.unref();
  }

  server.listen(PORT, () => {
    const st = storage.getStatus();
    console.log(`=======================================================`);
    console.log(`🏗️  Real Estate & Construction Inventory Management App`);
    console.log(`🌐 Server running at: http://localhost:${PORT}`);
    console.log(`💾 Storage Engine: ${st.label}`);
    console.log(`=======================================================`);
  });
}

startServer();
