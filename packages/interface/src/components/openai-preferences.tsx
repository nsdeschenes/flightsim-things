import type {OpenAiPreferences} from '@flightsim-things/contract';
import {defaultOpenAiPreferences} from '@flightsim-things/contract/openai';
import * as stylex from '@stylexjs/stylex';
import {useForm} from '@tanstack/react-form';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';

import {desktopQueries, openAiPreferencesMutationOptions} from '../queries';
import {controlStyles} from '../styles/control-styles';
import {feedbackStyles} from '../styles/feedback';
import {Button} from './button';
import {Controls} from './controls';
import {FieldSelect} from './field-select';
import {FormField} from './form-field';

const effortLabels = {
  none: 'None',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
} satisfies Record<OpenAiPreferences['reasoningEffort'], string>;

export function OpenAiPreferencesForm() {
  const preferences = useQuery(desktopQueries.openAiPreferences);
  if (preferences.isPending) {
    return null;
  }
  return (
    <>
      {preferences.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          Could not read OpenAI preferences. Save your reasoning effort to replace them.
        </p>
      )}
      <PreferencesForm saved={preferences.data} />
    </>
  );
}

function PreferencesForm({saved}: {saved: OpenAiPreferences | undefined}) {
  const client = useQueryClient();
  const mutation = useMutation(openAiPreferencesMutationOptions(client));
  const form = useForm({
    defaultValues: saved ?? defaultOpenAiPreferences,
    onSubmit: ({value}) => {
      if (!mutation.isPending) {
        mutation.mutate(value, {onSuccess: preferences => form.reset(preferences)});
      }
    },
  });
  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <Controls>
        <form.Field name="reasoningEffort">
          {field => (
            <FormField
              field={field}
              label="Reasoning effort"
              disabled={mutation.isPending}
              {...stylex.props(controlStyles.field)}
            >
              <FieldSelect
                items={effortLabels}
                name={field.name}
                value={field.state.value}
                onValueChange={value => {
                  field.handleChange(value);
                  mutation.reset();
                }}
                onBlur={field.handleBlur}
              />
            </FormField>
          )}
        </form.Field>
        <form.Subscribe selector={state => state.isDefaultValue}>
          {unchanged => (
            <Button
              type="submit"
              disabled={(Boolean(saved) && unchanged) || mutation.isPending}
            >
              {mutation.isPending ? 'Saving…' : 'Save preferences'}
            </Button>
          )}
        </form.Subscribe>
      </Controls>
      <div aria-live="polite">
        {mutation.isSuccess && (
          <p {...stylex.props(feedbackStyles.success)}>Preferences saved.</p>
        )}
        {mutation.isError && (
          <p role="alert" {...stylex.props(feedbackStyles.alert)}>
            {mutation.error.message}
          </p>
        )}
      </div>
    </form>
  );
}
