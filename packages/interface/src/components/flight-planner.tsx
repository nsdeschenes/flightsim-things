import type {
  Addon,
  ApiKeyStatus,
  FlightDraft,
  FlightRequest,
  FlightSuggestion,
  SimulatorId,
  SimulatorInventory,
} from '@flightsim-things/contract';
import {compatibleLiveries, plannerChoices} from '@flightsim-things/contract/flights';
import * as stylex from '@stylexjs/stylex';
import {useForm, useStore} from '@tanstack/react-form';
import {
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import {useMemo} from 'react';
import {formProps} from '../form-props';
import {simulatorLabel} from '../library';
import {apiKeys, desktopQueries, suggestFlightOptions} from '../queries';
import {colors} from '../styles/colors.stylex';
import {controlStyles} from '../styles/control-styles';
import {feedbackStyles} from '../styles/feedback';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';
import {Button} from './button';
import {FieldSelect} from './field-select';
import {FormField} from './form-field';

export type PlannerProps = {
  disabled: boolean;
  onApply: (draft: FlightDraft) => void;
};

type Selections = {
  simulator: SimulatorId;
  mode: FlightRequest['mode'];
  departure: string;
  aircraft: string;
  livery: string;
};

const modes = {
  random: 'Random flight',
  departure: 'Departure airport',
  aircraft: 'Aircraft',
} satisfies Record<FlightRequest['mode'], string>;

function request({
  simulator,
  mode,
  departure,
  aircraft,
  livery,
}: Selections): FlightRequest {
  switch (mode) {
    case 'random':
      return {simulator, mode};
    case 'departure':
      return {simulator, mode, departure};
    default:
      return {simulator, mode, aircraft, ...(livery && {livery})};
  }
}

export function FlightPlanner(props: PlannerProps) {
  return (
    <div {...stylex.props(styles.planner)}>
      <h4 {...stylex.props(styles.heading)}>AI flight planner</h4>
      <InstalledPlanner {...props} />
    </div>
  );
}

function InstalledPlanner(props: PlannerProps) {
  const library = useQuery(desktopQueries.scannedLibrary);
  if (library.isPending) {
    return <p>Loading installed packages…</p>;
  }
  if (library.isError) {
    return <p role="alert">Could not load installed packages.</p>;
  }
  const scans = library.data;
  if (!scans.length) {
    return <p>Scan your add-ons in Settings to plan a flight.</p>;
  }
  return (
    <PlannerForm
      key={scans.map(scan => scan.simulator + scan.scannedAt).join()}
      scans={scans}
      {...props}
    />
  );
}

function packageOptions(packages: Addon[]) {
  return Object.fromEntries(packages.map(addon => [addon.folderName, addon.name]));
}

function scanChoices(scan: SimulatorInventory) {
  const {airports, aircraft, liveries} = plannerChoices(scan);
  const [departure = ''] = airports.keys();
  return {
    airports: Object.fromEntries(
      [...airports].map(([code, iata]) => [code, iata ? `${code} · ${iata}` : code])
    ),
    aircraft,
    liveries,
    defaults: {
      departure,
      aircraft: aircraft[0]?.folderName ?? '',
      livery: '',
    },
    ready: airports.size >= 2 && aircraft.length > 0,
  };
}

function liveryOptions(scan: ReturnType<typeof scanChoices>, aircraft: string) {
  const plane = scan.aircraft.find(item => item.folderName === aircraft);
  const matches = plane ? compatibleLiveries(plane, scan.liveries) : [];
  return {'': 'Any airline', ...packageOptions(matches)};
}

function plannerFields(
  scans: SimulatorInventory[],
  scan: ReturnType<typeof scanChoices>,
  {mode, aircraft}: Selections
) {
  const fields: {name: keyof Selections; label: string; items: Record<string, string>}[] =
    [
      {
        name: 'simulator',
        label: 'Simulator',
        items: Object.fromEntries(
          scans.map(({simulator}) => [simulator, simulatorLabel(simulator)])
        ),
      },
      {name: 'mode', label: 'Plan by', items: modes},
    ];
  if (!scan.ready) {
    return fields;
  }
  if (mode === 'departure') {
    fields.push({name: 'departure', label: 'Depart from', items: scan.airports});
  }
  if (mode === 'aircraft') {
    fields.push(
      {name: 'aircraft', label: 'Aircraft', items: packageOptions(scan.aircraft)},
      {
        name: 'livery',
        label: 'Airline livery (optional)',
        items: liveryOptions(scan, aircraft),
      }
    );
  }

  return fields;
}

function keyHelp(key: UseQueryResult<ApiKeyStatus>) {
  if (key.status !== 'success') {
    return {
      pending: 'Checking the OpenAI key…',
      error: 'Could not check the OpenAI key.',
    }[key.status];
  }
  if (!key.data.available) {
    return 'Secure storage for the OpenAI key is unavailable.';
  }
  if (!key.data.saved) {
    return 'Save your OpenAI key in Settings.';
  }
}

function SearchAction({
  help,
  pending,
  disabled,
}: {
  help?: string;
  pending: boolean;
  disabled: boolean;
}) {
  return (
    <>
      <p {...stylex.props(styles.full, styles.note)}>
        {help ?? 'OpenAI uses your package titles and airport codes to search the web.'}
      </p>
      <Button type="submit" disabled={disabled} {...stylex.props(styles.full)}>
        {pending ? 'Searching…' : 'Suggest flight'}
      </Button>
    </>
  );
}

function PlannerForm({
  scans,
  disabled,
  onApply,
}: PlannerProps & {scans: SimulatorInventory[]}) {
  const key = useQuery(apiKeys.OpenAI.status);
  const suggestion = useMutation(suggestFlightOptions);
  const choices = useMemo(
    () => Object.fromEntries(scans.map(scan => [scan.simulator, scanChoices(scan)])),
    [scans]
  );
  const defaults: Selections = {
    simulator: scans[0].simulator,
    mode: 'random',
    ...choices[scans[0].simulator].defaults,
  };
  const form = useForm({
    defaultValues: defaults,
    onSubmit: ({value}) => {
      if (canSuggest) {
        suggestion.mutate(request(value));
      }
    },
  });
  const selections = useStore(form.store, state => state.values);
  const scan = choices[selections.simulator];
  const busy = disabled || suggestion.isPending;
  const help = scan.ready
    ? keyHelp(key)
    : 'Scan two airports with ICAO codes, an aircraft and a matching livery in this simulator.';
  const canSuggest = !busy && !help;
  const fields = plannerFields(scans, scan, selections);

  return (
    <>
      <form
        aria-label="AI flight planner"
        {...formProps(form)}
        {...stylex.props(styles.form)}
      >
        {fields.map(({name, label, items}) => (
          <form.Field key={name} name={name}>
            {field => (
              <FormField
                field={field}
                label={label}
                disabled={busy}
                {...stylex.props(
                  controlStyles.field,
                  name !== 'simulator' && name !== 'mode' && styles.full
                )}
              >
                <FieldSelect
                  name={field.name}
                  items={items}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  disabled={busy}
                  onValueChange={value => {
                    field.handleChange(value);
                    suggestion.reset();
                    if (name === 'simulator') {
                      form.setFieldValue('departure', choices[value].defaults.departure);
                      form.setFieldValue('aircraft', choices[value].defaults.aircraft);
                    }
                    if (name === 'simulator' || name === 'aircraft') {
                      form.setFieldValue('livery', '');
                    }
                  }}
                />
              </FormField>
            )}
          </form.Field>
        ))}
        <SearchAction help={help} pending={suggestion.isPending} disabled={!canSuggest} />
      </form>
      <PlannerResult result={suggestion} disabled={busy} onApply={onApply} />
    </>
  );
}

function revealResult(element: HTMLElement | null) {
  element?.scrollIntoView({block: 'nearest'});
}

function PlannerResult({
  result,
  disabled,
  onApply,
}: PlannerProps & {result: UseMutationResult<FlightSuggestion, Error, FlightRequest>}) {
  if (result.isError) {
    return (
      <p role="alert" ref={revealResult} {...stylex.props(feedbackStyles.alert)}>
        {result.error.message}
      </p>
    );
  }
  if (!result.data) {
    return null;
  }
  return <Preview suggestion={result.data} disabled={disabled} onApply={onApply} />;
}

function codes(icao: string, iata: string | null) {
  return `ICAO ${icao} · IATA ${iata ?? 'unavailable'}`;
}

function Preview({
  suggestion,
  disabled,
  onApply,
}: PlannerProps & {suggestion: FlightSuggestion}) {
  const {draft, departureIata, arrivalIata, source} = suggestion;
  return (
    <section
      ref={revealResult}
      aria-label="Flight suggestion"
      aria-live="polite"
      {...stylex.props(styles.preview)}
    >
      <h4 {...stylex.props(styles.heading)}>
        {source ? 'Web reference' : 'Fictional flight'}
      </h4>
      <p>
        {suggestion.airline} · {draft.aircraftType}
      </p>
      <p>Departure · {codes(draft.departure, departureIata)}</p>
      <p>Arrival · {codes(draft.arrival, arrivalIata)}</p>
      <p>Call signs · {codes(draft.callSign, suggestion.iataCallSign)}</p>
      <p {...stylex.props(styles.note)}>
        {suggestion.aircraftPackage} · {suggestion.liveryPackage}
      </p>
      <p>{suggestion.rationale}</p>
      {source && (
        <p>
          Source ·{' '}
          <a
            href={source}
            target="_blank"
            rel="noopener noreferrer"
            {...stylex.props(styles.link)}
          >
            {source}
          </a>
        </p>
      )}
      <Button type="button" disabled={disabled} onClick={() => onApply(draft)}>
        Use this flight
      </Button>
    </section>
  );
}

const styles = stylex.create({
  planner: {
    display: 'grid',
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.lg,
    overflowWrap: 'anywhere',
  },
  heading: {fontSize: typography.title, fontWeight: typography.bold},
  form: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: spacing.sm,
  },
  full: {gridColumn: '1 / -1'},
  note: {fontSize: typography.small, color: colors.textMuted},
  link: {color: colors.primary, textDecorationLine: 'underline', textUnderlineOffset: 3},
  preview: {
    display: 'grid',
    gap: spacing.xs,
    backgroundColor: colors.workspace,
    padding: spacing.md,
  },
});
