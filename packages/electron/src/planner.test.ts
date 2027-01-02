import {
  compatibleLiveries,
  packageAircraftType,
  plannerChoices,
} from '@flightsim-things/contract/flights';
import {Effect} from 'effect';
import {afterEach, expect, test, vi} from 'vitest';

import {databaseFixture} from './database-fixture.js';
import {seedDemoLibrary} from './demo.js';
import {createOpenAi} from './openai.js';
import {suggestFlight} from './planner.js';

const source = 'https://example.org/service';
const flight = {
  departure: 'KSEA',
  arrival: 'LOWI',
  departureIata: 'XXX',
  arrivalIata: null,
  aircraft: 0,
  livery: 0,
  aircraftType: 'B738',
  airline: 'Northern Lights',
  airlineIcao: 'NLT',
  airlineIata: 'N1',
  flightNumber: '023',
  rationale: 'A fictional charter.',
  source: null,
};
const departure = {simulator: 'msfs2020', mode: 'departure', departure: 'KSEA'};
const aircraft = {
  simulator: 'msfs2020',
  mode: 'aircraft',
  aircraft: 'demo-aircraft-737',
  livery: 'demo-livery-northern-lights',
};

function response(result: unknown, searchUrl = source) {
  return Response.json({
    id: 'resp_test',
    output: [
      {
        type: 'web_search_call',
        id: 'ws_test',
        status: 'completed',
        action: {
          type: 'search',
          query: 'service',
          sources: [{type: 'url', url: searchUrl}],
        },
      },
      {
        type: 'message',
        id: 'msg_test',
        role: 'assistant',
        content: [{type: 'output_text', text: JSON.stringify(result), annotations: []}],
      },
    ],
    usage: {input_tokens: 2, output_tokens: 1},
  });
}

async function planner(f: Awaited<ReturnType<typeof databaseFixture>>) {
  await Effect.runPromise(seedDemoLibrary(f.database));
  const openAi = createOpenAi(f.directory, {
    available: () => true,
    encrypt: value => Buffer.from(value),
    decrypt: bytes => bytes.toString(),
  });
  await Effect.runPromise(openAi.key.save('test-planning-key'));
  return (request: unknown) =>
    Effect.runPromise(suggestFlight(f.database, openAi, request));
}

afterEach(() => vi.unstubAllGlobals());

test('searches only the selected scan and returns an editable fictional flight without saving', async () => {
  await using f = await databaseFixture();
  const plan = await planner(f);
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => response(flight));
  vi.stubGlobal('fetch', fetch);
  expect(await plan(departure)).toEqual({
    draft: {
      departure: 'KSEA',
      arrival: 'LOWI',
      aircraftType: 'B738',
      callSign: 'NLT023',
      route: '',
      alternate: null,
      distanceNm: null,
      altitudeFt: null,
      durationSec: null,
    },
    departureIata: 'SEA',
    arrivalIata: 'INN',
    iataCallSign: 'N1023',
    airline: 'Northern Lights',
    aircraftPackage: 'Demo 737-800',
    liveryPackage: 'Demo 737-800 Northern Lights Livery',
    rationale: 'A fictional charter.',
    source: null,
  });
  expect(await Effect.runPromise(f.database.getFlights())).toEqual([]);
  const body = JSON.parse(String(fetch.mock.calls[0][1].body));
  expect(body).toMatchObject({
    tool_choice: 'required',
    tools: [{type: 'web_search'}],
    store: false,
    text: {
      format: {type: 'json_schema', strict: true, schema: {additionalProperties: false}},
    },
  });
  const prompt = JSON.stringify(body.input);
  expect(prompt).toContain('Northern Lights');
  expect(prompt).not.toMatch(
    /test-planning-key|demo-aircraft-737|fixtures|Pacific Blue|CYUL|manifest/
  );
});

test('random mode lets the model choose both airports and any installed aircraft and livery', async () => {
  await using f = await databaseFixture();
  const plan = await planner(f);
  const scan = await Effect.runPromise(f.database.getInventory('msfs2020'));
  const addons = scan.addons.map(addon => ({...addon, manifestJson: '{}'}));
  for (const [contentType, name] of [
    ['AIRCRAFT', 'Demo A320'],
    ['LIVERY', 'Demo A320 Coastal Livery'],
  ]) {
    addons.push({...addons[0], contentType, name, folderName: name});
  }
  await Effect.runPromise(
    f.database.replaceInventory('msfs2020', scan.scannedPath!, addons, scan.airports)
  );
  const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
    response({
      ...flight,
      departure: 'LOWI',
      arrival: 'KSEA',
      aircraft: 1,
      livery: 1,
      aircraftType: 'A320',
      airline: 'Coastal',
      airlineIcao: 'CST',
      airlineIata: 'C1',
    })
  );
  vi.stubGlobal('fetch', fetch);
  const suggestion = await plan({simulator: 'msfs2020', mode: 'random'});
  expect(suggestion.draft).toMatchObject({
    departure: 'LOWI',
    arrival: 'KSEA',
    aircraftType: 'A320',
    callSign: 'CST023',
  });
  const {input} = JSON.parse(String(fetch.mock.calls[0][1].body));
  const prompt = JSON.parse(
    input.find((item: {role: string}) => item.role === 'user').content[0].text
  );
  expect(prompt).not.toHaveProperty('requiredDeparture');
  expect(prompt.airports).toEqual({KSEA: 'SEA', LOWI: 'INN', NZQN: 'ZQN'});
  expect(prompt.aircraft).toEqual([
    {id: 0, name: 'Demo 737-800'},
    {id: 1, name: 'Demo A320'},
  ]);
  expect(prompt.liveries).toEqual([
    {id: 0, name: 'Demo 737-800 Northern Lights Livery', aircraftIds: [0]},
    {id: 1, name: 'Demo A320 Coastal Livery', aircraftIds: [1]},
  ]);
});

test('limits the model to compatible aircraft IDs and rejects a mismatched response', async () => {
  await using f = await databaseFixture();
  const plan = await planner(f);
  const scan = await Effect.runPromise(f.database.getInventory('msfs2020'));
  const addons = [
    ['AIRCRAFT', 'A320neo', 'asobo_a320_neo'],
    ['AIRCRAFT', 'FlyByWire A32NX', 'flybywire_a320_neo'],
    ['AIRCRAFT', 'Widebody A350-900', 'a350_base'],
    ['LIVERY', 'A320NEO HKE', 'asobo_a320_neo', 'a350_base'],
    ['LIVERY', 'Blue A32NX', 'flybywire_a320_neo'],
    ['LIVERY', 'Coastal A350-900', 'a350_base'],
  ].map(([contentType, name, ...aircraftContainers]) => ({
    ...scan.addons[0],
    name,
    folderName: name,
    contentType,
    aircraftContainers,
    manifestJson: '{}',
  }));
  await Effect.runPromise(
    f.database.replaceInventory('msfs2020', scan.scannedPath!, addons, scan.airports)
  );
  const pick = {
    ...flight,
    aircraftType: 'A20N',
    airline: 'HK Express',
    airlineIcao: 'HKE',
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response({...pick, aircraft: 1}))
    .mockResolvedValueOnce(response({...pick, aircraft: 2, aircraftType: 'A359'}))
    .mockResolvedValueOnce(response(pick));
  vi.stubGlobal('fetch', fetch);
  await expect(
    plan({...aircraft, aircraft: 'FlyByWire A32NX', livery: 'A320NEO HKE'})
  ).rejects.toThrow(/matching airline livery/);
  expect(fetch).not.toHaveBeenCalled();
  await expect(plan({simulator: 'msfs2020', mode: 'random'})).rejects.toThrow(
    /suggestion/
  );
  await expect(plan(departure)).rejects.toThrow(/suggestion/);
  expect((await plan(departure)).aircraftPackage).toBe('A320neo');
  for (const [, init] of fetch.mock.calls) {
    const {input} = JSON.parse(String(init.body));
    const prompt = input.find((item: {role: string}) => item.role === 'user').content[0]
      .text;
    expect(prompt).not.toMatch(/asobo_a320_neo|flybywire_a320_neo|a350_base/i);
    expect(JSON.parse(prompt).liveries).toEqual([
      {id: 0, name: 'A320NEO HKE', aircraftIds: [0]},
      {id: 1, name: 'Blue A32NX', aircraftIds: [1]},
      {id: 2, name: 'Coastal A350-900', aircraftIds: [2]},
    ]);
  }
});

test('accepts search evidence only for the selected source, with or without an airline lock', async () => {
  await using f = await databaseFixture();
  const plan = await planner(f);
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(response({...flight, source}))
      .mockResolvedValueOnce(
        response({...flight, source: 'https://example.org/unrelated'})
      )
  );
  expect((await plan(aircraft)).source).toBe(source);
  expect((await plan({...aircraft, livery: undefined})).source).toBeNull();
});

test.each(['https://', 'http://example.org', 'https://user@example.org'])(
  'discards an unsafe citation even when search returns %s',
  async url => {
    await using f = await databaseFixture();
    const plan = await planner(f);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response({...flight, source: url}, url))
    );
    expect((await plan(aircraft)).source).toBeNull();
  }
);

test('rejects incompatible locks, mixed modes and stale scans before any search', async () => {
  await using f = await databaseFixture();
  const plan = await planner(f);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  for (const request of [
    {...departure, departure: 'CYUL'},
    {...aircraft, livery: 'demo-livery-pacific-blue'},
    {...aircraft, aircraft: 'demo-aircraft-a350'},
    {...departure, mode: 'random'},
  ]) {
    await expect(plan(request)).rejects.toThrow();
  }
  await Effect.runPromise(f.database.saveCommunityPath('msfs2020', '/changed'));
  await expect(plan(departure)).rejects.toThrow(/scan/i);
  expect(fetch).not.toHaveBeenCalled();
});

test('rejects invented packages, altered aircraft types, airport swaps and malformed callsigns', async () => {
  await using f = await databaseFixture();
  const plan = await planner(f);
  for (const change of [
    {aircraft: 1},
    {livery: 1},
    {aircraftType: 'A359'},
    {arrival: 'KSEA'},
    {departure: 'NZQN'},
    {arrival: 'CYUL'},
    {airline: 'Other Airline'},
    {airlineIata: '?A'},
    {flightNumber: '1x3'},
  ]) {
    vi.stubGlobal('fetch', async () => response({...flight, ...change}));
    await expect(plan(departure)).rejects.toThrow(/suggestion/);
  }
  vi.stubGlobal('fetch', async () => {
    throw new Error('SECRET');
  });
  await expect(plan(aircraft)).rejects.toThrow(/^Could not search/);
});

test('the aircraft menu pairs common type aliases and excludes unrelated installed liveries', async () => {
  await using f = await databaseFixture();
  await Effect.runPromise(seedDemoLibrary(f.database));
  const inventory = await Effect.runPromise(f.database.getInventory('msfs2020'));
  const plane = inventory.addons.find(addon => addon.contentType === 'AIRCRAFT')!;
  const livery = inventory.addons.find(addon => addon.contentType === 'LIVERY')!;
  const options = plannerChoices({
    ...inventory,
    addons: [
      plane,
      {...plane, name: 'A350-900'},
      {...livery, name: 'Northern Lights B738'},
      {...livery, name: 'A320neo Blue'},
    ],
    airports: [
      {...inventory.airports[0], icaoCode: 'KSEA', iataCode: null},
      {...inventory.airports[0], icaoCode: 'KSEA', iataCode: 'SEA'},
      {...inventory.airports[0], icaoCode: 'ZZZZ', iataCode: null},
      {...inventory.airports[0], icaoCode: '52F'},
    ],
  });
  expect([...options.airports]).toEqual([
    ['KSEA', 'SEA'],
    ['ZZZZ', null],
  ]);
  expect(options.aircraft.map(item => item.name)).toEqual(['Demo 737-800']);
  expect(compatibleLiveries(plane, options.liveries).map(item => item.name)).toEqual([
    'Northern Lights B738',
  ]);
  expect(plannerChoices({...inventory, addons: [plane]}).aircraft).toEqual([]);
});

test.each([
  ['Air Canada A320-200', 'A320'],
  ['Fenix A320ceo', 'A320'],
  ['Delta B737 MAX 8', 'B38M'],
  ['737-MAX9', 'B39M'],
  ['Airbus A320 neo', 'A20N'],
])('recognizes the aircraft type in %s', (title, code) => {
  expect(packageAircraftType(title)).toBe(code);
});
