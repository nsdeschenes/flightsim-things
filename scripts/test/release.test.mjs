import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {test} from 'node:test';
import {parse} from 'yaml';
import {requireWindowsX64} from '../release-evidence.mjs';

const scripts = resolve('scripts');
const commit = 'a'.repeat(40);
function fixture(run) {
  const cwd = mkdtempSync(join(tmpdir(), 'flightsim-release-test-'));
  try {
    mkdirSync(join(cwd, 'packages/app'), {recursive: true});
    for (const file of ['package.json', 'packages/app/package.json']) {
      writeFileSync(
        join(cwd, file),
        JSON.stringify({
          name: file,
          version: '0.1.0',
          license: 'MIT',
          scripts: {build: 'echo build'},
        })
      );
    }
    run(cwd);
  } finally {
    rmSync(cwd, {recursive: true, force: true});
  }
}
function command(cwd, name, env = {}, expectedFailure) {
  const result = spawnSync(process.execPath, [join(scripts, name)], {
    cwd,
    env: {...process.env, ...env},
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, expectedFailure ? 1 : 0, result.stderr);
  if (expectedFailure) {
    assert.match(result.stderr, expectedFailure);
  }
  return result;
}

test('Craft bump synchronizes every manifest and retains metadata', () =>
  fixture(cwd => {
    command(cwd, 'bump-version.mjs', {CRAFT_NEW_VERSION: '1.2.3'});
    command(cwd, 'check-release-version.mjs', {VERSION: '1.2.3'});
    assert.deepEqual(JSON.parse(readFileSync(join(cwd, 'packages/app/package.json'))), {
      name: 'packages/app/package.json',
      version: '1.2.3',
      license: 'MIT',
      scripts: {build: 'echo build'},
    });
    for (const version of ['', 'v1.2.3', '01.2.3', '1.2.3-beta', '1.2', '1; echo bad']) {
      command(
        cwd,
        'bump-version.mjs',
        {CRAFT_NEW_VERSION: version},
        /Use a stable version without v/
      );
      assert.equal(JSON.parse(readFileSync(join(cwd, 'package.json'))).version, '1.2.3');
    }
    command(
      cwd,
      'check-release-version.mjs',
      {VERSION: '1.2.4'},
      /^AssertionError .*: package\.json must use 1\.2\.4/m
    );
    writeFileSync(join(cwd, 'packages/app/package.json'), '{"version":"0.1.0"}');
    command(
      cwd,
      'check-release-version.mjs',
      {VERSION: '1.2.3'},
      /packages\/app\/package\.json must use 1\.2\.3/
    );
  }));

const installers = [
  ['linux-arm64', 'linux', 'arm64', 'flightsim-things-0.1.0-linux-arm64.deb'],
  ['darwin-arm64', 'darwin', 'arm64', 'flightsim-things-0.1.0-macos-arm64.dmg'],
  ['win32-x64', 'win32', 'x64', 'flightsim-things-0.1.0-win32-x64.exe'],
];
function packageFixture(cwd) {
  return installers.map(([target, platform, arch, filename]) => {
    const directory = join(cwd, 'release/tested', target);
    mkdirSync(directory, {recursive: true});
    const bytes = `tested ${target} installer`;
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const report = {
      status: 'passed',
      commit,
      target,
      runtime: {platform, arch},
      installer: {filename, sha256},
    };
    const proof = join(directory, 'package-proof.json');
    writeFileSync(join(directory, filename), bytes);
    writeFileSync(proof, JSON.stringify(report));
    return {directory, proof, report, bytes};
  });
}
test('staging hashes full chunks and a partial final chunk', () =>
  fixture(cwd => {
    const [{directory, proof, report}] = packageFixture(cwd);
    const bytes = Buffer.alloc(128 * 1024 + 1, 0x42);
    bytes[bytes.length - 1] = 0xff;
    writeFileSync(join(directory, report.installer.filename), bytes);
    report.installer.sha256 = createHash('sha256').update(bytes).digest('hex');
    writeFileSync(proof, JSON.stringify(report));
    command(cwd, 'stage-release.mjs', {GITHUB_SHA: commit});
    command(cwd, 'verify-release-assets.mjs', {RELEASE_SHA: commit});
  }));

test('Windows architecture check follows the PE offset and rejects short reads', () =>
  fixture(cwd => {
    const path = join(cwd, 'app.exe');
    const bytes = Buffer.alloc(518);
    bytes.writeUInt32LE(512, 0x3c);
    bytes.writeUInt16LE(0x8664, 516);
    writeFileSync(path, bytes);
    requireWindowsX64(path);
    bytes.writeUInt16LE(0xaa64, 516);
    writeFileSync(path, bytes);
    assert.throws(() => requireWindowsX64(path), /x64 PE/);
    for (const length of [60, 517]) {
      writeFileSync(path, bytes.subarray(0, length));
      assert.throws(() => requireWindowsX64(path));
    }
  }));

test('staging and publication preserve the complete native tested installer set', () =>
  fixture(cwd => {
    const packages = packageFixture(cwd);
    command(cwd, 'stage-release.mjs', {GITHUB_SHA: commit});
    rmSync(join(cwd, 'release/tested'), {recursive: true});
    command(cwd, 'verify-release-assets.mjs', {RELEASE_SHA: commit});
    assert.deepEqual(
      JSON.parse(readFileSync(join(cwd, 'release/assets/package-proofs.json'), 'utf8')),
      packages.map(({report}) => report)
    );
    assert.deepEqual(
      readdirSync(join(cwd, 'release/assets')).sort(),
      [
        ...installers.map(([, , , filename]) => filename),
        'SHA256SUMS',
        'package-proofs.json',
      ].sort()
    );
    for (const {report, bytes} of packages) {
      assert.equal(
        readFileSync(join(cwd, 'release/assets', report.installer.filename), 'utf8'),
        bytes
      );
    }
    assert.equal(
      readFileSync(join(cwd, 'release/assets/SHA256SUMS'), 'utf8'),
      packages
        .map(({report}) => `${report.installer.sha256}  ${report.installer.filename}\n`)
        .join('')
    );
    command(
      cwd,
      'verify-release-assets.mjs',
      {RELEASE_SHA: 'abc'},
      /Require a full commit SHA/
    );
    command(
      cwd,
      'verify-release-assets.mjs',
      {RELEASE_SHA: 'b'.repeat(40)},
      /Proof commit must match/
    );
  }));
test('staging rejects failed, foreign or modified native proof records', () =>
  fixture(cwd => {
    const packages = packageFixture(cwd);
    for (const {proof, report} of packages) {
      for (const [patch, reason] of [
        [{status: 'failed'}, /Require a passed package proof/],
        [{commit: 'b'.repeat(40)}, /Proof commit must match/],
        [{target: 'wrong-target'}, /Proof target must match/],
        [{runtime: {...report.runtime, arch: 'wrong'}}, /Proof runtime must match/],
        [{runtime: {...report.runtime, platform: 'wrong'}}, /Proof runtime must match/],
        [{installer: {...report.installer, sha256: 'bad'}}, /Installer bytes must match/],
        [
          {installer: {...report.installer, filename: 'foreign'}},
          /Installer bytes must match/,
        ],
      ]) {
        writeFileSync(proof, JSON.stringify({...report, ...patch}));
        command(cwd, 'stage-release.mjs', {GITHUB_SHA: commit}, reason);
      }
      writeFileSync(proof, JSON.stringify(report));
    }
    command(cwd, 'stage-release.mjs', {GITHUB_SHA: 'abc'}, /Require a full commit SHA/);
  }));
for (const [target, , , filename] of installers) {
  test(`publication rejects missing, foreign, duplicate or modified ${target} proofs and assets`, () =>
    fixture(cwd => {
      const packages = packageFixture(cwd);
      command(cwd, 'stage-release.mjs', {GITHUB_SHA: commit});
      rmSync(join(cwd, 'release/tested'), {recursive: true});
      const reports = packages.map(({report}) => report);
      const index = reports.findIndex(report => report.target === target);
      const report = reports[index];
      const manifest = join(cwd, 'release/assets/package-proofs.json');
      const fail = reason =>
        command(cwd, 'verify-release-assets.mjs', {RELEASE_SHA: commit}, reason);
      for (const [patch, reason] of [
        [{status: 'failed'}, /Require a passed package proof/],
        [{commit: 'b'.repeat(40)}, /Proof commit must match/],
        [{target: 'wrong-target'}, /Require exactly one native proof/],
        [{runtime: {...report.runtime, arch: 'wrong'}}, /Proof runtime must match/],
        [{runtime: {...report.runtime, platform: 'wrong'}}, /Proof runtime must match/],
        [{installer: {...report.installer, sha256: 'bad'}}, /Installer bytes must match/],
        [
          {installer: {...report.installer, filename: 'foreign'}},
          /Installer bytes must match/,
        ],
      ]) {
        writeFileSync(
          manifest,
          JSON.stringify(reports.with(index, {...report, ...patch}))
        );
        fail(reason);
      }
      for (const invalid of [
        {},
        reports.filter(proof => proof.target !== target),
        [...reports, report],
        reports.with(index, reports[(index + 1) % reports.length]),
      ]) {
        writeFileSync(manifest, JSON.stringify(invalid));
        fail(
          Array.isArray(invalid)
            ? /Require exactly one native proof/
            : /Require a native proof array/
        );
      }
      rmSync(manifest);
      fail(/ENOENT.*package-proofs\.json/);
      writeFileSync(manifest, JSON.stringify(reports));
      const asset = join(cwd, 'release/assets', filename);
      writeFileSync(asset, 'changed installer');
      fail(/Installer bytes must match/);
      rmSync(asset);
      fail(/Require exactly one installer/);
      const {bytes} = packages[index];
      writeFileSync(asset, bytes);
      const foreign = join(cwd, 'release/assets', filename.replace('0.1.0', '0.2.0'));
      writeFileSync(foreign, bytes);
      fail(/Require exactly one installer/);
      rmSync(foreign);
      const extra = join(cwd, 'release/assets/extra.json');
      writeFileSync(extra, '{}');
      fail(/Require only the expected release assets/);
      rmSync(extra);
      const checksum = join(cwd, 'release/assets/SHA256SUMS');
      writeFileSync(checksum, 'forged');
      fail(/Checksums must match/);
      rmSync(checksum);
      fail(/Require only the expected release assets/);
    }));
}

for (const [target, , , filename] of installers) {
  test(`release rejects missing, duplicate, stale and changed ${target} artifacts`, () =>
    fixture(cwd => {
      const packages = packageFixture(cwd);
      const {directory, proof, report, bytes} = packages.find(
        ({report}) => report.target === target
      );
      const fail = reason =>
        command(cwd, 'stage-release.mjs', {GITHUB_SHA: commit}, reason);
      rmSync(proof);
      fail(/Require only the installer and its proof/);
      writeFileSync(proof, JSON.stringify(report));
      rmSync(join(directory, filename));
      fail(/Require exactly one installer/);
      writeFileSync(join(directory, filename), 'changed installer');
      fail(/Installer bytes must match/);
      writeFileSync(join(directory, filename), bytes);
      const duplicate = join(directory, filename.replace('0.1.0', '0.2.0'));
      writeFileSync(duplicate, bytes);
      fail(/Require exactly one installer/);
      rmSync(duplicate);
      rmSync(join(directory, filename));
      writeFileSync(duplicate, bytes);
      fail(/Require exactly one installer/);
      rmSync(directory, {recursive: true});
      fail(/Require exactly the full target set/);
    }));
}
test('release rejects an unexpected or duplicated target directory', () =>
  fixture(cwd => {
    packageFixture(cwd);
    mkdirSync(join(cwd, 'release/tested/duplicate-linux-arm64'));
    command(
      cwd,
      'stage-release.mjs',
      {GITHUB_SHA: commit},
      /Require exactly the full target set/
    );
  }));

function craftPattern(value) {
  const match = /^\/(.+)\/([a-z]*)$/s.exec(value);
  assert.ok(match, 'Expected a slash-delimited Craft pattern');
  return new RegExp(match[1], match[2]);
}

test('Craft patterns require both delimiters and respect regular expression flags', () => {
  assert.throws(() => craftPattern('/^SHA256SUMS$'), /slash-delimited/);
  assert.throws(() => craftPattern('^SHA256SUMS$/'), /slash-delimited/);
  assert.throws(() => craftPattern('/^SHA256SUMS$/xyz'), SyntaxError);
  assert.ok(craftPattern('/^sha256sums$/i').test('SHA256SUMS'));
});

test('Craft requires and publishes every registered target and its acceptance context', () => {
  const targets = JSON.parse(readFileSync(join(scripts, 'release-targets.json'), 'utf8'));
  assert.deepEqual(Object.keys(targets).sort(), [
    'darwin-arm64',
    'linux-arm64',
    'win32-x64',
  ]);
  const readYaml = path => parse(readFileSync(join(scripts, '..', path), 'utf8'));
  const craft = readYaml('.craft.yml');
  const {acceptance, stage} = readYaml('.github/workflows/desktop.yml').jobs;
  const {scripts: tooling} = readYaml('.github/workflows/scripts.yml').jobs;
  const contexts = Object.keys(targets).map(id =>
    acceptance.name.replace('${{ matrix.id }}', id)
  );
  assert.deepEqual(
    craft.statusProvider.config.contexts.toSorted(),
    [...contexts, stage.name, tooling.name].sort()
  );
  const required = craft.requireNames.map(craftPattern);
  const included = craftPattern(
    craft.targets.find(target => target.name === 'github').includeNames
  );
  const expected = [...installers.map(([, , , filename]) => filename), 'SHA256SUMS'];
  assert.equal(required.length, expected.length);
  for (const name of expected) {
    assert.equal(required.filter(pattern => pattern.test(name)).length, 1, name);
    assert.ok(included.test(name), name);
  }
  for (const name of [
    'package-proof.json',
    'package-proofs.json',
    'flightsim-things-0.1.0-linux-amd64.deb',
    'flightsim-things-0.1.0-win32-ia32.exe',
    'flightsim-things-0.1.0-macos-x64.dmg',
    'installer.exe.blockmap',
  ]) {
    assert.equal(
      required.some(pattern => pattern.test(name)),
      false,
      name
    );
    assert.equal(included.test(name), false, name);
  }
  for (const target of Object.values(targets)) {
    assert.ok(expected.includes(target.artifactName.replace('${version}', '0.1.0')));
  }
});
