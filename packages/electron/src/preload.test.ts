import {beforeEach, expect, test, vi} from 'vitest';

import type {DesktopApi, SimulatorInventory} from '@flightsim-things/contract';

const transport = vi.hoisted(() => ({
  events: new (process.getBuiltinModule('node:events').EventEmitter)(),
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  expose: vi.fn<(name: string, api: DesktopApi) => void>(),
}));

vi.mock('electron', () => ({
  contextBridge: {exposeInMainWorld: transport.expose},
  ipcRenderer: Object.assign(transport.events, {invoke: transport.invoke}),
}));

import './preload.js';

const desktop = transport.expose.mock.calls[0][1];
const inventory: SimulatorInventory = {
  simulator: 'msfs2020',
  communityPath: '/community',
  scannedPath: '/community',
  scannedAt: '2026-11-15T00:00:00.000Z',
  addons: [
    {
      simulator: 'msfs2020',
      folderName: 'airport',
      folderPath: '/community/airport',
      name: 'Airport',
      version: null,
      creator: null,
      contentType: null,
      aircraftContainers: null,
    },
  ],
  airports: [
    {
      simulator: 'msfs2020',
      folderName: 'airport',
      sourceKey: 'airport:0',
      icaoCode: 'KSEA',
      iataCode: null,
      name: null,
      elevationMeters: null,
      latitude: 47.45,
      longitude: -122.31,
    },
  ],
};

const draft = {
  departure: 'KSEA',
  arrival: 'KLAX',
  aircraftType: 'B738',
  callSign: 'ASA910',
  route: 'DCT',
  alternate: null,
  distanceNm: null,
  altitudeFt: null,
  durationSec: null,
};
const flight = {
  ...draft,
  id: 1,
  createdAt: '2026-12-20T12:30:00.000Z',
  status: 'planned',
};

const enrichmentResult = {
  inventory,
  summary: {airports: 1, enriched: 1, unmatched: 0, ambiguous: 0, skipped: 0},
};

const calls: Array<{
  name: string;
  run: (api: DesktopApi) => Promise<unknown>;
  args: unknown[];
  result: unknown;
}> = [
  {
    name: 'getFlights',
    run: api => api.getFlights(),
    args: ['flights:list'],
    result: [flight],
  },
  {
    name: 'addFlight',
    run: api => api.addFlight(draft),
    args: ['flights:add', draft],
    result: flight,
  },
  {
    name: 'setFlightStatus',
    run: api => api.setFlightStatus(1, 'completed'),
    args: ['flights:set-status', 1, 'completed'],
    result: {...flight, status: 'completed'},
  },
  {
    name: 'importSimBrief',
    run: api => api.importSimBrief('12345'),
    args: ['flights:import-simbrief', '12345'],
    result: draft,
  },
  {
    name: 'suggestFlight',
    run: api => api.suggestFlight({simulator: 'msfs2020', mode: 'random'}),
    args: ['flights:suggest', {simulator: 'msfs2020', mode: 'random'}],
    result: {
      draft,
      departureIata: 'SEA',
      arrivalIata: 'LAX',
      iataCallSign: 'AS910',
      airline: 'Alaska Airlines',
      aircraftPackage: '737-800',
      liveryPackage: 'Alaska',
      rationale: 'Sample flight.',
      source: null,
    },
  },
  {
    name: 'getOpenAipKeyStatus',
    run: api => api.getOpenAipKeyStatus(),
    args: ['openaip:key-status'],
    result: {saved: false, available: true},
  },
  {
    name: 'saveOpenAipKey',
    run: api => api.saveOpenAipKey('key'),
    args: ['openaip:save-key', 'key'],
    result: {saved: true, available: true},
  },
  {
    name: 'removeOpenAipKey',
    run: api => api.removeOpenAipKey(),
    args: ['openaip:remove-key'],
    result: {saved: false, available: true},
  },
  {
    name: 'getOpenAiKeyStatus',
    run: api => api.getOpenAiKeyStatus(),
    args: ['openai:key-status'],
    result: {saved: false, available: true},
  },
  {
    name: 'saveOpenAiKey',
    run: api => api.saveOpenAiKey('key'),
    args: ['openai:save-key', 'key'],
    result: {saved: true, available: true},
  },
  {
    name: 'removeOpenAiKey',
    run: api => api.removeOpenAiKey(),
    args: ['openai:remove-key'],
    result: {saved: false, available: true},
  },
  {
    name: 'getOpenAiPreferences',
    run: api => api.getOpenAiPreferences(),
    args: ['openai:preferences'],
    result: {reasoningEffort: 'low'},
  },
  {
    name: 'saveOpenAiPreferences',
    run: api => api.saveOpenAiPreferences({reasoningEffort: 'high'}),
    args: ['openai:save-preferences', {reasoningEffort: 'high'}],
    result: {reasoningEffort: 'high'},
  },
  {
    name: 'getRuntimeHealth',
    run: api => api.getRuntimeHealth(),
    args: ['runtime:health'],
    result: {status: 'ready', database: 'connected'},
  },
  {
    name: 'getAddonLibrary',
    run: api => api.getAddonLibrary(),
    args: ['addons:library'],
    result: [inventory],
  },
  {
    name: 'saveCommunityPath',
    run: api => api.saveCommunityPath('msfs2020', '/community'),
    args: ['addons:save-community-path', 'msfs2020', '/community'],
    result: inventory,
  },
  {
    name: 'scanAddons',
    run: api => api.scanAddons('msfs2020'),
    args: ['addons:scan', 'msfs2020'],
    result: {inventory, warnings: [{folderName: 'broken', message: 'Invalid manifest'}]},
  },
  {
    name: 'enrichAirports',
    run: api => api.enrichAirports('msfs2020', 'key'),
    args: ['airports:enrich', 'msfs2020', 'key'],
    result: enrichmentResult,
  },
];

beforeEach(() => transport.invoke.mockReset());

test.each(calls)('$name preserves Promise results and IPC arguments', async call => {
  transport.invoke.mockResolvedValueOnce(call.result);
  expect(await call.run(desktop)).toEqual(call.result);
  expect(transport.invoke).toHaveBeenCalledExactlyOnceWith(...call.args);
});

test.each(calls)('$name rejects an invalid IPC response', async call => {
  transport.invoke.mockResolvedValueOnce(null);
  await expect(call.run(desktop)).rejects.toThrow();
});

test('normalizes enrichment errors without a progress listener', async () => {
  transport.invoke.mockRejectedValueOnce(
    new Error("Error invoking remote method 'airports:enrich': OpenAipError: Offline")
  );
  await expect(desktop.enrichAirports('msfs2020')).rejects.toThrow(/^Offline$/);
  expect(transport.events.listenerCount('airports:progress')).toBe(0);
});

test('delivers valid progress only to its request and stops on success or failure', async () => {
  const first = vi.fn();
  const second = vi.fn();
  transport.invoke
    .mockResolvedValueOnce(enrichmentResult)
    .mockRejectedValueOnce(
      new Error("Error invoking remote method 'airports:enrich': OpenAipError: Offline")
    );
  const success = desktop.enrichAirports('msfs2020', 'key', first);
  const failure = desktop.enrichAirports('msfs2024', undefined, second);
  const [a, b] = transport.invoke.mock.calls.map(args => args[3]);
  const send = (id: unknown, checked: number) =>
    transport.events.emit('airports:progress', {}, id, {checked, total: 2});
  send(a, 0);
  send(a, 3);
  send(b, 0.5);
  send(b, 1);
  await expect(success).resolves.toEqual(enrichmentResult);
  await expect(failure).rejects.toThrow(/^Offline$/);
  send(a, 2);
  send(b, 2);
  expect(first).toHaveBeenCalledExactlyOnceWith({checked: 0, total: 2});
  expect(second).toHaveBeenCalledExactlyOnceWith({checked: 1, total: 2});
});

test('rejects malformed nested airport data before exposing it to the renderer', async () => {
  transport.invoke.mockResolvedValueOnce([
    {...inventory, airports: [{...inventory.airports[0], longitude: 'invalid'}]},
  ]);
  await expect(desktop.getAddonLibrary()).rejects.toThrow(/longitude/);
});

test('rejects unsupported simulators from the main process', async () => {
  transport.invoke.mockResolvedValueOnce([{...inventory, simulator: 'unsupported'}]);
  await expect(desktop.getAddonLibrary()).rejects.toThrow(/simulator/);
});

test('propagates IPC transport failures as rejected Promises', async () => {
  transport.invoke.mockRejectedValueOnce(new Error('Database unavailable'));
  await expect(desktop.getRuntimeHealth()).rejects.toThrow('Database unavailable');
});
