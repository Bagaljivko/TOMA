// Drive layer: Google's "slow down" answers are a pause (with Retry-After), never "access denied" or "deleted".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrive } from '../src/drive.js';

const reply = (status, body, headers = {}) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const drive = (fetchFn) => createDrive({ token: async () => 'at-x', fetchFn });

test('429 and 403 rateLimitExceeded become a "rate" pause carrying Retry-After', async () => {
  for (const [status, reason] of [[429, 'rateLimitExceeded'], [403, 'rateLimitExceeded'], [403, 'userRateLimitExceeded']]) {
    const d = drive(reply(status, { error: { code: status, message: 'Rate Limit Exceeded', errors: [{ domain: 'usageLimits', reason }] } }, { 'retry-after': '30' }));
    await assert.rejects(d.list('fld'), (e) => (e.code === 'rate' && e.retryAfter === 30000) || assert.fail(`${status}/${reason}: got ${e.code} ${e.retryAfter}`));
  }
  const noHeader = drive(reply(429, { error: { code: 429, message: 'Too Many Requests' } }));
  await assert.rejects(noHeader.list('fld'), (e) => e.code === 'rate' && e.retryAfter === 0);
});
test('a real 403 (no access) stays "forbidden", not a pause', async () => {
  const d = drive(reply(403, { error: { code: 403, message: 'The user does not have sufficient permissions', errors: [{ reason: 'insufficientFilePermissions' }] } }));
  await assert.rejects(d.list('fld'), (e) => e.status === 403 && e.code !== 'rate');
});
