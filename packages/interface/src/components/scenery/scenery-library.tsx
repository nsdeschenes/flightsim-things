import {formProps} from '../../form-props';
import {normalizeAirportCode} from '@flightsim-things/contract/flights';
import type {Airport, SimulatorId} from '@flightsim-things/contract';
import {feedbackStyles} from '../../styles/feedback';
import {FormField} from '../form-field';
import {FieldSelect} from '../field-select';
import {Tooltip} from '@base-ui/react/tooltip';
import * as stylex from '@stylexjs/stylex';
import {controlStyles} from '../../styles/control-styles';
import {colors} from '../../styles/colors.stylex';
import {spacing} from '../../styles/spacing.stylex';
import {typography} from '../../styles/typography.stylex';

import {useForm, useStore} from '@tanstack/react-form';
import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {Fragment, useEffect, useMemo, useState} from 'react';
import {desktopQueries} from '../../queries';
import {Button} from '../button';
import {Controls} from '../controls';
import {FieldControl} from '../field-control';
import {Heading} from '../heading';
import {Section} from '../section';
import {
  TableContainer,
  TableRow,
  Table,
  TableCaption,
  TableHeaderCell,
  TableCell,
} from '../table';
import {installations, locationGroups, type Installation} from './model';
import {countLabel, simulatorLabel, simulatorOptions} from '../../library';
import {SceneryMap} from './scenery-map';

const locationItems = {
  all: 'All locations',
  mapped: 'With coordinates',
  missing: 'Without coordinates',
};

export function SceneryLibrary({airport}: {airport?: string}) {
  const navigate = useNavigate();
  const query = useQuery(desktopQueries.scannedLibrary);
  const records = useMemo(() => installations(query.data ?? []), [query.data]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const form = useForm({defaultValues: {search: '', simulator: 'all', location: 'all'}});
  const simulator = useStore(form.store, state => state.values.simulator);
  const simulatorItems = useMemo(() => simulatorOptions(query.data ?? []), [query.data]);
  const activeSimulator = simulator in simulatorItems ? simulator : 'all';
  const selectFilters = [
    {name: 'simulator', label: 'Simulator', items: simulatorItems},
    {name: 'location', label: 'Location', items: locationItems},
  ] as const;
  useEffect(() => {
    if (simulator !== activeSimulator) {
      form.setFieldValue('simulator', activeSimulator);
    }
  }, [form, simulator, activeSimulator]);

  return (
    <>
      <Heading>Scenery{airport && ` · ${airport}`}</Heading>
      <LibraryStatus
        pending={query.isPending}
        failed={query.isError}
        retry={() => void query.refetch()}
      />
      <form {...formProps(form)}>
        <Controls>
          <form.Field name="search">
            {field => (
              <FormField
                field={field}
                label="Search scenery"
                {...stylex.props(controlStyles.field)}
              >
                <FieldControl
                  name={field.name}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="Airport, code, package, folder"
                />
              </FormField>
            )}
          </form.Field>
          {selectFilters.map(({name, label, items}) => (
            <form.Field key={name} name={name}>
              {field => (
                <FormField
                  field={field}
                  label={label}
                  {...stylex.props(controlStyles.field)}
                >
                  <FieldSelect
                    items={items}
                    name={field.name}
                    value={name === 'simulator' ? activeSimulator : field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                </FormField>
              )}
            </form.Field>
          ))}
          <Button
            onClick={() => {
              form.reset();
              if (airport) {
                void navigate({to: '/scenery', search: {}});
              }
            }}
          >
            Clear filters
          </Button>
        </Controls>
      </form>
      <form.Subscribe selector={state => state.values}>
        {filters => (
          <SceneryResults
            records={records}
            simulators={query.data?.map(inventory => inventory.simulator) ?? []}
            filters={{...filters, airport, simulator: activeSimulator}}
            selectedId={selectedId}
            onSelect={setSelectedId}
            loaded={query.isSuccess}
          />
        )}
      </form.Subscribe>
    </>
  );
}

function LibraryStatus({
  pending,
  failed,
  retry,
}: {
  pending: boolean;
  failed: boolean;
  retry: () => void;
}) {
  return (
    <>
      {!window.desktop ? (
        <p>Open the desktop app to view installed scenery.</p>
      ) : pending ? (
        <p>Loading scenery library…</p>
      ) : null}
      {failed && (
        <div>
          <p role="alert" {...stylex.props(feedbackStyles.alert)}>
            Could not load addon library.
          </p>
          <Button onClick={retry}>Try again</Button>
        </div>
      )}
    </>
  );
}

type SceneryFilters = {
  airport?: string;
  search: string;
  simulator: string;
  location: string;
};

function matchesAirport(record: Installation, airport?: string) {
  return (
    !airport ||
    (record.kind === 'airport' &&
      normalizeAirportCode(record.airport.icaoCode) === airport)
  );
}

function matchesSimulator(record: Installation, simulator: string) {
  return simulator === 'all' || record.simulator === simulator;
}

function matchesLocation(record: Installation, location: string) {
  if (location === 'all') {
    return true;
  }
  return (record.position !== null) === (location === 'mapped');
}

function matchesSearch(record: Installation, search: string) {
  return !search || installationSearchText(record).includes(search);
}

function installationSearchText(record: Installation) {
  const codes =
    record.kind === 'airport' ? [record.airport.icaoCode, record.airport.iataCode] : [];
  return [
    record.name,
    record.folderName,
    record.package?.name,
    record.package?.creator,
    ...codes,
  ]
    .join(' ')
    .toLocaleLowerCase();
}

function SceneryResults({
  records,
  simulators,
  filters,
  selectedId,
  onSelect,
  loaded,
}: {
  records: Installation[];
  simulators: SimulatorId[];
  filters: SceneryFilters;
  selectedId: string | null;
  onSelect: (id: string) => void;
  loaded: boolean;
}) {
  const filtered = filterInstallations(records, filters);
  const selected = filtered.find(record => record.id === selectedId);
  const map = sceneryMapData(filtered, selected);
  const selection = {selectedId, onSelect};
  return (
    <>
      <div {...stylex.props(styles.workspace)}>
        <div {...stylex.props(styles.map)}>
          <SceneryMap groups={map.groups} selected={map.coincident} onSelect={onSelect} />
          <p aria-live="polite" {...stylex.props(styles.summary)}>
            {countLabel(filtered.length, 'installation')} · {map.mappedCount} mapped ·{' '}
            {filtered.length - map.mappedCount} without coordinates ·{' '}
            {countLabel(map.groups.length, 'map location')}
          </p>
          <ResultsNotice
            loaded={loaded}
            total={records.length}
            visible={filtered.length}
            mapped={map.mappedCount}
            hasAirports={filtered.some(record => record.kind === 'airport')}
            simulatorCount={simulators.length}
          />
        </div>
        <div {...stylex.props(styles.inventory)}>
          <InstallationDetails
            selected={selected}
            selectedId={selectedId}
            coincident={map.coincident?.records ?? []}
            onSelect={onSelect}
          />
          {simulators.map(simulator => (
            <SimulatorScenery
              key={simulator}
              simulator={simulator}
              records={filtered.filter(record => record.simulator === simulator)}
              selection={selection}
            />
          ))}
        </div>
      </div>
    </>
  );
}

function sceneryMapData(records: Installation[], selected: Installation | undefined) {
  const groups = locationGroups(records);
  const coincident = groups.find(group =>
    group.records.some(record => record === selected)
  );
  return {
    mappedCount: groups.reduce((count, group) => count + group.records.length, 0),
    groups,
    coincident,
  };
}

function filterInstallations(records: Installation[], filters: SceneryFilters) {
  const search = filters.search.trim().toLocaleLowerCase();
  return records.filter(
    record =>
      matchesAirport(record, filters.airport) &&
      matchesSimulator(record, filters.simulator) &&
      matchesLocation(record, filters.location) &&
      matchesSearch(record, search)
  );
}

function locationAdvice(hasAirports: boolean) {
  return hasAirports
    ? 'Unavailable. Enrich airports under OpenAIP in Settings to look up missing locations.'
    : 'Scenery packages have no airport point.';
}

function ResultsNotice({
  loaded,
  total,
  visible,
  mapped,
  hasAirports,
  simulatorCount,
}: {
  loaded: boolean;
  total: number;
  visible: number;
  mapped: number;
  hasAirports: boolean;
  simulatorCount: number;
}) {
  if (visible === 0) {
    return loaded ? (
      <p>
        {emptyMessage(total, simulatorCount)} <Link to="/settings">Open Settings</Link>
      </p>
    ) : null;
  }
  return mapped === 0 ? <p>{locationAdvice(hasAirports)}</p> : null;
}

function emptyMessage(recordCount: number, simulatorCount: number) {
  if (recordCount > 0) {
    return 'No scenery matches these filters. Clear filters to see your inventory.';
  }
  return simulatorCount > 0
    ? 'No scenery found in the last scan.'
    : 'No scenery found. Save your Packages or Community folder and scan in Settings.';
}

const installationLabels = {airport: 'Airport', scenery: 'Scenery package'};

function InstallationDetails({
  selected,
  selectedId,
  coincident,
  onSelect,
}: {
  selected: Installation | undefined;
  selectedId: string | null;
  coincident: Installation[];
  onSelect: (id: string) => void;
}) {
  return (
    <Section aria-label="Installation details">
      <Heading as="h3">Installation details</Heading>
      {selected ? (
        <>
          <h4>{selected.name}</h4>
          <p>
            {simulatorLabel(selected.simulator)} · {installationLabels[selected.kind]}
          </p>
          <InstallationMetadata installation={selected} />
          {coincident.length > 1 && (
            <CoincidentInstallations
              records={coincident}
              selection={{selectedId: selected.id, onSelect}}
            />
          )}
        </>
      ) : (
        <p>
          {selectedId
            ? 'The selected installation is outside this view or no longer installed. Select an installation below.'
            : 'Select an airport on the map or an installation in the inventory. Selection keeps the current map view; Focus airport moves it.'}
        </p>
      )}
    </Section>
  );
}

function InstallationMetadata({installation}: {installation: Installation}) {
  const {position} = installation;
  return (
    <dl {...stylex.props(styles.details)}>
      <PackageMetadata installation={installation} />
      {installation.kind === 'airport' && (
        <AirportMetadata airport={installation.airport} />
      )}
      <dt {...stylex.props(styles.data)}>Coordinates</dt>
      <dd {...stylex.props(position !== null && styles.data)}>
        {position
          ? `${position[1]}, ${position[0]}`
          : locationAdvice(installation.kind === 'airport')}
      </dd>
    </dl>
  );
}

function PackageMetadata({installation}: {installation: Installation}) {
  const {name, folderPath, creator, version} = installation.package ?? {};
  const fields = [
    {label: 'Package', value: name, fallback: 'Package metadata unavailable'},
    {label: 'Folder', value: installation.folderName, mono: true},
    {label: 'Path', value: folderPath, mono: true},
    {label: 'Creator', value: creator},
    {label: 'Version', value: version, mono: true},
  ];
  return fields.map(({label, value, fallback, mono}) => (
    <Fragment key={label}>
      <dt {...stylex.props(styles.data)}>{label}</dt>
      <dd {...stylex.props(mono && styles.data)}>{value ?? fallback ?? 'Unknown'}</dd>
    </Fragment>
  ));
}

function AirportMetadata({airport}: {airport: Airport}) {
  return (
    <>
      <dt {...stylex.props(styles.data)}>Code</dt>
      <dd {...stylex.props(styles.data)}>{airportCode(airport)}</dd>
      <dt {...stylex.props(styles.data)}>Elevation (m)</dt>
      <dd {...stylex.props(styles.data)}>{airport.elevationMeters ?? 'Unknown'}</dd>
    </>
  );
}

function CoincidentInstallations({
  records,
  selection,
}: {
  records: Installation[];
  selection: Selection;
}) {
  return (
    <div role="group" aria-label="Installations at this location">
      <p>
        <span {...stylex.props(styles.data)}>{records.length}</span> installations at this
        location
      </p>
      <Controls>
        {records.map(record => (
          <Button
            key={record.id}
            aria-pressed={selection.selectedId === record.id}
            onClick={() => selection.onSelect(record.id)}
          >
            {record.name} · {simulatorLabel(record.simulator)} · {record.folderName}
          </Button>
        ))}
      </Controls>
    </div>
  );
}

type Selection = {selectedId: string | null; onSelect: (id: string) => void};

function SimulatorScenery({
  simulator,
  records,
  selection,
}: {
  simulator: SimulatorId;
  records: Installation[];
  selection: Selection;
}) {
  const label = simulatorLabel(simulator);
  return (
    <Section aria-label={label}>
      <Heading as="h3">{label}</Heading>
      {(['airport', 'scenery'] as const).map(kind => (
        <InstallationTable
          key={kind}
          kind={kind}
          label={label}
          rows={records.filter(record => record.kind === kind)}
          selection={selection}
        />
      ))}
      {!records.length && <p>No scenery found in this view.</p>}
    </Section>
  );
}

const columns = {
  airport: ['Code', 'Airport name', 'Folder'],
  scenery: ['Addon name', 'Folder'],
};

function InstallationTable({
  kind,
  label,
  rows,
  selection,
}: {
  kind: Installation['kind'];
  label: string;
  rows: Installation[];
  selection: Selection;
}) {
  if (!rows.length) {
    return null;
  }
  return (
    <TableContainer>
      <Table responsive>
        <TableCaption>
          {label} {kind === 'airport' ? 'Airports' : 'Scenery'} (
          <span {...stylex.props(styles.data)}>{rows.length}</span>)
        </TableCaption>
        <thead>
          <TableRow>
            {columns[kind].map(title => (
              <TableHeaderCell key={title} scope="col" {...stylex.props(styles.column)}>
                {title}
              </TableHeaderCell>
            ))}
          </TableRow>
        </thead>
        <tbody>
          {rows.map(record => (
            <InstallationRow key={record.id} record={record} selection={selection} />
          ))}
        </tbody>
      </Table>
    </TableContainer>
  );
}

function airportCode(airport: Airport) {
  return airport.icaoCode ?? airport.iataCode ?? 'Unknown';
}

function InstallationRow({
  record,
  selection,
}: {
  record: Installation;
  selection: Selection;
}) {
  const airport = record.kind === 'airport' ? record.airport : null;
  const selected = selection.selectedId === record.id;
  return (
    <TableRow aria-selected={selected}>
      {airport && (
        <TableCell {...stylex.props(styles.data, styles.column)}>
          {airportCode(airport)}
        </TableCell>
      )}
      <TableCell>
        <Button aria-pressed={selected} onClick={() => selection.onSelect(record.id)}>
          {record.name}
        </Button>
      </TableCell>
      <TableCell>
        <Folder record={record} />
      </TableCell>
    </TableRow>
  );
}

function Folder({record}: {record: Installation}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={<span />}
        tabIndex={0}
        {...stylex.props(styles.data, styles.folder)}
      >
        {record.folderName}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8}>
          <Tooltip.Popup
            role="tooltip"
            {...stylex.props(controlStyles.tooltip, styles.data)}
          >
            {record.package?.folderPath ?? 'Package path unavailable'}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
const styles = stylex.create({
  workspace: {
    marginTop: spacing.md,
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) 380px',
    gap: spacing.lg,
    alignItems: 'start',
    '@media (max-width: 960px)': {gridTemplateColumns: 'minmax(0,1fr)'},
  },
  map: {
    position: 'sticky',
    top: spacing.lg,
    '@media (max-width: 960px)': {position: 'static'},
  },
  inventory: {display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: spacing.lg},
  column: {whiteSpace: 'nowrap'},
  folder: {
    display: 'block',
    maxWidth: 'clamp(54px, 7vw, 100px)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  summary: {
    marginBlock: spacing.lg,
    color: colors.textMuted,
    fontFamily: typography.mono,
  },
  details: {
    display: 'grid',
    gridTemplateColumns: 'minmax(80px, auto) minmax(0, 1fr)',
    gap: 8,
    overflowWrap: 'anywhere',
  },
  data: {fontFamily: typography.mono, fontWeight: 400},
});
