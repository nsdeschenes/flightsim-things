import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {checksums, installerIdentity, verifyEvidence} from './release-evidence.mjs';
import {targets} from './release-targets.mjs';
const reports = JSON.parse(readFileSync('release/assets/package-proofs.json', 'utf8'));
assert.ok(Array.isArray(reports), 'Require a native proof array');
assert.deepEqual(
  reports.map(({target}) => target).sort(),
  Object.keys(targets).sort(),
  'Require exactly one native proof for every release target'
);
const installers = Object.keys(targets).map(id => {
  const installer = installerIdentity(id, 'release/assets');
  verifyEvidence(
    reports.find(({target}) => target === id),
    process.env.RELEASE_SHA,
    installer,
    id
  );
  return installer;
});
assert.deepEqual(
  readdirSync('release/assets').sort(),
  [
    ...installers.map(({filename}) => filename),
    'SHA256SUMS',
    'package-proofs.json',
  ].sort(),
  'Require only the expected release assets'
);
assert.equal(
  readFileSync('release/assets/SHA256SUMS', 'utf8'),
  checksums(installers),
  'Checksums must match the installers'
);
