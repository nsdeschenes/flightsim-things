import {feedbackStyles} from '../styles/feedback';
import {Collapsible} from '@base-ui/react/collapsible';
import {Field} from '@base-ui/react/field';
import * as stylex from '@stylexjs/stylex';
import {colors} from '../styles/colors.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';

import {useIsMutating, useMutation, useQueryClient} from '@tanstack/react-query';
import {revalidateLogic, useForm, useStore} from '@tanstack/react-form';
import type {ScanWarning, SimulatorInventory} from '@flightsim-things/contract';
import {simulatorMutationOptions, updateLibraryInventory} from '../queries';
import {hasCurrentScan, simulatorLabel} from '../library';
import {Button} from './button';
import {Controls} from './controls';
import {FieldControl} from './field-control';
import {Heading} from './heading';
import {Section} from './section';

type Activity =
  | {kind: 'idle'}
  | {kind: 'saving' | 'scanning'}
  | {kind: 'saved'}
  | {kind: 'scanned'; warnings: ScanWarning[]}
  | {kind: 'error'; message: string};

export function SimulatorSettings({inventory}: {inventory: SimulatorInventory}) {
  const form = useForm({
    defaultValues: {communityPath: inventory.communityPath ?? ''},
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
    inventory.simulator,
    async (action: 'saving' | 'scanning') => {
      const desktop = window.desktop!;
      if (action === 'saving') {
        const updated = await desktop.saveCommunityPath(inventory.simulator, path);
        return {inventory: updated, activity: {kind: 'saved'} satisfies Activity};
      }
      const result = await desktop.scanAddons(inventory.simulator);
      return {
        inventory: result.inventory,
        activity: {kind: 'scanned', warnings: result.warnings} satisfies Activity,
      };
    }
  );
  const pendingMutations = useIsMutating({mutationKey: mutationOptions.mutationKey});
  const mutation = useMutation({
    ...mutationOptions,
    onSuccess: result => updateLibraryInventory(queryClient, result.inventory),
  });
  const busy = mutation.isPending || pendingMutations > 0;
  const activity: Activity = mutation.isPending
    ? {kind: mutation.variables}
    : mutation.isError
      ? {kind: 'error', message: mutation.error.message}
      : (mutation.data?.activity ?? {kind: 'idle'});
  const dirty = path !== (inventory.communityPath ?? '');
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
            <Field.Root
              name={field.name}
              invalid={!field.state.meta.isValid}
              dirty={field.state.meta.isDirty}
              touched={field.state.meta.isTouched}
              disabled={busy}
            >
              <Field.Label
                {...stylex.props(feedbackStyles.label)}
                htmlFor={`${inventory.simulator}-path`}
              >
                Packages or Community folder
              </Field.Label>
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
                <Button type="submit" disabled={busy || !path.trim()}>
                  {activity.kind === 'saving' ? 'Saving…' : 'Save path'}
                </Button>
                <Button
                  type="button"
                  onClick={() => mutation.mutate('scanning')}
                  disabled={busy || dirty || !inventory.communityPath}
                >
                  {activity.kind === 'scanning' ? 'Scanning…' : 'Scan addons'}
                </Button>
              </Controls>
              <Field.Error
                {...stylex.props(feedbackStyles.error)}
                match={!field.state.meta.isValid}
              >
                {field.state.meta.errors.join(', ')}
              </Field.Error>
            </Field.Root>
          )}
        </form.Field>
      </form>
      <div aria-live="polite" {...stylex.props(styles.feedback)}>
        {dirty && <p>Save the path before scanning.</p>}
        {activity.kind === 'saved' && (
          <p {...stylex.props(feedbackStyles.success)}>Package folder saved.</p>
        )}
        {activity.kind === 'scanned' && (
          <p>
            Scan complete. Found{' '}
            <span {...stylex.props(styles.data)}>{inventory.addons.length}</span>{' '}
            {inventory.addons.length === 1 ? 'addon' : 'addons'}.
          </p>
        )}
        {activity.kind === 'error' && (
          <p role="alert" {...stylex.props(feedbackStyles.alert)}>
            {activity.message}
          </p>
        )}
        {activity.kind === 'scanned' && activity.warnings.length > 0 && (
          <Collapsible.Root>
            <Collapsible.Trigger render={<Button />}>
              Scan warnings ({activity.warnings.length})
            </Collapsible.Trigger>
            <Collapsible.Panel>
              <ul>
                {activity.warnings.map(warning => (
                  <li key={`${warning.folderName}/${warning.message}`}>
                    <span {...stylex.props(styles.data)}>{warning.folderName}</span>:{' '}
                    {warning.message}
                  </li>
                ))}
              </ul>
            </Collapsible.Panel>
          </Collapsible.Root>
        )}
      </div>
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
