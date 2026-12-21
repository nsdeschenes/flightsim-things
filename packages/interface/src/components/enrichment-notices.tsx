import {Progress} from '@base-ui/react/progress';
import type {EnrichmentProgress, SimulatorId} from '@flightsim-things/contract';
import * as stylex from '@stylexjs/stylex';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {CircleAlert, CircleCheck, Clock, Plane, X} from 'lucide-react';
import {simulatorLabel} from '../library';
import {desktopQueries, enrichmentNoticeOptions, type EnrichmentNotice} from '../queries';
import {colors} from '../styles/colors.stylex';
import {radii} from '../styles/radii.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';
import {EnrichmentSummaryText} from './airport-enrichment';
import {Button} from './button';

export function EnrichmentNotices() {
  const library = useQuery(desktopQueries.library);
  return (
    <div aria-live="polite" {...stylex.props(styles.stack)}>
      {library.data?.map(({simulator}) => (
        <EnrichmentCard key={simulator} simulator={simulator} />
      ))}
    </div>
  );
}

function EnrichmentCard({simulator}: {simulator: SimulatorId}) {
  const queryClient = useQueryClient();
  const options = enrichmentNoticeOptions(simulator);
  const {data: notice} = useQuery(options);
  if (!notice) {
    return null;
  }
  const label = simulatorLabel(simulator);
  const {Icon, color, dismissible} = phases[notice.phase];
  return (
    <section aria-label={`${label} airport enrichment`} {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.header)}>
        <Icon size={18} aria-hidden {...stylex.props(styles.icon, color)} />
        <strong {...stylex.props(styles.title)}>{label} · Airport enrichment</strong>
        {dismissible && (
          <Button
            type="button"
            aria-label={`Dismiss ${label} airport enrichment`}
            onClick={() => queryClient.setQueryData(options.queryKey, null)}
            {...stylex.props(styles.dismiss)}
          >
            <X size={16} aria-hidden />
          </Button>
        )}
      </div>
      <NoticeDetails notice={notice} label={label} />
    </section>
  );
}

function NoticeDetails({notice, label}: {notice: EnrichmentNotice; label: string}) {
  switch (notice.phase) {
    case 'waiting':
      return <p>Waiting to start…</p>;
    case 'failed':
      return <p {...stylex.props(styles.error)}>{notice.message}</p>;
    case 'complete':
      return <EnrichmentSummaryText summary={notice.summary} />;
    default:
      return <AirportProgress label={label} progress={notice.progress} />;
  }
}

function AirportProgress({
  label,
  progress,
}: {
  label: string;
  progress: EnrichmentProgress;
}) {
  const {checked, total} = progress;
  const count = `${checked} of ${total} ${total === 1 ? 'airport' : 'airports'} checked`;
  return (
    <Progress.Root
      value={checked}
      max={total}
      aria-label={`${label} airports checked`}
      aria-valuetext={count}
      aria-live="off"
    >
      <p>{checked === total ? 'Finishing…' : count}</p>
      <Progress.Track {...stylex.props(styles.track)}>
        <Progress.Indicator {...stylex.props(styles.indicator)} />
      </Progress.Track>
    </Progress.Root>
  );
}

const styles = stylex.create({
  stack: {
    position: 'sticky',
    bottom: spacing.lg,
    alignSelf: 'flex-end',
    marginTop: 'auto',
    paddingTop: {default: spacing.lg, ':empty': 0},
    width: 'min(320px, 100%)',
    display: 'grid',
    gap: spacing.sm,
    zIndex: 10,
    pointerEvents: 'none',
  },
  card: {
    display: 'grid',
    pointerEvents: 'auto',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.panel,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    boxShadow: '0 6px 24px rgba(18, 41, 65, 0.14)',
    color: colors.textMuted,
    fontSize: typography.small,
    overflowWrap: 'anywhere',
    fontVariantNumeric: 'tabular-nums',
  },
  header: {display: 'flex', alignItems: 'center', gap: spacing.sm},
  title: {color: colors.text, fontSize: typography.body, flexGrow: 1},
  icon: {flexShrink: 0},
  active: {color: colors.primary},
  success: {color: colors.successText},
  error: {color: colors.errorText},
  dismiss: {
    padding: spacing.sm,
    margin: '-8px',
    color: colors.textMuted,
  },
  track: {
    marginTop: spacing.sm,
    height: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.selected,
    overflow: 'hidden',
  },
  indicator: {backgroundColor: colors.primary},
});

const phases = {
  waiting: {Icon: Clock, color: styles.active, dismissible: false},
  checking: {Icon: Plane, color: styles.active, dismissible: false},
  complete: {Icon: CircleCheck, color: styles.success, dismissible: true},
  failed: {Icon: CircleAlert, color: styles.error, dismissible: true},
};
