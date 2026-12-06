import {feedbackStyles} from '../styles/feedback';
import {Collapsible} from '@base-ui/react/collapsible';
import {FormField} from './form-field';
import * as stylex from '@stylexjs/stylex';
import {colors} from '../styles/colors.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';

import {
  useIsMutating,
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import {revalidateLogic, useForm, useStore} from '@tanstack/react-form';
import type {ScanWarning, SimulatorInventory} from '@flightsim-things/contract';
import {simulatorMutationOptions} from '../queries';
import {hasCurrentScan, simulatorLabel} from '../library';
import {Button} from './button';
import {Controls} from './controls';
import {FieldControl} from './field-control';
import {Heading} from './heading';
import {Section} from './section';

type ScanAction = 'saving' | 'scanning';
type ScanResult = {kind: 'saved'} | {kind: 'scanned'; warnings: ScanWarning[]};
type ScanMutation = UseMutationResult<
  {inventory: SimulatorInventory; activity: ScanResult},
  Error,
  ScanAction
>;

function scanActivity(mutation: ScanMutation) {
  if (mutation.isPending) {
    return mutation.variables;
  }
  return mutation.status;
}

export function SimulatorSettings({inventory}: {inventory: SimulatorInventory}) {
  const savedPath = inventory.communityPath ?? '';
  const form = useForm({
    defaultValues: {communityPath: savedPath},
    validationLogic: revalidateLogic(),
    onSubmit: () => {
      if (!busy) {
        mutation.mutate('saving');
      }
    },
  });
  const path = useStore(form.store, state => state.values.communityPath);
  const queryClient = useQueryClient();
  const mutationOptions = simulatorMutationOptions(
    queryClient,
    inventory.simulator,
    async (action: ScanAction) => {
      const desktop = window.desktop!;
      if (action === 'saving') {
        const updated = await desktop.saveCommunityPath(inventory.simulator, path);
        return {inventory: updated, activity: {kind: 'saved'} satisfies ScanResult};
      }
      const result = await desktop.scanAddons(inventory.simulator);
      return {
        inventory: result.inventory,
        activity: {kind: 'scanned', warnings: result.warnings} satisfies ScanResult,
      };
    }
  );
  const pendingMutations = useIsMutating({mutationKey: mutationOptions.mutationKey});
  const mutation = useMutation(mutationOptions);
  const busy = mutation.isPending || pendingMutations > 0;
  const {dirty, canSave, canScan} = scanPermissions(busy, path, savedPath);
  const activity = scanActivity(mutation);
  const label = simulatorLabel(inventory.simulator);

  return (
    <Section aria-label={label}>
      <Heading>{label}</Heading>
      <form
        noValidate
        onSubmit={event => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Field
          name="communityPath"
          validators={{
            onDynamic: ({value}) =>
              !value.trim() ? 'Enter a Packages or Community folder path.' : undefined,
          }}
        >
          {field => (
            <FormField
              field={field}
              label="Packages or Community folder"
              inputId={`${inventory.simulator}-path`}
              disabled={busy}
            >
              <Controls>
                <FieldControl
                  id={`${inventory.simulator}-path`}
                  {...stylex.props(styles.data)}
                  type="text"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={value => {
                    field.handleChange(value);
                    mutation.reset();
                  }}
                  disabled={busy}
                  placeholder="Enter the full folder path"
                />
                <ScanActions
                  canSave={canSave}
                  canScan={canScan}
                  activity={activity}
                  onScan={() => mutation.mutate('scanning')}
                />
              </Controls>
            </FormField>
          )}
        </form.Field>
      </form>
      <ScanFeedback dirty={dirty} mutation={mutation} count={inventory.addons.length} />
      {hasCurrentScan(inventory) && (
        <p {...stylex.props(styles.scanInfo)}>
          Last scan{' '}
          <span {...stylex.props(styles.data)}>
            {new Date(inventory.scannedAt).toLocaleString()}
          </span>{' '}
          from <span {...stylex.props(styles.data)}>{inventory.scannedPath}</span>
        </p>
      )}
    </Section>
  );
}

function scanPermissions(busy: boolean, draft: string, savedPath: string) {
  const dirty = draft !== savedPath;
  return {
    dirty,
    canSave: !busy && Boolean(draft.trim()),
    canScan: !busy && !dirty && Boolean(savedPath),
  };
}

function ScanActions({
  canSave,
  canScan,
  activity,
  onScan,
}: {
  canSave: boolean;
  canScan: boolean;
  activity: ReturnType<typeof scanActivity>;
  onScan: () => void;
}) {
  return (
    <>
      <Button type="submit" disabled={!canSave}>
        {activity === 'saving' ? 'Saving…' : 'Save path'}
      </Button>
      <Button type="button" onClick={onScan} disabled={!canScan}>
        {activity === 'scanning' ? 'Scanning…' : 'Scan addons'}
      </Button>
    </>
  );
}

function ScanFeedback({
  dirty,
  mutation,
  count,
}: {
  dirty: boolean;
  mutation: ScanMutation;
  count: number;
}) {
  return (
    <div aria-live="polite" {...stylex.props(styles.feedback)}>
      {dirty && <p>Save the path before scanning.</p>}
      {mutation.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          {mutation.error.message}
        </p>
      )}
      {mutation.isSuccess && (
        <ScanCompleted result={mutation.data.activity} count={count} />
      )}
    </div>
  );
}

function ScanCompleted({result, count}: {result: ScanResult; count: number}) {
  if (result.kind === 'saved') {
    return <p {...stylex.props(feedbackStyles.success)}>Package folder saved.</p>;
  }
  return (
    <>
      <p>
        Scan complete. Found <span {...stylex.props(styles.data)}>{count}</span>{' '}
        {count === 1 ? 'addon' : 'addons'}.
      </p>
      {result.warnings.length > 0 && <ScanWarnings warnings={result.warnings} />}
    </>
  );
}

function ScanWarnings({warnings}: {warnings: ScanWarning[]}) {
  return (
    <Collapsible.Root>
      <Collapsible.Trigger render={<Button />}>
        Scan warnings ({warnings.length})
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <ul>
          {warnings.map(warning => (
            <li key={`${warning.folderName}/${warning.message}`}>
              <span {...stylex.props(styles.data)}>{warning.folderName}</span>:{' '}
              {warning.message}
            </li>
          ))}
        </ul>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

const styles = stylex.create({
  data: {fontFamily: typography.mono},
  feedback: {
    marginBlock: spacing.md,
    overflowWrap: 'anywhere',
    color: colors.successText,
  },
  scanInfo: {
    fontSize: typography.small,
    color: colors.textMuted,
    marginBottom: spacing.md,
    overflowWrap: 'anywhere',
  },
});
