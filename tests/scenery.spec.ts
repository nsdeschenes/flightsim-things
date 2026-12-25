import {test, expect, type Page} from '@playwright/test';

async function openScenery(page: Page) {
  await page.addInitScript(() => {
    const airport = (
      sourceKey: string,
      name: string,
      longitude: number | null,
      latitude: number | null
    ) => ({
      folderName: 'airport-package',
      sourceKey,
      name,
      icaoCode: sourceKey,
      iataCode: null,
      longitude,
      latitude,
      elevationMeters: 0,
    });
    const library = ['msfs2020', 'msfs2024'].map(simulator => ({
      simulator,
      communityPath: '/Community',
      scannedPath: '/Community',
      scannedAt: '2026-01-01',
      addons: [
        {
          simulator,
          folderName: 'airport-package',
          folderPath: '/Community/airport-package',
          name: 'Regional scenery',
          contentType: 'SCENERY',
        },
      ],
      airports:
        simulator === 'msfs2020'
          ? [
              airport('ZERO', 'Zero airport', 0, 0),
              airport('NONE', 'Missing airport', null, null),
              airport('BAD', 'Invalid airport', 181, 45),
              airport('PART', 'Partial airport', 12, null),
              airport('NAN', 'Nonfinite airport', Number.NaN, 45),
              airport('INF', 'Infinite airport', 12, Number.POSITIVE_INFINITY),
              airport('LAT', 'Invalid latitude', 12, 91),
            ]
          : [
              airport('ZERO', 'Coincident airport', 0, 0),
              {...airport('ORPHAN', 'Orphan airport', -73, 45), folderName: 'orphan'},
            ],
    }));
    Object.assign(window, {
      desktop: {
        getRuntimeHealth: async () => ({status: 'ready', database: 'connected'}),
        getAddonLibrary: async () => library,
      },
    });
  });
  await page.goto('http://127.0.0.1:5173/#/scenery');
}

test('a stale airport link can be cleared to reveal scanned scenery', async ({page}) => {
  await openScenery(page);
  await page.goto('http://127.0.0.1:5173/#/scenery?airport=KSEA');
  await expect(page.getByText(/No scenery matches these filters/)).toBeVisible();
  await page.getByRole('button', {name: 'Clear filters'}).click();
  await expect(page.getByText(/11 installations/)).toBeVisible();
});

test('scenery links filtered installations and map without moving the camera on selection', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  await openScenery(page);
  const map = page.getByTestId('scenery-map');
  await expect(map.locator('svg').first()).toBeVisible();
  const initialBox = await map.boundingBox();
  expect(initialBox!.height).toBeCloseTo(Math.max(initialBox!.width / 2, 240), 0);
  await expect(
    page.getByText(
      '11 installations · 3 mapped · 8 without coordinates · 2 map locations',
      {exact: true}
    )
  ).toBeVisible();
  const markers = map.getByTestId('airport-marker');
  await expect(markers).toHaveCount(2);
  const equator = (await markers.first().boundingBox())!;
  const north = (await markers.last().boundingBox())!;
  // The two airports are 73 degrees apart in longitude, at 0° and 45° north.
  expect((equator.x - north.x) / initialBox!.width).toBeCloseTo(73 / 360, 3);
  expect((equator.y - north.y) / initialBox!.width).toBeCloseTo(0.140275, 3);
  expect(equator.width).toBeLessThanOrEqual(16);
  await markers.first().hover();
  await expect(page.getByRole('region', {name: 'Scenery map'})).toContainText(
    'Coincident airport / Zero airport'
  );
  await expect(map).not.toContainText('ZERO');
  await expect(map).not.toContainText('ORPHAN');
  await markers.first().click();
  await expect(map.getByText('2', {exact: true})).toHaveCount(0);
  await expect(
    page
      .getByRole('region', {name: 'Installation details'})
      .getByRole('group', {name: 'Installations at this location'})
  ).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', {name: 'Zoom in', exact: true}).click();
  await expect(map).toHaveAttribute('data-camera', /,1\.5$/);
  const camera = await map.getAttribute('data-camera');
  const coastline = map.getByTestId('map-land');
  const coastlinePath = await coastline.getAttribute('d');
  await page.getByRole('button', {name: 'Zero airport', exact: true}).click();
  await expect(map).toHaveAttribute('data-camera', camera!);
  await expect(coastline).toHaveAttribute('d', coastlinePath!);
  const details = page.getByRole('region', {name: 'Installation details'});
  await expect(details.getByText('0, 0', {exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Focus airport'})).toBeEnabled();
  await expect(
    details.getByRole('group', {name: 'Installations at this location'})
  ).toBeVisible();
  await details.getByRole('button', {name: /Coincident airport/}).click();
  await expect(details.getByRole('heading', {name: 'Coincident airport'})).toBeVisible();
  await expect(map).toHaveAttribute('data-camera', camera!);
  await page.getByRole('button', {name: 'Focus airport'}).click();
  await expect(map).toHaveAttribute('data-camera', /,6$/);
  await expect(coastline).not.toHaveAttribute('d', coastlinePath!);
  const zoomControls = page.getByRole('group', {name: 'Map controls'});
  await zoomControls.getByRole('button', {name: 'Zoom out'}).click();
  await expect(map).toHaveAttribute('data-camera', /,4$/);
  const reset = zoomControls.getByRole('button', {name: 'Reset map'});
  await reset.click();
  await expect(map).toHaveAttribute('data-camera', '0,0,1');
  await expect(details.getByRole('heading', {name: 'Coincident airport'})).toBeVisible();
  const box = await map.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  const overviewPath = await coastline.getAttribute('d');
  await page.mouse.wheel(0, -300);
  await expect(coastline).not.toHaveAttribute('d', overviewPath!);
  const zoomedCamera = (await map.getAttribute('data-camera'))!.split(',').map(Number);
  expect(zoomedCamera[2]).toBeGreaterThan(1);
  const zoomedPath = await coastline.getAttribute('d');
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + 40, box!.y + box!.height / 2 + 20, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(coastline).not.toHaveAttribute('d', zoomedPath!);
  const pannedCamera = (await map.getAttribute('data-camera'))!.split(',').map(Number);
  expect(pannedCamera[0]).toBeCloseTo(zoomedCamera[0]! + 40);
  expect(pannedCamera[1]).toBeCloseTo(zoomedCamera[1]! + 20);
  expect(pannedCamera[2]).toBe(zoomedCamera[2]);
  await reset.click();
  await expect(coastline).toHaveAttribute('d', overviewPath!);
  await page.getByRole('combobox', {name: 'Simulator', exact: true}).click();
  await page.getByRole('option', {name: 'MSFS 2020', exact: true}).click();
  await expect(
    details.getByText(
      'The selected installation is outside this view or no longer installed. Select an installation below.'
    )
  ).toBeVisible();
  await page.getByRole('combobox', {name: 'Location', exact: true}).click();
  await page.getByRole('option', {name: 'With coordinates', exact: true}).click();
  await expect(page.getByRole('table', {name: 'MSFS 2020 Airports (1)'})).toBeVisible();
  await expect(
    page.getByRole('button', {name: 'Missing airport', exact: true})
  ).toHaveCount(0);
  await page.getByRole('button', {name: 'Clear filters'}).click();
  await page.getByLabel('Search scenery').fill('Missing');
  await page.getByRole('button', {name: 'Missing airport', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Focus airport'})).toBeDisabled();
  await expect(details.getByText(/Unavailable. Enrich airports/)).toBeVisible();
  await page.getByLabel('Search scenery').fill('no-match');
  await expect(page.getByText(/No scenery matches these filters/)).toBeVisible();
  await page.getByRole('button', {name: 'Clear filters'}).click();
  await page.getByRole('button', {name: 'Regional scenery', exact: true}).first().click();
  await expect(
    details.getByText('MSFS 2020 · Scenery package', {exact: true})
  ).toBeVisible();
  await expect(page.getByRole('button', {name: 'Focus airport'})).toBeDisabled();
  await expect(
    details.getByText('Scenery packages have no airport point.')
  ).toBeVisible();
  await page.getByRole('button', {name: 'Orphan airport', exact: true}).click();
  await expect(details.getByText('Package metadata unavailable')).toBeVisible();
  await page.getByRole('button', {name: 'Zoom in', exact: true}).click();
  await page.setViewportSize({width: 560, height: 800});
  await expect(map).toHaveAttribute('data-camera', '0,0,1');
  await expect(map.locator('svg').first()).toBeVisible();
  const resizedBox = await map.boundingBox();
  expect(resizedBox!.height).toBeCloseTo(Math.max(resizedBox!.width / 2, 240), 0);
  await page.mouse.move(resizedBox!.x + 100, resizedBox!.y + 100);
  await page.clock.install();
  await page.mouse.wheel(0, -300);
  await page.mouse.down();
  await page.mouse.move(resizedBox!.x + 120, resizedBox!.y + 110);
  // D3 ends wheel gestures after 150ms, even when a mouse drag has since started.
  await page.clock.runFor(200);
  await page.getByRole('link', {name: 'Library', exact: true}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', {name: 'Library', exact: true})).toBeVisible();
  expect(
    await page.evaluate(() => {
      const event = new Event('selectstart', {bubbles: true, cancelable: true});
      document.documentElement.dispatchEvent(event);
      return event.defaultPrevented;
    })
  ).toBe(false);
  await page.mouse.up();
  await page.getByRole('link', {name: 'Scenery', exact: true}).click();
  await expect(map).toHaveAttribute('data-camera', '0,0,1');
  await page.getByRole('button', {name: 'Zoom in', exact: true}).click();
  await expect(map).toHaveAttribute('data-camera', /,1\.5$/);
  expect(errors).toEqual([]);
});

test('OpenStreetMap lines up with the selected airport and recovers from a tile outage', async ({
  page,
}) => {
  const tiles: string[] = [];
  let offline = false;
  await page.route('https://tile.openstreetmap.org/**', route => {
    tiles.push(route.request().url());
    return offline
      ? route.abort('internetdisconnected')
      : route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="skyblue"/></svg>',
        });
  });
  await openScenery(page);
  const map = page.getByTestId('scenery-map');
  const streets = page.getByRole('button', {name: 'OpenStreetMap', exact: true});
  await page.getByRole('button', {name: 'Orphan airport', exact: true}).click();
  await expect(map.getByTestId('map-land')).toBeVisible();
  expect(tiles).toEqual([]);

  await streets.click();
  await expect(streets).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', {name: /OpenStreetMap/})).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/copyright'
  );
  const url = 'https://tile.openstreetmap.org/12/1217/1473.png';
  const tile = map.locator(`image[href="${url}"]`);
  await expect(tile).toBeVisible();
  await expect.poll(() => tiles).toContain(url);
  const box = (await map.boundingBox())!;
  const image = (await tile.boundingBox())!;
  expect(image.x + 0.42222 * image.width).toBeCloseTo(box.x + box.width / 2, 0);
  expect(image.y + 0.43375 * image.height).toBeCloseTo(box.y + box.height / 2, 0);
  const marker = (await map.getByTestId('airport-marker').boundingBox())!;
  expect(marker.x + marker.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
  expect(marker.y + marker.height / 2).toBeCloseTo(box.y + box.height / 2, 0);

  offline = true;
  await page.getByRole('button', {name: 'Reset map'}).click();
  await expect(page.getByText(/OpenStreetMap unavailable/)).toBeVisible();
  await expect(map.getByTestId('map-land')).toBeVisible();
  await expect(streets).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('heading', {name: 'Orphan airport'})).toBeVisible();
  offline = false;
  await streets.click();
  await expect(tile).toBeVisible();
  await expect(page.getByText(/OpenStreetMap unavailable/)).toHaveCount(0);
  await streets.click();
  await expect(map.getByTestId('map-land')).toBeVisible();
  await expect(tile).toHaveCount(0);
});

test('OpenStreetMap keeps the previous tiles until the next zoom loads', async ({
  page,
}) => {
  const gate = Promise.withResolvers<void>();
  await page.route('https://tile.openstreetmap.org/**', async route => {
    if (route.request().url().includes('/13/')) {
      await gate.promise;
    }
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="green"/></svg>',
    });
  });
  await openScenery(page);
  await page.getByRole('button', {name: 'Orphan airport', exact: true}).click();
  await page.getByRole('button', {name: 'OpenStreetMap'}).click();
  const previous = page.locator('image[href$="/12/1217/1473.png"]');
  await expect(previous).toBeVisible();
  const request = page.waitForRequest('https://tile.openstreetmap.org/13/**');
  await page.getByRole('button', {name: 'Zoom in'}).click();
  await request;
  try {
    await expect(previous).toBeVisible({timeout: 1000});
  } finally {
    gate.resolve();
  }
  await expect(previous).toHaveCount(0);
  await expect(page.locator('image[href*="/13/"]').first()).toBeVisible();
  await page.getByRole('button', {name: 'Zoom out'}).click();
  await expect(previous).toBeVisible();
  await expect(page.locator('image[href*="/13/"]')).toHaveCount(0);
});

test('scenery shows loading and empty scan guidance', async ({page}) => {
  await page.addInitScript(() =>
    Object.assign(window, {
      desktop: {
        getRuntimeHealth: async () => ({status: 'ready', database: 'connected'}),
        getAddonLibrary: () =>
          new Promise(resolve =>
            Object.assign(window, {finishLibrary: () => resolve([])})
          ),
      },
    })
  );
  await page.goto('http://127.0.0.1:5173/#/scenery');
  await expect(page.getByText('Loading scenery library…')).toBeVisible();
  await page.evaluate(() =>
    (window as unknown as {finishLibrary: () => void}).finishLibrary()
  );
  await expect(
    page.getByText(/No scenery found. Save your Packages or Community folder/)
  ).toBeVisible();
});
