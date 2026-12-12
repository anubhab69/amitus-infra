// Automated Scheduled & Pre-Edit Backup Manager
// Handles local rolling snapshots (max 30), optional Supabase daily snapshots (max 7),
// safe download streaming, and auth-preserving restore.

const fs = require('fs');
const path = require('path');

const MAX_LOCAL_BACKUPS = 30;
const MAX_CLOUD_DAILY_BACKUPS = 7;
const SAFE_FILENAME_RE = /^amitus_backup_[a-zA-Z0-9_-]+\.json$/;

function sanitizeBackupPayload(db, sanitizeEmployeeFn) {
  const safeCopy = JSON.parse(JSON.stringify(db || {}));
  if (safeCopy.settings && safeCopy.settings.auth) {
    delete safeCopy.settings.auth.password;
    delete safeCopy.settings.auth.pin;
    delete safeCopy.settings.auth.supervisorPin;
    delete safeCopy.settings.auth.staffPin;
    delete safeCopy.settings.auth.recoveryCodeHash;
  }
  if (Array.isArray(safeCopy.employees) && typeof sanitizeEmployeeFn === 'function') {
    safeCopy.employees = safeCopy.employees.map(sanitizeEmployeeFn);
  }
  return safeCopy;
}

function summarizeDbCounts(db) {
  return {
    projects: (db.projects || []).length,
    inventory: (db.inventory || []).length,
    employees: (db.employees || []).length,
    flats: (db.flats || []).length,
    suppliers: (db.suppliers || []).length,
    cashFlowEntries: (db.cashFlowEntries || []).length
  };
}

function createBackupManager({ dataDir, storage, sanitizeEmployeeFn, getDb, onDatabaseRestored }) {
  const backupsDir = path.join(dataDir, 'backups');
  let lastAutoSnapshotAt = 0;
  let schedulerHandle = null;

  function ensureBackupsDir() {
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }
  }

  function pruneLocalBackups() {
    ensureBackupsDir();
    const files = fs.readdirSync(backupsDir)
      .filter(f => SAFE_FILENAME_RE.test(f))
      .map(f => ({
        name: f,
        fullPath: path.join(backupsDir, f),
        mtimeMs: fs.statSync(path.join(backupsDir, f)).mtimeMs
      }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (let i = MAX_LOCAL_BACKUPS; i < files.length; i++) {
      try {
        fs.unlinkSync(files[i].fullPath);
      } catch (err) {
        console.error('[BACKUP] Failed to prune old snapshot:', files[i].name, err.message);
      }
    }
  }

  function createSnapshot(reason = 'manual', customLabel = '') {
    ensureBackupsDir();
    const db = typeof getDb === 'function' ? getDb() : {};
    const safeReason = String(reason || 'manual').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    const now = new Date();
    const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const labelPart = customLabel ? '_' + String(customLabel).toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 24) : '';
    const filename = `amitus_backup_${stamp}_${safeReason}${labelPart}.json`;
    const fullPath = path.join(backupsDir, filename);

    const payload = sanitizeBackupPayload(db, sanitizeEmployeeFn);
    payload._backupMeta = {
      createdAt: now.toISOString(),
      reason: safeReason,
      label: customLabel || safeReason,
      counts: summarizeDbCounts(db)
    };

    const jsonStr = JSON.stringify(payload, null, 2);
    const tempFile = fullPath + '.tmp';
    fs.writeFileSync(tempFile, jsonStr, 'utf-8');
    fs.renameSync(tempFile, fullPath);
    lastAutoSnapshotAt = Date.now();
    pruneLocalBackups();

    const stats = fs.statSync(fullPath);
    return {
      filename,
      createdAt: now.toISOString(),
      reason: safeReason,
      label: payload._backupMeta.label,
      sizeBytes: stats.size,
      counts: payload._backupMeta.counts
    };
  }

  async function syncDailyBackupToCloud(dateKey) {
    if (!storage || !storage.getStatus().supabaseConfigured) return;
    try {
      const db = typeof getDb === 'function' ? getDb() : {};
      const payload = sanitizeBackupPayload(db, sanitizeEmployeeFn);
      payload._backupMeta = {
        createdAt: new Date().toISOString(),
        reason: 'daily-cloud-auto',
        date: dateKey,
        counts: summarizeDbCounts(db)
      };
      await storage.upsertRecord(`backup_daily_${dateKey}`, payload);
      const keys = await storage.listKeysByPrefix('backup_daily_');
      for (let i = MAX_CLOUD_DAILY_BACKUPS; i < keys.length; i++) {
        await storage.deleteRecord(keys[i].id);
      }
      console.log(`[BACKUP] Synced daily cloud snapshot backup_daily_${dateKey}`);
    } catch (err) {
      console.error('[BACKUP] Cloud daily backup sync failed:', err.message);
    }
  }

  function maybePreEditSnapshot(actionReason = 'pre-edit') {
    const minIntervalMs = 60 * 60 * 1000; // max 1 automatic pre-edit snapshot per hour
    if (Date.now() - lastAutoSnapshotAt < minIntervalMs) {
      return null;
    }
    try {
      return createSnapshot(actionReason);
    } catch (err) {
      console.error('[BACKUP] Pre-edit auto snapshot failed:', err.message);
      return null;
    }
  }

  function listSnapshots() {
    ensureBackupsDir();
    const files = fs.readdirSync(backupsDir)
      .filter(f => SAFE_FILENAME_RE.test(f))
      .map(f => {
        const fullPath = path.join(backupsDir, f);
        const st = fs.statSync(fullPath);
        let meta = null;
        try {
          const raw = fs.readFileSync(fullPath, 'utf-8');
          const parsed = JSON.parse(raw);
          meta = parsed._backupMeta || { counts: summarizeDbCounts(parsed) };
        } catch (_) {}

        return {
          filename: f,
          createdAt: meta?.createdAt || st.mtime.toISOString(),
          reason: meta?.reason || 'snapshot',
          label: meta?.label || meta?.reason || 'snapshot',
          sizeBytes: st.size,
          counts: meta?.counts || null
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return files;
  }

  function resolveSnapshotPath(filename) {
    const cleanName = path.basename(String(filename || ''));
    if (!SAFE_FILENAME_RE.test(cleanName)) {
      return null;
    }
    const target = path.join(backupsDir, cleanName);
    if (!target.startsWith(backupsDir + path.sep) || !fs.existsSync(target)) {
      return null;
    }
    return target;
  }

  function deleteSnapshot(filename) {
    const target = resolveSnapshotPath(filename);
    if (!target) return false;
    fs.unlinkSync(target);
    return true;
  }

  function restoreFromPayload(rawPayload) {
    if (!rawPayload || !Array.isArray(rawPayload.projects) || !Array.isArray(rawPayload.inventory)) {
      throw new Error('Invalid backup structure: projects and inventory arrays are required');
    }

    // Always capture an immediate safety snapshot before overwriting the DB
    createSnapshot('pre-restore');

    const currentDb = typeof getDb === 'function' ? getDb() : {};
    const preservedAuth = currentDb.settings && currentDb.settings.auth ? { ...currentDb.settings.auth } : {};

    // Preserve personal staffPin hashes when backup was redacted
    const existingPinByEmpId = new Map();
    (currentDb.employees || []).forEach(e => {
      if (e && e.id && e.staffPin) existingPinByEmpId.set(e.id, e.staffPin);
    });

    const cleanDb = JSON.parse(JSON.stringify(rawPayload));
    delete cleanDb._backupMeta;

    cleanDb.settings = cleanDb.settings || {};
    cleanDb.settings.auth = { ...preservedAuth, ...(cleanDb.settings.auth || {}) };
    if (Array.isArray(cleanDb.employees)) {
      cleanDb.employees = cleanDb.employees.map(emp => {
        if (!emp.staffPin && existingPinByEmpId.has(emp.id)) {
          return { ...emp, staffPin: existingPinByEmpId.get(emp.id) };
        }
        return emp;
      });
    }

    if (typeof onDatabaseRestored === 'function') {
      onDatabaseRestored(cleanDb);
    }
    return summarizeDbCounts(cleanDb);
  }

  function runStartupAndSchedule() {
    ensureBackupsDir();
    const existing = listSnapshots();
    const latestMs = existing.length > 0 ? new Date(existing[0].createdAt).getTime() : 0;
    if (Date.now() - latestMs > 6 * 60 * 60 * 1000) {
      try {
        createSnapshot('startup');
      } catch (err) {
        console.error('[BACKUP] Startup snapshot error:', err.message);
      }
    } else if (latestMs) {
      lastAutoSnapshotAt = latestMs;
    }

    if (schedulerHandle) clearInterval(schedulerHandle);
    // Check once per minute for scheduled IST backup windows (02:00 AM IST or 21:05 PM IST)
    schedulerHandle = setInterval(() => {
      try {
        const now = new Date();
        const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
        const ist = new Date(utc + (3600000 * 5.5));
        const hh = ist.getHours();
        const mm = ist.getMinutes();
        const dateKey = ist.toISOString().slice(0, 10);

        if ((hh === 2 && mm === 0) || (hh === 21 && mm === 5)) {
          const markerFile = path.join(backupsDir, `.auto_${dateKey}_${hh}`);
          if (!fs.existsSync(markerFile)) {
            fs.writeFileSync(markerFile, new Date().toISOString(), 'utf-8');
            createSnapshot('daily-auto', dateKey);
            syncDailyBackupToCloud(dateKey);
          }
        }
      } catch (err) {
        console.error('[BACKUP] Scheduled backup check failed:', err.message);
      }
    }, 60000);
    // Avoid keeping Node event loop alive in short-lived test runners if unref is supported
    if (schedulerHandle.unref) schedulerHandle.unref();
  }

  return {
    backupsDir,
    createSnapshot,
    maybePreEditSnapshot,
    listSnapshots,
    resolveSnapshotPath,
    deleteSnapshot,
    restoreFromPayload,
    runStartupAndSchedule,
    syncDailyBackupToCloud
  };
}

module.exports = { createBackupManager, sanitizeBackupPayload };
