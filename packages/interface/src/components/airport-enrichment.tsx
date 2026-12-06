import type {EnrichmentSummary, SimulatorInventory} from '@flightsim-things/contract';
import * as stylex from '@stylexjs/stylex';
import {
  useIsMutating,
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import {simulatorLabel} from '../library';
import {simulatorMutationOptions} from '../queries';
import {feedbackStyles} from '../styles/feedback';
import {typography} from '../styles/typography.stylex';
import {Button} from './button';
import {Controls} from './controls';
import {Heading} from './heading';

export function AirportEnrichment({
  inventory,
  apiKey,
  canUseSavedKey,
}: {
  inventory: SimulatorInventory;
  apiKey: string;
  canUseSavedKey: boolean;
}) {
  const queryClient = useQueryClient();
  const draftKey = apiKey.trim() ? apiKey : undefined;
  const mutationOptions = simulatorMutationOptions(queryClient, inventory.simulator, () =>
    window.desktop!.enrichAirports(inventory.simulator, draftKey)
  );
  const pendingMutations = useIsMutating({mutationKey: mutationOptions.mutationKey});
  const mutation = useMutation(mutationOptions);
  const hasKey = Boolean(draftKey) || canUseSavedKey;
  const unavailable = !hasKey || inventory.airports.length === 0;
  const label = simulatorLabel(inventory.simulator);

  return (
    <div role="group" aria-label={label}>
      <Heading as="h3">{label}</Heading>
      <EnrichmentControls
        mutation={mutation}
        unavailable={unavailable}
        pendingMutations={pendingMutations}
      />
      <EnrichmentFeedback mutation={mutation} />
    </div>
  );
}

type EnrichmentMutation = UseMutationResult<
  {
    inventory: SimulatorInventory;
    summary: EnrichmentSummary;
  },
  Error,
  void
>;

function EnrichmentControls({
  mutation,
  unavailable,
  pendingMutations,
}: {
  mutation: EnrichmentMutation;
  unavailable: boolean;
  pendingMutations: number;
}) {
  const disabled = mutation.isPending || pendingMutations > 0 || unavailable;
  return (
    <Controls>
      <Button type="button" onClick={() => mutation.mutate()} disabled={disabled}>
        {mutation.isPending ? 'Enriching…' : 'Enrich airports'}
      </Button>
    </Controls>
  );
}

function EnrichmentFeedback({mutation}: {mutation: EnrichmentMutation}) {
  return (
    <div aria-live="polite">
      {mutation.isSuccess && <EnrichmentResult summary={mutation.data.summary} />}
      {mutation.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          {mutation.error.message}
        </p>
      )}
    </div>
  );
}

function EnrichmentResult({summary}: {summary: EnrichmentSummary}) {
  return (
    <p>
      Updated <span {...stylex.props(styles.data)}>{summary.enriched}</span> airports.
      Unmatched <span {...stylex.props(styles.data)}>{summary.unmatched}</span>. Ambiguous{' '}
      <span {...stylex.props(styles.data)}>{summary.ambiguous}</span>. Skipped{' '}
      <span {...stylex.props(styles.data)}>{summary.skipped}</span>.
    </p>
  );
}

const styles = stylex.create({
  data: {fontFamily: typography.mono},
});
