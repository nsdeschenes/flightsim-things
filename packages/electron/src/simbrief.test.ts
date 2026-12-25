import {Effect} from 'effect';
import {expect, test, vi} from 'vitest';
import {flightFieldError} from '@flightsim-things/contract/flights';
import {parseFlightDraft, parseStatusChange} from './flights.js';
import {importSimBrief} from './simbrief.js';

const plan = {
  fetch: {status: 'Success', userid: '12345'},
  origin: {icao_code: 'ksea'},
  destination: {icao_code: 'KPDX'},
  aircraft: {icaocode: 'B738', reg: 'N12345'},
  atc: {callsign: 'ASA012'},
  general: {
    flight_number: '12',
    icao_airline: 'ASA',
    route: 'DCT OLM DCT',
    initial_altitude: '16000',
    route_distance: '130',
  },
  times: {est_time_enroute: '00:38:20'},
  alternate: [{icao_code: 'KEUG'}],
  text: {plan_html: '<script></script>'},
};

const draft = {
  departure: 'KSEA',
  arrival: 'KPDX',
  aircraftType: 'B738',
  callSign: 'ASA012',
  route: 'DCT OLM DCT',
  altitudeFt: 16000,
  distanceNm: 130,
  durationSec: 2300,
  alternate: 'KEUG',
};

test('requests the latest SimBrief plan by Pilot ID and returns just the draft', async () => {
  const request = vi.fn(async (_url: URL, _init: RequestInit) => Response.json(plan));
  expect(await Effect.runPromise(importSimBrief(' 12345 ', request))).toEqual(draft);
  const [[url, init]] = request.mock.calls;
  expect(url.toString()).toBe(
    'https://www.simbrief.com/api/xml.fetcher.php?userid=12345&json=v2&client=flightsim-things'
  );
  expect(init.redirect).toBe('error');
  expect(init.signal?.aborted).toBe(false);
});

test('encodes usernames and accepts alternate and duration in legacy formats', async () => {
  const request = vi.fn(async (_url: URL) =>
    Response.json({
      ...plan,
      atc: {callsign: {}},
      alternate: {icao_code: 'KGEG'},
      times: {est_time_enroute: '2400'},
    })
  );
  expect(await Effect.runPromise(importSimBrief('Pilot & Co', request))).toEqual({
    ...draft,
    callSign: 'ASA12',
    alternate: 'KGEG',
    durationSec: 2400,
  });
  expect(request.mock.calls[0][0].search).toBe(
    '?username=Pilot+%26+Co&json=v2&client=flightsim-things'
  );
});

test('uses the registration when available and allows a missing call sign only in a preview', async () => {
  const partial = {...plan, atc: {}, general: {route: {}}, alternate: [], times: {}};
  const imported = await Effect.runPromise(
    importSimBrief('pilot', async () => Response.json(partial))
  );
  expect(imported).toEqual({
    ...draft,
    callSign: 'N12345',
    route: '',
    alternate: null,
    durationSec: null,
    altitudeFt: null,
    distanceNm: null,
  });
  const preview = await Effect.runPromise(
    importSimBrief('pilot', async () =>
      Response.json({...partial, aircraft: {icao_code: 'C172'}})
    )
  );
  expect(preview.callSign).toBe('');
  expect(() => parseFlightDraft(preview)).toThrow();
});

test.each([
  [() => new Response(null, {status: 400}), 'No plan found'],
  [() => new Response(null, {status: 503}), 'could not retrieve'],
  [() => new Response('<xml/>'), 'Could not read'],
  [() => Response.json({...plan, fetch: {status: 'Error'}}), 'invalid flight plan'],
  [() => Response.json({...plan, destination: {}}), 'invalid flight plan'],
  [
    () => Response.json({...plan, times: {est_time_enroute: '00:99:00'}}),
    'invalid flight plan',
  ],
  [
    () => {
      throw new Error('offline');
    },
    'Could not reach',
  ],
] as const)('rejects a failed or malformed import (%#)', async (response, expected) => {
  await expect(
    Effect.runPromise(importSimBrief('pilot', async () => response()))
  ).rejects.toThrow(expected);
});

test('rejects invalid lookups without contacting SimBrief', async () => {
  const request = vi.fn();
  await expect(Effect.runPromise(importSimBrief('   ', request))).rejects.toThrow(
    'Enter a SimBrief Pilot ID'
  );
  expect(request).not.toHaveBeenCalled();
});

test('the form and desktop enforce the route length after uppercasing', () => {
  const limit = 'a'.repeat(4094) + 'ß';
  expect(flightFieldError('route', limit)).toBeUndefined();
  expect(parseFlightDraft({...draft, route: limit}).route).toHaveLength(4096);
  const overflow = limit + 'a';
  expect(flightFieldError('route', overflow)).toContain('4096');
  expect(() => parseFlightDraft({...draft, route: overflow})).toThrow('4096');
});

test.each(['departure', 'arrival', 'aircraftType', 'callSign'] as const)(
  'the form and desktop reject non-ASCII %s before uppercasing',
  field => {
    expect(flightFieldError(field, 'Aß')).toBeDefined();
    expect(() => parseFlightDraft({...draft, [field]: 'Aß'})).toThrow();
  }
);

test('SimBrief cannot convert invalid airport identifiers to ASCII', async () => {
  await expect(
    Effect.runPromise(
      importSimBrief('pilot', async () =>
        Response.json({...plan, origin: {icao_code: 'Aß'}})
      )
    )
  ).rejects.toThrow('invalid flight plan');
  expect(() => parseFlightDraft({...draft, alternate: 'Aß'})).toThrow('alternate');
});

test('normalizes manual flights and rejects invalid or privileged IPC fields', () => {
  expect(
    parseFlightDraft({...draft, callSign: ' asa012 ', route: 'dct olm dct'})
  ).toEqual(draft);
  expect(parseFlightDraft({...draft, departure: ' 52f ', arrival: 'custom01'})).toEqual({
    ...draft,
    departure: '52F',
    arrival: 'CUSTOM01',
  });
  for (const invalid of [
    {id: 4},
    {status: 'inFlight'},
    {arrival: 'KO'},
    {departure: 'CUSTOM001'},
    {arrival: '5-F'},
    {distanceNm: -5},
    {altitudeFt: 2.5},
    {aircraftType: ''},
    {route: 'A'.repeat(4097)},
  ]) {
    expect(() => parseFlightDraft({...draft, ...invalid})).toThrow();
  }
  expect(parseStatusChange({id: 3, status: 'completed'})).toEqual({
    id: 3,
    status: 'completed',
  });
  expect(() => parseStatusChange({id: -1, status: 'planned'})).toThrow();
  expect(() => parseStatusChange({id: 3, status: 'unknown'})).toThrow();
});

test('reports a SimBrief timeout while reading the response body', async () => {
  const controller = new AbortController();
  const timer = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
  try {
    const response = Response.json({});
    vi.spyOn(response, 'json').mockImplementation(async () => {
      controller.abort();
      throw new Error('aborted');
    });
    await expect(
      Effect.runPromise(importSimBrief('12345', async () => response))
    ).rejects.toMatchObject({message: 'SimBrief timed out. Try again.'});
  } finally {
    timer.mockRestore();
  }
});
