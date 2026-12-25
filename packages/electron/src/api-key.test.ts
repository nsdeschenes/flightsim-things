import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';
import {mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {generateText} from 'ai';
import {Effect} from 'effect';

import {expect, test, vi} from 'vitest';

import {createApiKeyStore} from './api-key.js';
import {createOpenAi} from './openai.js';

const key = 'private-openaip-key';

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'flightsim-key-'));
  const path = join(directory, 'openaip-key.enc');
  const encryptionKey = randomBytes(32);
  const encryption = {
    available: () => true,
    encrypt(value: string) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', encryptionKey, nonce);
      const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
    },
    decrypt(bytes: Buffer) {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        encryptionKey,
        bytes.subarray(0, 12)
      );
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([
        decipher.update(bytes.subarray(28)),
        decipher.final(),
      ]).toString('utf8');
    },
  };
  return {
    directory,
    path,
    encryption,
    store: createApiKeyStore('OpenAIP', directory, encryption),
  };
}

test('saves encrypted bytes, reloads across store instances, replaces and removes the shared key', async () => {
  const f = await fixture();
  try {
    expect(await Effect.runPromise(f.store.status())).toEqual({
      saved: false,
      available: true,
    });
    const save = f.store.save(key);
    expect(await readdir(f.directory)).toEqual([]);
    expect(await Effect.runPromise(save)).toEqual({saved: true, available: true});
    expect((await readFile(f.path)).includes(Buffer.from(key))).toBe(false);
    if (process.platform !== 'win32') {
      expect((await stat(f.path)).mode & 0o777).toBe(0o600);
    }
    const reopened = createApiKeyStore('OpenAIP', f.directory, f.encryption);
    expect(await Effect.runPromise(reopened.load())).toBe(key);
    expect(await Effect.runPromise(reopened.status())).toEqual({
      saved: true,
      available: true,
    });
    await Effect.runPromise(reopened.save('replacement-key'));
    expect(await Effect.runPromise(f.store.load())).toBe('replacement-key');
    expect(await readdir(f.directory)).toEqual(['openaip-key.enc']);
    expect(await Effect.runPromise(reopened.remove())).toEqual({
      saved: false,
      available: true,
    });
    expect(await Effect.runPromise(reopened.remove())).toEqual({
      saved: false,
      available: true,
    });
    await expect(Effect.runPromise(reopened.load())).rejects.toThrow(
      'No OpenAIP key is saved'
    );
  } finally {
    await rm(f.directory, {recursive: true, force: true});
  }
});

test.each(['OpenAIP', 'OpenAI'] as const)(
  '%s key replacement and removal report committed changes even if availability checks fail',
  async provider => {
    const f = await fixture();
    try {
      const store = createApiKeyStore(provider, f.directory, f.encryption);
      await Effect.runPromise(store.save(key));
      const available = vi
        .fn((): boolean => {
          throw new Error('Status probe failed');
        })
        .mockReturnValueOnce(true);
      const unreliable = createApiKeyStore(provider, f.directory, {
        ...f.encryption,
        available,
      });
      expect(await Effect.runPromise(unreliable.save('replacement'))).toEqual({
        saved: true,
        available: true,
      });
      expect(await Effect.runPromise(store.load())).toBe('replacement');
      expect(await Effect.runPromise(unreliable.remove())).toEqual({
        saved: false,
        available: false,
      });
      expect((await Effect.runPromise(store.status())).saved).toBe(false);
    } finally {
      await rm(f.directory, {recursive: true, force: true});
    }
  }
);

test('serializes save, read, replacement, and removal in invocation order', async () => {
  const f = await fixture();
  try {
    const results = await Promise.all([
      Effect.runPromise(f.store.save(key)),
      Effect.runPromise(f.store.load()),
      Effect.runPromise(f.store.save('replacement-key')),
      Effect.runPromise(f.store.load()),
      Effect.runPromise(f.store.remove()),
      Effect.runPromise(f.store.status()),
    ]);
    expect(results).toEqual([
      {saved: true, available: true},
      key,
      {saved: true, available: true},
      'replacement-key',
      {saved: false, available: true},
      {saved: false, available: true},
    ]);
  } finally {
    await rm(f.directory, {recursive: true, force: true});
  }
});

test.each([
  {reason: 'returns false', available: () => false},
  {
    reason: 'throws',
    available: (): boolean => {
      throw new Error('Status probe failed');
    },
  },
])(
  'a fresh store can find and remove a key when the encryption probe $reason',
  async ({available}) => {
    const f = await fixture();
    try {
      await Effect.runPromise(f.store.save(key));
      const unavailable = createApiKeyStore('OpenAIP', f.directory, {
        ...f.encryption,
        available,
      });
      expect(await Effect.runPromise(unavailable.status())).toEqual({
        saved: true,
        available: false,
      });
      await expect(
        Effect.runPromise(unavailable.save('replacement-key'))
      ).rejects.toThrow('Secure key storage is unavailable');
      await expect(Effect.runPromise(unavailable.load())).rejects.toThrow(
        'Secure key storage is unavailable'
      );
      expect(await Effect.runPromise(f.store.load())).toBe(key);
      expect(await Effect.runPromise(unavailable.remove())).toEqual({
        saved: false,
        available: false,
      });
      expect(await Effect.runPromise(unavailable.status())).toEqual({
        saved: false,
        available: false,
      });
      await expect(Effect.runPromise(unavailable.save(key))).rejects.toThrow(
        'Secure key storage is unavailable'
      );
      expect(await readdir(f.directory)).toEqual([]);
    } finally {
      await rm(f.directory, {recursive: true, force: true});
    }
  }
);

test('failed encryption and invalid keys preserve the old value without leaking errors', async () => {
  const f = await fixture();
  try {
    await Effect.runPromise(f.store.save(key));
    const broken = createApiKeyStore('OpenAIP', f.directory, {
      ...f.encryption,
      encrypt() {
        throw new Error(key);
      },
    });
    await expect(Effect.runPromise(broken.save('replacement-key'))).rejects.toMatchObject(
      {message: 'Could not save the OpenAIP key. Retry the operation.'}
    );
    expect(await Effect.runPromise(f.store.load())).toBe(key);
    await expect(Effect.runPromise(f.store.save(`${key}\nheader`))).rejects.toMatchObject(
      {message: 'Enter a valid OpenAIP API key.'}
    );
    expect(await Effect.runPromise(f.store.load())).toBe(key);
    expect(await readdir(f.directory)).toEqual(['openaip-key.enc']);
    await writeFile(f.path, key);
    await expect(Effect.runPromise(f.store.load())).rejects.toMatchObject({
      message: 'Could not read the saved OpenAIP key. Enter a key or save it again.',
    });
    expect(await Effect.runPromise(f.store.remove())).toEqual({
      saved: false,
      available: true,
    });
  } finally {
    await rm(f.directory, {recursive: true, force: true});
  }
});

test('failed atomic replacement cleans temporary bytes and reports a safe error', async () => {
  const f = await fixture();
  try {
    await mkdir(f.path);
    await expect(Effect.runPromise(f.store.save(key))).rejects.toMatchObject({
      message: 'Could not save the OpenAIP key. Retry the operation.',
    });
    expect(await readdir(f.directory)).toEqual(['openaip-key.enc']);
    await expect(Effect.runPromise(f.store.remove())).rejects.toMatchObject({
      message: 'Could not remove the saved OpenAIP key. Retry the operation.',
    });
  } finally {
    await rm(f.directory, {recursive: true, force: true});
  }
});

test('OpenAI preferences persist independently of secure storage and reject invalid input', async () => {
  const f = await fixture();
  try {
    const openAi = createOpenAi(f.directory, {...f.encryption, available: () => false});
    expect(await Effect.runPromise(openAi.preferences())).toEqual({
      reasoningEffort: 'low',
    });
    const path = join(f.directory, 'openai.json');
    await writeFile(path, JSON.stringify({model: 'gpt-5.4', reasoningEffort: 'high'}));
    expect(await Effect.runPromise(openAi.preferences())).toEqual({
      reasoningEffort: 'high',
    });
    const preferences = {reasoningEffort: 'none'};
    await Effect.runPromise(openAi.savePreferences(preferences));
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({reasoningEffort: 'none'});
    for (const invalid of [
      {...preferences, model: 'other-provider/model'},
      {...preferences, reasoningEffort: 'unsupported'},
      {...preferences, apiKey: key},
    ]) {
      await expect(Effect.runPromise(openAi.savePreferences(invalid))).rejects.toThrow(
        'Choose a supported reasoning effort.'
      );
    }
    const reopened = createOpenAi(f.directory, f.encryption);
    expect(await Effect.runPromise(reopened.preferences())).toEqual(preferences);
    await Effect.runPromise(reopened.key.save('test-key'));
    await writeFile(path, '{"reasoningEffort":"unknown"}');
    await expect(Effect.runPromise(reopened.model())).rejects.toThrow(
      'Could not read OpenAI preferences.'
    );
    expect(await Effect.runPromise(reopened.key.remove())).toEqual({
      saved: false,
      available: true,
    });
  } finally {
    await rm(f.directory, {recursive: true, force: true});
  }
});

test('AI SDK requests use GPT-6 Luna with the saved OpenAI key and reasoning effort', async () => {
  const f = await fixture();
  const requests: Request[] = [];
  try {
    vi.stubEnv('OPENAI_BASE_URL', 'https://example.invalid/v1');
    vi.stubEnv('OPENAI_API_KEY', 'unrelated-key');
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      requests.push(new Request(url, init));
      return Response.json({
        id: 'resp_test',
        output: [
          {
            type: 'message',
            id: 'msg_test',
            role: 'assistant',
            content: [{type: 'output_text', text: 'hello', annotations: []}],
          },
        ],
        usage: {input_tokens: 2, output_tokens: 1},
      });
    });
    const openAi = createOpenAi(f.directory, f.encryption);
    await Effect.runPromise(f.store.save(key));
    await expect(Effect.runPromise(openAi.model())).rejects.toThrow(
      'No OpenAI key is saved'
    );
    await Effect.runPromise(openAi.key.save(' test-openai-key '));
    await expect(Effect.runPromise(openAi.key.save('bad key'))).rejects.toThrow(
      'Enter a valid OpenAI API key.'
    );
    await Effect.runPromise(openAi.savePreferences({reasoningEffort: 'max'}));
    const reopened = createOpenAi(f.directory, f.encryption);
    const model = await Effect.runPromise(reopened.model());
    expect(requests).toHaveLength(0);
    const result = await generateText({model, prompt: 'Hi', maxRetries: 0});
    expect(result.text).toBe('hello');
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('https://api.openai.com/v1/responses');
    expect(requests[0].headers.get('authorization')).toBe('Bearer test-openai-key');
    expect(await requests[0].json()).toMatchObject({
      model: 'gpt-6-luna',
      reasoning: {effort: 'max'},
      store: false,
    });
    await Effect.runPromise(reopened.key.remove());
    await expect(Effect.runPromise(reopened.model())).rejects.toThrow(
      'No OpenAI key is saved'
    );
    expect(await Effect.runPromise(f.store.load())).toBe(key);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await rm(f.directory, {recursive: true, force: true});
  }
});
