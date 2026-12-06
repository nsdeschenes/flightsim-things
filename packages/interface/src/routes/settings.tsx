import type {OpenAipKeyStatus} from '@flightsim-things/contract';
import * as stylex from '@stylexjs/stylex';
import {feedbackStyles} from '../styles/feedback';
import {FormField} from '../components/form-field';
import {createFileRoute} from '@tanstack/react-router';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import {revalidateLogic, useForm, useStore} from '@tanstack/react-form';
import {Button} from '../components/button';
import {Controls} from '../components/controls';
import {FieldControl} from '../components/field-control';
import {Heading} from '../components/heading';
import {Section} from '../components/section';
import {SimulatorSettings} from '../components/simulator-settings';
import {AirportEnrichment} from '../components/airport-enrichment';
import {desktopQueries} from '../queries';

export const Route = createFileRoute('/settings')({component: Settings});

function Settings() {
  const inventories = useQuery(desktopQueries.library);
  return (
    <>
      <Heading>Settings</Heading>
      <OpenAipSettings />
      {inventories.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          Could not load addon library.
        </p>
      )}
      {inventories.data?.map(inventory => (
        <SimulatorSettings key={inventory.simulator} inventory={inventory} />
      ))}
    </>
  );
}

type KeyAction = 'save' | 'remove';
type KeyMutation = UseMutationResult<OpenAipKeyStatus, Error, KeyAction>;

function OpenAipSettings() {
  const keyForm = useForm({
    defaultValues: {apiKey: ''},
    validationLogic: revalidateLogic(),
    onSubmit: () => {
      if (canSave) {
        keyMutation.mutate('save');
      }
    },
  });
  const apiKey = useStore(keyForm.store, state => state.values.apiKey);
  const queryClient = useQueryClient();
  const inventories = useQuery(desktopQueries.scannedLibrary);
  const savedKey = useQuery(desktopQueries.keyStatus);
  const keyMutation = useMutation({
    gcTime: 0,
    mutationFn: (action: KeyAction) =>
      action === 'save'
        ? window.desktop!.saveOpenAipKey(apiKey)
        : window.desktop!.removeOpenAipKey(),
    onSuccess: async value => {
      await queryClient.cancelQueries({queryKey: desktopQueries.keyStatus.queryKey});
      queryClient.setQueryData(desktopQueries.keyStatus.queryKey, value);
      keyForm.reset();
    },
  });
  const status = savedKey.data;
  const {canSave, canRemove} = keyPermissions(apiKey, keyMutation.isPending, status);

  return (
    <Section aria-label="OpenAIP settings">
      <Heading>OpenAIP</Heading>
      <KeyStatus status={status} />
      <form
        noValidate
        onSubmit={event => {
          event.preventDefault();
          void keyForm.handleSubmit();
        }}
      >
        <keyForm.Field
          name="apiKey"
          validators={{
            onDynamic: ({value}) =>
              !value.trim() ? 'Enter an OpenAIP API key.' : undefined,
          }}
        >
          {field => (
            <FormField
              field={field}
              label="OpenAIP API key"
              inputId="openaip-key"
              disabled={keyMutation.isPending}
            >
              <Controls>
                <FieldControl
                  id="openaip-key"
                  type="password"
                  autoComplete="off"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={value => {
                    field.handleChange(value);
                    keyMutation.reset();
                  }}
                  disabled={keyMutation.isPending}
                />
                <KeyActions
                  canSave={canSave}
                  canRemove={canRemove}
                  mutation={keyMutation}
                />
              </Controls>
            </FormField>
          )}
        </keyForm.Field>
      </form>
      <p>
        Unsaved keys clear when you leave Settings. Leave the field empty to use the key
        saved securely on this device.
      </p>
      <StorageNotice status={status} />
      <KeyFeedback mutation={keyMutation} statusFailed={savedKey.isError} />
      {inventories.data?.map(inventory => (
        <AirportEnrichment
          key={`${inventory.simulator}/${inventory.scannedAt}`}
          inventory={inventory}
          apiKey={apiKey}
          canUseSavedKey={Boolean(status?.saved && status.available)}
        />
      ))}
    </Section>
  );
}

function keyPermissions(
  apiKey: string,
  pending: boolean,
  status: OpenAipKeyStatus = {saved: false, available: false}
) {
  return {
    canSave: !pending && status.available && Boolean(apiKey.trim()),
    canRemove: !pending && status.saved,
  };
}

function KeyStatus({status}: {status: OpenAipKeyStatus | undefined}) {
  return <p>{status?.saved ? 'An OpenAIP API key is saved.' : 'No API key is saved.'}</p>;
}

function StorageNotice({status}: {status: OpenAipKeyStatus | undefined}) {
  if (status?.available === false) {
    return (
      <p>Secure storage is unavailable. Enter a key to use while Settings is open.</p>
    );
  }
  return null;
}

function KeyActions({
  canSave,
  canRemove,
  mutation,
}: {
  canSave: boolean;
  canRemove: boolean;
  mutation: KeyMutation;
}) {
  const action = mutation.isPending ? mutation.variables : null;
  return (
    <>
      <Button type="submit" disabled={!canSave}>
        {action === 'save' ? 'Saving…' : 'Save API key'}
      </Button>
      <Button
        type="button"
        onClick={() => mutation.mutate('remove')}
        disabled={!canRemove}
      >
        {action === 'remove' ? 'Removing…' : 'Remove saved key'}
      </Button>
    </>
  );
}

function KeyFeedback({
  mutation,
  statusFailed,
}: {
  mutation: KeyMutation;
  statusFailed: boolean;
}) {
  const error = keyError(mutation, statusFailed);
  return (
    <div aria-live="polite">
      {mutation.isSuccess && <KeySuccess action={mutation.variables} />}
      {error && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          {error}
        </p>
      )}
    </div>
  );
}

function keyError(mutation: KeyMutation, statusFailed: boolean) {
  if (mutation.isError) {
    return mutation.error.message;
  }
  if (mutation.isIdle && statusFailed) {
    return 'Could not read the saved API key status.';
  }
}

function KeySuccess({action}: {action: KeyAction}) {
  return (
    <p {...stylex.props(feedbackStyles.success)}>
      {action === 'save' ? 'API key saved.' : 'Saved API key removed.'}
    </p>
  );
}
