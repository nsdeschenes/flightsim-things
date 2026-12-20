import {Button} from '@base-ui/react/button';
import {Dialog} from '@base-ui/react/dialog';
import {Tooltip} from '@base-ui/react/tooltip';
import {normalizeAirportCode} from '@flightsim-things/contract/flights';
import * as stylex from '@stylexjs/stylex';
import {Link} from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Mountain,
  Package,
  Palette,
  Plane,
  TowerControl,
  X,
} from 'lucide-react';
import type {LibraryRow} from '../library';
import {colors} from '../styles/colors.stylex';
import {controlStyles} from '../styles/control-styles';
import {radii} from '../styles/radii.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';
import {Table, TableRow, TableHeaderCell, TableCell} from './table';

const categories = {
  Aircraft: Plane,
  Airport: TowerControl,
  Livery: Palette,
  Scenery: Mountain,
  Other: Package,
};

export function InventoryTable({
  label,
  rows,
  descending,
  onSort,
}: {
  label: string;
  rows: LibraryRow[];
  descending: boolean;
  onSort: () => void;
}) {
  const SortIcon = descending ? ArrowDown : ArrowUp;
  return (
    <div {...stylex.props(styles.table)}>
      <Dialog.Root<LibraryRow>>
        {({payload}) => (
          <>
            <Table aria-label={`${label} Add-ons (${rows.length})`} responsive>
              <thead>
                <TableRow>
                  <TableHeaderCell aria-sort={descending ? 'descending' : 'ascending'}>
                    <Button onClick={onSort} {...stylex.props(styles.inline)}>
                      Name <SortIcon aria-hidden size={14} />
                    </Button>
                  </TableHeaderCell>
                  <TableHeaderCell>Type</TableHeaderCell>
                  <TableHeaderCell {...stylex.props(styles.version)}>
                    Version
                  </TableHeaderCell>
                  <TableHeaderCell {...stylex.props(styles.folder)}>
                    Folder
                  </TableHeaderCell>
                  <TableHeaderCell aria-label="Details" {...stylex.props(styles.end)} />
                </TableRow>
              </thead>
              <tbody>
                {rows.map(row => (
                  <AddonRow key={row.addon.folderName} row={row} />
                ))}
              </tbody>
            </Table>
            {payload && <AddonDetails row={payload} label={label} />}
          </>
        )}
      </Dialog.Root>
    </div>
  );
}

function AddonRow({row}: {row: LibraryRow}) {
  const {addon, type} = row;
  const Icon = categories[type];
  return (
    <TableRow {...stylex.props(styles.row)}>
      <TableCell>
        <Dialog.Trigger payload={row} {...stylex.props(styles.name)}>
          {addon.name}
        </Dialog.Trigger>
        {addon.creator && <div {...stylex.props(styles.creator)}>{addon.creator}</div>}
      </TableCell>
      <TableCell>
        <span {...stylex.props(styles.inline, styles.secondary)}>
          <Icon aria-hidden size={16} />
          {type}
        </span>
      </TableCell>
      <TableCell {...stylex.props(styles.version)}>
        {addon.version || 'Unknown'}
      </TableCell>
      <TableCell {...stylex.props(styles.folder)}>
        <Tooltip.Root>
          <Tooltip.Trigger render={<span />} tabIndex={0} {...stylex.props(styles.path)}>
            {addon.folderName}
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner sideOffset={8}>
              <Tooltip.Popup {...stylex.props(controlStyles.tooltip)}>
                {addon.folderPath}
              </Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      </TableCell>
      <TableCell {...stylex.props(styles.end)}>
        <ChevronRight aria-hidden size={17} />
      </TableCell>
    </TableRow>
  );
}

function typeLabel({type, addon}: LibraryRow) {
  return type === 'Other' ? addon.contentType || 'Unknown' : type;
}

function AddonDetails({row, label}: {row: LibraryRow; label: string}) {
  const {addon, airports} = row;
  return (
    <Dialog.Portal>
      <Dialog.Backdrop {...stylex.props(styles.backdrop)} />
      <Dialog.Popup {...stylex.props(styles.popup)}>
        <div {...stylex.props(styles.detailHeader)}>
          <Dialog.Title {...stylex.props(styles.title)}>{addon.name}</Dialog.Title>
          <Dialog.Close aria-label="Close" {...stylex.props(styles.close)}>
            <X size={20} />
          </Dialog.Close>
        </div>
        <dl {...stylex.props(styles.metadata)}>
          <dt>Simulator</dt>
          <dd>{label}</dd>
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
        {airports.map(airport => {
          const code = normalizeAirportCode(airport.icaoCode);
          return (
            code && (
              <Link
                key={airport.sourceKey}
                to="/scenery"
                search={{airport: code}}
                {...stylex.props(styles.link)}
              >
                View {code} in Scenery
              </Link>
            )
          );
        })}
      </Dialog.Popup>
    </Dialog.Portal>
  );
}

const styles = stylex.create({
  link: {
    color: colors.primary,
    fontWeight: typography.medium,
    display: 'block',
    marginTop: spacing.md,
  },
  title: {
    fontSize: 22,
    letterSpacing: '-0.035em',
    lineHeight: 1.25,
    marginRight: 'auto',
    fontWeight: typography.bold,
  },
  table: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.panel,
    overflow: 'hidden',
  },
  row: {position: 'relative'},
  inline: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: spacing.sm,
    fontWeight: typography.medium,
  },
  secondary: {color: colors.textMuted, fontWeight: 450, whiteSpace: 'nowrap'},
  name: {
    textAlign: 'left',
    fontSize: 15,
    fontWeight: 650,
    letterSpacing: '-0.015em',
    overflowWrap: 'anywhere',
    color: {default: colors.text, ':hover': colors.primary},
    '::after': {content: '""', position: 'absolute', inset: 0},
  },
  creator: {fontSize: typography.small, color: colors.textMuted, marginTop: 2},
  version: {
    minWidth: 84,
    fontVariantNumeric: 'tabular-nums',
    '@media (max-width: 600px)': {display: 'none'},
  },
  folder: {width: '32%', '@media (max-width: 780px)': {display: 'none'}},
  path: {
    position: 'relative',
    color: colors.textMuted,
    fontSize: typography.small,
    cursor: 'text',
  },
  end: {
    width: 38,
    color: colors.textMuted,
    '@media (max-width: 480px)': {display: 'none'},
  },
  backdrop: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(12, 32, 58, 0.35)',
    zIndex: 20,
  },
  popup: {
    position: 'fixed',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: 'min(440px, 92vw)',
    maxHeight: '90vh',
    overflowY: 'auto',
    overflowWrap: 'anywhere',
    backgroundColor: colors.surface,
    zIndex: 21,
    padding: spacing.xl,
    borderRadius: radii.panel,
  },
  detailHeader: {display: 'flex', alignItems: 'start', gap: spacing.sm},
  close: {
    display: 'flex',
    flexShrink: 0,
    color: colors.textMuted,
    padding: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: {default: colors.transparent, ':hover': colors.surfaceHover},
  },
  metadata: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0,1fr)',
    gap: spacing.md,
    marginTop: spacing.lg,
    color: colors.textMuted,
  },
});
