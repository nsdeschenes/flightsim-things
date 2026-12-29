import {Progress} from '@base-ui/react/progress';
import type {
  EnrichmentProgress,
  EnrichmentSummary,
  SimulatorId,
} from '@flightsim-things/contract';
import * as stylex from '@stylexjs/stylex';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {CircleAlert, CircleCheck, Clock, Plane, X} from 'lucide-react';
import {useRef} from 'react';
import {enrichmentControlId, simulatorLabel} from '../library';
import {desktopQueries, enrichmentNoticeOptions, type EnrichmentNotice} from '../queries';
import {colors} from '../styles/colors.stylex';
import {controls} from '../styles/controls.stylex';
import {radii} from '../styles/radii.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';
import {Button} from './button';

function noticeId(simulator: SimulatorId) {
  return `airport-enrichment-${simulator}`;
}

export function EnrichmentNoticeButton({simulator}: {simulator: SimulatorId}) {
  const {data: action} = useQuery({
    ...enrichmentNoticeOptions(simulator),
    select: notice => notice && phases[notice.phase].action,
  });
  if (!action) {
    return null;
  }
  const id = noticeId(simulator);
  return (
    <Button
      type="button"
      aria-controls={id}
      onClick={() => document.getElementById(id)?.focus()}
    >
      {action}
    </Button>
  );
}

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
  const returnToSettings = useRef(false);
  const queryClient = useQueryClient();
  const options = enrichmentNoticeOptions(simulator);
  const {data: notice} = useQuery(options);
  if (!notice) {
    return null;
  }
  const label = simulatorLabel(simulator);
  const {Icon, color, dismissible} = phases[notice.phase];
  return (
    <section
      id={noticeId(simulator)}
      tabIndex={-1}
      onFocus={({currentTarget, relatedTarget}) => {
        if (!currentTarget.contains(relatedTarget)) {
          returnToSettings.current =
            relatedTarget?.getAttribute('aria-controls') === currentTarget.id;
        }
      }}
      aria-label={`${label} airport enrichment`}
      {...stylex.props(styles.card)}
    >
      <div {...stylex.props(styles.header)}>
        <Icon size={18} aria-hidden {...stylex.props(styles.icon, color)} />
        <strong {...stylex.props(styles.title)}>{label}</strong>
        {dismissible && (
          <Button
            type="button"
            aria-label={`Dismiss ${label} airport enrichment`}
            onClick={() => {
              if (returnToSettings.current) {
                document.getElementById(enrichmentControlId(simulator))?.focus();
              }
              queryClient.setQueryData(options.queryKey, null);
            }}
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
      return <p>Waiting to enrich airports…</p>;
    case 'failed':
      return <p {...stylex.props(styles.error)}>{notice.message}</p>;
    case 'complete':
      return <EnrichmentSummaryText summary={notice.summary} />;
    default:
      return <AirportProgress label={label} progress={notice.progress} />;
  }
}

const otherOutcomes = ['unmatched', 'ambiguous', 'skipped'] as const;

function EnrichmentSummaryText({summary}: {summary: EnrichmentSummary}) {
  const {enriched} = summary;
  const details = otherOutcomes
    .filter(outcome => summary[outcome] > 0)
    .map(outcome => `${summary[outcome]} ${outcome}`)
    .join(' · ');
  return (
    <div>
      <p>
        Updated {enriched} {enriched === 1 ? 'airport' : 'airports'}.
      </p>
      {details && <p>{details}</p>}
    </div>
  );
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
    display: 'grid',
    position: {':empty': 'absolute'},
    gap: spacing.sm,
    gridColumn: '1 / -1',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
    ':not(:empty)': {paddingInline: spacing.lg, paddingTop: spacing.md},
  },
  card: {
    display: 'grid',
    alignContent: 'start',
    '@media (min-width: 900px)': {
      gridTemplateColumns: 'auto 1fr',
      gap: spacing.lg,
      alignItems: 'center',
    },
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    outlineColor: colors.focusRing,
    outlineStyle: {default: 'none', ':focus': 'solid'},
    outlineWidth: controls.focusWidth,
    outlineOffset: controls.focusOffset,
    backgroundColor: colors.surface,
    boxShadow: '0 2px 8px rgba(18, 41, 65, 0.08)',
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
  waiting: {
    Icon: Clock,
    color: styles.active,
    dismissible: false,
    action: 'View progress',
  },
  checking: {
    Icon: Plane,
    color: styles.active,
    dismissible: false,
    action: 'View progress',
  },
  complete: {
    Icon: CircleCheck,
    color: styles.success,
    dismissible: true,
    action: 'View result',
  },
  failed: {
    Icon: CircleAlert,
    color: styles.error,
    dismissible: true,
    action: 'View error',
  },
};
