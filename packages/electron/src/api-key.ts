import {access, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';

import {Effect, Semaphore} from 'effect';

import type {ApiKeyProvider, ApiKeyStatus} from '@flightsim-things/contract';

import {missingFile, writeSettingsFile} from './settings-file.js';
import {KeyStoreError, validate} from './errors.js';

export interface KeyEncryption {
  available(): boolean;
  encrypt(key: string): Buffer;
  decrypt(bytes: Buffer): string;
}

export function parseApiKey(provider: ApiKeyProvider, value: unknown): string {
  if (typeof value !== 'string' || !/^[!-~]+$/.test(value.trim())) {
    throw new Error(`Enter a valid ${provider} API key.`);
  }
  return value.trim();
}

export function createApiKeyStore(
  provider: ApiKeyProvider,
  directory: string,
  encryption: KeyEncryption
) {
  const path = join(directory, `${provider.toLowerCase()}-key.enc`);
  const operations = Semaphore.makeUnsafe(1);
  const serialize = <A, E>(operation: Effect.Effect<A, E>) =>
    operations.withPermit(operation.pipe(Effect.uninterruptible));

  const unavailable = () =>
    new KeyStoreError({message: 'Secure key storage is unavailable.'});
  const checkAvailability = Effect.try({
    try: () => encryption.available(),
    catch: unavailable,
  });
  const requireEncryption = checkAvailability.pipe(
    Effect.filterOrFail(Boolean, unavailable)
  );

  const status = Effect.gen(function* () {
    const saved = yield* Effect.tryPromise({
      try: () => access(path).then(() => true),
      catch: error => error,
    }).pipe(
      Effect.catch(error =>
        missingFile(error)
          ? Effect.succeed(false)
          : Effect.fail(
              new KeyStoreError({
                message: `Could not check the saved ${provider} key. Retry the operation.`,
              })
            )
      )
    );
    const available = yield* Effect.try({
      try: () => encryption.available(),
      catch: () =>
        new KeyStoreError({
          message: `Could not check the saved ${provider} key. Retry the operation.`,
        }),
    });
    return {saved, available} satisfies ApiKeyStatus;
  });

  return {
    status: () => serialize(status),
    save: (value: unknown) =>
      serialize(
        Effect.gen(function* () {
          const key = yield* validate(() => parseApiKey(provider, value));
          yield* requireEncryption;
          yield* Effect.tryPromise({
            try: () => writeSettingsFile(path, encryption.encrypt(key)),
            catch: () =>
              new KeyStoreError({
                message: `Could not save the ${provider} key. Retry the operation.`,
              }),
          });
          return {saved: true, available: true} satisfies ApiKeyStatus;
        })
      ),
    load: () =>
      serialize(
        Effect.gen(function* () {
          yield* requireEncryption;
          const readError = () =>
            new KeyStoreError({
              message: `Could not read the saved ${provider} key. Enter a key or save it again.`,
            });
          const bytes = yield* Effect.tryPromise({
            try: () => readFile(path),
            catch: error =>
              missingFile(error)
                ? new KeyStoreError({
                    message: `No ${provider} key is saved. Enter a key in Settings.`,
                  })
                : readError(),
          });
          return yield* Effect.try({
            try: () => parseApiKey(provider, encryption.decrypt(bytes)),
            catch: readError,
          });
        })
      ),
    remove: () =>
      serialize(
        Effect.gen(function* () {
          // Deletion works even when the encryption backend cannot report its status.
          const available = yield* checkAvailability.pipe(
            Effect.orElseSucceed(() => false)
          );
          yield* Effect.tryPromise({
            try: () => rm(path, {force: true}),
            catch: () =>
              new KeyStoreError({
                message: `Could not remove the saved ${provider} key. Retry the operation.`,
              }),
          });
          return {saved: false, available} satisfies ApiKeyStatus;
        })
      ),
  };
}
