// Automated End-to-End Security & Functional Verification Suite
// Amitus Infra Management System

const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:3000';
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

async function runTestSuite() {
  console.log('\n======================================================');
  console.log('🛡️  AMITUS INFRA — SECURITY & FUNCTIONAL TEST SUITE');
  console.log('======================================================\n');

  try {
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

    // Verify session persisted on disk
    const sessionsFile = path.join(__dirname, '..', 'data', 'sessions.json');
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
    // TEST 6: Credential Hashing & Removal of Hardcoded PIN Backdoors
    // ----------------------------------------------------
    console.log('\n6. Testing Custom Credential Hashing & No Hardcoded Fallback...');
    const customUpdate = await makeRequest('POST', '/api/auth/update-credentials', { pin: '88988' }, { Authorization: `Bearer ${dirToken}` });
    assert(customUpdate.statusCode === 200, 'Updating Director PIN to custom value succeeds');

    const oldPinBlocked = await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '77877' }, { 'x-forwarded-for': '198.51.100.10' });
    assert(oldPinBlocked.statusCode === 401, 'Old default PIN (77877) is REJECTED after custom PIN set (no hardcoded backdoor)');

    const newPinOk = await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '88988' }, { 'x-forwarded-for': '198.51.100.11' });
    assert(newPinOk.statusCode === 200, 'New hashed custom PIN (88988) logs in successfully');

    // Restore default hashed PIN cleanly so existing workflow stays functional
    const restoreDefault = await makeRequest('POST', '/api/auth/update-credentials', { password: 'amitus2001', pin: '77877', supervisorPin: '1234' }, { Authorization: `Bearer ${dirToken}` });
    assert(restoreDefault.statusCode === 200, 'Default credentials restored cleanly in hashed form');

    // ----------------------------------------------------
    // TEST 7: Google Sign-In Endpoint Security
    // ----------------------------------------------------
    console.log('\n7. Testing Google Sign-In Token Requirement...');
    const rawEmailRejected = await makeRequest('POST', '/api/auth/google', { email: 'amitusinfra2014@gmail.com' });
    assert(rawEmailRejected.statusCode === 400, 'Unverified raw email Google login request rejected with 400');

    const fakeTokenRejected = await makeRequest('POST', '/api/auth/google', { credential: 'fake.jwt.token' });
    assert(fakeTokenRejected.statusCode === 401, 'Forged Google ID token rejected with 401');

    // ----------------------------------------------------
    // TEST 8: Brute Force Rate Limiting
    // ----------------------------------------------------
    console.log('\n8. Testing Brute Force Rate Limiter...');
    const testIpHeader = { 'x-forwarded-for': '203.0.113.195' };
    for (let i = 1; i <= 5; i++) {
      await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '00000' }, testIpHeader);
    }
    const blockedAttempt = await makeRequest('POST', '/api/auth/login', { username: 'amitus', pin: '00000' }, testIpHeader);
    assert(blockedAttempt.statusCode === 429, '6th consecutive bad attempt blocked with HTTP 429 Too Many Requests');
    assert(blockedAttempt.data.error.includes('Too many failed attempts'), 'Rate limit lock message received');

    // ----------------------------------------------------
    // TEST 9: Session Logout & Invalidation
    // ----------------------------------------------------
    console.log('\n9. Testing Session Invalidation (Logout)...');
    const logoutRes = await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${dirToken}` });
    assert(logoutRes.statusCode === 200, 'POST /api/auth/logout succeeds');

    const verifyAfterLogout = await makeRequest('POST', '/api/auth/verify', null, { Authorization: `Bearer ${dirToken}` });
    assert(verifyAfterLogout.statusCode === 401, 'Logged out token is invalidated and rejected with 401');

    await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${supToken}` });
    await makeRequest('POST', '/api/auth/logout', null, { Authorization: `Bearer ${newPinOk.data.token}` });

    console.log('\n======================================================');
    console.log(`🎯 TEST RESULTS: ${passedTests} PASSED, ${failedTests} FAILED`);
    console.log('======================================================\n');

    process.exit(failedTests > 0 ? 1 : 0);
  } catch (err) {
    console.error('Fatal test error:', err);
    process.exit(1);
  }
}

runTestSuite();
