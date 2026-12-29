import {formProps} from '../form-props';
import {Field} from '@base-ui/react/field';
import {Radio} from '@base-ui/react/radio';
import {RadioGroup} from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import {useForm, useStore} from '@tanstack/react-form';
import {useQuery} from '@tanstack/react-query';
import {createFileRoute, Link} from '@tanstack/react-router';
import {FolderOpen, Monitor, Search} from 'lucide-react';
import {useEffect, useMemo, useRef} from 'react';
import {InventoryTable} from '../components/addon-tables';
import {Button} from '../components/button';
import {FlightSummary} from '../components/flight-summary';
import {FormField} from '../components/form-field';
import {Heading} from '../components/heading';
import {
  countLabel,
  prepareInventory,
  simulatorLabel,
  simulatorOptions,
  type AddonType,
} from '../library';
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

function FilterOptions({
  items,
  name,
  value,
  onValueChange,
  onBlur,
  label,
}: {
  items: Record<string, string>;
  name: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur: () => void;
  label: string;
}) {
  return (
    <RadioGroup
      aria-label={label}
      name={name}
      value={value}
      onValueChange={onValueChange}
      onBlur={onBlur}
      {...stylex.props(styles.filters)}
    >
      {Object.entries(items).map(([key, text]) => (
        <Radio.Root
          key={key}
          value={key}
          aria-label={text}
          {...stylex.props(styles.option)}
        >
          {text}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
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
          <Link to="/settings" {...stylex.props(feedbackStyles.link)}>
            Open Settings
          </Link>
        </div>
      )}
    </>
  );
}

function filterLibrary(
  inventories: ReturnType<typeof prepareInventory>[],
  rows: ReturnType<typeof prepareInventory>['rows'],
  filters: {simulator: string; type: string; search: string}
) {
  const simulators = simulatorOptions(inventories);
  const simulator = Object.hasOwn(simulators, filters.simulator)
    ? filters.simulator
    : 'all';
  const matchesSimulator = (id: string) => simulator === 'all' || simulator === id;
  const search = filters.search.trim().toLowerCase();
  const filtered = Boolean(search || filters.type !== 'all');
  const visible = rows.filter(
    row =>
      matchesSimulator(row.addon.simulator) &&
      (filters.type === 'all' || row.type === filters.type) &&
      row.search.includes(search)
  );
  const empty = inventories.filter(
    item => !filtered && !item.rows.length && matchesSimulator(item.simulator)
  );
  return {simulators, simulator, visible, empty, noMatches: filtered && !visible.length};
}

function Library() {
  const library = useQuery(desktopQueries.scannedLibrary);
  const inventories = useMemo(
    () => library.data?.map(prepareInventory) ?? [],
    [library.data]
  );
  const rows = useMemo(
    () =>
      inventories
        .flatMap(item => item.rows)
        .sort((a, b) => a.addon.name.localeCompare(b.addon.name)),
    [inventories]
  );
  const form = useForm({defaultValues: {simulator: 'all', search: '', type: 'all'}});
  const filters = useStore(form.store, state => state.values);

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

  const {simulators, simulator, visible, empty, noMatches} = filterLibrary(
    inventories,
    rows,
    filters
  );
  return (
    <form {...formProps(form)} {...stylex.props(styles.library)}>
      <div {...stylex.props(styles.header)}>
        <h2 {...stylex.props(styles.heading)}>Library</h2>
        <span aria-live="polite" {...stylex.props(styles.count)}>
          {countLabel(visible.length, 'package')}
        </span>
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
                <FilterOptions
                  label="Simulator"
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

      <LibraryNotice
        isError={library.isError}
        isLoading={library.isLoading}
        showSetup={library.isSuccess && inventories.length === 0}
        onRetry={() => void library.refetch()}
      />
      {inventories.length > 0 && (
        <div>
          <div {...stylex.props(styles.toolbar)}>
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
                  <FilterOptions
                    label="Add-on type"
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
          {empty.map(item => (
            <section
              key={item.simulator}
              aria-label={simulatorLabel(item.simulator)}
              {...stylex.props(styles.empty)}
            >
              <Heading as="h3">{simulatorLabel(item.simulator)}</Heading>
              <p>No add-ons found in the last scan.</p>
            </section>
          ))}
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
          <InventoryTable rows={visible} />
        </div>
      )}
      <FlightSummary />
    </form>
  );
}

const styles = stylex.create({
  library: {display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing.lg},
  header: {
    display: 'flex',
    alignItems: 'center',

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
  count: {fontSize: typography.small, color: colors.textMuted, marginRight: 'auto'},
  filters: {display: 'flex', flexWrap: 'wrap', gap: spacing.xs},
  option: {
    cursor: 'pointer',
    paddingBlock: 7,
    paddingInline: spacing.md,
    fontWeight: typography.bold,
    borderRadius: radii.control,
    color: {
      default: colors.textMuted,
      ':hover': colors.text,
      ':is([data-checked])': colors.onSelected,
    },
    backgroundColor: {
      default: colors.transparent,
      ':hover': colors.surface,
      ':is([data-checked])': colors.selected,
    },
  },
  search: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    flex: '1 1 220px',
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
});
