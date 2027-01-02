import {mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {Effect, Exit, Scope} from 'effect';

import {expect, test, vi} from 'vitest';

import {compatibleLiveries, plannerChoices} from '@flightsim-things/contract/flights';
import {openDatabase} from '@flightsim-things/db';
import {databaseFixture} from './database-fixture.js';

import {createAddonLibrary, parseCommunityPath, parseSimulator} from './addons.js';
import {seedDemoLibrary} from './demo.js';

async function writePackage(
  root: string,
  folder: string,
  title: string,
  contentType = 'AIRCRAFT'
) {
  const directory = join(root, folder);
  await mkdir(directory, {recursive: true});
  await writeFile(
    join(directory, 'manifest.json'),
    JSON.stringify({
      title,
      creator: 'Test Creator',
      package_version: '1.2.3',
      content_type: contentType,
      dependencies: [{name: 'base-package', package_version: '1.0.0'}],
    })
  );
  return directory;
}

async function writeAircraftConfig(root: string, name: string, text: string) {
  const folder = join(root, 'SimObjects', 'AirPlanes', name);
  await mkdir(folder, {recursive: true});
  await writeFile(join(folder, 'aircraft.cfg'), text);
}

test('a standalone livery requires its declared aircraft container in the same scan', async () => {
  await using fixture = await databaseFixture();
  const community = join(fixture.directory, 'Community');
  const fbw = await writePackage(community, 'fbw', 'FlyByWire A32NX');
  const hke = await writePackage(community, 'hke', 'A320NEO HKE');
  await writeAircraftConfig(fbw, 'FlyByWire_A320_NEO', '[VERSION]');
  await writeAircraftConfig(
    hke,
    'HKE',
    '[VARIATION]\nbase_container = "..\\Asobo_A320_NEO"'
  );
  const library = createAddonLibrary(fixture.database);
  await Effect.runPromise(library.saveCommunityPath('msfs2020', community));
  const scan = async () =>
    plannerChoices((await Effect.runPromise(library.scan('msfs2020'))).inventory);
  expect(await scan()).toMatchObject({aircraft: [], liveries: []});

  const stock = await writePackage(community, 'stock', 'A320neo');
  await writeAircraftConfig(stock, 'ASOBO_A320_NEO', '[VERSION]');
  const paint = await writePackage(community, 'fbw-paint', 'A320NEO Blue');
  await writeAircraftConfig(
    paint,
    'Blue',
    '[variation]\nBASE_CONTAINER=../flybywire_a320_neo'
  );
  const {aircraft, liveries} = await scan();
  expect(aircraft.map(item => item.folderName)).toEqual(['stock', 'fbw']);
  expect(
    aircraft.map(plane =>
      compatibleLiveries(plane, liveries).map(item => item.folderName)
    )
  ).toEqual([['hke'], ['fbw-paint']]);
});

test('MSFS 2024 liveries use the base aircraft from the LIVERY section', async () => {
  await using fixture = await databaseFixture();
  const community = join(fixture.directory, 'Community2024');
  const stock = await writePackage(community, 'stock', 'A320neo');
  const other = await writePackage(community, 'other', 'Another A320neo');
  const paint = await writePackage(community, 'paint', 'A320neo Blue', 'LIVERY');
  await writeAircraftConfig(stock, 'Asobo_A320_NEO', '[VERSION]');
  await writeAircraftConfig(other, 'Other_A320_NEO', '[VERSION]');
  await writeAircraftConfig(
    paint,
    'Blue',
    '[LIVERY]\r\nbase_container = "..\\Asobo_A320_NEO" ; stock only'
  );
  const library = createAddonLibrary(fixture.database);
  await Effect.runPromise(library.saveCommunityPath('msfs2024', community));
  const {inventory} = await Effect.runPromise(library.scan('msfs2024'));
  const {aircraft, liveries} = plannerChoices(inventory);
  expect(liveries[0].aircraftContainers).toEqual(['asobo_a320_neo']);
  expect(aircraft.map(item => item.folderName)).toEqual(['stock']);
});

test('the planner distinguishes standalone variations from aircraft with bundled liveries', async () => {
  await using fixture = await databaseFixture();
  const community = join(fixture.directory, 'Community');
  const aircraft = await writePackage(community, 'base', 'A320neo');
  const livery = await writePackage(community, 'paint', 'A320NEO HKE');
  const variation = '[VARIATION]\r\nbase_container = "..\\A320_NEO" ; parent';
  await writeAircraftConfig(aircraft, 'A320_NEO', '[VARIATION]\nbase_container = ""');
  await writeAircraftConfig(aircraft, 'A320_FACTORY', variation);
  await writeAircraftConfig(
    livery,
    'A320_NEO_HKE_ALT',
    '[VARIATION]\nbase_container=../Other_A320'
  );
  await writeAircraftConfig(livery, 'A320_NEO_HKE', variation);
  const library = createAddonLibrary(fixture.database);
  await Effect.runPromise(library.saveCommunityPath('msfs2020', community));
  const {inventory} = await Effect.runPromise(library.scan('msfs2020'));
  const choices = plannerChoices(inventory);
  expect(choices.liveries.map(item => item.name)).toEqual(['A320NEO HKE']);
  expect(choices.aircraft.map(item => item.name)).toEqual(['A320neo']);
});

test('scans real packages and links, persists metadata and reconciles each simulator independently', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-addons-'));
  const community = join(directory, 'Community');
  const communityLink = join(directory, 'Community-linked');
  const databasePath = join(directory, 'inventory.sqlite');
  let database;
  let scope = Scope.makeUnsafe();
  try {
    await mkdir(community);
    await symlink(
      community,
      communityLink,
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    await writePackage(community, 'aircraft', 'Sample Aircraft');
    const linked = await writePackage(directory, 'linked-airport', 'Linked Airport');
    await symlink(
      linked,
      join(community, 'airport-link'),
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    await mkdir(join(community, 'broken'));
    await writeFile(join(community, 'broken', 'manifest.json'), '{');
    await mkdir(join(community, 'missing-manifest'));
    await mkdir(join(community, 'invalid-manifest'));
    await writeFile(join(community, 'invalid-manifest', 'manifest.json'), '[]');
    await mkdir(join(community, 'missing-title'));
    await writeFile(join(community, 'missing-title', 'manifest.json'), '{}');
    await writeFile(join(community, 'readme.txt'), 'Not a package');
    await symlink(
      join(directory, 'missing'),
      join(community, 'broken-link'),
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    if (process.platform !== 'win32') {
      await symlink('readme.txt', join(community, 'file-link'));
    }
    database = await Effect.runPromise(
      openDatabase(databasePath).pipe(Effect.provideService(Scope.Scope, scope))
    );
    const library = createAddonLibrary(database);
    await Effect.runPromise(library.saveCommunityPath('msfs2020', community));
    await Effect.runPromise(library.saveCommunityPath('msfs2024', communityLink));
    const first = await Effect.runPromise(library.scan('msfs2020'));
    expect(first.inventory.addons).toEqual([
      {
        simulator: 'msfs2020',
        folderName: 'airport-link',
        folderPath: join(community, 'airport-link'),
        name: 'Linked Airport',
        version: '1.2.3',
        creator: 'Test Creator',
        contentType: 'AIRCRAFT',
        aircraftContainers: null,
      },
      {
        simulator: 'msfs2020',
        folderName: 'aircraft',
        folderPath: join(community, 'aircraft'),
        name: 'Sample Aircraft',
        version: '1.2.3',
        creator: 'Test Creator',
        contentType: 'AIRCRAFT',
        aircraftContainers: null,
      },
      {
        simulator: 'msfs2020',
        folderName: 'missing-title',
        folderPath: join(community, 'missing-title'),
        name: 'missing-title',
        version: null,
        creator: null,
        contentType: null,
        aircraftContainers: null,
      },
    ]);
    expect(
      await database.db.all('SELECT manifestJson FROM addons ORDER BY name')
    ).toEqual([
      {manifestJson: await readFile(join(linked, 'manifest.json'), 'utf8')},
      {
        manifestJson: await readFile(
          join(community, 'aircraft', 'manifest.json'),
          'utf8'
        ),
      },
      {manifestJson: '{}'},
    ]);
    expect(first.warnings.map(warning => warning.folderName)).toEqual([
      'broken',
      'broken-link',
      'invalid-manifest',
      'missing-manifest',
    ]);
    expect(first.inventory.scannedPath).toBe(community);
    expect(first.inventory.scannedAt).toEqual(expect.any(String));
    expect((await Effect.runPromise(library.scan('msfs2020'))).inventory.addons).toEqual(
      first.inventory.addons
    );
    await Effect.runPromise(library.scan('msfs2024'));
    await rm(join(community, 'airport-link'));
    await writePackage(community, 'aircraft', 'Updated Aircraft');
    await Effect.runPromise(library.scan('msfs2020'));
    await Effect.runPromise(Scope.close(scope, Exit.void));
    scope = Scope.makeUnsafe();
    database = await Effect.runPromise(
      openDatabase(databasePath).pipe(Effect.provideService(Scope.Scope, scope))
    );
    const [msfs2020, msfs2024] = await Effect.runPromise(database.getLibrary());
    expect(msfs2020.communityPath).toBe(community);
    expect(msfs2024.communityPath).toBe(communityLink);
    expect(msfs2020.addons.map(addon => addon.name)).toEqual([
      'Updated Aircraft',
      'missing-title',
    ]);
    expect(msfs2024.addons.map(addon => addon.name)).toEqual([
      'Linked Airport',
      'Sample Aircraft',
      'missing-title',
    ]);
    expect(
      await database.db.get(
        "SELECT manifestJson FROM addons WHERE simulator = 'msfs2020' AND folderName = 'aircraft'"
      )
    ).toEqual({
      manifestJson: await readFile(join(community, 'aircraft', 'manifest.json'), 'utf8'),
    });
    await rm(join(community, 'aircraft'), {recursive: true});
    await rm(join(community, 'missing-title'), {recursive: true});
    const empty = await Effect.runPromise(createAddonLibrary(database).scan('msfs2020'));
    expect(empty.inventory.addons).toEqual([]);
    expect(
      (await Effect.runPromise(database.getInventory('msfs2024'))).addons.map(
        addon => addon.name
      )
    ).toEqual(['Linked Airport', 'Sample Aircraft', 'missing-title']);
  } finally {
    await Effect.runPromise(Scope.close(scope, Exit.void));
    await rm(directory, {recursive: true, force: true});
  }
});

test('demo startup and rescans check saved paths without loading the full inventory', async () => {
  await using fixture = await databaseFixture();
  const {database, directory} = fixture;
  await Effect.runPromise(database.saveCommunityPath('msfs2020', directory));
  const getInventory = vi.spyOn(database, 'getInventory');

  await Effect.runPromise(seedDemoLibrary(database));
  expect(await Effect.runPromise(database.getCommunityPath('msfs2020'))).toBe(directory);
  const {inventory} = await Effect.runPromise(
    createAddonLibrary(database).scan('msfs2024')
  );
  expect(inventory.addons.length).toBeGreaterThan(0);
  expect(getInventory).not.toHaveBeenCalled();
});

test('failed scans preserve the previous inventory and queued operations recover', async () => {
  await using fixture = await databaseFixture();
  const {directory, database} = fixture;
  const community = join(directory, 'Community');
  await writePackage(community, 'aircraft', 'Saved Aircraft');
  const library = createAddonLibrary(database);
  await expect(Effect.runPromise(library.scan('msfs2020'))).rejects.toThrow(
    'Save a Packages or Community folder path'
  );
  await Effect.runPromise(library.saveCommunityPath('msfs2020', community));
  const {inventory: previous} = await Effect.runPromise(library.scan('msfs2020'));
  expect(await Effect.runPromise(database.getInventory('msfs2020'))).toEqual(previous);
  const missing = join(directory, 'missing');
  await Effect.runPromise(library.saveCommunityPath('msfs2020', missing));
  await expect(Effect.runPromise(library.scan('msfs2020'))).rejects.toThrow(
    'Could not read package folder'
  );
  expect(await Effect.runPromise(database.getInventory('msfs2020'))).toEqual({
    ...previous,
    communityPath: missing,
  });
  await writeFile(join(directory, 'not-a-directory'), 'file');
  await Effect.runPromise(
    library.saveCommunityPath('msfs2020', join(directory, 'not-a-directory'))
  );
  await expect(Effect.runPromise(library.scan('msfs2020'))).rejects.toThrow(
    'Could not read package folder'
  );
  const save = Effect.runPromise(library.saveCommunityPath('msfs2020', community));
  const scan = Effect.runPromise(library.scan('msfs2020'));
  await save;
  expect((await scan).inventory.addons.map(addon => addon.name)).toEqual([
    'Saved Aircraft',
  ]);
});

test('validates simulator and absolute paths at the IPC boundary', () => {
  expect(parseSimulator('msfs2024')).toBe('msfs2024');
  expect(parseCommunityPath(join(tmpdir(), 'Community folder'))).toBe(
    join(tmpdir(), 'Community folder')
  );
  for (const value of [null, {}, '2020', 'msfs2025']) {
    expect(() => parseSimulator(value)).toThrow('Choose a supported simulator');
  }
  for (const value of [null, {}, '', '  ', 'relative/path', '/path\0hidden']) {
    expect(() => parseCommunityPath(value)).toThrow(
      'Enter an absolute Packages or Community folder path'
    );
  }
});

test.each([
  {
    simulator: 'msfs2020' as const,
    sources: ['Community', 'Official/Steam', 'Official/OneStore', 'Official'],
    excluded: ['Community2024', 'Official2024', 'Official2020', 'StreamedPackages'],
  },
  {
    simulator: 'msfs2024' as const,
    sources: [
      'Community2024',
      'Community',
      'Official2024/Steam',
      'Official2024/OneStore',
      'Official2024',
      'Official2020/Steam',
      'Official2020/OneStore',
      'Official2020',
    ],
    excluded: ['Official/Steam', 'StreamedPackages'],
  },
])(
  'scans $simulator package sources in order from a custom root and its Community leaf',
  async ({simulator, sources, excluded}) => {
    await using fixture = await databaseFixture();
    const {directory, database} = fixture;
    const root = join(directory, 'Custom installed packages');
    for (const [index, source] of sources.entries()) {
      await writePackage(
        join(root, source),
        index === 0 ? 'Override' : 'override',
        source
      );
      const unique = await writePackage(join(root, source), `unique-${index}`, source);
      await writeFile(
        join(unique, 'manifest.json'),
        JSON.stringify({title: `Unique ${index}`, content_type: 'SCENERY'})
      );
      if (source.startsWith('Community')) {
        await writeFile(join(unique, 'layout.json'), '{"content":[]}');
      }
    }
    for (const source of excluded) {
      await writePackage(join(root, source), 'excluded', 'Excluded package');
    }
    const library = createAddonLibrary(database);
    for (const selected of [root, join(root, sources[0])]) {
      await Effect.runPromise(library.saveCommunityPath(simulator, selected));
      const scanned = await Effect.runPromise(library.scan(simulator));
      expect(scanned.inventory.addons.map(addon => addon.folderName).sort()).toEqual([
        'Override',
        ...sources.map((_source, index) => `unique-${index}`),
      ]);
      expect(
        scanned.inventory.addons.find(addon => addon.folderName === 'Override')
      ).toMatchObject({
        name: sources[0],
        folderPath: join(root, sources[0], 'Override'),
      });
      expect(scanned.warnings).toEqual([]);
      expect(scanned.inventory.scannedPath).toBe(selected);
    }
    for (const [index, source] of sources.entries()) {
      const folder = index === 0 ? 'Override' : 'override';
      const scanned = await Effect.runPromise(library.scan(simulator));
      expect(
        scanned.inventory.addons.find(
          addon => addon.folderName.toLowerCase() === 'override'
        )
      ).toMatchObject({
        name: source,
        folderPath: join(root, source, folder),
      });
      await rm(join(root, source, folder), {recursive: true});
    }
  }
);

test('falls back from malformed overrides, accepts sparse manifests, and preserves inventory after source failure', async () => {
  await using fixture = await databaseFixture();
  const {directory, database} = fixture;
  const root = join(directory, 'Packages');
  const community = join(root, 'Community');
  const official = join(root, 'Official', 'Steam');
  await writePackage(community, 'Override', 'Community override');
  await writeFile(join(community, 'Override', 'manifest.json'), '[');
  const downloaded = await writePackage(official, 'override', 'Downloaded airport');
  await writeFile(
    join(downloaded, 'manifest.json'),
    JSON.stringify({
      title: ' ',
      content_type: 'SCENERY',
      creator: 42,
      package_version: [],
    })
  );
  await writeFile(join(downloaded, 'layout.json'), '{');
  const library = createAddonLibrary(database);
  await Effect.runPromise(library.saveCommunityPath('msfs2020', community));
  const scanned = await Effect.runPromise(library.scan('msfs2020'));
  expect(scanned.inventory.addons).toEqual([
    {
      simulator: 'msfs2020',
      folderName: 'override',
      folderPath: downloaded,
      name: 'override',
      version: null,
      creator: null,
      contentType: 'SCENERY',
      aircraftContainers: null,
    },
  ]);
  expect(await database.db.get('SELECT manifestJson FROM addons')).toEqual({
    manifestJson: await readFile(join(downloaded, 'manifest.json'), 'utf8'),
  });
  expect(scanned.inventory.airports).toEqual([]);
  expect(scanned.warnings.map(warning => warning.folderName)).toEqual(['Override']);
  await rm(official, {recursive: true});
  await writeFile(official, 'unreadable source');
  await expect(Effect.runPromise(library.scan('msfs2020'))).rejects.toThrow(
    'Could not read package folder'
  );
  expect(await Effect.runPromise(database.getInventory('msfs2020'))).toEqual(
    scanned.inventory
  );
  await rm(community, {recursive: true});
  await expect(Effect.runPromise(library.scan('msfs2020'))).rejects.toThrow(
    'Could not read package folder'
  );
  expect(await Effect.runPromise(database.getInventory('msfs2020'))).toEqual(
    scanned.inventory
  );
});

test('keeps custom Community containers and refuses a Packages root belonging only to another simulator', async () => {
  await using fixture = await databaseFixture();
  const {directory, database} = fixture;
  const custom = join(directory, 'My addons');
  await writePackage(custom, 'custom-package', 'Custom package');
  await writePackage(custom, 'Official', 'Package named Official');
  const library = createAddonLibrary(database);
  await Effect.runPromise(library.saveCommunityPath('msfs2020', custom));
  const scanned = await Effect.runPromise(library.scan('msfs2020'));
  expect(scanned.inventory.addons.map(addon => addon.name)).toEqual([
    'Custom package',
    'Package named Official',
  ]);
  const wrongRoot = join(directory, 'Wrong simulator');
  await writePackage(join(wrongRoot, 'Official2024'), 'other-package', 'Other package');
  await Effect.runPromise(library.saveCommunityPath('msfs2020', wrongRoot));
  await expect(Effect.runPromise(library.scan('msfs2020'))).rejects.toThrow(
    'No package folders for msfs2020'
  );
  expect(await Effect.runPromise(database.getInventory('msfs2020'))).toEqual({
    ...scanned.inventory,
    communityPath: wrongRoot,
  });
  const mixed = join(directory, 'Packages');
  await writePackage(join(mixed, 'Community'), 'local', 'Local package');
  await symlink(
    join(directory, 'missing'),
    join(mixed, 'Official2024'),
    process.platform === 'win32' ? 'junction' : 'dir'
  );
  await Effect.runPromise(library.saveCommunityPath('msfs2020', mixed));
  const result = await Effect.runPromise(library.scan('msfs2020'));
  expect(result.inventory.addons.map(addon => addon.name)).toEqual(['Local package']);

  const standalone = join(directory, 'Standalone');
  await writePackage(standalone, 'Official2024', 'Standalone package');
  await Effect.runPromise(library.saveCommunityPath('msfs2020', standalone));
  const initial = await Effect.runPromise(library.scan('msfs2020'));
  expect(initial.inventory.addons.map(addon => addon.name)).toEqual([
    'Standalone package',
  ]);
  await mkdir(join(standalone, 'Community'));
  const rescanned = await Effect.runPromise(library.scan('msfs2020'));
  expect(rescanned.inventory.addons).toEqual(initial.inventory.addons);
});
