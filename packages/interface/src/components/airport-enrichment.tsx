import type {
  EnrichmentResult,
  EnrichmentSummary,
  SimulatorId,
} from '@flightsim-things/contract';
import * as stylex from '@stylexjs/stylex';
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import {simulatorLabel} from '../library';
import {enrichmentMutationOptions, enrichmentNoticeOptions} from '../queries';
import {feedbackStyles} from '../styles/feedback';
import {typography} from '../styles/typography.stylex';
import {Button} from './button';
import {Controls} from './controls';
import {Heading} from './heading';

export function AirportEnrichment({
  simulator,
  draftKey,
  unavailable,
}: {
  simulator: SimulatorId;
  draftKey?: string;
  unavailable: boolean;
}) {
  const queryClient = useQueryClient();
  const mutationOptions = enrichmentMutationOptions(queryClient, simulator, draftKey);
  const pendingMutations = useIsMutating({mutationKey: mutationOptions.mutationKey});
  const mutation = useMutation(mutationOptions);
  const {data: enriching} = useQuery({
    ...enrichmentNoticeOptions(simulator),
    select: notice => notice?.phase === 'waiting' || notice?.phase === 'checking',
  });
  const disabled = pendingMutations > 0 || unavailable;
  const label = simulatorLabel(simulator);

  return (
    <div role="group" aria-label={label}>
      <Heading as="h3">{label}</Heading>
      <Controls>
        <Button type="button" onClick={() => mutation.mutate()} disabled={disabled}>
          {enriching ? 'Enriching…' : 'Enrich airports'}
        </Button>
        {enriching && <p>You can leave Settings while enrichment runs.</p>}
      </Controls>
      <EnrichmentFeedback mutation={mutation} />
    </div>
  );
}

type EnrichmentMutation = UseMutationResult<EnrichmentResult, Error, void>;

function EnrichmentFeedback({mutation}: {mutation: EnrichmentMutation}) {
  return (
    <div aria-live="polite">
      {mutation.isSuccess && <EnrichmentSummaryText summary={mutation.data.summary} />}
      {mutation.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          {mutation.error.message}
        </p>
      )}
    </div>
  );
}

const otherOutcomes = ['unmatched', 'ambiguous', 'skipped'] as const;

export function EnrichmentSummaryText({summary}: {summary: EnrichmentSummary}) {
  const {enriched} = summary;
  const details = otherOutcomes
    .filter(outcome => summary[outcome] > 0)
    .map(outcome => `${summary[outcome]} ${outcome}`)
    .join(' · ');
  return (
    <div>
      <p>
        Updated <span {...stylex.props(styles.data)}>{enriched}</span>{' '}
        {enriched === 1 ? 'airport' : 'airports'}.
      </p>
      {details && <p>{details}</p>}
    </div>
  );
}

const styles = stylex.create({
  data: {fontFamily: typography.mono},
});
