import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

import type {OpenAILanguageModelResponsesOptions} from '@ai-sdk/openai';
import {Effect, Schema, Semaphore} from 'effect';

import {openAiPreferencesSchema} from '@flightsim-things/contract';
import {defaultOpenAiPreferences} from '@flightsim-things/contract/openai';

import {createApiKeyStore, type KeyEncryption} from './api-key.js';
import {ValidationError, PreferencesError} from './errors.js';
import {missingFile, writeSettingsFile} from './settings-file.js';

const decodePreferences = Schema.decodeUnknownSync(openAiPreferencesSchema, {
  onExcessProperty: 'error',
});

export function createOpenAi(directory: string, encryption: KeyEncryption) {
  const key = createApiKeyStore('OpenAI', directory, encryption);
  const path = join(directory, 'openai.json');
  const operations = Semaphore.makeUnsafe(1);
  const preferences = () =>
    operations.withPermit(
      Effect.tryPromise({
        try: async () => decodePreferences(JSON.parse(await readFile(path, 'utf8'))),
        catch: error => error,
      }).pipe(
        Effect.catch(error =>
          missingFile(error)
            ? Effect.succeed(defaultOpenAiPreferences)
            : Effect.fail(
                new PreferencesError({message: 'Could not read OpenAI preferences.'})
              )
        )
      )
    );

  return {
    key,
    preferences,
    savePreferences: (value: unknown) =>
      operations.withPermit(
        Effect.gen(function* () {
          const parsed = yield* Effect.try({
            try: () => decodePreferences(value),
            catch: () =>
              new ValidationError({
                message: 'Choose a supported OpenAI model and reasoning effort.',
              }),
          });
          yield* Effect.tryPromise({
            try: () => writeSettingsFile(path, JSON.stringify(parsed)),
            catch: () =>
              new PreferencesError({message: 'Could not save OpenAI preferences.'}),
          });
          return parsed;
        }).pipe(Effect.uninterruptible)
      ),
    model: () =>
      Effect.gen(function* () {
        const apiKey = yield* key.load();
        const {model, reasoningEffort} = yield* preferences();
        const [{createOpenAI}, {wrapLanguageModel, defaultSettingsMiddleware}] =
          yield* Effect.promise(() =>
            Promise.all([import('@ai-sdk/openai'), import('ai')])
          );
        const openai = createOpenAI({apiKey, baseURL: 'https://api.openai.com/v1'});
        const options = {
          reasoningEffort,
          store: false,
        } satisfies OpenAILanguageModelResponsesOptions;
        return wrapLanguageModel({
          model: openai.responses(model),
          middleware: defaultSettingsMiddleware({
            settings: {providerOptions: {openai: options}},
          }),
        });
      }),
  };
}
