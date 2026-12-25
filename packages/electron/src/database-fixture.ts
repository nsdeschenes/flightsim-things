import {mkdtempDisposable} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Effect, Exit, Scope} from 'effect';
import {openDatabase} from '@flightsim-things/db';

export async function databaseFixture() {
  await using setup = new AsyncDisposableStack();
  const {path: directory} = setup.use(
    await mkdtempDisposable(join(tmpdir(), 'flightsim-'))
  );
  const path = join(directory, 'inventory.sqlite');
  const scope = Scope.makeUnsafe();
  setup.defer(() => Effect.runPromise(Scope.close(scope, Exit.void)));
  const database = await Effect.runPromise(
    openDatabase(path).pipe(Effect.provideService(Scope.Scope, scope))
  );
  const cleanup = setup.move();
  return {directory, path, database, [Symbol.asyncDispose]: () => cleanup.disposeAsync()};
}
