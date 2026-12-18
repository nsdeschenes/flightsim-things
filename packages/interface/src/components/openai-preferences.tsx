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

const fields = [
  {
    name: 'model',
    label: 'Model',
    items: {'gpt-5.4-mini': 'GPT-5.4 mini', 'gpt-5.4': 'GPT-5.4'} satisfies Record<
      OpenAiPreferences['model'],
      string
    >,
  },
  {
    name: 'reasoningEffort',
    label: 'Reasoning effort',
    items: {
      none: 'None',
      low: 'Low',
      medium: 'Medium',
      high: 'High',
      xhigh: 'Extra high',
    } satisfies Record<OpenAiPreferences['reasoningEffort'], string>,
  },
] as const;

export function OpenAiPreferencesForm() {
  const preferences = useQuery(desktopQueries.openAiPreferences);
  if (preferences.isPending) {
    return null;
  }
  return (
    <>
      {preferences.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          Could not read OpenAI preferences. Save your choices to replace them.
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
        {fields.map(({name, label, items}) => (
          <form.Field key={name} name={name}>
            {field => (
              <FormField
                field={field}
                label={label}
                disabled={mutation.isPending}
                {...stylex.props(controlStyles.field)}
              >
                <FieldSelect
                  items={items}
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
        ))}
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
