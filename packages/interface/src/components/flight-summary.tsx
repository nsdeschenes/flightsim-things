import type {Flight, FlightStatus} from '@flightsim-things/contract';
import * as stylex from '@stylexjs/stylex';
import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ArrowRight, Plane, PlaneTakeoff} from 'lucide-react';
import {flightDuration} from '../library';
import {desktopQueries} from '../queries';
import {colors} from '../styles/colors.stylex';
import {controlStyles} from '../styles/control-styles';
import {feedbackStyles} from '../styles/feedback';
import {radii} from '../styles/radii.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';
import {Button} from './button';

const labels = {
  inFlight: 'In flight',
  planned: 'Next flight',
  completed: 'Last flight',
} satisfies Record<FlightStatus, string>;

function summaryFlight(flights: Flight[]) {
  return (
    flights.find(entry => entry.status === 'inFlight') ??
    flights.find(entry => entry.status === 'planned') ??
    flights[0] ??
    null
  );
}

export function FlightSummary() {
  const log = useQuery({...desktopQueries.flights, select: summaryFlight});
  if (!window.desktop) {
    return null;
  }
  if (log.isError) {
    return (
      <div role="alert" {...stylex.props(feedbackStyles.alert)}>
        Could not load flights. <Button onClick={() => void log.refetch()}>Retry</Button>
      </div>
    );
  }
  if (log.isPending) {
    return <p>Loading flights…</p>;
  }
  return <FlightCard flight={log.data} />;
}

function FlightCard({flight}: {flight: Flight | null}) {
  return (
    <section aria-label="Flight summary" {...stylex.props(styles.summary)}>
      {flight ? (
        <FlightDetails flight={flight} />
      ) : (
        <div>
          <h3 {...stylex.props(styles.label)}>
            <PlaneTakeoff aria-hidden size={18} /> No flights saved
          </h3>
          <p>Enter flight details or import a plan from SimBrief.</p>
        </div>
      )}
      <Link
        to="/flights"
        hash={flight ? 'flight-log' : undefined}
        {...stylex.props(controlStyles.root, styles.action)}
      >
        {flight ? 'Open flight log' : 'Plan a flight'}
        <ArrowRight aria-hidden size={16} />
      </Link>
    </section>
  );
}

function FlightDetails({flight}: {flight: Flight}) {
  return (
    <>
      <div {...stylex.props(styles.trip)}>
        <h3 {...stylex.props(styles.label)}>{labels[flight.status]}</h3>
        <div
          role="group"
          aria-label={`${flight.departure} to ${flight.arrival}`}
          {...stylex.props(styles.route)}
        >
          {flight.departure}
          <span {...stylex.props(styles.airway)}>
            <Plane aria-hidden size={21} {...stylex.props(styles.plane)} />
          </span>
          {flight.arrival}
        </div>
      </div>
      <dl {...stylex.props(styles.details)}>
        <div>
          <dt>Call sign</dt>
          <dd {...stylex.props(styles.value)}>{flight.callSign}</dd>
        </div>
        <div>
          <dt>Aircraft</dt>
          <dd {...stylex.props(styles.value)}>{flight.aircraftType}</dd>
        </div>
        {flight.durationSec !== null && (
          <div>
            <dt>Est. duration</dt>
            <dd {...stylex.props(styles.value)}>{flightDuration(flight.durationSec)}</dd>
          </div>
        )}
      </dl>
    </>
  );
}

const styles = stylex.create({
  summary: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.lg,
    backgroundColor: colors.selected,
    borderRadius: radii.panel,
    padding: {default: spacing.xl, '@media (max-width: 700px)': spacing.lg},
  },
  trip: {minWidth: 0},
  label: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    fontWeight: typography.bold,
    color: colors.primary,
    marginBottom: spacing.xs,
  },
  route: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    fontWeight: typography.bold,
    fontSize: 'clamp(24px, 2.6vw, 38px)',
    letterSpacing: '-0.03em',
    lineHeight: 1.15,
    overflowWrap: 'anywhere',
  },
  airway: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 'clamp(48px, 6vw, 96px)',
    flexShrink: 0,
    gap: spacing.xs,
    color: colors.primary,
    '::before': {content: '""', flexGrow: 1, borderTopWidth: 1, borderTopStyle: 'dashed'},
    '::after': {content: '""', flexGrow: 1, borderTopWidth: 1, borderTopStyle: 'dashed'},
  },
  plane: {transform: 'rotate(45deg)', fill: 'currentColor'},
  details: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: spacing.xl,
    rowGap: spacing.sm,
    fontSize: typography.small,
    color: colors.textMuted,
  },
  value: {
    fontSize: typography.title,
    fontWeight: typography.medium,
    color: colors.text,
  },
  action: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: spacing.md,
    paddingInline: spacing.lg,
    fontWeight: typography.medium,
    color: colors.onPrimary,
    backgroundColor: {default: colors.primary, ':hover': colors.primaryHover},
    borderWidth: 0,
    textDecoration: 'none',
  },
});
