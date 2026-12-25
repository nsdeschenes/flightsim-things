import type {SimulatorId} from '@flightsim-things/contract';
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {enrichmentControlId, simulatorLabel} from '../library';
import {enrichmentMutationOptions, enrichmentNoticeOptions} from '../queries';
import {Button} from './button';
import {Controls} from './controls';
import {EnrichmentNoticeButton} from './enrichment-notices';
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
  const mutationOptions = enrichmentMutationOptions(queryClient, simulator);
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
        <Button
          id={enrichmentControlId(simulator)}
          type="button"
          onClick={() => mutation.mutate({apiKey: draftKey})}
          disabled={disabled}
          focusableWhenDisabled
        >
          {enriching ? 'Enriching…' : 'Enrich airports'}
        </Button>
        <EnrichmentNoticeButton simulator={simulator} />
        {enriching && <p>You can leave Settings while enrichment runs.</p>}
      </Controls>
    </div>
  );
}
