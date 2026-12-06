import type {SimulatorInventory} from '@flightsim-things/contract';
import * as stylex from '@stylexjs/stylex';
import {useIsMutating, useMutation, useQueryClient} from '@tanstack/react-query';
import {simulatorLabel} from '../library';
import {simulatorMutationOptions, updateLibraryInventory} from '../queries';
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
  const mutationOptions = simulatorMutationOptions(inventory.simulator, () =>
    window.desktop!.enrichAirports(
      inventory.simulator,
      apiKey.trim() ? apiKey : undefined
    )
  );
  const pendingMutations = useIsMutating({mutationKey: mutationOptions.mutationKey});
  const mutation = useMutation({
    ...mutationOptions,
    onSuccess: result => updateLibraryInventory(queryClient, result.inventory),
  });
  const busy = mutation.isPending || pendingMutations > 0;
  const summary = mutation.data?.summary;
  const label = simulatorLabel(inventory.simulator);

  return (
    <div role="group" aria-label={label}>
      <Heading as="h3">{label}</Heading>
      <Controls>
        <Button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={
            busy || (!apiKey.trim() && !canUseSavedKey) || inventory.airports.length === 0
          }
        >
          {mutation.isPending ? 'Enriching…' : 'Enrich airports'}
        </Button>
      </Controls>
      <div aria-live="polite">
        {mutation.isSuccess && summary && (
          <p>
            Updated <span {...stylex.props(styles.data)}>{summary.enriched}</span>{' '}
            airports. Unmatched{' '}
            <span {...stylex.props(styles.data)}>{summary.unmatched}</span>. Ambiguous{' '}
            <span {...stylex.props(styles.data)}>{summary.ambiguous}</span>. Skipped{' '}
            <span {...stylex.props(styles.data)}>{summary.skipped}</span>.
          </p>
        )}
        {mutation.isError && (
          <p role="alert" {...stylex.props(feedbackStyles.alert)}>
            {mutation.error.message}
          </p>
        )}
      </div>
    </div>
  );
}

const styles = stylex.create({
  data: {fontFamily: typography.mono},
});
