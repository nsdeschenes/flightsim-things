import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import {join} from 'node:path';
import {test} from 'node:test';

import {keychainReader, withTestKeychain} from '../mac-keychain.mjs';

const first = 'a'.repeat(40);
const second = 'b'.repeat(40);

function simulateMac(t, acl, currentHash = second) {
  return t.mock.method(childProcess, 'spawnSync', (tool, args) => {
    if (tool === 'codesign') {
      const hash = args.at(-1) === 'previous' ? first : currentHash;
      return {status: 0, stderr: `CDHash=${hash}\n`};
    }
    assert.equal(tool, 'security');
    assert.deepEqual(args, ['dump-keychain', '-a', 'probe.keychain-db']);
    return {status: 0, stdout: acl};
  });
}

test('only a build-specific Keychain restriction selects the original app', t => {
  simulateMac(t, `authorizations (1): partition_id\n  description: cdhash:${first}\n`);
  assert.equal(keychainReader('probe.keychain-db', 'previous', 'current'), 'previous');
});

test('a shared partition still requires cross-build decryption', t => {
  simulateMac(t, `partition_id\n  description: cdhash:${first}, cdhash:${second}`);
  assert.equal(keychainReader('probe.keychain-db', 'previous', 'current'), 'current');
});

test('missing partition metadata cannot pass the Keychain check', t => {
  simulateMac(t, '');
  assert.throws(
    () => keychainReader('probe.keychain-db', 'previous', 'current'),
    /partition/
  );
});

test('repackaging the same signed executable cannot pass as an update', t => {
  simulateMac(t, 'partition_id', first);
  assert.throws(
    () => keychainReader('probe.keychain-db', 'previous', 'current'),
    /distinct/
  );
});

test('a failed probe restores the runner Keychains and removes the temporary one', async t => {
  const calls = [];
  const path = join('test', 'probe.keychain-db');
  t.mock.method(childProcess, 'spawnSync', (tool, args) => {
    assert.equal(tool, 'security');
    calls.push(args);
    const stdout =
      args[0] === 'list-keychains'
        ? '    "login"\n    "another path"\n'
        : '    "login"\n';
    return {status: 0, stdout};
  });
  const original = process.env.GITHUB_ACTIONS;
  process.env.GITHUB_ACTIONS = 'true';
  try {
    await assert.rejects(
      withTestKeychain('test', async keychain => {
        assert.equal(keychain, path);
        assert.deepEqual(calls.at(-3), ['list-keychains', '-d', 'user', '-s', path]);
        assert.deepEqual(calls.at(-2), ['default-keychain', '-d', 'user', '-s', path]);
        assert.equal(calls.at(-1)[0], 'unlock-keychain');
        throw new Error('probe failed');
      }),
      /probe failed/
    );
  } finally {
    if (original === undefined) {
      delete process.env.GITHUB_ACTIONS;
    } else {
      process.env.GITHUB_ACTIONS = original;
    }
  }
  assert.deepEqual(calls.slice(-3), [
    ['list-keychains', '-d', 'user', '-s', 'login', 'another path'],
    ['default-keychain', '-d', 'user', '-s', 'login'],
    ['delete-keychain', path],
  ]);
});
