import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {_electron as electron} from '@playwright/test';
import {keychainReader, withTestKeychain} from './mac-keychain.mjs';
import {macSigning} from './mac-signing.mjs';
import {installerIdentity, requireCommit} from './release-evidence.mjs';
import {releaseTarget} from './release-targets.mjs';

function verifyMacApp(path, requirement) {
  execFileSync('codesign', ['--verify', '--deep', '--strict', path]);
  execFileSync('codesign', ['--verify', `-R=${requirement}`, path]);
}

function macBuildVersion(path) {
  return execFileSync(
    'plutil',
    ['-extract', 'CFBundleVersion', 'raw', join(path, 'Contents/Info.plist')],
    {encoding: 'utf8'}
  ).trim();
}

async function runApp(executablePath, profile, check) {
  const app = await electron.launch({
    executablePath,
    args: [
      `--user-data-dir=${profile}`,
      ...(process.env.SMOKE_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    ],
    timeout: 30000,
  });
  let timedOut = false;
  const watchdog = setTimeout(() => {
    timedOut = true;
    console.error('Installed app stopped responding during the package smoke test');
    app.process().kill('SIGKILL');
  }, 60000);
  try {
    const page = await app.firstWindow();
    await page.getByRole('heading', {name: 'Flightsim Things'}).waitFor();
    await page.getByRole('status').filter({hasText: 'Database connected'}).waitFor();
    await checkIsolation(page);
    await check?.(app, page);
  } finally {
    await app.close().finally(() => clearTimeout(watchdog));
  }
  assert.equal(timedOut, false, 'Installed app did not close within the time limit');
}

async function saveTestKey(app, page) {
  assert.equal(
    await app.evaluate(({app}) => app.commandLine.hasSwitch('use-mock-keychain')),
    false
  );
  console.log('Saving a test key in the first signed build');
  assert.deepEqual(
    await page.evaluate(() => window.desktop.saveOpenAipKey('ci-keychain-probe')),
    {saved: true}
  );
}

async function readTestKey(app) {
  console.log('Checking real Keychain decryption after relaunch');
  const matches = await app.evaluate(({app, safeStorage}) => {
    const {readFileSync} = process.getBuiltinModule('node:fs');
    const {join} = process.getBuiltinModule('node:path');
    const encrypted = readFileSync(join(app.getPath('userData'), 'openaip-key.enc'));
    return (
      !app.commandLine.hasSwitch('use-mock-keychain') &&
      safeStorage.decryptString(encrypted) === 'ci-keychain-probe'
    );
  });
  assert.equal(matches, true, 'The authorized build must read the persisted test key');
}

async function checkUpdatedSettings(page) {
  console.log('Checking saved status and removal in the updated build');
  await page.getByRole('link', {name: 'Settings', exact: true}).click();
  const settings = page.getByRole('region', {name: 'OpenAIP settings'});
  await settings.getByText('An OpenAIP API key is saved.').waitFor();
  assert.equal(await settings.getByLabel('OpenAIP API key').inputValue(), '');
  await settings.getByRole('button', {name: 'Remove saved key'}).click();
  await settings.getByText('No API key is saved.').waitFor();
}

async function checkIsolation(page) {
  assert.deepEqual(
    await page.evaluate(() => ({
      require: typeof Reflect.get(window, 'require'),
      process: typeof Reflect.get(window, 'process'),
    })),
    {require: 'undefined', process: 'undefined'}
  );
}

rmSync('release/package-proof.json', {force: true});
const commit = requireCommit(
  process.env.GITHUB_SHA ??
    execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim()
);
assert.equal(
  readFileSync(process.env.BUILD_COMMIT_FILE ?? 'release-build.commit', 'utf8').trim(),
  commit,
  'Package the same-commit shared build'
);
const target = releaseTarget();
assert.equal(process.arch, target.arch, 'Run the package natively');
assert.equal(process.platform, target.platform, 'Run the package on its target OS');
const installer = installerIdentity(target.id);
const directory = mkdtempSync(join(tmpdir(), 'flightsim-package-'));
const profile = join(directory, 'profile');
const previous = process.env.MACOS_PREVIOUS_APP;
try {
  let appDirectory;
  let executablePath;
  let resourcesDirectory;
  if (target.platform === 'linux') {
    assert.equal(
      execFileSync('dpkg-deb', ['-f', `release/${installer.filename}`, 'Architecture'], {
        encoding: 'utf8',
      }).trim(),
      'arm64'
    );
    execFileSync('dpkg-deb', ['-x', `release/${installer.filename}`, directory]);
    appDirectory = join(directory, 'opt/Flightsim Things');
    resourcesDirectory = join(appDirectory, 'resources');
    executablePath = resolve(appDirectory, 'flightsim-things');
  } else if (target.platform === 'darwin') {
    const mount = join(directory, 'mounted');
    mkdirSync(mount);
    execFileSync('hdiutil', [
      'attach',
      resolve('release', installer.filename),
      '-readonly',
      '-nobrowse',
      '-mountpoint',
      mount,
    ]);
    try {
      appDirectory = join(directory, 'Flightsim Things.app');
      cpSync(join(mount, 'Flightsim Things.app'), appDirectory, {
        recursive: true,
        verbatimSymlinks: true,
      });
    } finally {
      execFileSync('hdiutil', ['detach', mount]);
    }
    const {requirement} = macSigning(process.env);
    if (requirement) {
      verifyMacApp(appDirectory, requirement);
    }
    if (previous) {
      assert.ok(requirement, 'Require a pinned certificate for the Keychain test');
      verifyMacApp(previous, requirement);
      assert.notEqual(macBuildVersion(previous), macBuildVersion(appDirectory));
    }
    resourcesDirectory = join(appDirectory, 'Contents/Resources');
    executablePath = join(appDirectory, 'Contents/MacOS/Flightsim Things');
    assert.equal(
      execFileSync('lipo', ['-archs', executablePath], {encoding: 'utf8'}).trim(),
      target.arch
    );
  } else {
    appDirectory = join(directory, 'installed app');
    execFileSync(
      resolve('release', installer.filename),
      ['/S', '/currentuser', `/D=${appDirectory}`],
      {
        timeout: 120000,
        windowsVerbatimArguments: true,
      }
    );
    resourcesDirectory = join(appDirectory, 'resources');
    executablePath = join(appDirectory, 'Flightsim Things.exe');
    const binary = readFileSync(executablePath);
    assert.equal(
      binary.readUInt16LE(binary.readUInt32LE(0x3c) + 4),
      0x8664,
      'Require an x64 PE executable'
    );
  }

  assert.equal(
    readFileSync(join(resourcesDirectory, 'LICENSE'), 'utf8'),
    readFileSync('LICENSE', 'utf8')
  );
  if (target.platform === 'darwin' && previous) {
    await withTestKeychain(directory, async keychain => {
      const first = join(previous, 'Contents/MacOS/Flightsim Things');
      await runApp(first, profile, saveTestKey);
      const reader = keychainReader(keychain, previous, appDirectory);
      if (reader === previous) {
        console.log(
          '::warning::Keychain access is tied to the first build. Updates may require approval to use saved keys.'
        );
        await runApp(first, profile, readTestKey);
      }
      console.log('Launching the updated app from the DMG');
      await runApp(executablePath, profile, async (app, page) => {
        if (reader === appDirectory) {
          await readTestKey(app);
        }
        await checkUpdatedSettings(page);
      });
    });
  } else {
    await runApp(executablePath, profile);
  }
  writeFileSync(
    'release/package-proof.json',
    JSON.stringify(
      {
        status: 'passed',
        commit,
        target: target.id,
        runtime: {platform: process.platform, arch: process.arch},
        installer,
      },
      null,
      2
    ) + '\n'
  );
} finally {
  rmSync(directory, {recursive: true, force: true});
}
