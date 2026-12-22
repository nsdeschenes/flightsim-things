import {mkdir, mkdtemp, rm, stat, symlink, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

import {test, expect, _electron as electron, type Page} from '@playwright/test';

function launchDesktop(directory: string) {
  return electron.launch({
    executablePath: createRequire(resolve('packages/electron/package.json'))('electron'),
    args: [
      resolve('packages/electron'),
      ...(test.info().project.name === 'development' ? ['--dev'] : []),
      `--user-data-dir=${directory}`,
      ...(process.env.SMOKE_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    ],
  });
}

async function expectInventoryCell(
  page: Page,
  name: string,
  route: 'Library' | 'Scenery' = 'Library'
) {
  await page.getByRole('link', {name: route, exact: true}).click();
  await expect(page.getByRole('cell', {name, exact: true}).first()).toBeVisible();
  await page.getByRole('link', {name: 'Settings', exact: true}).click();
}

test('Settings shows and removes key records without accessing secure storage', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-settings-'));
  try {
    await writeFile(join(directory, 'openai-key.enc'), 'unreadable encrypted bytes');
    const app = await launchDesktop(directory);
    try {
      const accesses = await app.evaluateHandle(({safeStorage}) => {
        const calls: string[] = [];
        const unexpected = () => {
          calls.push('secure storage');
          throw new Error('Unexpected secure storage access');
        };
        safeStorage.isEncryptionAvailable = unexpected;
        safeStorage.encryptString = unexpected;
        safeStorage.decryptString = unexpected;
        return calls;
      });
      const page = await app.firstWindow();
      const settings = page.getByRole('link', {name: 'Settings', exact: true});
      await settings.hover();
      await settings.click();
      const openAi = page.getByRole('region', {name: 'OpenAI settings'});
      const openAip = page.getByRole('region', {name: 'OpenAIP settings'});
      await expect(openAi.getByText('An OpenAI API key is saved.')).toBeVisible();
      await expect(openAi.getByLabel('OpenAI API key')).toHaveValue('');
      await expect(openAip.getByText('No API key is saved.')).toBeVisible();
      await openAi.getByRole('button', {name: 'Remove saved key'}).click();
      await expect(openAi.getByText('No API key is saved.')).toBeVisible();
      expect(await accesses.jsonValue()).toEqual([]);
    } finally {
      await app.close();
    }
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test('desktop scans and persists simulator inventories through the isolated preload', async () => {
  test.setTimeout(60_000);
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-desktop-'));
  try {
    const community2020 = join(directory, 'Community 2020');
    const packages2024 = join(directory, 'MSFS 2024 Packages');
    const community2024 = join(packages2024, 'Community');
    const aircraft = join(directory, 'Linked Aircraft');
    await mkdir(aircraft);
    await writeFile(
      join(aircraft, 'manifest.json'),
      JSON.stringify({
        title: 'Desktop Aircraft',
        creator: 'Desktop Test',
        package_version: '2.0.0',
      })
    );
    await mkdir(community2020);
    await symlink(
      aircraft,
      join(community2020, 'sample-addon'),
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    await mkdir(join(community2024, 'sample-addon', 'scenery'), {recursive: true});
    await writeFile(
      join(community2024, 'sample-addon', 'layout.json'),
      JSON.stringify({content: [{path: 'scenery/airport.xml'}]})
    );
    await writeFile(
      join(community2024, 'sample-addon', 'scenery/airport.xml'),
      '<FSData><Airport ident="KAAA" name="Scanned airport" /></FSData>'
    );
    await writeFile(
      join(community2024, 'sample-addon', 'manifest.json'),
      JSON.stringify({
        title: 'Desktop Airport',
        content_type: 'SCENERY',
        creator: 'Desktop Test',
        package_version: '2.0.0',
      })
    );
    const downloadedScenery = join(packages2024, 'Official2024', 'OneStore');
    for (const [root, folder, title] of [
      [join(packages2024, 'Community2024'), 'zulu-scenery', 'Zulu scenery'],
      [downloadedScenery, 'alpha-scenery', 'Alpha scenery'],
    ]) {
      await mkdir(join(root, folder), {recursive: true});
      await writeFile(
        join(root, folder, 'manifest.json'),
        JSON.stringify({title, content_type: 'SCENERY'})
      );
    }
    await writeFile(
      join(downloadedScenery, 'alpha-scenery', 'layout.json'),
      JSON.stringify({content: [{path: 'scenery/compiled.bgl'}]})
    );
    await mkdir(join(community2020, 'broken-addon'));
    await writeFile(join(community2020, 'broken-addon', 'manifest.json'), '{');
    const launch = async () => {
      const launched = await launchDesktop(directory);
      await launched.evaluate(async ({safeStorage}) => {
        const {createCipheriv, createDecipheriv, randomBytes} =
          process.getBuiltinModule('node:crypto');
        const testKey = Buffer.alloc(32, 7);
        safeStorage.isEncryptionAvailable = () => true;
        safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
        safeStorage.encryptString = value => {
          const iv = randomBytes(12);
          const cipher = createCipheriv('aes-256-gcm', testKey, iv);
          const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
          return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
        };
        safeStorage.decryptString = value => {
          const decipher = createDecipheriv(
            'aes-256-gcm',
            testKey,
            value.subarray(0, 12)
          );
          decipher.setAuthTag(value.subarray(12, 28));
          return Buffer.concat([
            decipher.update(value.subarray(28)),
            decipher.final(),
          ]).toString('utf8');
        };
      });
      const window = await launched.firstWindow();
      await expect(window.getByRole('status')).toHaveText('Database connected');
      await window.reload();
      return launched;
    };
    let app = await launch();
    try {
      const page = await app.firstWindow();
      const rendererErrors: string[] = [];
      page.on('pageerror', error => rendererErrors.push(error.message));
      page.on('console', message => {
        if (message.text().includes('Refused to')) {
          rendererErrors.push(message.text());
        }
      });
      await expect(page.getByRole('heading', {name: 'Flightsim Things'})).toBeVisible();
      await expect(page.getByRole('status')).toHaveText('Database connected');
      expect(
        await page.evaluate(() => ({
          require: typeof Reflect.get(window, 'require'),
          process: typeof Reflect.get(window, 'process'),
          methods: Object.keys(window.desktop ?? {}),
        }))
      ).toEqual({
        require: 'undefined',
        process: 'undefined',
        methods: [
          'getOpenAipKeyStatus',
          'saveOpenAipKey',
          'removeOpenAipKey',
          'getOpenAiKeyStatus',
          'saveOpenAiKey',
          'removeOpenAiKey',
          'getOpenAiPreferences',
          'saveOpenAiPreferences',
          'getRuntimeHealth',
          'getAddonLibrary',
          'saveCommunityPath',
          'scanAddons',
          'enrichAirports',
          'getFlights',
          'addFlight',
          'setFlightStatus',
          'importSimBrief',
        ],
      });
      expect(
        await page
          .getByRole('heading', {name: 'Flightsim Things'})
          .evaluate(element => getComputedStyle(element).fontSize)
      ).toBe('18px');
      expect(
        await page.evaluate(async () => {
          const fonts = [
            '400 13px "DM Sans Variable"',
            '700 13px "DM Sans Variable"',
            'italic 400 13px "DM Sans Variable"',
            'italic 700 13px "DM Sans Variable"',
            '400 13px "Share Tech Mono"',
          ];
          return Promise.all(
            fonts.map(async font => {
              const faces = await document.fonts.load(font, 'Airport KAAA 2.0.0');
              return (
                faces.length > 0 &&
                faces.every(face => face.status === 'loaded') &&
                document.fonts.check(font, 'Airport KAAA 2.0.0')
              );
            })
          );
        })
      ).toEqual([true, true, true, true, true]);
      await expect(page.getByRole('heading', {name: 'Flightsim Things'})).toHaveCSS(
        'font-family',
        /^"?DM Sans Variable"?,/
      );
      await page.evaluate(() => window.open('https://example.com'));
      expect(
        await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length)
      ).toBe(1);

      await page.getByRole('link', {name: 'Settings', exact: true}).click();
      const msfs2020 = page.getByRole('region', {name: 'MSFS 2020', exact: true});
      const msfs2024 = page.getByRole('region', {name: 'MSFS 2024', exact: true});
      const openAip = page.getByRole('region', {name: 'OpenAIP settings'});
      const openAi = page.getByRole('region', {name: 'OpenAI settings'});
      const enrich2024 = openAip.getByRole('group', {name: 'MSFS 2024', exact: true});
      await expect(openAip.getByRole('button', {name: 'Enrich airports'})).toHaveCount(0);
      await expect(msfs2020.locator('label', {hasText: 'Community folder'})).toHaveCSS(
        'font-family',
        /^"DM Sans Variable",/
      );
      await expect(msfs2020.getByLabel('Community folder')).toHaveCSS(
        'font-family',
        /^"Share Tech Mono",/
      );
      await msfs2020.getByLabel('Community folder').fill(community2020);
      const savePath = msfs2020.getByRole('button', {name: 'Save path'});
      await expect(savePath).toHaveCSS('font-family', /^"DM Sans Variable",/);
      await expect(savePath).toHaveCSS('background-color', 'rgb(21, 92, 216)');
      await expect(savePath).toHaveCSS('border-top-width', '0px');
      await expect(savePath).toHaveCSS('box-shadow', 'none');
      await msfs2020.getByRole('button', {name: 'Save path'}).click();
      await expect(msfs2020.getByText('Package folder saved.')).toBeVisible();
      await msfs2020.getByRole('button', {name: 'Scan addons'}).click();
      await expect(msfs2020.getByText('Scan complete. Found 1 addon.')).toBeVisible();
      await msfs2020.getByRole('button', {name: 'Scan warnings (1)'}).click();
      await expect(msfs2020.getByRole('listitem')).toContainText('broken-addon');
      await expectInventoryCell(page, 'Desktop Aircraft Desktop Test');
      await expectInventoryCell(page, 'sample-addon');
      await msfs2024.getByLabel('Packages or Community folder').fill(packages2024);
      await msfs2024.getByRole('button', {name: 'Save path'}).click();
      await msfs2024.getByRole('button', {name: 'Scan addons'}).click();
      await expect(msfs2024.getByText('Scan complete. Found 3 addons.')).toBeVisible();
      await msfs2024.getByRole('button', {name: 'Scan warnings (1)'}).click();
      await expect(msfs2024.getByRole('listitem')).toContainText('zulu-scenery');
      await expectInventoryCell(page, 'Desktop Airport', 'Scenery');
      await expectInventoryCell(page, 'KAAA', 'Scenery');
      await page.getByRole('link', {name: 'Scenery', exact: true}).click();
      await expect(page.getByRole('cell', {name: 'KAAA', exact: true})).toHaveCSS(
        'font-family',
        /^"Share Tech Mono",/
      );
      await expect(page.getByRole('columnheader', {name: 'Code', exact: true})).toHaveCSS(
        'font-family',
        /^"DM Sans Variable",/
      );
      await page.getByRole('link', {name: 'Library', exact: true}).click();
      await expect(
        page.getByRole('button', {name: 'Desktop Airport', exact: true})
      ).toHaveCSS('font-family', /^"?DM Sans Variable"?,/);
      await expect(
        page
          .getByRole('table', {name: 'MSFS 2024 Add-ons (3)'})
          .locator('tbody tr td:first-child button')
      ).toHaveText(['Alpha scenery', 'Desktop Airport', 'Zulu scenery']);
      await page.getByRole('link', {name: 'Scenery', exact: true}).click();
      await expect(
        page.getByRole('cell', {name: 'Desktop Aircraft', exact: true})
      ).toHaveCount(0);
      await expect(
        page
          .getByRole('table', {name: 'MSFS 2024 Scenery (3)'})
          .locator('tbody tr td:first-child')
      ).toHaveText(['Alpha scenery', 'Desktop Airport', 'Zulu scenery']);
      await page.reload();
      await expect(
        page.getByRole('heading', {name: 'Scenery', exact: true})
      ).toBeVisible();
      await page.getByRole('link', {name: 'Settings', exact: true}).click();
      const finishLookup = await app.evaluateHandle(() => {
        const lookup = Promise.withResolvers<void>();
        globalThis.fetch = async () => {
          await lookup.promise;
          return new Response(
            JSON.stringify({
              items: [
                {
                  _id: 'desktop-airport',
                  icaoCode: 'KAAA',
                  name: 'Enriched airport',
                  geometry: {type: 'Point', coordinates: [-73, 45]},
                  elevation: {value: 25, unit: 0, referenceDatum: 1},
                },
              ],
              page: 1,
              limit: 100,
              totalCount: 1,
              totalPages: 1,
            }),
            {status: 200}
          );
        };
        return lookup.resolve;
      });
      await app.evaluate(({safeStorage}) => {
        safeStorage.isEncryptionAvailable = () => false;
      });
      await page.reload();
      await page.getByLabel('OpenAIP API key').fill('desktop-test-key');
      await page.getByRole('link', {name: 'Library', exact: true}).click();
      await page.getByRole('link', {name: 'Settings', exact: true}).click();
      await expect(page.getByLabel('OpenAIP API key')).toHaveValue('');
      await page.getByLabel('OpenAIP API key').fill('desktop-test-key');
      await openAip.getByRole('button', {name: 'Save API key'}).click();
      await expect(openAip.getByRole('alert')).toContainText(
        'Secure key storage is unavailable.'
      );
      await test.step('Save reasoning effort without secure key storage', async () => {
        await openAi.getByLabel('OpenAI API key').fill('test-openai-key');
        await openAi.getByRole('button', {name: 'Save API key'}).click();
        await expect(openAi.getByRole('alert')).toContainText(
          'Secure key storage is unavailable.'
        );
        await expect(openAi.getByText(/GPT-6 Luna/)).toBeVisible();
        await expect(openAi.getByRole('combobox')).toHaveCount(1);
        const effort = openAi.getByRole('combobox', {name: 'Reasoning effort'});
        await expect(effort).toContainText('Low');
        await effort.click();
        await page.getByRole('option', {name: 'Max', exact: true}).click();
        await openAi.getByRole('button', {name: 'Save preferences'}).click();
        await expect(openAi.getByText('Preferences saved.')).toBeVisible();
      });
      await test.step('Leave Settings during enrichment and see the new airport in Scenery', async () => {
        const notice = page.getByRole('region', {name: 'MSFS 2024 airport enrichment'});
        await enrich2024.getByRole('button', {name: 'Enrich airports'}).click();
        await expect(notice.getByRole('progressbar')).toHaveAttribute(
          'aria-valuenow',
          '0'
        );
        await page.getByRole('link', {name: 'Scenery', exact: true}).click();
        await expect(notice).toContainText('0 of 1');
        await expect(
          page.getByRole('button', {name: 'Scanned airport', exact: true})
        ).toBeVisible();
        await page.getByRole('link', {name: 'Settings', exact: true}).click();
        await expect(page.getByLabel('OpenAIP API key')).toHaveValue('');
        await expect(enrich2024.getByRole('button', {name: 'Enriching…'})).toBeDisabled();
        await expect(msfs2024.getByRole('button', {name: 'Scan addons'})).toBeDisabled();
        await page.getByRole('link', {name: 'Scenery', exact: true}).click();
        await finishLookup.evaluate(resolve => resolve());
        await expect(
          page.getByRole('button', {name: 'Enriched airport', exact: true})
        ).toBeVisible();
        await expect(notice).toContainText('Updated 1 airport.');
        await notice.getByRole('button', {name: /dismiss/i}).click();
        await expect(notice).toBeHidden();
        await page.getByRole('link', {name: 'Settings', exact: true}).click();
      });
      await app.evaluate(({safeStorage}) => {
        safeStorage.isEncryptionAvailable = () => true;
      });
      await page.reload();
      await page.getByLabel('OpenAIP API key').fill('desktop-test-key');
      await openAip.getByRole('button', {name: 'Save API key', exact: true}).click();
      await expect(openAip.getByText('API key saved.', {exact: true})).toBeVisible();
      await expect(page.getByLabel('OpenAIP API key')).toHaveValue('');
      if (process.platform !== 'win32') {
        expect((await stat(join(directory, 'openaip-key.enc'))).mode & 0o777).toBe(0o600);
      }
      await test.step('Save a separate OpenAI key', async () => {
        await expect(openAi.getByText('No API key is saved.')).toBeVisible();
        const key = openAi.getByLabel('OpenAI API key');
        await expect(key).toHaveAttribute('type', 'password');
        await key.fill('sk-test-openai');
        await openAi.getByRole('button', {name: 'Save API key'}).click();
        await expect(openAi.getByText('API key saved.', {exact: true})).toBeVisible();
        await expect(key).toHaveValue('');
      });
      await enrich2024.getByRole('button', {name: 'Enrich airports'}).click();
      await expect(page.getByText('Updated 1 airport.', {exact: true})).toBeVisible();
      await page.getByRole('link', {name: 'Scenery', exact: true}).click();
      const map = page.getByTestId('scenery-map');
      await expect(map.locator('svg').first()).toBeVisible();
      await expect(
        page.getByText(
          '4 installations · 1 mapped · 3 without coordinates · 1 map location',
          {exact: true}
        )
      ).toBeVisible();
      await page.getByRole('button', {name: 'Enriched airport', exact: true}).click();
      await expect(
        page
          .getByRole('region', {name: 'Installation details'})
          .getByText('45, -73', {exact: true})
      ).toBeVisible();
      await expect(map).toHaveAttribute('data-camera', '0,0,1');
      await page.getByRole('button', {name: 'Focus airport'}).click();
      await expect(map).toHaveAttribute('data-camera', /,6$/);
      await test.step('Load an airport tile and open only approved credits', async () => {
        await page.route('https://tile.openstreetmap.org/**', route =>
          route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
          })
        );
        const tile = page.waitForRequest(
          'https://tile.openstreetmap.org/12/1217/1473.png'
        );
        await page.getByRole('button', {name: 'OpenStreetMap'}).click();
        expect((await tile).headers()['user-agent']).toContain('FlightsimThings/');
        await app.evaluate(({shell}) => {
          const links: string[] = [];
          shell.openExternal = async url => {
            links.push(url);
          };
          Object.assign(globalThis, {links});
        });
        await page.getByRole('link', {name: /OpenStreetMap/}).click();
        await page.evaluate(() =>
          window.open('https://www.openstreetmap.org/copyright?redirect=other')
        );
        expect(await app.evaluate(() => Reflect.get(globalThis, 'links'))).toEqual([
          'https://www.openstreetmap.org/copyright',
        ]);
      });
      await page.getByRole('link', {name: 'Settings', exact: true}).click();
      await msfs2020.getByRole('button', {name: 'Scan addons'}).click();
      await expect(msfs2020.getByText('Scan complete.', {exact: false})).toBeVisible();
      await msfs2020.getByLabel('Community folder').fill(join(directory, 'missing'));
      await msfs2020.getByRole('button', {name: 'Save path'}).click();
      await msfs2020.getByRole('button', {name: 'Scan addons'}).click();
      await expect(msfs2020.getByRole('alert')).toContainText(
        'Could not read package folder'
      );
      await expect(msfs2020.getByText(/Last scan/)).toHaveCount(0);
      await expect(openAip.getByRole('group', {name: 'MSFS 2020'})).toHaveCount(0);
      await page.getByRole('link', {name: 'Library', exact: true}).click();
      await expect(
        page.getByRole('button', {name: 'Desktop Airport', exact: true})
      ).toBeVisible();
      await expect(msfs2020).toHaveCount(0);
      expect(
        await page.evaluate(async () => {
          const library = await window.desktop!.getAddonLibrary();
          return library.map(inventory =>
            inventory.addons.map(addon => ({
              name: addon.name,
              version: addon.version,
              creator: addon.creator,
            }))
          );
        })
      ).toEqual([
        [{name: 'Desktop Aircraft', version: '2.0.0', creator: 'Desktop Test'}],
        [
          {name: 'Alpha scenery', version: null, creator: null},
          {name: 'Desktop Airport', version: '2.0.0', creator: 'Desktop Test'},
          {name: 'Zulu scenery', version: null, creator: null},
        ],
      ]);

      expect(rendererErrors).toEqual([]);
      await app.close();
      app = await launch();
      const reopened = await app.firstWindow();
      await reopened.getByRole('link', {name: 'Settings', exact: true}).click();
      await expect(
        reopened
          .getByRole('region', {name: 'MSFS 2020', exact: true})
          .getByLabel('Community folder')
      ).toHaveValue(join(directory, 'missing'));
      await reopened.getByRole('link', {name: 'Library', exact: true}).click();
      await expect(
        reopened.getByRole('button', {name: 'Desktop Airport', exact: true})
      ).toBeVisible();
      await expect(
        reopened.getByRole('region', {name: 'MSFS 2020', exact: true})
      ).toHaveCount(0);
      await reopened.getByRole('link', {name: 'Scenery', exact: true}).click();
      await reopened.getByRole('button', {name: 'Enriched airport', exact: true}).click();
      await expect(
        reopened
          .getByRole('region', {name: 'Installation details'})
          .getByText('45, -73', {exact: true})
      ).toBeVisible();
      await expect(
        reopened.getByTestId('scenery-map').locator('svg').first()
      ).toBeVisible();
      await reopened.getByRole('link', {name: 'Settings', exact: true}).click();
      await expect(reopened.getByLabel('OpenAIP API key')).toHaveValue('');
      await expect(reopened.getByText('An OpenAIP API key is saved.')).toBeVisible();
      await test.step('Restore preferences and remove only the OpenAI key', async () => {
        const settings = reopened.getByRole('region', {name: 'OpenAI settings'});
        await expect(settings.getByLabel('OpenAI API key')).toHaveValue('');
        await expect(settings.getByText('An OpenAI API key is saved.')).toBeVisible();
        await expect(
          settings.getByRole('combobox', {name: 'Reasoning effort'})
        ).toContainText('Max');
        await settings.getByRole('button', {name: 'Remove saved key'}).click();
        await expect(settings.getByText('No API key is saved.')).toBeVisible();
        expect(
          await reopened.evaluate(() => window.desktop!.getOpenAiPreferences())
        ).toEqual({
          reasoningEffort: 'max',
        });
      });
      await app.evaluate(() => {
        globalThis.fetch = async (_url, init) => {
          if (
            new Headers(init?.headers).get('x-openaip-api-key') !== 'desktop-test-key'
          ) {
            throw new Error('Saved API key was not reused');
          }
          return new Response(
            JSON.stringify({items: [], page: 1, limit: 100, totalCount: 0, totalPages: 0})
          );
        };
      });
      const reopenedOpenAip = reopened.getByRole('region', {name: 'OpenAIP settings'});
      const reopenedEnrich2024 = reopenedOpenAip
        .getByRole('group', {name: 'MSFS 2024', exact: true})
        .getByRole('button', {name: 'Enrich airports'});
      await reopenedEnrich2024.click();
      await expect(
        reopened.getByText('Updated 0 airports.', {exact: true})
      ).toBeVisible();
      await reopenedOpenAip.getByRole('button', {name: 'Remove saved key'}).click();
      await expect(
        reopenedOpenAip.getByText('Saved API key removed.', {exact: true})
      ).toBeVisible();
      await expect(reopenedOpenAip.getByText('No API key is saved.')).toBeVisible();
      await expect(reopenedEnrich2024).toBeDisabled();
      await expect(
        reopened
          .getByRole('region', {name: 'MSFS 2024', exact: true})
          .getByLabel('Community folder')
      ).toHaveValue(packages2024);
      await expectInventoryCell(reopened, 'Desktop Airport', 'Scenery');

      const reopened2020 = reopened.getByRole('region', {name: 'MSFS 2020', exact: true});
      const emptyPath = join(directory, 'empty-community');
      await mkdir(emptyPath);
      await reopened2020.getByLabel('Community folder').fill(emptyPath);
      await reopened2020.getByRole('button', {name: 'Save path'}).click();
      await reopened2020.getByRole('button', {name: 'Scan addons'}).click();
      await expect(
        reopened2020.getByText('Scan complete. Found 0 addons.')
      ).toBeVisible();
      await reopened.getByRole('link', {name: 'Library', exact: true}).click();
      await expect(
        reopened2020.getByText('No add-ons found in the last scan.')
      ).toBeVisible();
      await reopened.getByRole('link', {name: 'Settings', exact: true}).click();
      const reopened2024 = reopened.getByRole('region', {name: 'MSFS 2024', exact: true});
      await reopened2024.getByLabel('Community folder').fill(emptyPath);
      await reopened2024.getByRole('button', {name: 'Save path'}).click();
      await expect(reopened2024.getByText('Package folder saved.')).toBeVisible();
      await reopened.getByRole('link', {name: 'Scenery', exact: true}).click();
      await expect(
        reopened.getByText('No scenery found in the last scan.')
      ).toBeVisible();
      await expect(reopened2020).toBeVisible();
      await expect(reopened2024).toHaveCount(0);
      await expect(reopened.getByRole('button', {name: 'Enriched airport'})).toHaveCount(
        0
      );
      await test.step('Replace unreadable OpenAI preferences from Settings', async () => {
        await writeFile(join(directory, 'openai.json'), '{');
        await reopened.reload();
        await reopened.getByRole('link', {name: 'Settings', exact: true}).click();
        const settings = reopened.getByRole('region', {name: 'OpenAI settings'});
        await expect(settings.getByRole('alert')).toContainText('Could not read');
        await settings.getByRole('button', {name: 'Save preferences'}).click();
        await expect(settings.getByText('Preferences saved.')).toBeVisible();
        await expect(settings.getByRole('alert')).toHaveCount(0);
        expect(
          await reopened.evaluate(() => window.desktop!.getOpenAiPreferences())
        ).toEqual({reasoningEffort: 'low'});
      });
    } finally {
      await app.close();
    }
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test('flights link scanned simulator identifiers and accept unlisted airports', async () => {
  const community = test.info().outputPath('Community');
  const addon = join(community, 'sample-airport');
  await mkdir(addon, {recursive: true});
  await writeFile(
    join(addon, 'manifest.json'),
    JSON.stringify({title: 'Northwest Regional', content_type: 'SCENERY'})
  );
  await writeFile(
    join(addon, 'layout.json'),
    JSON.stringify({content: [{path: 'airport.xml'}]})
  );
  await writeFile(
    join(addon, 'airport.xml'),
    '<FSData><Airport ident="52F" name="Northwest Regional" /></FSData>'
  );
  const app = await launchDesktop(test.info().outputPath('profile'));
  try {
    const page = await app.firstWindow();
    await expect(page.getByRole('link', {name: 'Open Settings'})).toBeVisible();
    const airports = await page.evaluate(async path => {
      await window.desktop!.saveCommunityPath('msfs2024', path);
      const {inventory} = await window.desktop!.scanAddons('msfs2024');
      return inventory.airports;
    }, community);
    expect(airports).toMatchObject([{icaoCode: '52F'}]);
    await page.reload();
    await page.getByRole('link', {name: 'Flights'}).click();
    const departure = page.getByLabel('Departure');
    await departure.fill('Northwest');
    await page.getByRole('option', {name: /52F.*Northwest Regional/}).click();
    await expect(departure).toHaveValue('52F');
    await page.getByLabel('Arrival').fill('custom01');
    await page.getByLabel('Aircraft type').fill('C172');
    await page.getByLabel('Call sign').fill('N52F');
    await page.getByRole('button', {name: 'Save flight'}).click();
    const log = page.getByRole('region', {name: 'Flight log'});
    await expect(log.getByRole('heading', {name: '52F → CUSTOM01'})).toBeVisible();
    await log.getByRole('link', {name: '52F'}).click();
    await expect(page.getByRole('cell', {name: '52F', exact: true})).toBeVisible();
  } finally {
    await app.close();
  }
});

test('pilots can review a SimBrief plan and track flights across restarts', async () => {
  test.setTimeout(60_000);
  const directory = test.info().outputPath('profile');
  let app = await launchDesktop(directory);
  try {
    await app.evaluate(() => {
      globalThis.fetch = async input => {
        const url = new URL(String(input));
        if (url.searchParams.get('username') !== 'test-pilot') {
          return new Response(null, {status: 400});
        }
        return Response.json({
          fetch: {status: 'Success'},
          origin: {icao_code: 'CYYZ'},
          destination: {icao_code: 'CYUL'},
          aircraft: {icaocode: 'A320'},
          atc: {callsign: 'ACA418'},
          general: {
            route: 'DEDKI Q907 DALIM',
            initial_altitude: '31000',
            route_distance: '284',
          },
          alternate: [{icao_code: 'CYOW'}],
          times: {est_time_enroute: '00:57:00'},
        });
      };
    });
    const page = await app.firstWindow();
    await page.getByRole('link', {name: 'Flights'}).click();
    const pilot = page.getByLabel(/SimBrief Pilot ID/);
    const importPlan = page.getByRole('button', {name: 'Import from SimBrief'});
    const save = page.getByRole('button', {name: 'Save flight'});
    const callSign = page.getByLabel('Call sign');
    await callSign.fill('N123AB');
    await pilot.fill('123456');
    await importPlan.click();
    await expect(page.getByRole('alert')).toHaveText(/^No plan found\./);
    await expect(callSign).toHaveValue('N123AB');

    await page.getByLabel('Departure').fill('ksea');
    await page.getByLabel('Arrival').fill('kpdx');
    await page.getByLabel('Aircraft type').fill('c172');
    await save.click();
    await expect(page.getByRole('combobox', {name: 'Status for N123AB'})).toContainText(
      'Planned'
    );
    const log = page.getByRole('region', {name: 'Flight log'});
    await expect(log.getByText('KSEA → KPDX')).toBeVisible();
    await expect(log.getByRole('link')).toHaveCount(0);
    for (const simulator of ['msfs2020', 'msfs2024'] as const) {
      await page.evaluate(
        async ({simulator, path}) => {
          await window.desktop!.saveCommunityPath(simulator, path);
          await window.desktop!.scanAddons(simulator);
        },
        {simulator, path: resolve('fixtures/community', simulator)}
      );
    }
    await page.reload();
    await expect(log.getByRole('link', {name: 'KSEA'})).toBeVisible();
    await expect(log.getByRole('link', {name: 'KPDX'})).toHaveCount(0);
    const departure = page.getByLabel('Departure');
    await departure.fill('Seattle');
    await page.getByRole('option', {name: /KSEA.*Seattle/}).click();
    await expect(departure).toHaveValue('KSEA');
    await page.getByLabel('Arrival').fill('hnd');
    await page.getByRole('option', {name: /RJTT.*Haneda/}).click();
    await expect(page.getByLabel('Arrival')).toHaveValue('RJTT');
    await pilot.fill('test-pilot');
    await importPlan.click();
    await expect(callSign).toHaveValue('ACA418');
    await expect(page.getByLabel('Route')).toHaveValue('DEDKI Q907 DALIM');
    await expect(log.getByRole('combobox')).toHaveCount(1);
    await expect(page.getByText(/Montreal Trudeau/)).toBeVisible();
    const estimates = page.getByText(/Alternate CYOW.*284 NM.*57 min/);
    await expect(estimates).toBeVisible();
    await page.getByLabel('Arrival').click();
    await page.getByRole('option', {name: /CYUL.*Montreal/}).click();
    await expect(estimates).toBeVisible();
    await page.getByLabel('Route').fill(' dedki q907 dalim ');
    await expect(estimates).toBeVisible();
    await page.getByLabel('Arrival').fill('EGLL');
    await expect(estimates).toHaveCount(0);
    await importPlan.click();
    await expect(page.getByLabel('Arrival')).toHaveValue('CYUL');
    await callSign.fill('ACA42A');
    await expect(estimates).toBeVisible();
    await save.click();
    const status = page.getByRole('combobox', {name: 'Status for ACA42A'});
    await status.click();
    await page.getByRole('option', {name: 'In flight'}).click();
    await expect(status).toContainText('In flight');

    await app.close();
    app = await launchDesktop(directory);
    const reopened = await app.firstWindow();
    const summary = reopened.getByRole('region', {name: 'Flight summary'});
    await expect(summary).toContainText('In flight');
    await expect(summary).toContainText('ACA42A');
    await expect(summary).toContainText('57 min');
    await summary.getByRole('link', {name: 'Open flight log'}).click();
    await expect(
      reopened.getByRole('combobox', {name: 'Status for ACA42A'})
    ).toContainText('In flight');
    await expect(reopened.getByText('DEDKI Q907 DALIM')).toBeVisible();
    expect(await reopened.evaluate(() => window.desktop!.getFlights())).toMatchObject([
      {
        departure: 'CYYZ',
        arrival: 'CYUL',
        aircraftType: 'A320',
        callSign: 'ACA42A',
        status: 'inFlight',
        alternate: 'CYOW',
        altitudeFt: 31000,
        distanceNm: 284,
        durationSec: 3420,
      },
      {
        departure: 'KSEA',
        arrival: 'KPDX',
        aircraftType: 'C172',
        callSign: 'N123AB',
        status: 'planned',
        route: '',
        distanceNm: null,
      },
    ]);
    const savedLog = reopened.getByRole('region', {name: 'Flight log'});
    await expect(savedLog.getByRole('link', {name: 'CYUL'})).toBeVisible();
    await expect(savedLog.getByRole('link', {name: 'CYYZ'})).toHaveCount(0);
    await savedLog.getByRole('link', {name: 'KSEA'}).click();
    await expect(reopened.getByRole('cell', {name: 'KSEA', exact: true})).toHaveCount(2);
    await expect(reopened.getByRole('cell', {name: 'CYUL', exact: true})).toHaveCount(0);
    await reopened.getByRole('button', {name: 'Clear filters'}).click();
    await expect(reopened.getByRole('cell', {name: 'CYUL', exact: true})).toBeVisible();
    await reopened.evaluate(() =>
      window.desktop!.saveCommunityPath('msfs2024', '/changed')
    );
    await reopened.reload();
    await reopened.getByRole('link', {name: 'Flights'}).click();
    await expect(savedLog.getByRole('link', {name: 'KSEA'})).toBeVisible();
    await expect(savedLog.getByRole('link', {name: 'CYUL'})).toHaveCount(0);
    await expect(savedLog.getByText('CYYZ → CYUL')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('library filters scanned packages and links the chosen installation to scenery', async () => {
  const app = await launchDesktop(test.info().outputPath('profile'));
  try {
    const page = await app.firstWindow();
    await expect(page.getByRole('link', {name: 'Plan a flight'})).toBeVisible();
    await expect(page.getByRole('link', {name: 'Open Settings'})).toBeVisible();
    for (const simulator of ['msfs2020', 'msfs2024'] as const) {
      await page.evaluate(
        async ({simulator, path}) => {
          await window.desktop!.saveCommunityPath(simulator, path);
          await window.desktop!.scanAddons(simulator);
        },
        {simulator, path: resolve('fixtures/community', simulator)}
      );
    }
    await page.reload();
    await expect(page.getByRole('table')).toHaveCount(2);
    await page.keyboard.press('/');
    const search = page.getByRole('searchbox', {name: 'Search add-ons'});
    await expect(search).toBeFocused();
    await search.fill('ksea');
    await expect(page.getByRole('button', {name: /Demo Seattle/})).toHaveCount(2);
    await page.getByRole('combobox', {name: 'Simulator'}).click();
    await page.getByRole('option', {name: 'MSFS 2024'}).click();
    await expect(page.getByRole('table')).toHaveCount(1);
    await page.getByRole('combobox', {name: 'Add-on type'}).click();
    await page.getByRole('option', {name: 'Aircraft'}).click();
    await expect(page.getByText('No matching add-ons.')).toBeVisible();
    await page.getByRole('button', {name: 'Clear filters'}).click();
    const table = page.getByRole('table', {name: 'MSFS 2024 Add-ons (6)'});
    await table.getByRole('button', {name: 'Name', exact: true}).click();
    await expect(table.locator('tbody tr').first()).toContainText(
      'Demo Tokyo Haneda Airport'
    );
    const airport = table.getByRole('button', {name: /Demo Seattle/});
    await airport.click();
    const details = page.getByRole('dialog');
    await expect(details).toContainText('2.0.0');
    await expect(details).toContainText('demo-airport-ksea-seattle');
    await page.keyboard.press('Escape');
    await expect(airport).toBeFocused();
    await airport.press('Enter');
    await details.getByRole('link', {name: 'View KSEA in Scenery'}).click();
    await expect(page.getByRole('heading', {name: /Scenery.*KSEA/})).toBeVisible();
  } finally {
    await app.close();
  }
});
