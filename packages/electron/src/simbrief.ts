import {Effect, Schema} from 'effect';
import {pilotError} from '@flightsim-things/contract/flights';
import {parseFlightDraft} from './flights.js';
import {validate} from './errors.js';

const section = Schema.Record(Schema.String, Schema.Unknown);
const decodePlan = Schema.decodeUnknownSync(
  Schema.Struct({
    fetch: Schema.optional(section),
    origin: section,
    destination: section,
    aircraft: section,
    atc: Schema.optional(section),
    general: Schema.optional(section),
    times: Schema.optional(section),
    alternate: Schema.optional(
      Schema.NullOr(Schema.Union([section, Schema.Array(section)]))
    ),
  })
);

function text(value: unknown) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';
}

function estimate(value: unknown) {
  const digits = text(value);
  return digits ? Number(digits) : null;
}

function duration(value: unknown) {
  const clock = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(text(value));
  return clock
    ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
    : estimate(value);
}

function fallbackCallSign(general: typeof section.Type, aircraft: typeof section.Type) {
  const number = text(general.flight_number);
  return number ? text(general.icao_airline) + number : text(aircraft.reg);
}

function parsePlan(value: unknown) {
  const {
    fetch,
    origin,
    destination,
    aircraft,
    general = {},
    atc = {},
    times = {},
    alternate,
  } = decodePlan(value);
  if (fetch?.status && fetch.status !== 'Success') {
    throw new Error('SimBrief could not load the plan.');
  }
  const firstAlternate = Array.isArray(alternate) ? alternate[0] : alternate;
  return parseFlightDraft(
    {
      departure: text(origin.icao_code),
      arrival: text(destination.icao_code),
      aircraftType: text(aircraft.icaocode) || text(aircraft.icao_code),
      callSign: text(atc.callsign) || fallbackCallSign(general, aircraft),
      route: text(general.route),
      alternate: text(firstAlternate?.icao_code) || null,
      altitudeFt: estimate(general.initial_altitude),
      distanceNm: estimate(general.route_distance),
      durationSec: duration(times.est_time_enroute),
    },
    true
  );
}

export const importSimBrief = Effect.fn(function* (
  pilot: unknown,
  request: (url: URL, init: RequestInit) => Promise<Response> = fetch
) {
  const id = typeof pilot === 'string' ? pilot.trim() : '';
  const error = pilotError(id);
  if (error) {
    return yield* Effect.fail(new Error(error));
  }
  const url = new URL('https://www.simbrief.com/api/xml.fetcher.php');
  url.searchParams.set(/^\d+$/.test(id) ? 'userid' : 'username', id);
  url.searchParams.set('json', 'v2');
  url.searchParams.set('client', 'flightsim-things');
  const timeoutMessage = 'SimBrief timed out. Try again.';
  const timeout = AbortSignal.timeout(30000);
  const response = yield* Effect.tryPromise({
    try: signal =>
      request(url, {
        redirect: 'error',
        signal: AbortSignal.any([signal, timeout]),
      }),
    catch: () =>
      new Error(
        timeout.aborted
          ? timeoutMessage
          : 'Could not reach SimBrief. Check your connection and try again.'
      ),
  });
  if (!response.ok) {
    return yield* Effect.fail(
      new Error(
        response.status === 400
          ? 'No plan found. Check your Pilot ID or username and generate a plan in SimBrief.'
          : 'SimBrief could not retrieve your plan. Try again later.'
      )
    );
  }
  const json = yield* Effect.tryPromise({
    try: () => response.json(),
    catch: () =>
      new Error(
        timeout.aborted
          ? timeoutMessage
          : 'Could not read the SimBrief response. Try again.'
      ),
  });
  return yield* validate(() => parsePlan(json)).pipe(
    Effect.mapError(
      () =>
        new Error(
          'SimBrief returned an invalid flight plan. Check your plan and try again.'
        )
    )
  );
});
