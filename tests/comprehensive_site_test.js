// Automated End-to-End Security & Functional Verification Suite
// Amitus Construction Management System (Self-Isolated Temp DB Runner)

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TEST_PORT = 3199;
const BASE_URL = `http://localhost:${TEST_PORT}`;
let passedTests = 0;
let failedTests = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passedTests++;
  } else {
    console.error(`  ❌ FAIL: ${testName}`);
    failedTests++;
  }
}

function makeRequest(method, reqPath, data = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, BASE_URL);
    const reqHeaders = { ...headers };
    let bodyStr = null;

    if (data) {
      bodyStr = typeof data === 'string' ? data : JSON.stringify(data);
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(bodyStr);
    }

    const req = http.request(url, { method, headers: reqHeaders }, res => {
      let rawData = '';
      res.on('data', chunk => rawData += chunk);
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(rawData);
        } catch (e) {}
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          data: json,
          text: rawData
        });
      });
    });

    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function waitForServer(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await makeRequest('GET', '/');
      if (res.statusCode === 200) return;
    } catch (_) {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error('Isolated test server failed to start within timeout');
}

async function seedIsolatedFixtures(dirToken) {
  const emp1Res = await makeRequest('POST', '/api/employees', {
    name: 'Vikram Malhotra',
    role: 'Site Supervisor',
    wageType: 'Monthly Salary',
    wageRate: 42000,
    phone: '9811234567',
    projectId: 'proj_horizon'
  }, { Authorization: `Bearer ${dirToken}` });

  const emp2Res = await makeRequest('POST', '/api/employees', {
    name: 'Ramesh Das',
    role: 'Head Mason',
    wageType: 'Daily Wage',
    wageRate: 750,
    phone: '9811234568',
    projectId: 'proj_horizon'
  }, { Authorization: `Bearer ${dirToken}` });

  const sampleDivs = [
    { name: 'OPC Cement 53 Grade', category: 'Cement & Concrete', division: 'Civil Items', unit: 'Bags', quantity: 50, unitRate: 410 },
    { name: 'CPVC Pipe 1 Inch', category: 'Plumbing & Sanitary', division: 'Plumbing', unit: 'Lengths/Pipes', quantity: 40, unitRate: 280 },
    { name: 'FR Copper Wire 2.5 sqmm', category: 'Electrical & Wiring', division: 'Electrical', unit: 'Coils', quantity: 20, unitRate: 1850 },
    { name: 'WeatherCoat Exterior Emulsion', category: 'Paints & Colours', division: 'Colours', unit: 'Litres', quantity: 60, unitRate: 340 },
    { name: 'SS Mortise Lock Set', category: 'Tools & Hardware', division: 'Hardware', unit: 'Pieces/Nos', quantity: 30, unitRate: 650 },
    { name: 'Jaguar Basin Mixer Tap', category: 'CP & Sanitary', division: 'CP & Sanitary', unit: 'Pieces/Nos', quantity: 15, unitRate: 2400 }
  ];

  for (const item of sampleDivs) {
    await makeRequest('POST', '/api/inventory', {
      projectId: 'proj_horizon',
      openingStock: item.quantity,
      ...item
    }, { Authorization: `Bearer ${dirToken}` });
  }

  await makeRequest('POST', '/api/flats', {
    projectId: 'proj_horizon',
    flatNumber: 'A-101',
    floor: '1st Floor',
    bhk: '3BHK',
    areaSqFt: 1450,
    basePrice: 6500000,
    facing: 'East'
  }, { Authorization: `Bearer ${dirToken}` });

  return {
    emp1Id: emp1Res.data?.employee?.id,
    emp2Id: emp2Res.data?.employee?.id
  };
}

async function runTestSuite() {
  console.log('\n======================================================');
  console.log('🛡️  AMITUS CONSTRUCTION — SECURITY & FUNCTIONAL TEST SUITE');
  console.log('======================================================\n');

  const rootDir = path.join(__dirname, '..');
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amitus-test-'));
  fs.copyFileSync(path.join(rootDir, 'data', 'inventory_db.json'), path.join(tempDataDir, 'inventory_db.json'));
  fs.copyFileSync(path.join(rootDir, 'data', 'presets.json'), path.join(tempDataDir, 'presets.json'));

  const serverProc = spawn(process.execPath, [path.join(rootDir, 'server.js')], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DATA_DIR: tempDataDir,
      DISABLE_DOTENV: 'true',
      DISABLE_CLOUD_STORAGE: 'true'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    await waitForServer();

    // ----------------------------------------------------
    // TEST 1: OWASP Security Headers & No Subsidy UI
    // ----------------------------------------------------
    console.log('1. Testing OWASP Security Headers & Clean Procurement UI...');
    const homeRes = await makeRequest('GET', '/');
    assert(homeRes.statusCode === 200, 'Home page returns HTTP 200 OK');
    assert(homeRes.headers['x-content-type-options'] === 'nosniff', 'X-Content-Type-Options: nosniff present');
    assert(homeRes.headers['x-frame-options'] === 'SAMEORIGIN', 'X-Frame-Options: SAMEORIGIN present');
    assert(homeRes.headers['x-xss-protection'] === '1; mode=block', 'X-XSS-Protection present');
    assert(homeRes.headers['referrer-policy'] === 'strict-origin-when-cross-origin', 'Referrer-Policy present');
    assert(!/subsid/i.test(homeRes.text), 'No subsidy text present in index.html');
    assert(homeRes.text.includes('id="main-nav-wrapper"'), 'Dynamic navigation bar wrapper present in index.html');

    // ----------------------------------------------------
    // TEST 2: Unauthenticated Public Data Redaction & Closed GET Routes
    // ----------------------------------------------------
    console.log('\n2. Testing Public Data Redaction & Protected GET Endpoints...');
    const pubData = await makeRequest('GET', '/api/data');
    assert(pubData.statusCode === 200, 'Public /api/data returns HTTP 200');
    assert(pubData.data.authenticated === false, 'data.authenticated is strictly FALSE');
    assert(Array.isArray(pubData.data.projects) && pubData.data.projects.length > 0, 'Public project showcase is visible');
    assert(Array.isArray(pubData.data.inventory) && pubData.data.inventory.length === 0, 'Inventory stock is strictly REDACTED ([])');
    assert(Array.isArray(pubData.data.salaryPayments) && pubData.data.salaryPayments.length === 0, 'Salary payments are strictly REDACTED ([])');
    assert(Array.isArray(pubData.data.vendorBills) && pubData.data.vendorBills.length === 0, 'Vendor dues/bills are strictly REDACTED ([])');

    // Direct GET routes must be locked when unauthenticated
    for (const protectedGet of ['/api/backup', '/api/export/csv?type=inventory', '/api/inventory', '/api/flats', '/api/suppliers', '/api/vendor-bills', '/api/attendance', '/api/daily-report', '/api/employees', '/api/payroll']) {
      const r = await makeRequest('GET', protectedGet);
      assert(r.statusCode === 401, `Unauthenticated GET ${protectedGet} blocked with 401`);
    }

    // ----------------------------------------------------
    // TEST 3: Protected Mutation Access Control (Unauthorized)
    // ----------------------------------------------------
    console.log('\n3. Testing Protected Mutation Access Control...');
    const unauthAdd = await makeRequest('POST', '/api/inventory', { name: 'Unauthorized Cement', projectId: 'proj_horizon', quantity: 100 });
    assert(unauthAdd.statusCode === 401, 'POST /api/inventory without token blocked with 401');

    const unauthCred = await makeRequest('POST', '/api/auth/update-credentials', { username: 'hacker' });
    assert(unauthCred.statusCode === 401, 'POST /api/auth/update-credentials without token blocked with 401');

    // ----------------------------------------------------
    // TEST 4: Director Authentication, No Secret Leaks & No Subsidy Stats
    // ----------------------------------------------------
    console.log('\n4. Testing Director Authentication & Enterprise Privileges...');
    const dirLogin = await makeRequest('POST', '/api/auth/login', { username: 'amitus', password: 'amitus2001' });
    assert(dirLogin.statusCode === 200, 'Director login with password succeeds (HTTP 200)');
    assert(dirLogin.data.success === true, 'dirLogin.data.success is true');
    assert(dirLogin.data.role === 'director', 'Director role confirmed');
    const dirToken = dirLogin.data.token;
    assert(typeof dirToken === 'string' && dirToken.length === 64, 'High-entropy 64-char hex session token issued');

    // Seed ephemeral fixtures inside the isolated temp DATA_DIR (never touches real data/inventory_db.json)
    const { emp1Id, emp2Id } = await seedIsolatedFixtures(dirToken);

    // Verify session persisted on disk in isolated tempDataDir
    const sessionsFile = path.join(tempDataDir, 'sessions.json');
    assert(fs.existsSync(sessionsFile), 'sessions.json file created for restart persistence');
    const savedSessions = JSON.parse(fs.readFileSync(sessionsFile, 'utf-8'));
    assert(Boolean(savedSessions[dirToken]), 'Director session token saved in sessions.json');

    // Test Director Data Load
    const dirData = await makeRequest('GET', '/api/data', null, { Authorization: `Bearer ${dirToken}` });
    assert(dirData.statusCode === 200, 'Director /api/data returns HTTP 200');
    assert(dirData.data.authenticated === true, 'Director authenticated flag is TRUE');
    assert(dirData.data.role === 'director', 'Role is director');
    assert(dirData.data.settings.auth.pin === undefined && dirData.data.settings.auth.password === undefined, 'Director /api/data does not leak PIN or password');
    assert(dirData.data.stats.totalStockValue !== undefined && dirData.data.stats.totalSubsidizedCost === undefined, 'Stats report totalStockValue without subsidy fields');
    assert(Array.isArray(dirData.data.inventory) && dirData.data.inventory.length > 0, 'Full inventory stock loaded for Director');
    assert(Array.isArray(dirData.data.flats) && dirData.data.flats.length > 0, 'Flat booking inventory loaded for Director');

    // Test Backup & CSV Export for Director
    const dirBackup = await makeRequest('GET', '/api/backup', null, { Authorization: `Bearer ${dirToken}` });
    assert(dirBackup.statusCode === 200, 'Director GET /api/backup succeeds (HTTP 200)');
    assert(dirBackup.data.settings.auth.pin === undefined, 'Backup redacts auth PINs/passwords');

    const dirCsv = await makeRequest('GET', '/api/export/csv?type=inventory', null, { Authorization: `Bearer ${dirToken}` });
    assert(dirCsv.statusCode === 200 && !/Subsid/i.test(dirCsv.text), 'Inventory CSV export succeeds without subsidy columns');

    // ----------------------------------------------------
    // TEST 5: Site Supervisor Authentication & Strict Role Boundary
    // ----------------------------------------------------
    console.log('\n5. Testing Site Supervisor Field Role Boundary...');
    const supLogin = await makeRequest('POST', '/api/auth/login', { username: 'supervisor', pin: '1234' });
    assert(supLogin.statusCode === 200, 'Supervisor login via PIN (1234) succeeds (HTTP 200)');
    assert(supLogin.data.role === 'supervisor', 'Supervisor role confirmed');
    const supToken = supLogin.data.token;

    // Test Supervisor Data Filtering
    const supData = await makeRequest('GET', '/api/data', null, { Authorization: `Bearer ${supToken}` });
    assert(supData.statusCode === 200, 'Supervisor /api/data returns HTTP 200');
    assert(supData.data.role === 'supervisor', 'Supervisor role verified in data payload');
    assert(Array.isArray(supData.data.inventory), 'Supervisor receives site inventory');
    assert(supData.data.salaryPayments.length === 0, 'Supervisor CANNOT see salary disbursements');
    assert(supData.data.vendorBills.length === 0, 'Supervisor CANNOT see supplier debts');

    // Supervisor allowed field actions
    const supCsv = await makeRequest('GET', '/api/export/csv?type=inventory', null, { Authorization: `Bearer ${supToken}` });
    assert(supCsv.statusCode === 200, 'Supervisor can export inventory CSV');

    // Supervisor forbidden routes
    for (const dirOnlyGet of ['/api/backup', '/api/flats', '/api/suppliers', '/api/vendor-bills', '/api/employees', '/api/payroll', '/api/export/csv?type=payroll']) {
      const r = await makeRequest('GET', dirOnlyGet, null, { Authorization: `Bearer ${supToken}` });
      assert(r.statusCode === 403, `Supervisor GET ${dirOnlyGet} rejected with 403 Forbidden`);
    }

    const supChangeCred = await makeRequest('POST', '/api/auth/update-credentials', { pin: '99999' }, { Authorization: `Bearer ${supToken}` });
    assert(supChangeCred.statusCode === 403, 'Supervisor attempt to update credentials rejected with 403 Forbidden');

    const supDeleteInv = await makeRequest('DELETE', '/api/inventory/item_fake', null, { Authorization: `Bearer ${supToken}` });
    assert(supDeleteInv.statusCode === 403, 'Supervisor DELETE /api/inventory rejected with 403 Forbidden');

    // ----------------------------------------------------
    // TEST 6: Credential Hashing, Strong Policies, HttpOnly Cookies & Session Controls
    // ----------------------------------------------------
    console.log('\n6. Testing Strong Credential Policies, HttpOnly Cookies & Session Controls...');
    const blankUserBlocked = await makeRequest('POST', '/api/auth/login', { username: '', pin: '77877' }, { 'x-forwarded-for': '198.51.100.9' });
    assert(blankUserBlocked.statusCode === 401, 'Blank username login attempt is strictly REJECTED with 401');

    const missingCurPass = await makeRequest('POST', '/api/auth/update-credentials', { pin: '889881' }, { Authorization: `Bearer ${dirToken}` });
    assert(missingCurPass.statusCode === 401, 'Credential change without currentPassword is REJECTED with 401');

    const weakPinBlocked = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', supervisorPin: '123456' }, { Authorization: `Bearer ${dirToken}` });
    assert(weakPinBlocked.statusCode === 400, 'Predictable sequential PIN (123456) is REJECTED with 400');

    const shortPassBlocked = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', password: 'abc' }, { Authorization: `Bearer ${dirToken}` });
    assert(shortPassBlocked.statusCode === 400, 'Short Owner password (<8 chars) is REJECTED with 400');

    // Changing ONLY password auto-disables untouched default 77877 PIN and rejects old password & old PIN
    const passOnlyChange = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', password: 'NewStrongPass2026', ownerPasswordOnly: false }, { Authorization: `Bearer ${dirToken}` });
    assert(passOnlyChange.statusCode === 200 && passOnlyChange.data.disabledDefaultPin === true, 'Changing password without changing default 77877 PIN auto-disables default PIN');

    const oldPassRejected = await makeRequest('POST', '/api/auth/login', { username: 'amitus', password: 'amitus2001' }, { 'x-forwarded-for': '198.51.100.8' });
    assert(oldPassRejected.statusCode === 401, 'Previous password (amitus2001) is REJECTED after password change');

    const oldDefaultPinRejected = await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '77877' }, { 'x-forwarded-for': '198.51.100.81' });
    assert(oldDefaultPinRejected.statusCode === 401, 'Old default Quick PIN (77877) is REJECTED after password change');

    const newPassOk = await makeRequest('POST', '/api/auth/login', { username: 'amitus', password: 'NewStrongPass2026' }, { 'x-forwarded-for': '198.51.100.82' });
    assert(newPassOk.statusCode === 200, 'New password (NewStrongPass2026) logs in cleanly');

    // Custom username enforcement (no hardcoded 'amitus' fallback)
    const userRenameRes = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'NewStrongPass2026', username: 'santanu_dir' }, { Authorization: `Bearer ${dirToken}` });
    assert(userRenameRes.statusCode === 200, 'Changing Owner username succeeds');
    const oldUserBlocked = await makeRequest('POST', '/api/auth/login', { username: 'amitus', password: 'NewStrongPass2026' }, { 'x-forwarded-for': '198.51.100.83' });
    assert(oldUserBlocked.statusCode === 401, 'Old username alias (amitus) is REJECTED after username change');
    await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'NewStrongPass2026', username: 'amitus', password: 'amitus2001', pin: '778771', ownerPasswordOnly: false }, { Authorization: `Bearer ${dirToken}` });

    // Restore default PIN cleanly in isolated test flow for subsequent PIN-change assertion
    const restoreForPinTest = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', pin: '889881' }, { Authorization: `Bearer ${dirToken}` });
    assert(restoreForPinTest.statusCode === 200, 'Updating Director PIN to strong 6-digit value succeeds with currentPassword');

    const oldPinBlocked = await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '77877' }, { 'x-forwarded-for': '198.51.100.10' });
    assert(oldPinBlocked.statusCode === 401, 'Old default PIN (77877) is REJECTED after custom PIN set (no hardcoded backdoor)');

    const newPinOk = await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '889881' }, { 'x-forwarded-for': '198.51.100.11' });
    assert(newPinOk.statusCode === 200, 'New hashed strong PIN (889881) logs in successfully');

    // HttpOnly Cookie authentication check
    const setCookieHeader = [].concat(newPinOk.headers['set-cookie'] || []).join('; ');
    assert(setCookieHeader.includes('amitus_session=') && setCookieHeader.includes('HttpOnly') && setCookieHeader.includes('SameSite=Strict'), 'Login sets HttpOnly SameSite=Strict session cookie');
    const cookieMatch = setCookieHeader.match(/amitus_session=([^;]+)/);
    const cookieHeaderVal = cookieMatch ? `amitus_session=${cookieMatch[1]}` : '';
    const cookieAuthData = await makeRequest('GET', '/api/data', null, { Cookie: cookieHeaderVal });
    assert(cookieAuthData.statusCode === 200 && cookieAuthData.data.authenticated === true, 'GET /api/data authenticates seamlessly via HttpOnly cookie');

    // Password-Only Policy enforcement
    const enablePwdOnly = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', ownerPasswordOnly: true }, { Authorization: `Bearer ${dirToken}` });
    assert(enablePwdOnly.statusCode === 200, 'Enabling Owner Password-Only policy succeeds');
    const pinRejectedPwdOnly = await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '889881' }, { 'x-forwarded-for': '198.51.100.12' });
    assert(pinRejectedPwdOnly.statusCode === 401, 'Owner Quick PIN is REJECTED when ownerPasswordOnly policy is active');
    const passAllowedPwdOnly = await makeRequest('POST', '/api/auth/login', { username: 'amitus', password: 'amitus2001' }, { 'x-forwarded-for': '198.51.100.13' });
    assert(passAllowedPwdOnly.statusCode === 200, 'Owner strong password login still succeeds when ownerPasswordOnly is active');

    // Active sessions list & single/all revocation
    const supSessionsForbidden = await makeRequest('GET', '/api/auth/sessions', null, { Authorization: `Bearer ${supToken}` });
    assert(supSessionsForbidden.statusCode === 403, 'Supervisor GET /api/auth/sessions rejected with 403 Forbidden');
    const dirSessions = await makeRequest('GET', '/api/auth/sessions', null, { Authorization: `Bearer ${dirToken}` });
    assert(
      dirSessions.statusCode === 200 &&
      Array.isArray(dirSessions.data.sessions) &&
      dirSessions.data.sessions.length >= 2 &&
      dirSessions.data.sessions.every(s => Boolean(s.sessionId) && !s.token),
      'Director GET /api/auth/sessions lists active devices without exposing raw tokens'
    );
    const remoteDirSess = dirSessions.data.sessions.find(s => s.role === 'director' && !s.isCurrent);
    if (remoteDirSess) {
      const revokeRes = await makeRequest('DELETE', `/api/auth/sessions/${remoteDirSess.sessionId}`, null, { Authorization: `Bearer ${dirToken}` });
      assert(revokeRes.statusCode === 200, 'Director can revoke an individual active device session');
    }

    // Supervisor custom username + password/PIN management (Owner-controlled)
    const supCollisionBlocked = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', supervisorUsername: 'amitus' }, { Authorization: `Bearer ${dirToken}` });
    assert(supCollisionBlocked.statusCode === 400, 'Supervisor username colliding with Owner username is rejected with 400');

    const supRenameRes = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', supervisorUsername: 'munshi_shib', supervisorPin: '739152' }, { Authorization: `Bearer ${dirToken}` });
    assert(supRenameRes.statusCode === 200, 'Owner updates Supervisor username and password/PIN cleanly');

    const oldSupUserBlocked = await makeRequest('POST', '/api/auth/login', { username: 'supervisor', pin: '739152' }, { 'x-forwarded-for': '198.51.100.84' });
    assert(oldSupUserBlocked.statusCode === 401, 'Old default supervisor username is REJECTED after Supervisor username change');

    const newSupCredOk = await makeRequest('POST', '/api/auth/login', { username: 'munshi_shib', pin: '739152' }, { 'x-forwarded-for': '198.51.100.85' });
    assert(newSupCredOk.statusCode === 200 && newSupCredOk.data.role === 'supervisor', 'Supervisor logs in cleanly with new custom username & password/PIN');
    if (newSupCredOk.data?.token) {
      await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${newSupCredOk.data.token}` });
    }
    await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', supervisorUsername: 'supervisor' }, { Authorization: `Bearer ${dirToken}` });

    // Restore balanced mode cleanly in isolated DB
    const restoreDefault = await makeRequest('POST', '/api/auth/update-credentials', { currentPassword: 'amitus2001', password: 'amitus2001', pin: '778771', ownerPasswordOnly: false }, { Authorization: `Bearer ${dirToken}` });
    assert(restoreDefault.statusCode === 200, 'Credentials & balanced mode restored cleanly in hashed form');

    // ----------------------------------------------------
    // TEST 7: Google Sign-In Endpoint Security & Multi-Role Email Setup
    // ----------------------------------------------------
    console.log('\n7. Testing Google Sign-In Token Requirement & Role Email Config...');
    const rawEmailRejected = await makeRequest('POST', '/api/auth/google', { email: 'amitusinfra2014@gmail.com' });
    assert(rawEmailRejected.statusCode === 400, 'Unverified raw email Google login request rejected with 400');

    const fakeTokenRejected = await makeRequest('POST', '/api/auth/google', { credential: 'fake.jwt.token' });
    assert(fakeTokenRejected.statusCode === 401, 'Forged Google ID token rejected with 401');

    const saveGoogleCfg = await makeRequest('POST', '/api/auth/update-credentials', {
      currentPassword: 'amitus2001',
      googleClientId: 'demo-client-id.apps.googleusercontent.com',
      supervisorGoogleEmail: 'Sup.Site1@Gmail.com, munshi@gmail.com'
    }, { Authorization: `Bearer ${dirToken}` });
    assert(saveGoogleCfg.statusCode === 200, 'Owner configures shared Google Client ID & Supervisor Gmail list');

    const pubGoogleData = await makeRequest('GET', '/api/data');
    assert(
      pubGoogleData.data?.settings?.auth?.googleClientId === 'demo-client-id.apps.googleusercontent.com' &&
      pubGoogleData.data?.settings?.auth?.supervisorGoogleEmail === undefined,
      'Public /api/data exposes shared googleClientId for login widget without leaking supervisor emails'
    );

    const dirGoogleData = await makeRequest('GET', '/api/data', null, { Authorization: `Bearer ${dirToken}` });
    assert(
      dirGoogleData.data?.settings?.auth?.supervisorGoogleEmail === 'sup.site1@gmail.com, munshi@gmail.com',
      'Owner receives normalized supervisorGoogleEmail list'
    );

    const empEmailCreate = await makeRequest('POST', '/api/employees', {
      name: 'Google Staff Test',
      phone: '9876540001',
      email: 'Worker.Site@Gmail.com'
    }, { Authorization: `Bearer ${dirToken}` });
    assert(
      empEmailCreate.statusCode === 201 &&
      empEmailCreate.data?.employee?.email === 'worker.site@gmail.com',
      'Worker record saves normalized Gmail for Staff Google Sign-In'
    );
    if (empEmailCreate.data?.employee?.id) {
      await makeRequest('DELETE', `/api/employees/${empEmailCreate.data.employee.id}`, null, { Authorization: `Bearer ${dirToken}` });
    }
    await makeRequest('POST', '/api/auth/update-credentials', {
      currentPassword: 'amitus2001',
      googleClientId: '',
      supervisorGoogleEmail: ''
    }, { Authorization: `Bearer ${dirToken}` });

    // ----------------------------------------------------
    // TEST 8: Per-IP & Per-Account Brute Force Rate Limiting
    // ----------------------------------------------------
    console.log('\n8. Testing Per-IP & Per-Account Brute Force Rate Limiter...');
    for (let i = 1; i <= 5; i++) {
      await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '00000' }, { 'x-forwarded-for': `203.0.113.${190 + i}` });
    }
    const blockedAttempt = await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '00000' }, { 'x-forwarded-for': '203.0.113.250' });
    assert(blockedAttempt.statusCode === 429, '6th consecutive bad attempt for same account blocked with HTTP 429 even across rotating IPs');
    assert(blockedAttempt.data.error.includes('Too many failed attempts'), 'Rate limit lock message received');

    // ----------------------------------------------------
    // TEST 9: Geotracking Attendance & Geofence Verification
    // ----------------------------------------------------
    console.log('\n9. Testing Geotracking Attendance & Geofence Verification...');
    const unauthGeo = await makeRequest('POST', '/api/attendance/geo-checkin', { employeeId: emp1Id, lat: 23.8298, lng: 91.2918 });
    assert(unauthGeo.statusCode === 401, 'Unauthenticated POST /api/attendance/geo-checkin blocked with 401');

    const invalidGeo = await makeRequest('POST', '/api/attendance/geo-checkin', { employeeId: emp1Id, action: 'checkin' }, { Authorization: `Bearer ${dirToken}` });
    assert(invalidGeo.statusCode === 400, 'Geo check-in without GPS coordinates rejected with 400');

    // Inside AG4-SHIB geofence (23.8298247, 91.2917605, radius 200m) for Salaried Supervisor emp1Id
    const geoInRes = await makeRequest('POST', '/api/attendance/geo-checkin', {
      employeeId: emp1Id,
      projectId: 'proj_horizon',
      date: '2099-01-15',
      action: 'checkin',
      lat: 23.8299,
      lng: 91.2918,
      accuracy: 12
    }, { Authorization: `Bearer ${dirToken}` });
    assert(geoInRes.statusCode === 200, 'Geo check-in inside site geofence succeeds (HTTP 200)');
    assert(geoInRes.data.geo.geoStatus === 'verified', 'Geofence verification marks employee inside radius as verified');
    assert(geoInRes.data.geo.distanceMeters <= 200, 'Distance inside AG4-SHIB fence is <= 200m');
    assert(geoInRes.data.record.earned === Math.round(42000 / 30), 'Salaried employee earned rate calculated accurately from monthly salary');

    // Outside geofence check-in via Supervisor role (also tests Supervisor access + outside warning + redaction)
    const geoOutSup = await makeRequest('POST', '/api/attendance/geo-checkin', {
      employeeId: emp2Id,
      projectId: 'proj_horizon',
      date: '2099-01-15',
      action: 'checkin',
      lat: 23.8500,
      lng: 91.3200,
      accuracy: 18
    }, { Authorization: `Bearer ${supToken}` });
    assert(geoOutSup.statusCode === 200, 'Supervisor can log geo check-in for site workers (HTTP 200)');
    assert(geoOutSup.data.geo.geoStatus === 'outside', 'Check-in far from site is flagged as outside geofence');
    assert(geoOutSup.data.record.earned === undefined && geoOutSup.data.record.wageRate === undefined, 'Supervisor geo-checkin response redacts wageRate & earned');

    // Geo Check-Out test
    const geoOutClock = await makeRequest('POST', '/api/attendance/geo-checkin', {
      employeeId: emp1Id,
      projectId: 'proj_horizon',
      date: '2099-01-15',
      action: 'checkout',
      lat: 23.82985,
      lng: 91.29178,
      accuracy: 10
    }, { Authorization: `Bearer ${dirToken}` });
    assert(geoOutClock.statusCode === 200 && Boolean(geoOutClock.data.record.checkOutTime), 'Geo check-out records checkOutTime & checkOutGeo cleanly');

    // Supervisor GET /api/attendance & /api/export/csv?type=attendance
    const supAttGet = await makeRequest('GET', '/api/attendance?date=2099-01-15', null, { Authorization: `Bearer ${supToken}` });
    assert(supAttGet.statusCode === 200 && supAttGet.data.attendance.length === 2, 'GET /api/attendance returns geo records for date');
    assert(supAttGet.data.attendance.every(a => a.earned === undefined && a.wageRate === undefined), 'Supervisor GET /api/attendance strictly redacts wage amounts');

    const attCsvDir = await makeRequest('GET', '/api/export/csv?type=attendance&date=2099-01-15', null, { Authorization: `Bearer ${dirToken}` });
    assert(attCsvDir.statusCode === 200 && attCsvDir.text.includes('Check-In Lat') && attCsvDir.text.includes('Geofence Verification'), 'Director geo-attendance CSV export succeeds with GPS headers');

    const attCsvSup = await makeRequest('GET', '/api/export/csv?type=attendance&date=2099-01-15', null, { Authorization: `Bearer ${supToken}` });
    assert(attCsvSup.statusCode === 200 && !attCsvSup.text.includes('Daily Earned'), 'Supervisor geo-attendance CSV export omits salary/wage columns');

    // Clean up temporary 2099-01-15 test attendance records cleanly
    if (geoInRes.data?.record?.id) {
      await makeRequest('DELETE', `/api/attendance/${geoInRes.data.record.id}`, null, { Authorization: `Bearer ${dirToken}` });
    }
    if (supAttGet.data?.attendance) {
      for (const rec of supAttGet.data.attendance) {
        await makeRequest('DELETE', `/api/attendance/${rec.id}`, null, { Authorization: `Bearer ${dirToken}` });
      }
    }

    // ----------------------------------------------------
    // TEST 10: Stock Register (Opening/Dealing/Closing), Godown Transfers, Divisions & Cash Flow
    // ----------------------------------------------------
    console.log('\n10. Testing Stock Register, 6 Divisions, Godown Transfers, Cash Flow & Extra Expenses...');
    const unauthLedger = await makeRequest('GET', '/api/stock-ledger');
    assert(unauthLedger.statusCode === 401, 'Unauthenticated GET /api/stock-ledger blocked with 401');

    const unauthCash = await makeRequest('GET', '/api/cash-flow');
    assert(unauthCash.statusCode === 401, 'Unauthenticated GET /api/cash-flow blocked with 401');

    const unauthExp = await makeRequest('GET', '/api/site-expenses');
    assert(unauthExp.statusCode === 401, 'Unauthenticated GET /api/site-expenses blocked with 401');

    const dirLedger = await makeRequest('GET', '/api/stock-ledger', null, { Authorization: `Bearer ${dirToken}` });
    assert(dirLedger.statusCode === 200 && Array.isArray(dirLedger.data.divisions) && dirLedger.data.divisions.length === 6, 'GET /api/stock-ledger returns all 6 material divisions');
    const ledgerDivs = new Set(dirLedger.data.rows.map(r => r.division));
    assert(
      ['Civil Items', 'Plumbing', 'Electrical', 'Colours', 'Hardware', 'CP & Sanitary'].every(d => ledgerDivs.has(d)),
      'Inventory register supports & reports all 6 divisions (Civil Items, Plumbing, Electrical, Colours, Hardware, CP & Sanitary)'
    );

    // Create temporary Hardware item in Godown -> Transfer to Site -> Deal Stock -> Delete cleanup
    const tempItemRes = await makeRequest('POST', '/api/inventory', {
      projectId: 'proj_yard',
      name: 'Temp Test Hinges Box',
      category: 'Tools & Hardware',
      division: 'Hardware',
      unit: 'Pieces/Nos',
      openingStock: 100,
      quantity: 100,
      unitRate: 200
    }, { Authorization: `Bearer ${dirToken}` });
    assert(tempItemRes.statusCode === 201 && tempItemRes.data.item.division === 'Hardware', 'POST /api/inventory persists division & openingStock');
    const tempId = tempItemRes.data.item.id;

    const godownTransfer = await makeRequest('POST', '/api/transactions/transfer', {
      sourceItemId: tempId,
      targetProjectId: 'proj_horizon',
      transferQty: 40
    }, { Authorization: `Bearer ${dirToken}` });
    assert(godownTransfer.statusCode === 200 && godownTransfer.data.sourceItem.quantity === 60 && godownTransfer.data.targetItem.quantity === 40, 'Godown -> Site transfer updates stock balances accurately');
    const transferredSiteItemId = godownTransfer.data.targetItem.id;

    const dealRes = await makeRequest('POST', '/api/transactions/dealing', {
      itemId: transferredSiteItemId,
      dealType: 'Contractor Dealing',
      partyName: 'Test Carpenter Gang',
      quantity: 15
    }, { Authorization: `Bearer ${supToken}` });
    assert(dealRes.statusCode === 200 && dealRes.data.item.quantity === 25, 'POST /api/transactions/dealing deducts dealt quantity accurately');

    const supLedger = await makeRequest('GET', '/api/stock-ledger?projectId=proj_horizon&division=Hardware', null, { Authorization: `Bearer ${supToken}` });
    const siteLedgerRow = supLedger.data.rows.find(r => r.itemId === transferredSiteItemId);
    assert(
      supLedger.statusCode === 200 && siteLedgerRow && siteLedgerRow.transferInQty === 40 && siteLedgerRow.dealingQty === 15 && siteLedgerRow.closingStock === 25,
      'Supervisor stock ledger accurately tracks Transfer In (40), Dealing (15), and Closing Stock (25)'
    );

    // RBAC on financial endpoints
    const supCashBlocked = await makeRequest('GET', '/api/cash-flow', null, { Authorization: `Bearer ${supToken}` });
    assert(supCashBlocked.statusCode === 403, 'Supervisor GET /api/cash-flow rejected with 403 Forbidden');

    const supExpBlocked = await makeRequest('GET', '/api/site-expenses', null, { Authorization: `Bearer ${supToken}` });
    assert(supExpBlocked.statusCode === 403, 'Supervisor GET /api/site-expenses rejected with 403 Forbidden');

    const supOpeningBlocked = await makeRequest('POST', '/api/stock/set-opening', { itemId: tempId, openingStock: 50 }, { Authorization: `Bearer ${supToken}` });
    assert(supOpeningBlocked.statusCode === 403, 'Supervisor POST /api/stock/set-opening rejected with 403 Forbidden');

    // Site-Wise Extra Labour & Extra Misc Expenses + Cash Flow CRUD
    const addExpRes = await makeRequest('POST', '/api/site-expenses', {
      projectId: 'proj_horizon',
      expenseType: 'Extra Labour',
      title: 'Test 4 Night Helpers',
      workerCount: 4,
      ratePerWorker: 600,
      amount: 2400,
      date: '2026-12-11'
    }, { Authorization: `Bearer ${dirToken}` });
    assert(addExpRes.statusCode === 201 && addExpRes.data.expense.amount === 2400, 'Director POST /api/site-expenses logs site extra labour');

    const addCfRes = await makeRequest('POST', '/api/cash-flow', {
      flowType: 'INFLOW',
      projectId: 'proj_horizon',
      category: 'Client Advance / Flat Receipt',
      description: 'Test Advance Receipt',
      amount: 50000,
      date: '2026-12-11'
    }, { Authorization: `Bearer ${dirToken}` });
    assert(addCfRes.statusCode === 201 && addCfRes.data.entry.amount === 50000, 'Director POST /api/cash-flow logs cash inflow');

    const dirCashRes = await makeRequest('GET', '/api/cash-flow', null, { Authorization: `Bearer ${dirToken}` });
    assert(
      dirCashRes.statusCode === 200 &&
      typeof dirCashRes.data.summary.totalInflow === 'number' &&
      typeof dirCashRes.data.summary.totalOutflow === 'number' &&
      typeof dirCashRes.data.summary.netCashFlow === 'number' &&
      dirCashRes.data.summary.extraLabourTotal >= 2400 &&
      Array.isArray(dirCashRes.data.siteBreakdown),
      'Director GET /api/cash-flow calculates Inflow, Outflow, Net Cash Flow, Extra Labour, Extra Misc & Site Breakdown'
    );

    const stockCsv = await makeRequest('GET', '/api/export/csv?type=stock-ledger', null, { Authorization: `Bearer ${dirToken}` });
    assert(stockCsv.statusCode === 200 && stockCsv.text.includes('Opening Stock') && stockCsv.text.includes('Closing Stock'), 'Stock Register CSV export succeeds');

    const cfCsv = await makeRequest('GET', '/api/export/csv?type=cash-flow', null, { Authorization: `Bearer ${dirToken}` });
    assert(cfCsv.statusCode === 200 && cfCsv.text.includes('Flow Type'), 'Cash Flow CSV export succeeds');

    const cfCsvSupBlocked = await makeRequest('GET', '/api/export/csv?type=cash-flow', null, { Authorization: `Bearer ${supToken}` });
    assert(cfCsvSupBlocked.statusCode === 403, 'Supervisor cash-flow CSV export rejected with 403');

    // Clean up temporary stock, site expense, and cash flow records
    if (addExpRes.data?.expense?.id) await makeRequest('DELETE', `/api/site-expenses/${addExpRes.data.expense.id}`, null, { Authorization: `Bearer ${dirToken}` });
    if (addCfRes.data?.entry?.id) await makeRequest('DELETE', `/api/cash-flow/${addCfRes.data.entry.id}`, null, { Authorization: `Bearer ${dirToken}` });
    await makeRequest('DELETE', `/api/inventory/${transferredSiteItemId}`, null, { Authorization: `Bearer ${dirToken}` });
    await makeRequest('DELETE', `/api/inventory/${tempId}`, null, { Authorization: `Bearer ${dirToken}` });

    // ----------------------------------------------------
    // TEST 11: 3-Tier Login & Strict Staff Self-Attendance Isolation
    // ----------------------------------------------------
    console.log('\n11. Testing Staff Self-Attendance Login & Strict Self-Only Isolation...');
    const staffLogin = await makeRequest('POST', '/api/auth/login', {
      username: '9811234567',
      pin: '4321',
      role: 'staff'
    }, { 'x-forwarded-for': '198.51.100.21' });
    assert(staffLogin.statusCode === 200 && staffLogin.data.role === 'staff' && staffLogin.data.employeeId === emp1Id, 'Staff login via registered phone + Staff PIN (4321) succeeds');
    const staffToken = staffLogin.data.token;

    const staffData = await makeRequest('GET', '/api/data', null, { Authorization: `Bearer ${staffToken}` });
    assert(
      staffData.statusCode === 200 &&
      staffData.data.role === 'staff' &&
      staffData.data.employees.length === 1 &&
      staffData.data.employees[0].id === emp1Id &&
      staffData.data.inventory.length === 0 &&
      staffData.data.cashFlowEntries.length === 0 &&
      staffData.data.attendance.every(a => a.employeeId === emp1Id && a.earned === undefined),
      'Staff /api/data strictly returns ONLY own employee profile & own attendance (zero inventory/financials/peers)'
    );

    const staffBlockedInv = await makeRequest('GET', '/api/inventory', null, { Authorization: `Bearer ${staffToken}` });
    assert(staffBlockedInv.statusCode === 403, 'Staff GET /api/inventory rejected with 403 Forbidden');

    const staffBlockedCash = await makeRequest('GET', '/api/cash-flow', null, { Authorization: `Bearer ${staffToken}` });
    assert(staffBlockedCash.statusCode === 403, 'Staff GET /api/cash-flow rejected with 403 Forbidden');

    const staffBlockedCsv = await makeRequest('GET', '/api/export/csv?type=attendance', null, { Authorization: `Bearer ${staffToken}` });
    assert(staffBlockedCsv.statusCode === 403, 'Staff CSV export rejected with 403 Forbidden');

    // Attempt to mark attendance for ANOTHER employee (emp2Id) must be rejected with 403
    const staffOtherGeoBlocked = await makeRequest('POST', '/api/attendance/geo-checkin', {
      employeeId: emp2Id,
      action: 'checkin',
      lat: 23.8299,
      lng: 91.2918
    }, { Authorization: `Bearer ${staffToken}` });
    assert(staffOtherGeoBlocked.statusCode === 403, 'Staff geo-checkin for ANOTHER employee rejected with 403 Forbidden');

    const staffOtherBulkBlocked = await makeRequest('POST', '/api/attendance', {
      date: '2099-01-16',
      records: [{ employeeId: emp2Id, status: 'present' }]
    }, { Authorization: `Bearer ${staffToken}` });
    assert(staffOtherBulkBlocked.statusCode === 403, 'Staff bulk attendance for ANOTHER employee rejected with 403 Forbidden');

    // Self geo-checkin & self regular attendance save SUCCEEDS
    const staffSelfGeo = await makeRequest('POST', '/api/attendance/geo-checkin', {
      employeeId: emp1Id,
      date: '2099-01-16',
      action: 'checkin',
      lat: 23.8299,
      lng: 91.2918,
      accuracy: 10
    }, { Authorization: `Bearer ${staffToken}` });
    assert(staffSelfGeo.statusCode === 200 && staffSelfGeo.data.record.employeeId === emp1Id, 'Staff self geo-checkin succeeds for own account');

    const staffSelfBulk = await makeRequest('POST', '/api/attendance', {
      date: '2099-01-16',
      records: [{ employeeId: emp1Id, status: 'present', remarks: 'Self punch test' }]
    }, { Authorization: `Bearer ${staffToken}` });
    assert(staffSelfBulk.statusCode === 200, 'Staff self attendance save succeeds for own account');

    // Per-employee custom PIN overrides global default PIN cleanly (strong 6-digit minimum enforced)
    const weakEmpPinBlocked = await makeRequest('PUT', `/api/employees/${emp2Id}`, { staffPin: '123456' }, { Authorization: `Bearer ${dirToken}` });
    assert(weakEmpPinBlocked.statusCode === 400, 'Predictable personal Staff PIN rejected with 400');

    const setPersonalPin = await makeRequest('PUT', `/api/employees/${emp2Id}`, { staffPin: '998877' }, { Authorization: `Bearer ${dirToken}` });
    assert(setPersonalPin.statusCode === 200 && setPersonalPin.data.employee.hasCustomPin === true, 'Owner sets hashed strong personal Staff PIN for emp2');

    const emp2DefaultRejected = await makeRequest('POST', '/api/auth/login', { username: emp2Id, pin: '4321', role: 'staff' }, { 'x-forwarded-for': '198.51.100.22' });
    assert(emp2DefaultRejected.statusCode === 401, 'Global Staff PIN rejected for emp2 once personal PIN is configured');

    const emp2PersonalOk = await makeRequest('POST', '/api/auth/login', { username: emp2Id, pin: '998877', role: 'staff' }, { 'x-forwarded-for': '198.51.100.23' });
    assert(emp2PersonalOk.statusCode === 200 && emp2PersonalOk.data.employeeId === emp2Id, 'emp2 logs in cleanly with personal PIN (998877)');

    // Staff site progress photo upload (POST allowed, showcaseOnHome coerced false, DELETE blocked 403)
    const staffPhotoUpload = await makeRequest('POST', '/api/site-photos', {
      projectId: 'proj_horizon',
      phase: 'Column & Frame RCC',
      title: 'Staff Column Progress Photo Test',
      imageUrl: 'logo.jpg',
      showcaseOnHome: true
    }, { Authorization: `Bearer ${staffToken}` });
    assert(
      staffPhotoUpload.statusCode === 201 &&
      staffPhotoUpload.data.photo.uploadedBy === 'Vikram Malhotra' &&
      staffPhotoUpload.data.photo.showcaseOnHome === false,
      'Staff can upload site progress photo with uploadedBy tag and showcaseOnHome forced false'
    );

    const staffPhotoDeleteBlocked = await makeRequest('DELETE', `/api/site-photos/${staffPhotoUpload.data.photo.id}`, null, { Authorization: `Bearer ${staffToken}` });
    assert(staffPhotoDeleteBlocked.statusCode === 403, 'Staff DELETE /api/site-photos/:id rejected with 403 Forbidden');

    // Project-wise flat unit creation, filtering & cleanup
    const newFlatRes = await makeRequest('POST', '/api/flats', {
      projectId: 'proj_villas',
      flatNumber: 'VILLA-99',
      floor: 'Custom Villa / Duplex',
      bhk: '4BHK / Duplex',
      areaSqFt: 2400,
      basePrice: 9500000,
      facing: 'North-East'
    }, { Authorization: `Bearer ${dirToken}` });
    assert(newFlatRes.statusCode === 201 && newFlatRes.data.flat.projectId === 'proj_villas', 'POST /api/flats creates unit scoped to project (proj_villas)');

    const projFlatsGet = await makeRequest('GET', '/api/flats?projectId=proj_villas', null, { Authorization: `Bearer ${dirToken}` });
    assert(
      projFlatsGet.statusCode === 200 &&
      projFlatsGet.data.flats.some(f => f.id === newFlatRes.data.flat.id) &&
      projFlatsGet.data.flats.every(f => f.projectId === 'proj_villas'),
      'GET /api/flats?projectId=proj_villas filters units strictly by project'
    );

    const delFlatRes = await makeRequest('DELETE', `/api/flats/${newFlatRes.data.flat.id}`, null, { Authorization: `Bearer ${dirToken}` });
    assert(delFlatRes.statusCode === 200, 'DELETE /api/flats/:id removes test unit cleanly');

    // Cleanup temporary self-attendance, photo & emp2 custom PIN override
    if (staffPhotoUpload.data?.photo?.id) {
      await makeRequest('DELETE', `/api/site-photos/${staffPhotoUpload.data.photo.id}`, null, { Authorization: `Bearer ${dirToken}` });
    }
    if (staffSelfGeo.data?.record?.id) {
      await makeRequest('DELETE', `/api/attendance/${staffSelfGeo.data.record.id}`, null, { Authorization: `Bearer ${dirToken}` });
    }
    await makeRequest('PUT', `/api/employees/${emp2Id}`, { clearStaffPin: true }, { Authorization: `Bearer ${dirToken}` });
    await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${staffToken}` });
    if (emp2PersonalOk.data?.token) {
      await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${emp2PersonalOk.data.token}` });
    }

    // ----------------------------------------------------
    // TEST 12: Full Operational CRUD Regression (Projects, Presets, Payroll, Booking, Suppliers, Daily Brief)
    // ----------------------------------------------------
    console.log('\n12. Testing Full Operational CRUD Regression...');
    // Presets & Quick-Add
    const presetsRes = await makeRequest('GET', '/api/presets', null, { Authorization: `Bearer ${dirToken}` });
    assert(presetsRes.statusCode === 200 && Array.isArray(presetsRes.data) && presetsRes.data.length === 30, 'GET /api/presets returns all 30 material presets');

    const firstPresetId = presetsRes.data[0].id;
    const quickAddRes = await makeRequest('POST', '/api/inventory/quick-add-preset', {
      presetId: firstPresetId,
      projectId: 'proj_horizon',
      quantity: 25
    }, { Authorization: `Bearer ${dirToken}` });
    assert(quickAddRes.statusCode === 200 || quickAddRes.statusCode === 201, 'POST /api/inventory/quick-add-preset adds preset stock cleanly');
    const qaItemId = quickAddRes.data.item.id;
    const qaStartQty = quickAddRes.data.item.quantity;

    // Quick-Adjust (+/-) & Inward/Outward & Set-Opening
    const adjRes = await makeRequest('POST', `/api/inventory/${qaItemId}/quick-adjust`, { delta: 5, reason: 'Regression check' }, { Authorization: `Bearer ${dirToken}` });
    assert(adjRes.statusCode === 200 && adjRes.data.newQty === qaStartQty + 5, 'POST /api/inventory/:id/quick-adjust increments stock cleanly');

    const inwRes = await makeRequest('POST', '/api/transactions/inward', { itemId: qaItemId, quantity: 10, challanNo: 'CH-REG-01' }, { Authorization: `Bearer ${dirToken}` });
    assert(inwRes.statusCode === 200 && inwRes.data.item.quantity === qaStartQty + 15, 'POST /api/transactions/inward records inward stock slip cleanly');

    const outRes = await makeRequest('POST', '/api/transactions/outward', { itemId: qaItemId, quantity: 5, receivedBy: 'Slab Team' }, { Authorization: `Bearer ${dirToken}` });
    assert(outRes.statusCode === 200 && outRes.data.item.quantity === qaStartQty + 10, 'POST /api/transactions/outward deducts issued stock cleanly');

    const overOutRes = await makeRequest('POST', '/api/transactions/outward', { itemId: qaItemId, quantity: 999999 }, { Authorization: `Bearer ${dirToken}` });
    assert(overOutRes.statusCode === 400, 'Over-issuing stock beyond balance is rejected with 400');

    const openRes = await makeRequest('POST', '/api/stock/set-opening', { itemId: qaItemId, openingStock: 200 }, { Authorization: `Bearer ${dirToken}` });
    assert(openRes.statusCode === 200 && openRes.data.item.openingStock === 200, 'Director POST /api/stock/set-opening updates opening balance cleanly');

    // Projects CRUD + quick-staff
    const projCreate = await makeRequest('POST', '/api/projects', { name: 'Test Annex Site', code: 'TAX-01', location: 'Agartala' }, { Authorization: `Bearer ${dirToken}` });
    assert(projCreate.statusCode === 201 && projCreate.data.project.code === 'TAX-01', 'Director POST /api/projects creates new site cleanly');
    const tmpProjId = projCreate.data.project.id;

    const projStaffAdj = await makeRequest('POST', `/api/projects/${tmpProjId}/quick-staff`, { delta: 3 }, { Authorization: `Bearer ${dirToken}` });
    assert(projStaffAdj.statusCode === 200 && projStaffAdj.data.project.staffDeployed === 3, 'POST /api/projects/:id/quick-staff updates headcount cleanly');

    const projDel = await makeRequest('DELETE', `/api/projects/${tmpProjId}`, null, { Authorization: `Bearer ${dirToken}` });
    assert(projDel.statusCode === 200, 'Director DELETE /api/projects/:id removes test site cleanly');

    // Payroll CRUD
    const payCreate = await makeRequest('POST', '/api/payroll', { employeeId: emp1Id, amount: 15000, type: 'Salary Payout', paymentMode: 'UPI / PhonePe' }, { Authorization: `Bearer ${dirToken}` });
    assert(payCreate.statusCode === 201 && payCreate.data.payment.amount === 15000, 'Director POST /api/payroll logs salary disbursement');
    const payList = await makeRequest('GET', `/api/payroll?employeeId=${emp1Id}`, null, { Authorization: `Bearer ${dirToken}` });
    assert(payList.statusCode === 200 && payList.data.some(p => p.id === payCreate.data.payment.id), 'GET /api/payroll retrieves employee salary record');
    const payDel = await makeRequest('DELETE', `/api/payroll/${payCreate.data.payment.id}`, null, { Authorization: `Bearer ${dirToken}` });
    assert(payDel.statusCode === 200, 'DELETE /api/payroll/:id cleans up disbursement');

    // Flat Create -> Book -> Milestone Paid -> Delete
    const regFlatRes = await makeRequest('POST', '/api/flats', {
      projectId: 'proj_horizon', flatNumber: 'D-404', floor: '4th Floor', bhk: '3BHK', areaSqFt: 1520, basePrice: 7000000, facing: 'West'
    }, { Authorization: `Bearer ${dirToken}` });
    const regFlatId = regFlatRes.data.flat.id;
    const bookRes = await makeRequest('POST', `/api/flats/${regFlatId}/book`, {
      buyerName: 'Ananya Sen', buyerPhone: '9862000111', agreedPrice: 6800000, advancePaid: 680000
    }, { Authorization: `Bearer ${dirToken}` });
    assert(bookRes.statusCode === 200 && bookRes.data.flat.status === 'booked' && bookRes.data.flat.milestones[0].status === 'paid', 'POST /api/flats/:id/book books flat and marks booking advance paid');

    const msPayRes = await makeRequest('POST', `/api/flats/${regFlatId}/milestone`, { milestoneId: 'm2', status: 'paid', ref: 'NEFT-9981' }, { Authorization: `Bearer ${dirToken}` });
    assert(msPayRes.statusCode === 200 && msPayRes.data.flat.milestones[1].status === 'paid', 'POST /api/flats/:id/milestone marks milestone installment paid');
    await makeRequest('DELETE', `/api/flats/${regFlatId}`, null, { Authorization: `Bearer ${dirToken}` });

    // Suppliers & Vendor Bills CRUD + Payment
    const supCreate = await makeRequest('POST', '/api/suppliers', { name: 'Tripura Steel House', category: 'Steel & TMT', phone: '9436100100' }, { Authorization: `Bearer ${dirToken}` });
    assert(supCreate.statusCode === 201 && supCreate.data.supplier.name === 'Tripura Steel House', 'POST /api/suppliers registers supplier');
    const tmpSupId = supCreate.data.supplier.id;

    const billCreate = await makeRequest('POST', '/api/vendor-bills', {
      supplierId: tmpSupId, projectId: 'proj_horizon', invoiceNumber: 'INV-REG-77', totalAmount: 100000, paidAmount: 40000
    }, { Authorization: `Bearer ${dirToken}` });
    assert(billCreate.statusCode === 201 && billCreate.data.bill.balanceAmount === 60000 && billCreate.data.bill.status === 'partial', 'POST /api/vendor-bills logs partial supplier bill');
    const tmpBillId = billCreate.data.bill.id;

    const billPay = await makeRequest('POST', `/api/vendor-bills/${tmpBillId}/pay`, { amount: 60000, mode: 'Bank Transfer' }, { Authorization: `Bearer ${dirToken}` });
    assert(billPay.statusCode === 200 && billPay.data.bill.balanceAmount === 0 && billPay.data.bill.status === 'paid', 'POST /api/vendor-bills/:id/pay settles remaining vendor balance');
    await makeRequest('DELETE', `/api/suppliers/${tmpSupId}`, null, { Authorization: `Bearer ${dirToken}` });

    // Daily Brief Snapshot & History
    const briefSave = await makeRequest('POST', '/api/daily-report', {}, { Authorization: `Bearer ${dirToken}` });
    assert(briefSave.statusCode === 200 && briefSave.data.saved === true && briefSave.data.report.messageText.includes(`localhost:${TEST_PORT}`) && Boolean(briefSave.data.report.whatsappUrl), 'POST /api/daily-report generates and persists WhatsApp brief with dynamic portal URL');
    const briefHist = await makeRequest('GET', '/api/daily-report/history', null, { Authorization: `Bearer ${dirToken}` });
    assert(briefHist.statusCode === 200 && Array.isArray(briefHist.data.history) && briefHist.data.history.length > 0, 'GET /api/daily-report/history returns saved daily brief snapshots');

    // ----------------------------------------------------
    // TEST 13: Healthcheck, Automated Backups, Cloud DB Sync & Custom Domain
    // ----------------------------------------------------
    console.log('\n13. Testing Healthcheck, Uptime Keep-Alive, Automated Backups, Cloud Sync & Domain Status...');
    const healthRes = await makeRequest('GET', '/api/health?deep=1');
    assert(
      healthRes.statusCode === 200 &&
      healthRes.data.status === 'ok' &&
      healthRes.data.service === 'amitus-construction' &&
      Boolean(healthRes.data.storageMode) &&
      healthRes.data.supabaseKeepAlive !== undefined,
      'Public GET /api/health?deep=1 returns HTTP 200, service name, storageMode & supabaseKeepAlive status'
    );

    const healthHeadRes = await makeRequest('HEAD', '/api/health');
    assert(healthHeadRes.statusCode === 200, 'Public HEAD /api/health returns HTTP 200 OK for UptimeRobot Free monitors');

    const unauthBackups = await makeRequest('GET', '/api/backups');
    assert(unauthBackups.statusCode === 401, 'Unauthenticated GET /api/backups blocked with 401');

    const supBackupsBlocked = await makeRequest('GET', '/api/backups', null, { Authorization: `Bearer ${supToken}` });
    assert(supBackupsBlocked.statusCode === 403, 'Supervisor GET /api/backups rejected with 403 Forbidden');

    const supSysBlocked = await makeRequest('GET', '/api/system/status', null, { Authorization: `Bearer ${supToken}` });
    assert(supSysBlocked.statusCode === 403, 'Supervisor GET /api/system/status rejected with 403 Forbidden');

    const sysStatus = await makeRequest('GET', '/api/system/status', null, { Authorization: `Bearer ${dirToken}` });
    assert(
      sysStatus.statusCode === 200 &&
      sysStatus.data.storage.mode === 'persistent_disk' &&
      Array.isArray(sysStatus.data.backups) &&
      sysStatus.data.backups.length >= 1 &&
      Boolean(sysStatus.data.domain.activeOrigin),
      'Director GET /api/system/status reports persistent_disk mode, startup auto-backup & active domain'
    );

    const createSnap = await makeRequest('POST', '/api/backups/create', { label: 'reg-snap' }, { Authorization: `Bearer ${dirToken}` });
    assert(createSnap.statusCode === 201 && Boolean(createSnap.data.snapshot.filename), 'Director POST /api/backups/create generates rolling backup snapshot');
    const snapFilename = createSnap.data.snapshot.filename;

    const dlSnap = await makeRequest('GET', `/api/backups/download/${snapFilename}`, null, { Authorization: `Bearer ${dirToken}` });
    assert(dlSnap.statusCode === 200 && dlSnap.data.settings.auth.pin === undefined && dlSnap.data.settings.auth.password === undefined, 'Snapshot download returns redacted JSON without auth secrets');

    const travBlocked = await makeRequest('GET', '/api/backups/download/..%2Finventory_db.json', null, { Authorization: `Bearer ${dirToken}` });
    assert(travBlocked.statusCode === 404, 'Path traversal attempt on backup download rejected cleanly with 404');

    const restoreSnap = await makeRequest('POST', '/api/backups/restore', { snapshotFilename: snapFilename }, { Authorization: `Bearer ${dirToken}` });
    assert(restoreSnap.statusCode === 200 && restoreSnap.data.success === true, 'Director POST /api/backups/restore restores snapshot safely');

    const delSnap = await makeRequest('DELETE', `/api/backups/${snapFilename}`, null, { Authorization: `Bearer ${dirToken}` });
    assert(delSnap.statusCode === 200, 'Director DELETE /api/backups/:filename removes snapshot cleanly');

    // Mock HTTP Supabase Cloud Engine End-to-End Sync Check
    const mockCloudRows = new Map();
    const mockSupabaseServer = http.createServer((req, res) => {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => {
        if (req.url.startsWith('/rest/v1/amitus_kv_store') && req.method === 'GET') {
          if (req.url.includes('id=eq.inventory_db')) {
            const row = mockCloudRows.get('inventory_db');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify(row ? [row] : []));
          }
          if (req.url.includes('id=eq.sessions')) {
            const row = mockCloudRows.get('sessions');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify(row ? [row] : []));
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify(Array.from(mockCloudRows.values())));
        }
        if (req.url.startsWith('/rest/v1/amitus_kv_store') && req.method === 'POST') {
          const parsed = JSON.parse(body);
          mockCloudRows.set(parsed.id, parsed);
          res.writeHead(201);
          return res.end();
        }
        res.writeHead(404);
        res.end();
      });
    });

    await new Promise(resolve => mockSupabaseServer.listen(0, '127.0.0.1', resolve));
    const mockPort = mockSupabaseServer.address().port;
    const prevSupUrl = process.env.SUPABASE_URL;
    const prevSupKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      process.env.SUPABASE_URL = `http://127.0.0.1:${mockPort}`;
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';
      const { createStorageEngine } = require('../lib/cloudStorage');
      const cloudTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amitus-cloud-test-'));
      const testStorage = createStorageEngine({
        dataDir: cloudTempDir,
        seedDir: path.join(rootDir, 'data'),
        dbFile: path.join(cloudTempDir, 'inventory_db.json'),
        presetsFile: path.join(cloudTempDir, 'presets.json'),
        sessionsFile: path.join(cloudTempDir, 'sessions.json')
      });
      assert(testStorage.getStatus().mode === 'supabase', 'Cloud storage engine detects Supabase mode when credentials set');

      const seedResult = await testStorage.hydrateFromCloud({ projects: [{ id: 'p1', name: 'Cloud Test Site' }], inventory: [] }, {});
      assert(seedResult.seeded === true && mockCloudRows.has('inventory_db'), 'hydrateFromCloud seeds empty Supabase table on initial boot');

      await testStorage.upsertRecord('inventory_db', { projects: [{ id: 'p_remote', name: 'Synced Cloud Site' }], inventory: [] });
      const pullResult = await testStorage.hydrateFromCloud(null, null);
      assert(pullResult.db && pullResult.db.projects[0].id === 'p_remote', 'hydrateFromCloud restores remote Supabase database cleanly');
      fs.rmSync(cloudTempDir, { recursive: true, force: true });
    } finally {
      if (prevSupUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = prevSupUrl;
      if (prevSupKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupKey;
      mockSupabaseServer.close();
    }

    // ----------------------------------------------------
    // TEST 14: Recovery Code Reset & Session Invalidation
    // ----------------------------------------------------
    console.log('\n14. Testing Security Recovery Code Reset & Session Invalidation...');
    const genRecRes = await makeRequest('POST', '/api/auth/update-credentials', {
      currentPassword: 'amitus2001',
      generateRecoveryCode: true
    }, { Authorization: `Bearer ${dirToken}` });
    const recCode = genRecRes.data?.generatedRecoveryCode || '';
    assert(genRecRes.statusCode === 200 && recCode.startsWith('AMITUS-'), 'Owner generates 1-time Security Recovery Code');

    const backupAfterRec = await makeRequest('GET', '/api/backup', null, { Authorization: `Bearer ${dirToken}` });
    assert(
      backupAfterRec.statusCode === 200 &&
      backupAfterRec.data?.settings?.auth?.recoveryCodeHash === undefined,
      'Backup payload strictly redacts recoveryCodeHash'
    );

    const badRecRes = await makeRequest('POST', '/api/auth/recover', {
      recoveryCode: 'AMITUS-000000-000000',
      newPassword: 'RecoveredPass2026'
    }, { 'x-forwarded-for': '198.51.100.71' });
    assert(badRecRes.statusCode === 401, 'Invalid Recovery Code rejected with 401');

    const weakRecRes = await makeRequest('POST', '/api/auth/recover', {
      recoveryCode: recCode,
      newPassword: '123'
    }, { 'x-forwarded-for': '198.51.100.72' });
    assert(weakRecRes.statusCode === 400, 'Short recovery password (<8 chars) rejected with 400');

    const validRecRes = await makeRequest('POST', '/api/auth/recover', {
      recoveryCode: recCode,
      newPassword: 'RecoveredPass2026'
    }, { 'x-forwarded-for': '198.51.100.73' });
    assert(validRecRes.statusCode === 200, 'Valid Recovery Code resets Owner password');

    const oldDirTokenRevoked = await makeRequest('POST', '/api/auth/verify', null, { Authorization: `Bearer ${dirToken}` });
    assert(oldDirTokenRevoked.statusCode === 401, 'All prior Owner sessions invalidated immediately after recovery reset');

    const recLoginRes = await makeRequest('POST', '/api/auth/login', {
      username: 'amitus',
      password: 'RecoveredPass2026'
    }, { 'x-forwarded-for': '198.51.100.74' });
    assert(recLoginRes.statusCode === 200 && Boolean(recLoginRes.data.token), 'Owner logs in cleanly with recovered password');
    const recoveredDirToken = recLoginRes.data.token;

    const logoutAllRes = await makeRequest('POST', '/api/auth/logout-all', { includeSelf: false }, { Authorization: `Bearer ${recoveredDirToken}` });
    assert(logoutAllRes.statusCode === 200, 'Director POST /api/auth/logout-all succeeds cleanly');

    const supVerifyAfterAll = await makeRequest('POST', '/api/auth/verify', null, { Authorization: `Bearer ${supToken}` });
    assert(supVerifyAfterAll.statusCode === 401, 'Supervisor session is immediately invalidated after logout-all');

    const logoutRes = await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${recoveredDirToken}` });
    assert(logoutRes.statusCode === 200, 'POST /api/auth/logout succeeds');

    const verifyAfterLogout = await makeRequest('POST', '/api/auth/verify', null, { Authorization: `Bearer ${recoveredDirToken}` });
    assert(verifyAfterLogout.statusCode === 401, 'Logged out token is invalidated and rejected with 401');

    await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${supToken}` });
    await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${newPinOk.data.token}` });

    console.log('\n======================================================');
    console.log(`🎯 TEST RESULTS: ${passedTests} PASSED, ${failedTests} FAILED`);
    console.log('======================================================\n');

    process.exitCode = failedTests > 0 ? 1 : 0;
  } catch (err) {
    console.error('Fatal test error:', err);
    process.exitCode = 1;
  } finally {
    try {
      serverProc.kill('SIGTERM');
    } catch (_) {}
    try {
      fs.rmSync(tempDataDir, { recursive: true, force: true });
    } catch (_) {}
  }
}

runTestSuite();
