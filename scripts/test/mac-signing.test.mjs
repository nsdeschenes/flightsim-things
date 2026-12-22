import assert from 'node:assert/strict';
import {test} from 'node:test';
import {macSigning} from '../mac-signing.mjs';

const fingerprint = '1234567890ABCDEF1234567890ABCDEF12345678';

test('macOS test packages need no signing credentials', () => {
  assert.deepEqual(macSigning({}), {identity: '-'});
});

test('local and release builds pin the same certificate and app identifier', () => {
  const local = macSigning({MACOS_CERT_SHA1: fingerprint.toLowerCase()});
  const release = macSigning({MACOS_CERT_SHA1: fingerprint, MACOS_RELEASE: 'true'});
  assert.deepEqual(local, release);
  assert.equal(local.identity, fingerprint);
  assert.equal(
    local.requirement,
    'identifier "com.nsdeschenes.flightsimthings" and certificate leaf = H"1234567890ABCDEF1234567890ABCDEF12345678"'
  );
});

test('missing or invalid signing certificates cannot fall back to ad hoc signing', () => {
  assert.throws(() => macSigning({MACOS_RELEASE: 'true'}), /MACOS_CERT_SHA1/);
  assert.throws(() => macSigning({CSC_LINK: 'certificate.p12'}), /MACOS_CERT_SHA1/);
  assert.throws(() => macSigning({CSC_KEY_PASSWORD: 'test'}), /MACOS_CERT_SHA1/);
  for (const value of [
    '-',
    'ABC',
    'A'.repeat(41),
    'Z'.repeat(40),
    fingerprint + '" or true',
  ]) {
    assert.throws(() => macSigning({MACOS_CERT_SHA1: value}), /MACOS_CERT_SHA1/);
  }
});
