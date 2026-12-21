import {Field} from '@base-ui/react/field';
import * as stylex from '@stylexjs/stylex';
import {useForm, useStore} from '@tanstack/react-form';
import {useQuery} from '@tanstack/react-query';
import {createFileRoute, Link} from '@tanstack/react-router';
import {FolderOpen, ListFilter, Monitor, Search} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {InventoryTable} from '../components/addon-tables';
import {Button} from '../components/button';
import {FieldSelect} from '../components/field-select';
import {FlightSummary} from '../components/flight-summary';
import {FormField} from '../components/form-field';
import {Heading} from '../components/heading';
import {prepareInventory, simulatorLabel, type AddonType} from '../library';
import {desktopLoader, desktopQueries} from '../queries';
import {colors} from '../styles/colors.stylex';
import {feedbackStyles} from '../styles/feedback';
import {radii} from '../styles/radii.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';

export const Route = createFileRoute('/')({
  loader: desktopLoader(client => [client.query(desktopQueries.flights)]),
  component: Library,
});

const typeItems = {
  all: 'All types',
  Aircraft: 'Aircraft',
  Airport: 'Airports',
  Livery: 'Liveries',
  Scenery: 'Scenery',
  Other: 'Other',
} satisfies Record<AddonType | 'all', string>;

function isSearchShortcut(event: KeyboardEvent) {
  return event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey;
}

function canStartSearch(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    !target.closest('input, textarea, [contenteditable], [role="dialog"]')
  );
}

function filterLibrary(
  inventories: ReturnType<typeof prepareInventory>[],
  filters: {simulator: string; search: string; type: string},
  descending: boolean
) {
  const simulators = {
    all: 'All simulators',
    ...Object.fromEntries(
      inventories.map(({simulator}) => [simulator, simulatorLabel(simulator)])
    ),
  };
  const simulator = Object.hasOwn(simulators, filters.simulator)
    ? filters.simulator
    : 'all';
  const search = filters.search.trim().toLowerCase();
  const groups = inventories
    .filter(item => simulator === 'all' || simulator === item.simulator)
    .map(item => {
      const rows = item.rows.filter(
        row =>
          (filters.type === 'all' || row.type === filters.type) &&
          row.search.includes(search)
      );
      return {...item, rows: descending ? rows.reverse() : rows};
    });
  const count = groups.reduce((sum, group) => sum + group.rows.length, 0);
  const filtered = Boolean(search || filters.type !== 'all');

  return {
    simulators,
    simulator,
    groups: groups.filter(group => !filtered || group.rows.length > 0),
    count,
    noMatches: filtered && count === 0,
    showLabels: groups.length > 1,
  };
}

function LibraryNotice({
  isError,
  isLoading,
  showSetup,
  onRetry,
}: {
  isError: boolean;
  isLoading: boolean;
  showSetup: boolean;
  onRetry: () => void;
}) {
  return (
    <>
      {isError && (
        <div role="alert" {...stylex.props(feedbackStyles.alert)}>
          Could not load the add-on library. <Button onClick={onRetry}>Retry</Button>
        </div>
      )}
      {isLoading && <p>Loading add-ons…</p>}
      {showSetup && (
        <div {...stylex.props(styles.empty)}>
          <FolderOpen size={28} aria-hidden />
          <Heading as="h3">Set up your library</Heading>
          <p>
            Save your Packages or Community folder and scan it to see your add-ons here.
          </p>
          <Link to="/settings" {...stylex.props(styles.link)}>
            Open Settings
          </Link>
        </div>
      )}
    </>
  );
}

function Library() {
  const library = useQuery(desktopQueries.scannedLibrary);
  const inventories = useMemo(
    () => library.data?.map(prepareInventory) ?? [],
    [library.data]
  );
  const form = useForm({defaultValues: {simulator: 'all', search: '', type: 'all'}});
  const filters = useStore(form.store, state => state.values);
  const [descending, setDescending] = useState(false);
  const input = useRef<HTMLElement>(null);
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (isSearchShortcut(event) && canStartSearch(event.target) && input.current) {
        event.preventDefault();
        input.current.focus();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  const {simulators, simulator, groups, count, noMatches, showLabels} = filterLibrary(
    inventories,
    filters,
    descending
  );

  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault();
        void form.handleSubmit();
      }}
      {...stylex.props(styles.library)}
    >
      <div {...stylex.props(styles.header)}>
        <h2 {...stylex.props(styles.heading)}>Library</h2>
        <form.Field name="simulator">
          {field => {
            if (!inventories.length) {
              return null;
            }
            if (inventories.length === 1) {
              return (
                <span {...stylex.props(styles.simulator)}>
                  <Monitor size={16} aria-hidden />
                  {simulatorLabel(inventories[0].simulator)}
                </span>
              );
            }
            return (
              <FormField field={field} label="Simulator" hideLabel>
                <FieldSelect
                  icon={<Monitor size={16} aria-hidden />}
                  items={simulators}
                  name={field.name}
                  value={simulator}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                />
              </FormField>
            );
          }}
        </form.Field>
      </div>
      <FlightSummary />
      <LibraryNotice
        isError={library.isError}
        isLoading={library.isLoading}
        showSetup={library.isSuccess && inventories.length === 0}
        onRetry={() => void library.refetch()}
      />
      {inventories.length > 0 && (
        <div>
          <div {...stylex.props(styles.toolbar)}>
            <h3 {...stylex.props(styles.title)}>
              Add-ons{' '}
              <span aria-live="polite" {...stylex.props(styles.count)}>
                {count}
              </span>
            </h3>
            <form.Field name="search">
              {field => (
                <FormField
                  field={field}
                  label="Search add-ons"
                  hideLabel
                  {...stylex.props(styles.search)}
                >
                  <Search size={17} aria-hidden />
                  <Field.Control
                    ref={input}
                    type="search"
                    name={field.name}
                    placeholder="Search add-ons…"
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                    {...stylex.props(styles.input)}
                  />
                  {!filters.search && (
                    <kbd aria-hidden {...stylex.props(styles.key)}>
                      /
                    </kbd>
                  )}
                </FormField>
              )}
            </form.Field>
            <form.Field name="type">
              {field => (
                <FormField field={field} label="Add-on type" hideLabel>
                  <FieldSelect
                    icon={<ListFilter size={17} aria-hidden />}
                    items={typeItems}
                    name={field.name}
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                </FormField>
              )}
            </form.Field>
          </div>
          {noMatches && (
            <div {...stylex.props(styles.empty)}>
              No matching add-ons.
              <Button
                onClick={() => {
                  form.resetField('search');
                  form.resetField('type');
                  input.current?.focus();
                }}
              >
                Clear filters
              </Button>
            </div>
          )}
          {groups.map(group => {
            const label = simulatorLabel(group.simulator);
            return (
              <section
                key={group.simulator}
                aria-label={label}
                {...stylex.props(styles.group)}
              >
                {showLabels && <h4 {...stylex.props(styles.groupLabel)}>{label}</h4>}
                {group.rows.length ? (
                  <InventoryTable
                    label={label}
                    rows={group.rows}
                    descending={descending}
                    onSort={() => setDescending(value => !value)}
                  />
                ) : (
                  <p {...stylex.props(styles.empty)}>
                    No add-ons found in the last scan.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}
    </form>
  );
}

const styles = stylex.create({
  library: {display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing.xl},
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  heading: {
    fontSize: typography.heading,
    letterSpacing: '-0.04em',
    lineHeight: 1.2,
    fontWeight: 750,
  },
  simulator: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    color: colors.textMuted,
    fontWeight: typography.medium,
  },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.md,
    flexWrap: 'wrap',
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: 23,
    letterSpacing: '-0.035em',
    fontWeight: typography.bold,
    marginRight: 'auto',
    '@media (max-width: 650px)': {flexBasis: '100%'},
  },
  count: {
    display: 'inline-block',
    verticalAlign: 'middle',
    fontSize: typography.small,
    fontWeight: typography.medium,
    backgroundColor: colors.selected,
    color: colors.onSelected,
    paddingInline: spacing.sm,
    paddingBlock: 2,
    borderRadius: 6,
    letterSpacing: 0,
    marginLeft: spacing.xs,
  },
  search: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    width: 'clamp(210px, 19vw, 315px)',
    height: 40,
    paddingInline: spacing.md,
    backgroundColor: colors.surface,
    color: colors.textMuted,
    borderWidth: 1,
    borderColor: colors.controlBorder,
    borderRadius: radii.control,
    outline: {default: 'none', ':focus-within': `2px solid ${colors.focusRing}`},
    outlineOffset: 3,
    '@media (max-width: 650px)': {flex: '1 1 140px', width: 'auto', minWidth: 0},
  },
  input: {
    backgroundColor: colors.transparent,
    outlineStyle: 'none',
    width: '100%',
    minWidth: 0,
    color: colors.text,
    '::placeholder': {color: colors.textMuted, opacity: 1},
  },
  key: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    paddingInline: 6,
    fontSize: 12,
    '@media (max-width: 650px)': {display: 'none'},
  },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.panel,
    padding: spacing.page,
  },
  link: {
    color: colors.primary,
    fontWeight: typography.medium,
    display: 'block',
    marginTop: spacing.md,
  },
  group: {marginTop: spacing.lg},
  groupLabel: {
    marginBottom: spacing.sm,
    color: colors.textMuted,
    fontWeight: typography.medium,
  },
});
