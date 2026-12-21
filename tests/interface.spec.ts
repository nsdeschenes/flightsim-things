import {test, expect, type Page} from '@playwright/test';

function openAipSettings(page: Page) {
  return page.getByRole('region', {name: 'OpenAIP settings'});
}

test('desktop queries cache reads and publish mutations across routes while offline', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    const library = ['msfs2020', 'msfs2024'].map(simulator => ({
      simulator,
      communityPath: null as string | null,
      scannedPath: null,
      scannedAt: null,
      addons: [],
      airports: [],
    }));
    const calls = {
      health: 0,
      library: 0,
      openAip: 0,
      openAi: 0,
      preferences: 0,
      saves: 0,
    };
    Object.assign(window, {
      calls,
      desktop: {
        getRuntimeHealth: async () => {
          calls.health++;
          return {status: 'ready', database: 'connected'};
        },
        getFlights: async () => [],
        getAddonLibrary: async () => {
          calls.library++;
          return structuredClone(library);
        },
        getOpenAiKeyStatus: async () => {
          calls.openAi++;
          return {saved: false, available: true};
        },
        getOpenAiPreferences: async () => {
          calls.preferences++;
          return {reasoningEffort: 'low'};
        },
        getOpenAipKeyStatus: async () => {
          calls.openAip++;
          return {saved: false, available: true};
        },
        saveCommunityPath: async (simulator: string, path: string) => {
          calls.saves++;
          if (path === 'bad') {
            throw new Error('Folder unavailable');
          }
          const inventory = library.find(item => item.simulator === simulator)!;
          inventory.communityPath = path;
          return structuredClone(inventory);
        },
        scanAddons: async (simulator: string) => {
          const inventory = library.find(item => item.simulator === simulator)!;
          return {
            inventory: {
              ...inventory,
              scannedPath: inventory.communityPath,
              scannedAt: '2026-12-06',
              addons: [
                {
                  folderName: 'sample',
                  folderPath: '/Community/sample',
                  name: 'Cached airport',
                  contentType: 'SCENERY',
                },
              ],
            },
            warnings: [{folderName: 'broken-addon', message: 'Invalid manifest'}],
          };
        },
        saveOpenAipKey: async () => ({saved: true, available: true}),
        removeOpenAipKey: async () => ({saved: false, available: true}),
      },
    });
  });
  await page.goto('http://127.0.0.1:5173');
  await expect(page.getByRole('status')).toHaveText('Database connected');
  await expect(page.getByText(/Save your Packages or Community folder/)).toBeVisible();
  await expect(page.getByRole('region', {name: /^MSFS/})).toHaveCount(0);
  const calls = () => page.evaluate(() => Reflect.get(window, 'calls'));
  expect(await calls()).toEqual({
    health: 1,
    library: 1,
    openAip: 0,
    openAi: 0,
    preferences: 0,
    saves: 0,
  });
  const settings = page.getByRole('link', {name: 'Settings', exact: true});
  await settings.hover();
  await expect
    .poll(calls)
    .toEqual({health: 1, library: 1, openAip: 1, openAi: 1, preferences: 1, saves: 0});
  await expect(page.getByRole('heading', {name: 'Library', exact: true})).toBeVisible();
  await settings.click();
  await context.setOffline(true);
  const simulator = page.getByRole('region', {name: 'MSFS 2020', exact: true});
  await simulator.getByRole('textbox').fill('bad');
  await simulator.getByRole('button', {name: 'Save path'}).click();
  await expect(simulator.getByRole('alert')).toHaveText('Folder unavailable');
  await simulator.getByRole('textbox').fill('/Community');
  await simulator.getByRole('textbox').press('Enter');
  await expect(simulator.getByText('Package folder saved.')).toBeVisible();
  await page.getByRole('link', {name: 'Library', exact: true}).click();
  await expect(page.getByRole('region', {name: /^MSFS/})).toHaveCount(0);
  await page.getByRole('link', {name: 'Settings', exact: true}).click();
  await simulator.getByRole('button', {name: 'Scan addons'}).click();
  await expect(simulator.getByText('Scan complete.', {exact: false})).toBeVisible();
  const disclosure = simulator.getByRole('button', {name: 'Scan warnings (1)'});
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await disclosure.focus();
  await page.keyboard.press('Enter');
  await expect(simulator.getByText('broken-addon: Invalid manifest')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(simulator.getByText('broken-addon: Invalid manifest')).toBeHidden();
  await page.getByRole('link', {name: 'Scenery', exact: true}).click();
  await expect(page.getByRole('link', {name: 'Scenery', exact: true})).toHaveAttribute(
    'aria-current',
    'page'
  );
  await page.keyboard.press('Tab');
  await page.getByText('sample', {exact: true}).focus();
  await expect(page.getByRole('tooltip')).toHaveText('/Community/sample');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toBeHidden();
  await expect(
    page.getByRole('cell', {name: 'Cached airport', exact: true})
  ).toBeVisible();
  await expect(page.getByRole('region', {name: 'MSFS 2024', exact: true})).toHaveCount(0);
  await page.getByRole('combobox', {name: 'Simulator'}).click();
  await expect(page.getByRole('option', {name: 'MSFS 2020', exact: true})).toBeVisible();
  await expect(page.getByRole('option', {name: 'MSFS 2024', exact: true})).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('link', {name: 'Settings', exact: true}).click();
  await expect(simulator.getByRole('textbox')).toHaveValue('/Community');
  await page.getByLabel('OpenAIP API key', {exact: true}).fill('session-secret');
  await openAipSettings(page)
    .getByRole('button', {name: 'Save API key', exact: true})
    .click();
  await expect(page.getByText('An OpenAIP API key is saved.')).toBeVisible();
  await expect(page.getByLabel('OpenAIP API key', {exact: true})).toHaveValue('');
  await openAipSettings(page).getByRole('button', {name: 'Remove saved key'}).click();
  await expect(openAipSettings(page).getByText('No API key is saved.')).toBeVisible();
  expect(await calls()).toEqual({
    health: 1,
    library: 1,
    openAip: 1,
    openAi: 1,
    preferences: 1,
    saves: 2,
  });
});

test('focus starts the flight log read without blocking navigation', async ({page}) => {
  const flights = Promise.withResolvers<[]>();
  let reads = 0;
  await page.exposeFunction('readFlights', () => {
    reads++;
    return flights.promise;
  });
  await page.addInitScript(() => {
    Object.assign(window, {
      desktop: {
        getRuntimeHealth: async () => ({status: 'ready', database: 'connected'}),
        getAddonLibrary: async () => [],
        getFlights: Reflect.get(window, 'readFlights'),
      },
    });
  });
  await page.goto('http://127.0.0.1:5173/#/scenery');
  await expect(page.getByRole('heading', {name: 'Scenery'})).toBeVisible();
  expect(reads).toBe(0);
  const link = page.getByRole('link', {name: 'Flights', exact: true});
  await link.focus();
  await expect.poll(() => reads).toBe(1);
  await link.press('Enter');
  await expect(page.getByText('Loading flights…')).toBeVisible();
  flights.resolve([]);
  await expect(page.getByText('No flights saved yet.')).toBeVisible();
  expect(reads).toBe(1);
});

test('browser without the desktop bridge shows connection guidance', async ({page}) => {
  await page.goto('http://127.0.0.1:5173');
  await expect(page.getByRole('status')).toHaveText('Open the desktop app to connect.');
  await page.getByRole('link', {name: 'Settings', exact: true}).click();
  await expect(
    openAipSettings(page).getByRole('button', {name: 'Save API key', exact: true})
  ).toBeDisabled();
  await expect(page.getByRole('button', {name: 'Save path'})).toHaveCount(0);
});

test('path forms validate on submit and keep simulator drafts and pending actions isolated', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const library = ['msfs2020', 'msfs2024'].map(simulator => ({
      simulator,
      communityPath: '/Original',
      scannedPath: null,
      scannedAt: null,
      addons: [],
      airports: [],
    }));
    Object.assign(window, {
      desktop: {
        getRuntimeHealth: async () => ({status: 'ready', database: 'connected'}),
        getFlights: async () => [],
        getAddonLibrary: async () => library,
        getOpenAiKeyStatus: async () => ({saved: false, available: true}),
        getOpenAiPreferences: async () => ({
          reasoningEffort: 'low',
        }),
        getOpenAipKeyStatus: async () => ({saved: false, available: true}),
        saveCommunityPath: async (simulator: string, communityPath: string) => {
          await new Promise<void>(resolve =>
            Object.assign(window, {finishSave: resolve})
          );
          return {...library.find(item => item.simulator === simulator), communityPath};
        },
      },
    });
  });
  await page.goto('http://127.0.0.1:5173/#/settings');
  const first = page.getByRole('region', {name: 'MSFS 2020', exact: true});
  const second = page.getByRole('region', {name: 'MSFS 2024', exact: true});
  const path = first.getByLabel('Community folder');
  await path.fill('   ');
  await path.blur();
  await expect(path).not.toHaveAttribute('aria-invalid', 'true');
  await expect(first.getByRole('button', {name: 'Save path'})).toBeDisabled();
  await expect(first.getByRole('button', {name: 'Scan addons'})).toBeDisabled();
  await path.evaluate(input => input.closest('form')!.requestSubmit());
  await expect(path).toHaveAttribute('aria-invalid', 'true');
  await expect(
    first.getByText('Enter a Packages or Community folder path.')
  ).toBeVisible();
  await path.fill('/New');
  await expect(path).not.toHaveAttribute('aria-invalid', 'true');
  await expect(
    first.getByText('Enter a Packages or Community folder path.')
  ).toBeHidden();
  await second.getByLabel('Community folder').fill('/Other');
  await path.press('Enter');
  await expect(first.getByRole('button', {name: 'Saving…'})).toBeDisabled();
  await expect(path).toBeDisabled();
  await expect(second.getByLabel('Community folder')).toBeEnabled();
  await page.evaluate(() => (window as unknown as {finishSave: () => void}).finishSave());
  await expect(first.getByText('Package folder saved.')).toBeVisible();
  await expect(first.getByRole('button', {name: 'Scan addons'})).toBeEnabled();
  await expect(second.getByLabel('Community folder')).toHaveValue('/Other');
  await expect(second.getByRole('button', {name: 'Scan addons'})).toBeDisabled();
});

async function openEnrichmentSettings(page: Page) {
  await page.addInitScript(() => {
    const library = ['msfs2020', 'msfs2024'].map(simulator => ({
      simulator,
      communityPath: '/Community',
      scannedPath: '/Community',
      scannedAt: '2026-12-06',
      addons: [],
      airports: [
        {
          folderName: 'airport',
          sourceKey: 'YBBN',
          icaoCode: 'YBBN',
          name: 'Brisbane',
          longitude: 153.12,
          latitude: -27.38,
        },
        {folderName: 'airport', sourceKey: 'CYVR', icaoCode: 'CYVR'},
      ],
    }));
    let saveAttempts = 0;
    let removeAttempts = 0;
    const reads = {library: 0, flights: 0};
    const enrichments: {simulator: string; key?: string}[] = [];
    const lookup = Promise.withResolvers<void>();
    Object.assign(window, {
      reads,
      enrichments,
      finishEnrichment: lookup.resolve,
      desktop: {
        getRuntimeHealth: async () => ({status: 'ready', database: 'connected'}),
        getFlights: async () => {
          reads.flights++;
          return [];
        },
        getAddonLibrary: async () => {
          reads.library++;
          return library;
        },
        getOpenAiKeyStatus: async () => ({saved: false, available: true}),
        getOpenAiPreferences: async () => ({
          reasoningEffort: 'low',
        }),
        getOpenAipKeyStatus: async () => ({saved: false, available: true}),
        enrichAirports: async (
          simulator: string,
          key?: string,
          onProgress?: (progress: {checked: number; total: number}) => void
        ) => {
          enrichments.push({simulator, key});
          if (enrichments.length === 1) {
            onProgress?.({checked: 1, total: 2});
            await lookup.promise;
            throw new Error('Enrichment unavailable');
          }
          await lookup.promise;
          return {
            inventory: library.find(item => item.simulator === simulator),
            summary: {airports: 2, enriched: 1, unmatched: 1, ambiguous: 0, skipped: 0},
          };
        },
        saveOpenAipKey: async () => {
          saveAttempts++;
          await new Promise<void>(resolve => Object.assign(window, {finishKey: resolve}));
          if (saveAttempts === 1) {
            throw new Error('Key storage failed');
          }
          return {saved: true, available: true};
        },
        removeOpenAipKey: async () => {
          removeAttempts++;
          if (removeAttempts === 1) {
            throw new Error('Key removal failed');
          }
          return {saved: false, available: true};
        },
      },
    });
  });
  await page.goto('http://127.0.0.1:5173/#/settings');
  const key = page.getByLabel('OpenAIP API key', {exact: true});
  const openAip = openAipSettings(page);
  const first = openAip.getByRole('group', {name: 'MSFS 2020', exact: true});
  const second = openAip.getByRole('group', {name: 'MSFS 2024', exact: true});
  return {key, openAip, first, second};
}

test('narrow Settings windows can jump to the matching enrichment notice', async ({
  page,
}) => {
  await page.setViewportSize({width: 850, height: 550});
  const {key, first, second} = await openEnrichmentSettings(page);
  await key.fill('session-secret');
  await second.getByRole('button', {name: 'Enrich airports'}).click();
  await second.getByRole('button', {name: 'View progress'}).click();
  await expect(page.getByText('1 of 2 airports checked')).toBeInViewport();
  await first.getByRole('button', {name: 'Enrich airports'}).click();
  await second.scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    (window as unknown as {finishEnrichment: () => void}).finishEnrichment()
  );

  const failure = page.getByRole('region', {name: 'MSFS 2024 airport enrichment'});
  await expect(failure).toContainText('Enrichment unavailable');
  await expect(failure).not.toBeInViewport();
  const viewError = second.getByRole('button', {name: 'View error'});
  await expect(viewError).toBeInViewport();
  await viewError.press('Enter');
  await expect(failure).toBeFocused();
  await expect(failure).toBeInViewport({ratio: 1});
  await page.keyboard.press('Tab');
  await expect(failure.getByRole('button', {name: /Dismiss/})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(viewError).toHaveCount(0);
  await expect(second.getByRole('button', {name: 'Enrich airports'})).toBeFocused();
  await expect(key).toHaveValue('session-secret');

  await key.clear();
  await first.getByRole('button', {name: 'View result'}).press('Enter');
  const success = page.getByRole('region', {name: 'MSFS 2020 airport enrichment'});
  await expect(success).toBeFocused();
  await expect(success).toBeInViewport({ratio: 1});
  await page.keyboard.press('Tab');
  await expect(success.getByRole('button', {name: /Dismiss/})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(success).toHaveCount(0);
  const start = first.getByRole('button', {name: 'Enrich airports'});
  await expect(start).toBeDisabled();
  await expect(start).toBeFocused();
  await expect(start).toBeInViewport({ratio: 1});
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => Reflect.get(window, 'enrichments'))).toHaveLength(2);
});

test('airport enrichment leaves the Scenery map interactive in a short window', async ({
  page,
}) => {
  await page.setViewportSize({width: 1000, height: 600});
  const {key, first} = await openEnrichmentSettings(page);
  await key.fill('session-secret');
  await first.getByRole('button', {name: 'Enrich airports'}).click();
  await page.getByRole('link', {name: 'Scenery', exact: true}).click();
  await expect(page.getByText('1 of 2 airports checked')).toBeInViewport();
  const marker = page.getByTestId('airport-marker');
  await expect(marker).toBeInViewport();
  const box = (await marker.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(
    page
      .getByRole('region', {name: 'Installation details'})
      .getByRole('heading', {name: 'Brisbane'})
  ).toBeVisible();
});

test('airport progress and results stay separate across simulators and routes', async ({
  page,
}) => {
  const {key, first, second} = await openEnrichmentSettings(page);
  await key.fill('session-secret');
  await first.getByRole('button', {name: 'Enrich airports'}).click();
  await second.getByRole('button', {name: 'Enrich airports'}).click();
  const flights = page.getByRole('link', {name: 'Flights', exact: true});
  const reads = () => page.evaluate(() => Reflect.get(window, 'reads'));
  await flights.focus();
  await expect.poll(reads).toEqual({library: 1, flights: 1});
  await flights.press('Enter');
  await expect(page.getByRole('heading', {name: 'Flights', exact: true})).toBeVisible();

  const active = page.getByRole('region', {name: 'MSFS 2020 airport enrichment'});
  const queued = page.getByRole('region', {name: 'MSFS 2024 airport enrichment'});
  await expect(active).toContainText('1 of 2 airports checked');
  await expect(active.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  await expect(queued).toContainText('Waiting to enrich airports');
  await page.evaluate(() =>
    (window as unknown as {finishEnrichment: () => void}).finishEnrichment()
  );
  await expect(active).toContainText('Enrichment unavailable');
  await expect(queued).toContainText('Updated 1 airport.');
  await expect(queued).toContainText('1 unmatched');
  await queued.getByRole('button', {name: /Dismiss/}).click();
  await expect(queued).toBeHidden();
  await expect(active).toBeVisible();

  await page.getByRole('link', {name: 'Settings', exact: true}).click();
  await expect(key).toHaveValue('');
  expect(await reads()).toEqual({library: 1, flights: 1});
  expect(await page.evaluate(() => Reflect.get(window, 'enrichments'))).toHaveLength(2);
  await key.fill('replacement-secret');
  await first.getByRole('button', {name: 'Enrich airports'}).click();
  await expect(active).toContainText('Updated 1 airport.');
  await expect(active).not.toContainText('Enrichment unavailable');
});

test('session key clears on leaving Settings, survives failed mutations and enrichment, then clears on success', async ({
  page,
}) => {
  const {key, openAip, first, second} = await openEnrichmentSettings(page);
  await expect(first.getByRole('button', {name: 'Enrich airports'})).toBeDisabled();
  await key.fill('  ');
  await key.evaluate(input => input.closest('form')!.requestSubmit());
  await expect(key).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Enter an OpenAIP API key.')).toBeVisible();
  await key.fill(' session-secret ');
  await expect(page.getByText('Enter an OpenAIP API key.')).toBeHidden();
  await page.getByRole('link', {name: 'Scenery', exact: true}).click();
  await page.getByRole('link', {name: 'Settings', exact: true}).click();
  await expect(key).toHaveValue('');
  await expect(first.getByRole('button', {name: 'Enrich airports'})).toBeDisabled();
  await key.fill(' session-secret ');
  await first.getByRole('button', {name: 'Enrich airports'}).click();
  const firstSetup = page.getByRole('region', {name: 'MSFS 2020', exact: true});
  await expect(firstSetup.getByRole('button', {name: 'Scan addons'})).toBeDisabled();
  await expect(second.getByRole('button', {name: 'Enrich airports'})).toBeEnabled();
  await page.evaluate(() =>
    (window as unknown as {finishEnrichment: () => void}).finishEnrichment()
  );
  await expect(page.getByText('Enrichment unavailable', {exact: true})).toBeVisible();
  await expect(firstSetup.getByRole('button', {name: 'Scan addons'})).toBeEnabled();
  await expect(key).toHaveValue(' session-secret ');
  await second.getByRole('button', {name: 'Enrich airports'}).click();
  const result = page.getByText('Updated 1 airport.', {exact: true});
  await expect(result).toBeVisible();
  await expect(page.locator('[aria-live="polite"]').filter({has: result})).toHaveCount(1);
  await page.getByRole('button', {name: 'Dismiss MSFS 2024 airport enrichment'}).click();
  await expect(result).toHaveCount(0);
  await expect(second.getByRole('button', {name: 'Enrich airports'})).not.toBeFocused();
  await expect(key).toHaveValue(' session-secret ');
  await key.press('Enter');
  await expect(key).toBeDisabled();
  await expect(page.getByRole('button', {name: 'Saving…', exact: true})).toBeDisabled();
  await page.evaluate(() => (window as unknown as {finishKey: () => void}).finishKey());
  await expect(
    page.getByRole('alert').filter({hasText: 'Key storage failed'})
  ).toBeVisible();
  await expect(key).toHaveValue(' session-secret ');
  await key.fill('replacement-secret');
  await expect(page.getByText('Key storage failed')).toBeHidden();
  await key.press('Enter');
  await expect(key).toBeDisabled();
  await page.evaluate(() => (window as unknown as {finishKey: () => void}).finishKey());
  await expect(page.getByText('API key saved.', {exact: true})).toBeVisible();
  await expect(key).toHaveValue('');
  await first.getByRole('button', {name: 'Enrich airports'}).click();
  await expect(result).toBeVisible();
  await key.fill('unsaved-secret');
  await openAip.getByRole('button', {name: 'Remove saved key'}).click();
  await expect(page.getByText('Key removal failed')).toBeVisible();
  await expect(key).toHaveValue('unsaved-secret');
  await openAip.getByRole('button', {name: 'Remove saved key'}).click();
  await expect(page.getByText('Saved API key removed.')).toBeVisible();
  await expect(key).toHaveValue('');
  await expect(first.getByRole('button', {name: 'Enrich airports'})).toBeDisabled();
  expect(
    await page.evaluate(() => (window as unknown as {enrichments: unknown}).enrichments)
  ).toEqual([
    {simulator: 'msfs2020', key: ' session-secret '},
    {simulator: 'msfs2024', key: ' session-secret '},
    {simulator: 'msfs2020', key: undefined},
  ]);
});

test('unavailable secure storage blocks saving while keeping session input', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let saves = 0;
    const library = [
      {
        simulator: 'msfs2020',
        communityPath: '/Community',
        scannedPath: null,
        scannedAt: null,
        addons: [],
        airports: [],
      },
    ];
    Object.assign(window, {
      getSaveCalls: () => saves,
      desktop: {
        getRuntimeHealth: async () => ({status: 'ready', database: 'connected'}),
        getFlights: async () => [],
        getAddonLibrary: async () => library,
        getOpenAiKeyStatus: async () => ({saved: false, available: true}),
        getOpenAiPreferences: async () => ({
          reasoningEffort: 'low',
        }),
        getOpenAipKeyStatus: async () => ({saved: true, available: false}),
        saveOpenAipKey: async () => {
          saves++;
        },
      },
    });
  });
  await page.goto('http://127.0.0.1:5173/#/settings');
  const key = page.getByLabel('OpenAIP API key', {exact: true});
  await expect(
    page.getByText('Secure storage is unavailable.', {exact: false})
  ).toBeVisible();
  await key.fill('session-secret');
  await expect(
    openAipSettings(page).getByRole('button', {name: 'Save API key', exact: true})
  ).toBeDisabled();
  await key.evaluate(input => input.closest('form')!.requestSubmit());
  await expect(key).toHaveValue('session-secret');
  await expect(page.getByRole('button', {name: 'Enrich airports'})).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      (window as unknown as {getSaveCalls: () => number}).getSaveCalls()
    )
  ).toBe(0);
});

test('library failures stay local while health and Settings remain available', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      desktop: {
        getRuntimeHealth: async () => ({status: 'ready', database: 'connected'}),
        getFlights: async () => [],
        getAddonLibrary: async () => {
          throw new Error('Library unavailable');
        },
        getOpenAiKeyStatus: async () => ({saved: false, available: true}),
        getOpenAiPreferences: async () => ({
          reasoningEffort: 'low',
        }),
        getOpenAipKeyStatus: async () => ({saved: false, available: true}),
      },
    });
  });
  await page.goto('http://127.0.0.1:5173');
  await expect(page.getByRole('alert')).toContainText(
    'Could not load the add-on library.'
  );
  await expect(page.getByRole('status')).toHaveText('Database connected');
  await page.getByRole('link', {name: 'Settings', exact: true}).click();
  await expect(page.getByRole('alert')).toHaveText('Could not load addon library.');
  await page.getByLabel('OpenAIP API key', {exact: true}).fill('session-secret');
  await expect(
    openAipSettings(page).getByRole('button', {name: 'Save API key', exact: true})
  ).toBeEnabled();
  await page.getByRole('link', {name: 'Scenery', exact: true}).click();
  await expect(page.getByRole('alert')).toHaveText('Could not load addon library.');
});
