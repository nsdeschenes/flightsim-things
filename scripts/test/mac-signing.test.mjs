import assert from 'node:assert/strict';
import {test} from 'node:test';
import {macSigning} from '../mac-signing.mjs';

test('macOS test packages need no signing credentials', () => {
  assert.deepEqual(macSigning({}), {identity: '-'});
});

test('local and release packages select and verify the same Developer ID team', () => {
  const local = macSigning({APPLE_TEAM_ID: 'A1B2C3D4E5'});
  const release = macSigning({APPLE_TEAM_ID: 'A1B2C3D4E5', MACOS_RELEASE: 'true'});
  assert.deepEqual(local, release);
  assert.equal(local.identity, '(A1B2C3D4E5)');
  assert.match(local.requirement, /identifier "com\.nsdeschenes\.flightsimthings"/);
  assert.match(local.requirement, /certificate leaf\[subject\.OU\] = "A1B2C3D4E5"/);
});

test('missing or invalid signing teams cannot fall back to ad hoc signing', () => {
  assert.throws(() => macSigning({MACOS_RELEASE: 'true'}), /APPLE_TEAM_ID/);
  assert.throws(() => macSigning({CSC_LINK: 'certificate.p12'}), /APPLE_TEAM_ID/);
  for (const team of ['-', 'ABC', 'A1B2C3D4E5" or true']) {
    assert.throws(() => macSigning({APPLE_TEAM_ID: team}), /APPLE_TEAM_ID/);
  }
});
