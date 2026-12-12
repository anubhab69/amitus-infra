// Zero-Dependency Cloud & Persistent Disk Storage Engine
// Supports:
//  1) Supabase Cloud PostgreSQL via PostgREST HTTPS (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
//  2) Persistent Disk (DATA_DIR mounted volume, e.g. /var/data on Render)
//  3) Local JSON File Storage (default ./data)

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

function createStorageEngine({ dataDir, seedDir, dbFile, presetsFile, sessionsFile }) {
  const cloudDisabled = process.env.DISABLE_CLOUD_STORAGE === 'true';
  const supabaseUrl = cloudDisabled
    ? ''
    : (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
  const supabaseKey = cloudDisabled ? '' : (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const tableName = (process.env.SUPABASE_KV_TABLE || 'amitus_kv_store').trim();

  const state = {
    mode: 'local_json',
    supabaseEnabled: Boolean(supabaseUrl && supabaseKey),
    lastCloudSyncAt: null,
    lastCloudError: null,
    hydratedFromCloud: false,
    writeQueue: Promise.resolve()
  };

  function resolveMode() {
    if (state.supabaseEnabled) {
      state.mode = 'supabase';
    } else if (path.resolve(dataDir) !== path.resolve(seedDir)) {
      state.mode = 'persistent_disk';
    } else {
      state.mode = 'local_json';
    }
    return state.mode;
  }

  resolveMode();

  /** Ensure DATA_DIR exists and seed default DB / presets files if mounted disk is brand-new. */
  function bootstrapDataDir() {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const seedDb = path.join(seedDir, 'inventory_db.json');
    const seedPresets = path.join(seedDir, 'presets.json');

    if (!fs.existsSync(dbFile) && fs.existsSync(seedDb) && path.resolve(dbFile) !== path.resolve(seedDb)) {
      fs.copyFileSync(seedDb, dbFile);
      console.log(`[STORAGE] Bootstrapped database seed into ${dbFile}`);
    }
    if (!fs.existsSync(presetsFile) && fs.existsSync(seedPresets) && path.resolve(presetsFile) !== path.resolve(seedPresets)) {
      fs.copyFileSync(seedPresets, presetsFile);
      console.log(`[STORAGE] Bootstrapped presets catalog into ${presetsFile}`);
    }
  }

  function supabaseRequest(method, relPath, bodyObj = null, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
      if (!state.supabaseEnabled) {
        return reject(new Error('Supabase credentials are not configured'));
      }
      let targetUrl;
      try {
        targetUrl = new URL(`${supabaseUrl}${relPath}`);
      } catch (err) {
        return reject(new Error(`Invalid SUPABASE_URL: ${err.message}`));
      }

      const payloadStr = bodyObj !== null ? JSON.stringify(bodyObj) : null;
      const client = targetUrl.protocol === 'http:' ? http : https;
      const headers = {
        apikey: supabaseKey,
        Accept: 'application/json',
        ...extraHeaders
      };
      // New opaque sb_secret_ keys must NOT be passed as Bearer JWTs; legacy JWTs use both headers
      if (supabaseKey.startsWith('eyJ')) {
        headers.Authorization = `Bearer ${supabaseKey}`;
      }
      if (payloadStr !== null) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(payloadStr);
      }

      const req = client.request(
        targetUrl,
        { method, headers, timeout: 10000 },
        (res) => {
          let raw = '';
          res.on('data', (chunk) => { raw += chunk; });
          res.on('end', () => {
            let parsed = null;
            try {
              parsed = raw ? JSON.parse(raw) : null;
            } catch (_) {
              parsed = raw;
            }
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve({ statusCode: res.statusCode, data: parsed });
            } else {
              const msg = (parsed && parsed.message) || (parsed && parsed.error) || raw || `HTTP ${res.statusCode}`;
              reject(new Error(`Supabase HTTP ${res.statusCode}: ${msg}`));
            }
          });
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error('Supabase request timed out'));
      });
      req.on('error', reject);
      if (payloadStr !== null) req.write(payloadStr);
      req.end();
    });
  }

  async function fetchRecord(id) {
    const res = await supabaseRequest(
      'GET',
      `/rest/v1/${encodeURIComponent(tableName)}?id=eq.${encodeURIComponent(id)}&select=id,payload,updated_at`
    );
    if (Array.isArray(res.data) && res.data.length > 0) {
      return res.data[0];
    }
    return null;
  }

  async function upsertRecord(id, payload) {
    await supabaseRequest(
      'POST',
      `/rest/v1/${encodeURIComponent(tableName)}`,
      {
        id,
        payload,
        updated_at: new Date().toISOString()
      },
      { Prefer: 'resolution=merge-duplicates,return=minimal' }
    );
    state.lastCloudSyncAt = new Date().toISOString();
    state.lastCloudError = null;
  }

  async function listKeysByPrefix(prefix) {
    const res = await supabaseRequest(
      'GET',
      `/rest/v1/${encodeURIComponent(tableName)}?id=like.${encodeURIComponent(prefix + '*')}&select=id,updated_at&order=id.desc`
    );
    return Array.isArray(res.data) ? res.data : [];
  }

  /** Ultra-lightweight SELECT query so external/scheduled pings keep Supabase Free active. */
  async function touchCloudKeepAlive() {
    if (!state.supabaseEnabled) {
      return { ok: false, configured: false, skipped: true };
    }
    try {
      await supabaseRequest(
        'GET',
        `/rest/v1/${encodeURIComponent(tableName)}?select=id&limit=1`
      );
      state.lastCloudSyncAt = new Date().toISOString();
      state.lastCloudError = null;
      return { ok: true, configured: true, pingedAt: state.lastCloudSyncAt };
    } catch (err) {
      state.lastCloudError = err.message;
      return { ok: false, configured: true, error: err.message };
    }
  }

  async function deleteRecord(id) {
    await supabaseRequest(
      'DELETE',
      `/rest/v1/${encodeURIComponent(tableName)}?id=eq.${encodeURIComponent(id)}`
    );
  }

  function queueCloudWrite(id, payloadSnapshot) {
    if (!state.supabaseEnabled) return Promise.resolve(false);
    // Deep-clone payload at enqueue time so subsequent edits never race serialization
    const safeClone = JSON.parse(JSON.stringify(payloadSnapshot));
    state.writeQueue = state.writeQueue
      .then(() => upsertRecord(id, safeClone))
      .then(() => true)
      .catch((err) => {
        state.lastCloudError = err.message;
        console.error(`[STORAGE] Cloud write failed (${id}):`, err.message);
        return false;
      });
    return state.writeQueue;
  }

  function writeJsonAtomic(targetPath, dataObj) {
    const tempFile = targetPath + '.tmp';
    fs.writeFileSync(tempFile, JSON.stringify(dataObj, null, 2), 'utf-8');
    fs.renameSync(tempFile, targetPath);
  }

  /** Pull cloud state on boot (or seed cloud from local JSON on first deployment). */
  async function hydrateFromCloud(localDbObj, localSessionsObj) {
    if (!state.supabaseEnabled) return { db: null, sessions: null, seeded: false };
    try {
      const [remoteDbRow, remoteSessRow] = await Promise.all([
        fetchRecord('inventory_db'),
        fetchRecord('sessions')
      ]);

      let resolvedDb = null;
      let resolvedSessions = null;
      let seeded = false;

      if (remoteDbRow && remoteDbRow.payload && typeof remoteDbRow.payload === 'object') {
        resolvedDb = remoteDbRow.payload;
        writeJsonAtomic(dbFile, resolvedDb);
        state.hydratedFromCloud = true;
      } else if (localDbObj) {
        await upsertRecord('inventory_db', localDbObj);
        seeded = true;
      }

      if (remoteSessRow && remoteSessRow.payload && typeof remoteSessRow.payload === 'object') {
        resolvedSessions = remoteSessRow.payload;
        writeJsonAtomic(sessionsFile, resolvedSessions);
      } else if (localSessionsObj) {
        await upsertRecord('sessions', localSessionsObj);
      }

      state.lastCloudSyncAt = new Date().toISOString();
      state.lastCloudError = null;
      return { db: resolvedDb, sessions: resolvedSessions, seeded };
    } catch (err) {
      state.lastCloudError = err.message;
      console.error('[STORAGE] Cloud hydration warning (using local mirror):', err.message);
      return { db: null, sessions: null, error: err.message };
    }
  }

  async function testAndSyncCloud(currentDb, currentSessionsObj) {
    if (!state.supabaseEnabled) {
      return {
        ok: false,
        configured: false,
        mode: resolveMode(),
        error: 'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables to enable Cloud DB sync.'
      };
    }
    try {
      await upsertRecord('inventory_db', JSON.parse(JSON.stringify(currentDb)));
      if (currentSessionsObj) {
        await upsertRecord('sessions', JSON.parse(JSON.stringify(currentSessionsObj)));
      }
      state.lastCloudSyncAt = new Date().toISOString();
      state.lastCloudError = null;
      return {
        ok: true,
        configured: true,
        mode: resolveMode(),
        syncedAt: state.lastCloudSyncAt
      };
    } catch (err) {
      state.lastCloudError = err.message;
      return {
        ok: false,
        configured: true,
        mode: resolveMode(),
        error: err.message
      };
    }
  }

  function getStatus() {
    resolveMode();
    const labelMap = {
      supabase: 'Supabase Cloud PostgreSQL',
      persistent_disk: 'Persistent Disk Storage',
      local_json: 'Local JSON Storage'
    };
    return {
      mode: state.mode,
      label: labelMap[state.mode],
      persistentAcrossDeploy: state.mode !== 'local_json',
      supabaseConfigured: state.supabaseEnabled,
      supabaseUrlHost: supabaseUrl ? (() => { try { return new URL(supabaseUrl).host; } catch (_) { return 'configured'; } })() : null,
      tableName,
      dataDir,
      hydratedFromCloud: state.hydratedFromCloud,
      lastCloudSyncAt: state.lastCloudSyncAt,
      lastCloudError: state.lastCloudError
    };
  }

  return {
    bootstrapDataDir,
    writeJsonAtomic,
    queueCloudWrite,
    hydrateFromCloud,
    testAndSyncCloud,
    touchCloudKeepAlive,
    fetchRecord,
    upsertRecord,
    listKeysByPrefix,
    deleteRecord,
    getStatus
  };
}

module.exports = { createStorageEngine };
