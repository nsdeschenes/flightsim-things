import {Button} from '@base-ui/react/button';
import {normalizeAirportCode} from '@flightsim-things/contract/flights';
import * as stylex from '@stylexjs/stylex';
import {Link} from '@tanstack/react-router';
import {ArrowDown, ArrowUp} from 'lucide-react';
import {useRef, useState} from 'react';
import {simulatorLabel, type LibraryRow} from '../library';
import {colors} from '../styles/colors.stylex';
import {spacing} from '../styles/spacing.stylex';
import {feedbackStyles} from '../styles/feedback';
import {typography} from '../styles/typography.stylex';
import {Section} from './section';
import {Table, TableRow, TableHeaderCell, TableCell} from './table';

function packageId({addon}: LibraryRow) {
  return addon.simulator + '/' + addon.folderName;
}

export function InventoryTable({rows}: {rows: LibraryRow[]}) {
  const [descending, setDescending] = useState(false);
  const [selectedId, select] = useState<string>();
  const inspector = useRef<HTMLElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const sorted = descending ? rows.toReversed() : rows;
  const selected = sorted.find(row => packageId(row) === selectedId) ?? sorted[0];
  if (!selected) {
    return null;
  }
  return (
    <div {...stylex.props(styles.workspace)}>
      <Section {...stylex.props(styles.list)}>
        <Table aria-label={`Add-ons (${rows.length})`} responsive>
          <thead>
            <TableRow>
              <SortHeader
                descending={descending}
                onSort={() => setDescending(value => !value)}
              />
              <TableHeaderCell>Type</TableHeaderCell>
              <TableHeaderCell>Simulator</TableHeaderCell>
            </TableRow>
          </thead>
          <tbody>
            {sorted.map(row => (
              <TableRow
                key={packageId(row)}
                aria-selected={row === selected}
                {...stylex.props(styles.row)}
              >
                <TableCell>
                  <Button
                    ref={row === selected ? selectedButton : undefined}
                    onClick={event => {
                      select(packageId(row));
                      if (event.detail === 0) {
                        inspector.current?.focus();
                      }
                    }}
                    aria-pressed={row === selected}
                    {...stylex.props(styles.name)}
                  >
                    {row.addon.name}
                  </Button>
                </TableCell>
                <TableCell {...stylex.props(styles.secondary)}>{row.type}</TableCell>
                <TableCell {...stylex.props(styles.secondary)}>
                  {simulatorLabel(row.addon.simulator)}
                </TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
      </Section>
      <Section
        ref={inspector}
        tabIndex={-1}
        aria-label="Package details"
        aria-live="polite"
        onKeyDown={event => {
          if (event.key === 'Escape') {
            selectedButton.current?.focus();
          }
        }}
        {...stylex.props(styles.inspector)}
      >
        <AddonDetails row={selected} />
      </Section>
    </div>
  );
}

function SortHeader({descending, onSort}: {descending: boolean; onSort: () => void}) {
  const SortIcon = descending ? ArrowDown : ArrowUp;
  return (
    <TableHeaderCell aria-sort={descending ? 'descending' : 'ascending'}>
      <Button onClick={onSort} {...stylex.props(styles.sort)}>
        Name <SortIcon aria-hidden size={14} />
      </Button>
    </TableHeaderCell>
  );
}

function typeLabel({type, addon}: LibraryRow) {
  return type === 'Other' ? addon.contentType || 'Unknown' : type;
}

function AddonDetails({row}: {row: LibraryRow}) {
  const {addon, airports} = row;
  const codes = new Set(airports.map(airport => normalizeAirportCode(airport.icaoCode)));
  return (
    <>
      <h3 {...stylex.props(styles.title)}>{addon.name}</h3>
      <dl {...stylex.props(styles.metadata)}>
        <dt>Simulator</dt>
        <dd>{simulatorLabel(addon.simulator)}</dd>
        <dt>Type</dt>
        <dd>{typeLabel(row)}</dd>
        <dt>Creator</dt>
        <dd>{addon.creator || 'Unknown'}</dd>
        <dt>Version</dt>
        <dd>{addon.version || 'Unknown'}</dd>
        <dt>Folder</dt>
        <dd>{addon.folderName}</dd>
        <dt>Full path</dt>
        <dd>{addon.folderPath}</dd>
      </dl>
      {[...codes].map(
        code =>
          code && (
            <Link
              key={code}
              to="/scenery"
              search={{airport: code}}
              {...stylex.props(feedbackStyles.link)}
            >
              View {code} in Scenery
            </Link>
          )
      )}
    </>
  );
}

const styles = stylex.create({
  workspace: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0,1fr) 315px',
    gap: spacing.lg,
    '@media (max-width: 800px)': {gridTemplateColumns: 'minmax(0,1fr)'},
  },
  list: {
    overflowY: 'auto',
    height: 'max(320px, calc(100vh - 206px))',
    padding: spacing.sm,
    '@media (max-width: 800px)': {height: '40vh'},
  },
  row: {position: 'relative'},
  sort: {display: 'inline-flex', gap: spacing.xs, alignItems: 'center'},
  name: {
    color: {default: colors.text, ':hover': colors.primary},
    fontWeight: typography.medium,
    textAlign: 'left',
    overflowWrap: 'anywhere',
    '::after': {content: '""', position: 'absolute', inset: 0},
  },
  secondary: {
    fontSize: typography.small,
    color: colors.textMuted,
    width: '18%',
    whiteSpace: 'nowrap',
    '@media (max-width: 520px)': {
      padding: spacing.xs,
      whiteSpace: 'normal',
      width: '25%',
    },
  },
  inspector: {overflowWrap: 'anywhere'},
  title: {fontSize: typography.title, fontWeight: typography.bold},
  metadata: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0,1fr)',
    gap: spacing.md,
    color: colors.textMuted,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.lg,
  },
});
