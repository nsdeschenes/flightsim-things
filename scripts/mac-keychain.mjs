import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';

function security(...args) {
  const {status, stdout, stderr} = childProcess.spawnSync('security', args, {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(status, 0, `security ${args[0]} failed: ${stderr}`);
  return stdout;
}

function keychains(command) {
  return [...security(command, '-d', 'user').matchAll(/"([^"]+)"/g)].map(
    match => match[1]
  );
}

export async function withTestKeychain(directory, test) {
  assert.equal(
    process.env.GITHUB_ACTIONS,
    'true',
    'Only switch Keychains on the CI runner'
  );
  const [original] = keychains('default-keychain');
  const search = keychains('list-keychains');
  assert.ok(
    original && search.length,
    'Could not read the runner Keychain configuration'
  );
  const path = join(directory, 'probe.keychain-db');
  const password = randomBytes(32).toString('hex');
  security('create-keychain', '-p', password, path);
  try {
    security('list-keychains', '-d', 'user', '-s', path);
    security('default-keychain', '-d', 'user', '-s', path);
    security('unlock-keychain', '-p', password, path);
    await test(path);
  } finally {
    security('list-keychains', '-d', 'user', '-s', ...search);
    security('default-keychain', '-d', 'user', '-s', original);
    security('delete-keychain', path);
  }
}

function codeHash(app) {
  const {status, stderr} = childProcess.spawnSync(
    'codesign',
    ['-dv', '--verbose=4', app],
    {
      encoding: 'utf8',
    }
  );
  assert.equal(status, 0, 'Could not inspect signed app');
  const hash = stderr.match(/^CDHash=([a-f0-9]{40})$/im)?.[1];
  assert.ok(hash, 'Missing signed app code hash');
  return hash.toLowerCase();
}

export function keychainReader(path, previous, current) {
  const before = codeHash(previous);
  const after = codeHash(current);
  assert.notEqual(before, after, 'Require two distinct signed builds');
  // Inspect only ACL metadata in the disposable Keychain. Never request item data.
  const acl = security('dump-keychain', '-a', path).toLowerCase();
  assert.match(acl, /partition_id/, 'No Keychain partition recorded for the test');
  const partitions = acl.match(/cdhash:[a-f0-9]{40}/g) ?? [];
  if (
    partitions.includes(`cdhash:${before}`) &&
    !partitions.includes(`cdhash:${after}`)
  ) {
    return previous;
  }
  return current;
}
