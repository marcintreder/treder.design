import { registerHooks } from 'node:module';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Mock only Astro's runtime secret accessor. These are synthetic test values.
const secretKey = 'a-test-key-for-session-domain-separation';
const env = {
  SESSION_SECRET: secretKey,
  ADMIN_PASSWORD: 'test-admin-password',
  CASE_STUDY_PASSWORD: 'test-case-password',
};
const hook = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === 'astro:env/server') {
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export const getSecret = name => globalThis.__trederTestSecrets[name]') };
  }
  return nextResolve(specifier, context);
} });
globalThis.__trederTestSecrets = env;
const admin = await import('../src/lib/admin.ts');
const portfolio = await import('../src/lib/unlock.ts');

test('session cookies are valid only for their own gate', async () => {
  const adminCookie = await admin.issueAdminCookie();
  const caseCookie = await portfolio.issueCookie();
  assert.equal(await admin.isAdmin(adminCookie), true);
  assert.equal(await portfolio.isUnlocked(caseCookie), true);
  assert.equal(await admin.isAdmin(caseCookie), false);
  assert.equal(await portfolio.isUnlocked(adminCookie), false);
});
test('legacy signatures and malformed cookies fail closed', async () => {
  const issued = String(Date.now());
  const legacy = issued + '.' + createHmac('sha256', secretKey).update(issued).digest('hex');
  const valid = await admin.issueAdminCookie();
  for (const value of [legacy, valid + '.extra', '', undefined, 'bad']) {
    assert.equal(await admin.isAdmin(value), false);
    assert.equal(await portfolio.isUnlocked(value), false);
  }
});
test('missing gate configuration fails closed', async () => {
  const cookie = await portfolio.issueCookie();
  const password = env.CASE_STUDY_PASSWORD;
  delete env.CASE_STUDY_PASSWORD;
  try { assert.equal(await portfolio.isUnlocked(cookie), false); }
  finally { env.CASE_STUDY_PASSWORD = password; }
});
