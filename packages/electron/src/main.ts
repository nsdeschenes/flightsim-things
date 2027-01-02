import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {Deferred, Effect, Fiber} from 'effect';

import {app, BrowserWindow, ipcMain, safeStorage, session, shell} from 'electron';
import type {IpcMainInvokeEvent, WebContents} from 'electron';

import {
  addonLibraryChannel,
  getFlightsChannel,
  addFlightChannel,
  setFlightStatusChannel,
  importSimBriefChannel,
  suggestFlightChannel,
  enrichAirportsChannel,
  enrichmentProgressChannel,
  openAipKeyStatusChannel,
  saveOpenAipKeyChannel,
  removeOpenAipKeyChannel,
  openAiKeyStatusChannel,
  saveOpenAiKeyChannel,
  removeOpenAiKeyChannel,
  openAiPreferencesChannel,
  saveOpenAiPreferencesChannel,
  runtimeHealthChannel,
  saveCommunityPathChannel,
  scanAddonsChannel,
} from '@flightsim-things/contract';
import type {EnrichmentProgress, RuntimeHealth} from '@flightsim-things/contract';
import {openDatabase} from '@flightsim-things/db';

import {createAddonLibrary, parseCommunityPath, parseSimulator} from './addons.js';
import {createApiKeyStore, parseApiKey, type KeyEncryption} from './api-key.js';
import {seedDemoLibrary} from './demo.js';
import {createOpenAi} from './openai.js';
import {validate} from './errors.js';
import {parseFlightDraft, parseStatusChange} from './flights.js';
import {suggestFlight} from './planner.js';
import {importSimBrief} from './simbrief.js';

const mapAttributions = new Set([
  'https://www.openstreetmap.org/copyright',
  'https://www.naturalearthdata.com/about/terms-of-use/',
]);

const development = !app.isPackaged && process.argv.includes('--dev');
const demo = development && process.argv.includes('--demo');
if (demo) {
  const profilePath = join(app.getPath('userData'), 'demo');
  mkdirSync(profilePath, {recursive: true});
  app.setPath('userData', profilePath);
  app.setPath('sessionData', profilePath);
}
const rendererUrl = development
  ? 'http://127.0.0.1:5173/'
  : new URL('./renderer/index.html', import.meta.url).href;

function enrichmentReporter({senderFrame}: IpcMainInvokeEvent, requestId: unknown) {
  if (!senderFrame || typeof requestId !== 'string') {
    return;
  }
  return (progress: EnrichmentProgress) => {
    if (!senderFrame.isDestroyed() && !senderFrame.detached) {
      senderFrame.send(enrichmentProgressChannel, requestId, progress);
    }
  };
}

const application = Effect.scoped(
  Effect.gen(function* () {
    yield* Effect.promise(() => app.whenReady());
    const scope = yield* Effect.scope;
    let closing = false;
    const run = <A, E>(operation: Effect.Effect<A, E>) =>
      closing
        ? Promise.reject(new Error('Application is closing.'))
        : Effect.runPromise(
            Effect.forkIn(operation, scope).pipe(Effect.flatMap(Fiber.join))
          );
    const directory = app.getPath('userData');
    const database = yield* openDatabase(join(directory, 'flightsim.sqlite'));
    if (demo) {
      yield* seedDemoLibrary(database);
    }
    const shutdown = yield* Deferred.make<void, unknown>();
    const onQuit = (event: Electron.Event) => {
      event.preventDefault();
      closing = true;
      Effect.runSync(Deferred.succeed(shutdown, undefined));
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => app.on('will-quit', onQuit)),
      () => Effect.sync(() => app.removeListener('will-quit', onQuit))
    );
    const library = createAddonLibrary(database);
    const encryption: KeyEncryption = {
      available: () =>
        safeStorage.isEncryptionAvailable() &&
        (process.platform !== 'linux' ||
          !['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend())),
      encrypt: key => safeStorage.encryptString(key),
      decrypt: bytes => safeStorage.decryptString(bytes),
    };
    const openAipKey = createApiKeyStore('OpenAIP', directory, encryption);
    const openAi = createOpenAi(directory, encryption);

    function assertTrustedSender(event: IpcMainInvokeEvent) {
      if (
        event.senderFrame !== event.sender.mainFrame ||
        event.senderFrame?.url.split('#', 1)[0] !== rendererUrl
      ) {
        throw new Error('Untrusted IPC sender');
      }
    }

    session.defaultSession.setPermissionRequestHandler(
      (_contents, _permission, callback) => callback(false)
    );
    session.defaultSession.setPermissionCheckHandler(() => false);
    ipcMain.handle(runtimeHealthChannel, event => {
      assertTrustedSender(event);
      return run(
        database
          .checkHealth()
          .pipe(
            Effect.as({status: 'ready', database: 'connected'} satisfies RuntimeHealth)
          )
      );
    });
    ipcMain.handle(getFlightsChannel, event => {
      assertTrustedSender(event);
      return run(database.getFlights());
    });
    ipcMain.handle(addFlightChannel, (event, draft: unknown) => {
      assertTrustedSender(event);
      return run(
        validate(() => parseFlightDraft(draft)).pipe(Effect.flatMap(database.addFlight))
      );
    });
    ipcMain.handle(setFlightStatusChannel, (event, id: unknown, status: unknown) => {
      assertTrustedSender(event);
      return run(
        validate(() => parseStatusChange({id, status})).pipe(
          Effect.flatMap(change => database.setFlightStatus(change.id, change.status))
        )
      );
    });
    const flightReferences = new WeakMap<WebContents, {source: string | null}>();
    ipcMain.handle(suggestFlightChannel, async (event, request: unknown) => {
      assertTrustedSender(event);
      const reference: {source: string | null} = {source: null};
      flightReferences.set(event.sender, reference);
      const suggestion = await run(suggestFlight(database, openAi, request));
      reference.source = suggestion.source;
      return suggestion;
    });
    ipcMain.handle(importSimBriefChannel, (event, pilot: unknown) => {
      assertTrustedSender(event);
      return run(importSimBrief(pilot));
    });
    ipcMain.handle(addonLibraryChannel, event => {
      assertTrustedSender(event);
      return run(library.getLibrary());
    });
    ipcMain.handle(
      saveCommunityPathChannel,
      (event, simulator: unknown, path: unknown) => {
        assertTrustedSender(event);
        return run(
          Effect.gen(function* () {
            const parsedSimulator = yield* validate(() => parseSimulator(simulator));
            const parsedPath = yield* validate(() => parseCommunityPath(path));
            return yield* library.saveCommunityPath(parsedSimulator, parsedPath);
          })
        );
      }
    );
    ipcMain.handle(scanAddonsChannel, (event, simulator: unknown) => {
      assertTrustedSender(event);
      return run(
        validate(() => parseSimulator(simulator)).pipe(
          Effect.flatMap(value => library.scan(value))
        )
      );
    });
    ipcMain.handle(openAipKeyStatusChannel, event => {
      assertTrustedSender(event);
      return run(openAipKey.status());
    });
    ipcMain.handle(saveOpenAipKeyChannel, (event, key: unknown) => {
      assertTrustedSender(event);
      return run(openAipKey.save(key));
    });
    ipcMain.handle(removeOpenAipKeyChannel, event => {
      assertTrustedSender(event);
      return run(openAipKey.remove());
    });
    ipcMain.handle(openAiKeyStatusChannel, event => {
      assertTrustedSender(event);
      return run(openAi.key.status());
    });
    ipcMain.handle(saveOpenAiKeyChannel, (event, key: unknown) => {
      assertTrustedSender(event);
      return run(openAi.key.save(key));
    });
    ipcMain.handle(removeOpenAiKeyChannel, event => {
      assertTrustedSender(event);
      return run(openAi.key.remove());
    });
    ipcMain.handle(openAiPreferencesChannel, event => {
      assertTrustedSender(event);
      return run(openAi.preferences());
    });
    ipcMain.handle(saveOpenAiPreferencesChannel, (event, preferences: unknown) => {
      assertTrustedSender(event);
      return run(openAi.savePreferences(preferences));
    });
    ipcMain.handle(
      enrichAirportsChannel,
      (event, simulator: unknown, apiKey: unknown, requestId: unknown) => {
        assertTrustedSender(event);
        const report = enrichmentReporter(event, requestId);
        return run(
          Effect.gen(function* () {
            const parsedSimulator = yield* validate(() => parseSimulator(simulator));
            const key =
              apiKey === undefined
                ? yield* openAipKey.load()
                : yield* validate(() => parseApiKey('OpenAIP', apiKey));
            return yield* library.enrichAirports(parsedSimulator, key, report);
          })
        );
      }
    );

    function createWindow() {
      const window = new BrowserWindow({
        width: 1000,
        height: 720,
        webPreferences: {
          preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
        },
      });
      window.webContents.setUserAgent(
        `${window.webContents.getUserAgent()} FlightsimThings/${app.getVersion()} (+https://github.com/nsdeschenes/flightsim-things)`
      );
      window.webContents.on('did-navigate', () =>
        flightReferences.delete(window.webContents)
      );
      window.webContents.setWindowOpenHandler(({url}) => {
        if (
          url === flightReferences.get(window.webContents)?.source ||
          mapAttributions.has(url)
        ) {
          void shell.openExternal(url).catch(error => console.error(error));
        }
        return {action: 'deny'};
      });
      window.webContents.on('will-navigate', event => event.preventDefault());
      run(Effect.promise(() => window.loadURL(rendererUrl))).catch(error => {
        closing = true;
        Effect.runSync(Deferred.fail(shutdown, error));
      });
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') {
        app.quit();
      }
    });
    createWindow();
    yield* Deferred.await(shutdown);
  })
);

Effect.runPromise(application)
  .then(() => {
    // Electron ignores another quit request until the current quit dispatch returns.
    setImmediate(() => app.quit());
  })
  .catch(error => {
    console.error(error);
    app.exit(1);
  });
