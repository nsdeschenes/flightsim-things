import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {closeSync, openSync, readFileSync, readdirSync, readSync} from 'node:fs';
import {join} from 'node:path';
import {checkVersions} from './release-version.mjs';
import {releaseTarget, targets} from './release-targets.mjs';
function digest(path) {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(64 * 1024);
  const file = openSync(path, 'r');
  try {
    let count;
    while ((count = readSync(file, buffer)) > 0) {
      hash.update(buffer.subarray(0, count));
    }
    return hash.digest('hex');
  } finally {
    closeSync(file);
  }
}

export function requireWindowsX64(path) {
  const file = openSync(path, 'r');
  try {
    const offset = Buffer.alloc(4);
    const machine = Buffer.alloc(2);
    assert.equal(readSync(file, offset, {position: 0x3c}), offset.length);
    // The COFF machine field follows the four-byte PE signature.
    const position = offset.readUInt32LE() + 4;
    assert.equal(readSync(file, machine, {position}), machine.length);
    assert.equal(machine.readUInt16LE(), 0x8664, 'Require an x64 PE executable');
  } finally {
    closeSync(file);
  }
}

export function installerIdentity(id, directory = 'release') {
  const target = releaseTarget(id);
  const filename = target.artifactName.replace('${version}', checkVersions());
  assert.deepEqual(
    readdirSync(directory).filter(name => name.endsWith(`.${target.format}`)),
    [filename],
    'Require exactly one installer for this version and target'
  );
  return {filename, sha256: digest(join(directory, filename))};
}
export function requireCommit(commit) {
  assert.match(commit ?? '', /^[a-f0-9]{40}$/, 'Require a full commit SHA');
  return commit;
}
export function verifyEvidence(report, commit, installer, target) {
  releaseTarget(target);
  assert.equal(report.status, 'passed', 'Require a passed package proof');
  assert.equal(report.commit, requireCommit(commit), 'Proof commit must match');
  assert.equal(report.target, target, 'Proof target must match');
  assert.deepEqual(
    report.runtime,
    {
      platform: targets[target].platform,
      arch: targets[target].arch,
    },
    'Proof runtime must match'
  );
  assert.deepEqual(
    report.installer,
    installer,
    'Installer bytes must match the tested package'
  );
}
export function verifiedInstallers(commit) {
  assert.deepEqual(
    readdirSync('release/tested').sort(),
    Object.keys(targets).sort(),
    'Require exactly the full target set'
  );
  return Object.keys(targets).map(id => {
    const directory = join('release/tested', id);
    const installer = installerIdentity(id, directory);
    assert.deepEqual(
      readdirSync(directory).sort(),
      [installer.filename, 'package-proof.json'].sort(),
      'Require only the installer and its proof'
    );
    const report = JSON.parse(
      readFileSync(join(directory, 'package-proof.json'), 'utf8')
    );
    verifyEvidence(report, commit, installer, id);
    return {...installer, directory, report};
  });
}
export const checksums = installers =>
  installers.map(({filename, sha256}) => `${sha256}  ${filename}\n`).join('');
