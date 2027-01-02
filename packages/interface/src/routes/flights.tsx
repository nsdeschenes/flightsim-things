import {formProps} from '../form-props';
import type {Flight, FlightDraft, FlightStatus} from '@flightsim-things/contract';
import {
  flightFieldError,
  flightFields,
  normalizeFlightField,
  pilotError,
} from '@flightsim-things/contract/flights';
import * as stylex from '@stylexjs/stylex';
import {revalidateLogic, useForm} from '@tanstack/react-form';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import {createFileRoute} from '@tanstack/react-router';
import {useMemo} from 'react';
import {Button} from '../components/button';
import {Controls} from '../components/controls';
import {FieldControl} from '../components/field-control';
import {FieldSelect} from '../components/field-select';
import {FlightAirport, FlightInput} from '../components/flight-airport';
import {FlightPlanner} from '../components/flight-planner';
import {FormField} from '../components/form-field';
import {Heading} from '../components/heading';
import {Section} from '../components/section';
import {flightAirports, flightDuration, type FlightAirports} from '../library';
import {
  addFlightOptions,
  desktopLoader,
  desktopQueries,
  importSimBriefOptions,
  setFlightStatusOptions,
} from '../queries';
import {colors} from '../styles/colors.stylex';
import {controlStyles} from '../styles/control-styles';
import {feedbackStyles} from '../styles/feedback';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';

export const Route = createFileRoute('/flights')({
  loader: desktopLoader(client => [client.query(desktopQueries.flights)]),
  component: Flights,
});

const emptyDraft: FlightDraft = {
  departure: '',
  arrival: '',
  aircraftType: '',
  callSign: '',
  route: '',
  alternate: null,
  altitudeFt: null,
  distanceNm: null,
  durationSec: null,
};

const fields = {
  departure: {label: 'Departure', placeholder: 'KSEA'},
  arrival: {label: 'Arrival', placeholder: 'KPDX'},
  aircraftType: {label: 'Aircraft type', placeholder: 'B738'},
  callSign: {label: 'Call sign', placeholder: 'ASA012'},
  route: {label: 'Route', placeholder: 'Optional'},
};

const statusLabels = {
  planned: 'Planned',
  inFlight: 'In flight',
  completed: 'Completed',
} satisfies Record<FlightStatus, string>;

function Flights() {
  const library = useQuery(desktopQueries.scannedLibrary);
  const airports = useMemo(() => flightAirports(library.data ?? []), [library.data]);
  return (
    <>
      <Heading>Flights</Heading>
      <div {...stylex.props(styles.workspace)}>
        <NewFlight airports={airports} />
        <Section id="flight-log" aria-label="Flight log">
          <Heading as="h3">Flight log</Heading>
          {window.desktop && <FlightLog airports={airports} />}
        </Section>
      </div>
    </>
  );
}

function FlightLog({airports}: {airports: FlightAirports}) {
  const log = useQuery(desktopQueries.flights);
  if (log.isError) {
    return (
      <div role="alert" {...stylex.props(feedbackStyles.alert)}>
        Could not load flights. <Button onClick={() => void log.refetch()}>Retry</Button>
      </div>
    );
  }
  if (!log.data) {
    return <p>Loading flights…</p>;
  }
  if (!log.data.length) {
    return <p>No flights saved yet.</p>;
  }
  return log.data.map(flight => (
    <LogEntry key={flight.id} flight={flight} airports={airports} />
  ));
}

function NewFlight({airports}: {airports: FlightAirports}) {
  const client = useQueryClient();
  const save = useMutation(addFlightOptions(client));
  const lookup = useMutation(importSimBriefOptions);
  const disabled = !window.desktop || lookup.isPending || save.isPending;
  const form = useForm({
    defaultValues: emptyDraft,
    validationLogic: revalidateLogic(),
    onSubmit: ({value}) => {
      if (!disabled) {
        lookup.reset();
        save.mutate(value, {onSuccess: () => form.reset()});
      }
    },
  });

  function clearEstimates() {
    for (const key of ['alternate', 'altitudeFt', 'distanceNm', 'durationSec'] as const) {
      if (form.getFieldValue(key) !== null) {
        form.setFieldValue(key, null);
      }
    }
    lookup.reset();
  }

  return (
    <Section aria-label="New flight">
      <Heading as="h3">New flight</Heading>
      <form {...formProps(form)} {...stylex.props(styles.draft)}>
        <div {...stylex.props(styles.grid)}>
          {flightFields.map(name => (
            <form.Field
              key={name}
              name={name}
              validators={{onDynamic: ({value}) => flightFieldError(name, value)}}
            >
              {field => (
                <FormField
                  field={field}
                  inputId={name}
                  label={fields[name].label}
                  disabled={disabled}
                  {...stylex.props(controlStyles.field, name === 'route' && styles.route)}
                >
                  <div {...stylex.props(styles.input)}>
                    <FlightInput
                      airports={airports}
                      id={name}
                      placeholder={fields[name].placeholder}
                      disabled={disabled}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onValueChange={value => {
                        const previous = field.state.value;
                        field.handleChange(value);
                        if (
                          name !== 'callSign' &&
                          normalizeFlightField(previous) !== normalizeFlightField(value)
                        ) {
                          clearEstimates();
                        }
                        save.reset();
                      }}
                    />
                  </div>
                </FormField>
              )}
            </form.Field>
          ))}
        </div>
        <form.Subscribe selector={state => state.values}>
          {draft => <PlanDetails flight={draft} />}
        </form.Subscribe>
        <FlightActions
          disabled={disabled}
          save={save}
          onClear={() => {
            form.reset();
            lookup.reset();
            save.reset();
          }}
        />
      </form>
      <SimBriefLookup
        disabled={disabled}
        lookup={lookup}
        onImport={pilot => {
          save.reset();
          lookup.mutate(pilot, {
            onSuccess: plan => form.reset(plan, {keepDefaultValues: true}),
          });
        }}
      />
      {window.desktop && (
        <FlightPlanner
          disabled={disabled}
          onApply={draft => {
            save.reset();
            lookup.reset();
            form.reset(draft, {keepDefaultValues: true});
            document.getElementById('departure')?.focus();
          }}
        />
      )}
    </Section>
  );
}

function FlightActions({
  disabled,
  save,
  onClear,
}: {
  disabled: boolean;
  save: UseMutationResult<Flight, Error, FlightDraft>;
  onClear: () => void;
}) {
  return (
    <>
      <Controls>
        <Button type="submit" disabled={disabled}>
          {save.isPending ? 'Saving…' : 'Save flight'}
        </Button>
        <Button type="button" disabled={disabled} onClick={onClear}>
          Clear
        </Button>
        {save.isSuccess && (
          <p aria-live="polite" {...stylex.props(styles.notice)}>
            {save.data.callSign} saved.
          </p>
        )}
      </Controls>
      {save.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          Could not save the flight. Try again.
        </p>
      )}
    </>
  );
}

function SimBriefLookup({
  disabled,
  lookup,
  onImport,
}: {
  disabled: boolean;
  lookup: UseMutationResult<FlightDraft, Error, string>;
  onImport: (pilot: string) => void;
}) {
  const pilot = useForm({
    defaultValues: {pilot: ''},
    validationLogic: revalidateLogic(),
    onSubmit: ({value}) => {
      if (!disabled) {
        onImport(value.pilot);
      }
    },
  });
  return (
    <>
      <form {...formProps(pilot)}>
        <pilot.Field
          name="pilot"
          validators={{onDynamic: ({value}) => pilotError(value)}}
        >
          {field => (
            <FormField
              field={field}
              inputId="pilot"
              label="SimBrief Pilot ID or username"
              disabled={disabled}
            >
              <Controls>
                <FieldControl
                  id="pilot"
                  autoComplete="off"
                  disabled={disabled}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={value => {
                    field.handleChange(value);
                    lookup.reset();
                  }}
                />
                <Button type="submit" disabled={disabled}>
                  {lookup.isPending ? 'Importing…' : 'Import from SimBrief'}
                </Button>
              </Controls>
            </FormField>
          )}
        </pilot.Field>
      </form>
      {lookup.isSuccess && (
        <p aria-live="polite" {...stylex.props(styles.notice)}>
          Plan imported. Review it before saving.
        </p>
      )}
      {lookup.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          {lookup.error.message}
        </p>
      )}
    </>
  );
}

function measurement(value: number | null, unit: string) {
  return value === null ? null : `${value.toLocaleString()} ${unit}`;
}

function PlanDetails({flight}: {flight: FlightDraft}) {
  const {alternate, altitudeFt, distanceNm, durationSec} = flight;
  const details = [
    alternate && `Alternate ${alternate}`,
    measurement(altitudeFt, 'ft'),
    measurement(distanceNm, 'NM'),
    durationSec !== null && `${flightDuration(durationSec)} en route`,
  ].filter(Boolean);
  return (
    details.length > 0 && (
      <p {...stylex.props(styles.meta)}>SimBrief · {details.join(' · ')}</p>
    )
  );
}

function LogEntry({flight, airports}: {flight: Flight; airports: FlightAirports}) {
  const client = useQueryClient();
  const update = useMutation(setFlightStatusOptions(client, flight.id));
  return (
    <article {...stylex.props(styles.entry)}>
      <div {...stylex.props(styles.summary)}>
        <h4 {...stylex.props(styles.airports)}>
          <FlightAirport code={flight.departure} airports={airports} /> →{' '}
          <FlightAirport code={flight.arrival} airports={airports} />
        </h4>
        <span>
          {flight.callSign} · {flight.aircraftType}
        </span>
        <time {...stylex.props(styles.meta)} dateTime={flight.createdAt}>
          {new Date(flight.createdAt).toLocaleString(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        </time>
      </div>
      <div>
        <FieldSelect<FlightStatus>
          items={statusLabels}
          name={'status-' + flight.id}
          label={'Status for ' + flight.callSign}
          value={flight.status}
          disabled={update.isPending}
          onValueChange={value => update.mutate(value)}
        />
        {update.isError && (
          <p role="alert" {...stylex.props(feedbackStyles.error)}>
            Could not update the status. Try again.
          </p>
        )}
      </div>
      {flight.route && <p {...stylex.props(styles.path)}>{flight.route}</p>}
      <PlanDetails flight={flight} />
    </article>
  );
}

const styles = stylex.create({
  workspace: {
    display: 'grid',
    gridTemplateColumns: 'minmax(330px, 440px) minmax(0, 1fr)',
    gap: spacing.lg,
    minHeight: 'calc(100vh - 145px)',
    '@media (max-width: 900px)': {gridTemplateColumns: 'minmax(0,1fr)', minHeight: 0},
  },
  notice: {alignSelf: 'center', color: colors.successText},
  draft: {
    display: 'grid',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.lg,
    marginTop: spacing.xs,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2,minmax(0,1fr))',
    gap: spacing.md,
  },
  route: {gridColumn: '1 / -1'},
  input: {display: 'flex', flexWrap: 'wrap'},
  entry: {
    display: 'grid',
    gridTemplateColumns: {
      default: 'minmax(0, 1fr) auto',
      '@media (max-width: 880px)': 'minmax(0, 1fr)',
    },
    gap: spacing.sm,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  summary: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.lg,
    rowGap: spacing.xs,
  },
  airports: {fontSize: typography.title, fontWeight: typography.bold},
  meta: {color: colors.textMuted, fontSize: typography.small, gridColumn: '1 / -1'},
  path: {fontFamily: typography.mono, overflowWrap: 'anywhere', gridColumn: '1 / -1'},
});
