import {formProps} from '../form-props';
import type {ApiKeyProvider, ApiKeyStatus} from '@flightsim-things/contract';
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
import {apiKeys, apiKeyMutationOptions, desktopLoader, desktopQueries} from '../queries';
import {OpenAiPreferencesForm} from '../components/openai-preferences';

export const Route = createFileRoute('/settings')({
  loader: desktopLoader(client => [
    client.query(apiKeys.OpenAIP.status),
    client.query(apiKeys.OpenAI.status),
    client.query(desktopQueries.openAiPreferences),
  ]),
  component: Settings,
});

function Settings() {
  const inventories = useQuery(desktopQueries.library);
  return (
    <>
      <Heading>Settings</Heading>
      <div {...stylex.props(styles.settings)}>
        {inventories.isError && (
          <p role="alert" {...stylex.props(feedbackStyles.alert)}>
            Could not load addon library.
          </p>
        )}
        {inventories.data?.map(inventory => (
          <SimulatorSettings key={inventory.simulator} inventory={inventory} />
        ))}
        <KeySettings provider="OpenAIP" />
        <KeySettings provider="OpenAI" />
      </div>
    </>
  );
}

const styles = stylex.create({
  settings: {
    display: 'grid',
    gap: 16,
    alignItems: 'start',
    gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%, 480px),1fr))',
  },
});

type KeyAction = 'save' | 'remove';
type KeyMutation = UseMutationResult<ApiKeyStatus, Error, KeyAction>;

function KeySettings({provider}: {provider: ApiKeyProvider}) {
  const inputId = `${provider.toLowerCase()}-key`;
  const keyForm = useForm({
    defaultValues: {apiKey: ''},
    validationLogic: revalidateLogic(),
    onSubmit: () => {
      if (canSave) {
        keyMutation.mutate('save', {onSuccess: () => keyForm.reset()});
      }
    },
  });
  const apiKey = useStore(keyForm.store, state => state.values.apiKey);
  const queryClient = useQueryClient();
  const savedKey = useQuery(apiKeys[provider].status);
  const keyMutation = useMutation(
    apiKeyMutationOptions(queryClient, provider, () => keyForm.getFieldValue('apiKey'))
  );
  const status = savedKey.data;
  const {canSave, canRemove, inputDisabled} = keyPermissions(
    provider,
    apiKey,
    keyMutation.isPending,
    status
  );

  return (
    <Section aria-label={`${provider} settings`}>
      <Heading as="h3">{provider}</Heading>
      <KeyStatus provider={provider} status={status} />
      <form {...formProps(keyForm)}>
        <keyForm.Field
          name="apiKey"
          validators={{
            onDynamic: ({value}) =>
              !value.trim() ? `Enter an ${provider} API key.` : undefined,
          }}
        >
          {field => (
            <FormField
              field={field}
              label={`${provider} API key`}
              inputId={inputId}
              disabled={inputDisabled}
            >
              <Controls>
                <FieldControl
                  id={inputId}
                  type="password"
                  autoComplete="off"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={value => {
                    field.handleChange(value);
                    keyMutation.reset();
                  }}
                  disabled={inputDisabled}
                />
                <KeyActions
                  canSave={canSave}
                  canRemove={canRemove}
                  mutation={keyMutation}
                  onRemove={() =>
                    keyMutation.mutate('remove', {onSuccess: () => keyForm.reset()})
                  }
                />
              </Controls>
            </FormField>
          )}
        </keyForm.Field>
      </form>
      <KeyHelp provider={provider} unavailable={status?.available === false} />
      <KeyFeedback mutation={keyMutation} statusFailed={savedKey.isError} />
      {provider === 'OpenAIP' ? (
        <EnrichmentSettings apiKey={apiKey} status={status} />
      ) : (
        <OpenAiPreferencesForm />
      )}
    </Section>
  );
}

function KeyStatus({
  provider,
  status,
}: {
  provider: ApiKeyProvider;
  status: ApiKeyStatus | undefined;
}) {
  if (!status) {
    return null;
  }
  return (
    <p>{status.saved ? `An ${provider} API key is saved.` : 'No API key is saved.'}</p>
  );
}

function KeyHelp({
  provider,
  unavailable,
}: {
  provider: ApiKeyProvider;
  unavailable: boolean;
}) {
  return (
    <>
      {provider === 'OpenAIP' ? (
        <p>
          Unsaved keys clear when you leave Settings. Leave the field empty to use the key
          saved securely on this device.
        </p>
      ) : (
        <p>The app uses GPT-6 Luna. Saving settings sends nothing to OpenAI.</p>
      )}
      {unavailable && (
        <p>
          {provider === 'OpenAIP'
            ? 'Secure storage is unavailable. Enter a key to use while Settings is open.'
            : 'Secure storage is unavailable. You can still change the reasoning effort.'}
        </p>
      )}
    </>
  );
}

function EnrichmentSettings({
  apiKey,
  status,
}: {
  apiKey: string;
  status: ApiKeyStatus | undefined;
}) {
  const inventories = useQuery(desktopQueries.scannedLibrary);
  const draftKey = apiKey.trim() ? apiKey : undefined;
  const canUseSavedKey = status?.saved && status.available;
  return inventories.data?.map(inventory => (
    <AirportEnrichment
      key={`${inventory.simulator}/${inventory.scannedAt}`}
      simulator={inventory.simulator}
      draftKey={draftKey}
      unavailable={(!draftKey && !canUseSavedKey) || inventory.airports.length === 0}
    />
  ));
}

function keyPermissions(
  provider: ApiKeyProvider,
  apiKey: string,
  pending: boolean,
  status: ApiKeyStatus = {saved: false, available: false}
) {
  if (pending) {
    return {canSave: false, canRemove: false, inputDisabled: true};
  }
  return {
    canSave: status.available && Boolean(apiKey.trim()),
    canRemove: status.saved,
    inputDisabled: provider === 'OpenAI' && !status.available,
  };
}

function KeyActions({
  canSave,
  canRemove,
  onRemove,
  mutation,
}: {
  canSave: boolean;
  canRemove: boolean;
  onRemove: () => void;
  mutation: KeyMutation;
}) {
  const action = mutation.isPending ? mutation.variables : null;
  return (
    <>
      <Button type="submit" disabled={!canSave}>
        {action === 'save' ? 'Saving…' : 'Save API key'}
      </Button>
      <Button type="button" onClick={onRemove} disabled={!canRemove}>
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
