import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadRepoScout,
  createMemoryStorage,
  jsonResponse,
  makeRawRepo,
  makeSearchPayload,
  toPlain,
} from './helpers.mjs';

const PARAMS = { q: 'topic:api', sort: 'stars', order: 'desc', page: 1, perPage: 12 };
const waitTick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup({ fetchImpl, sessionStorage, timers } = {}) {
  const calls = [];
  const sandbox = loadRepoScout(['config', 'utils', 'api'], {
    fetch: (url, options) => {
      calls.push({ url, options });
      return fetchImpl(url, options);
    },
    ...(sessionStorage ? { sessionStorage } : {}),
    ...(timers || {}),
  });
  return { api: sandbox.RepoScout.api, sandbox, calls };
}

// ---------------------------------------------------------------------------
// Normalization and URL building
// ---------------------------------------------------------------------------

test('normalizeRepository maps API data to the app model', () => {
  const { api } = setup();
  const repo = api.normalizeRepository(makeRawRepo());

  assert.deepEqual(toPlain(repo), {
    id: 42,
    name: 'openapi-kit',
    owner: 'acme-labs',
    fullName: 'acme-labs/openapi-kit',
    avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
    description: 'A toolkit for APIs.',
    htmlUrl: 'https://github.com/acme-labs/openapi-kit',
    homepage: 'https://example.dev/openapi-kit',
    language: 'TypeScript',
    stars: 1200,
    forks: 34,
    openIssues: 5,
    topics: ['api', 'sdk'],
    license: 'MIT',
    defaultBranch: 'main',
    createdAt: '2021-03-12T10:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    pushedAt: '2026-01-01T00:00:00Z',
    archived: false,
    hasIssues: true,
  });
});

test('normalizeRepository rejects entries without an owner or name', () => {
  const { api } = setup();
  assert.equal(api.normalizeRepository(null), null);
  assert.equal(api.normalizeRepository('repo'), null);
  assert.equal(api.normalizeRepository(makeRawRepo({ owner: null })), null);
  assert.equal(api.normalizeRepository(makeRawRepo({ name: '' })), null);
  assert.equal(api.normalizeRepository(makeRawRepo({ owner: { login: 5 } })), null);
});

test('normalizeRepository sanitizes untrusted URLs', () => {
  const { api } = setup();

  const scriptUrls = api.normalizeRepository(
    makeRawRepo({
      html_url: 'javascript:alert(1)',
      homepage: 'javascript:alert(1)',
      owner: { login: 'acme-labs', avatar_url: 'javascript:alert(1)' },
    })
  );
  assert.equal(scriptUrls.htmlUrl, 'https://github.com/acme-labs/openapi-kit');
  assert.equal(scriptUrls.homepage, null);
  assert.equal(scriptUrls.avatarUrl, null);

  const impostorHost = api.normalizeRepository(
    makeRawRepo({
      html_url: 'https://github.com.evil.example/acme-labs/openapi-kit',
      owner: { login: 'acme-labs', avatar_url: 'http://avatars.githubusercontent.com/u/1' },
    })
  );
  assert.equal(impostorHost.htmlUrl, 'https://github.com/acme-labs/openapi-kit');
  assert.equal(impostorHost.avatarUrl, null);

  assert.equal(
    api.normalizeRepository(makeRawRepo({ owner: { login: 'a', avatar_url: 'https://github.com/a.png' } })).avatarUrl,
    'https://github.com/a.png'
  );
  assert.equal(
    api.normalizeRepository(makeRawRepo({ owner: { login: 'a', avatar_url: 'https://user-images.githubusercontent.com/1.png' } })).avatarUrl,
    'https://user-images.githubusercontent.com/1.png'
  );

  assert.equal(api.normalizeRepository(makeRawRepo({ homepage: 'example.dev/project' })).homepage, 'https://example.dev/project');
  assert.equal(api.normalizeRepository(makeRawRepo({ homepage: ' http://example.dev/x ' })).homepage, 'http://example.dev/x');
  assert.equal(api.normalizeRepository(makeRawRepo({ homepage: 'ftp://example.dev/file' })).homepage, null);
  assert.equal(api.normalizeRepository(makeRawRepo({ homepage: '/relative/path' })).homepage, null);
  assert.equal(api.normalizeRepository(makeRawRepo({ homepage: 'has spaces.example' })).homepage, null);
  assert.equal(api.normalizeRepository(makeRawRepo({ homepage: '   ' })).homepage, null);
});

test('normalizeRepository applies defensive field fallbacks', () => {
  const { api } = setup();
  const manyTopics = [
    't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10', 't11', 't12', 't13', 't14',
    42,
    '   ',
    '',
  ];
  const odd = api.normalizeRepository(
    makeRawRepo({
      full_name: undefined,
      description: null,
      language: 7,
      stargazers_count: '1200',
      forks_count: Number.NaN,
      open_issues_count: undefined,
      topics: manyTopics,
      license: { spdx_id: 'NOASSERTION', name: 'Custom License' },
      default_branch: undefined,
      created_at: undefined,
      updated_at: undefined,
      pushed_at: undefined,
      archived: 1,
      has_issues: undefined,
    })
  );

  assert.equal(odd.fullName, 'acme-labs/openapi-kit');
  assert.equal(odd.description, '');
  assert.equal(odd.language, null);
  assert.equal(odd.stars, 0);
  assert.equal(odd.forks, 0);
  assert.equal(odd.openIssues, 0);
  assert.deepEqual(odd.topics, ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10', 't11', 't12']);
  assert.equal(odd.license, 'Custom License');
  assert.equal(odd.defaultBranch, 'main');
  assert.equal(odd.createdAt, null);
  assert.equal(odd.updatedAt, null);
  assert.equal(odd.pushedAt, null);
  assert.equal(odd.archived, true);
  assert.equal(odd.hasIssues, true);

  assert.equal(api.normalizeRepository(makeRawRepo({ license: null })).license, null);
  assert.equal(api.normalizeRepository(makeRawRepo({ topics: 'not-an-array' })).topics.length, 0);
  assert.equal(api.normalizeRepository(makeRawRepo({ has_issues: false })).hasIssues, false);
});

test('buildSearchUrl serializes query parameters safely', () => {
  const { api } = setup();
  const built = api.buildSearchUrl({
    q: 'topic:api stars:>50 language:"C++"',
    sort: 'stars',
    order: 'desc',
    page: 2,
    perPage: 12,
  });
  const url = new URL(built);
  assert.equal(`${url.origin}${url.pathname}`, 'https://api.github.com/search/repositories');
  assert.equal(url.searchParams.get('q'), 'topic:api stars:>50 language:"C++"');
  assert.equal(url.searchParams.get('sort'), 'stars');
  assert.equal(url.searchParams.get('order'), 'desc');
  assert.equal(url.searchParams.get('per_page'), '12');
  assert.equal(url.searchParams.get('page'), '2');

  const minimal = new URL(api.buildSearchUrl({ q: 'x', page: 3, perPage: 12 }));
  assert.equal(minimal.searchParams.has('sort'), false);
  assert.equal(minimal.searchParams.has('order'), false);
  assert.equal(minimal.searchParams.get('page'), '3');
});

// ---------------------------------------------------------------------------
// Fetching and caching
// ---------------------------------------------------------------------------

test('searchRepositories fetches, normalizes, and serves repeat callers from cache', async () => {
  const storage = createMemoryStorage();
  const rawItems = [
    makeRawRepo(),
    makeRawRepo({ id: 43, name: 'second', owner: { login: 'openfoundry', avatar_url: '' } }),
    makeRawRepo({ id: 44, name: 'broken', owner: {} }),
  ];

  const { api, calls } = setup({
    sessionStorage: storage,
    fetchImpl: async () => jsonResponse(makeSearchPayload(rawItems, { total: 120, incomplete: true })),
  });

  const first = await api.searchRepositories(PARAMS);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.headers.Accept, 'application/vnd.github+json');
  assert.equal(calls[0].options.signal.aborted, false);
  assert.equal(first.totalCount, 120);
  assert.equal(first.incompleteResults, true);
  assert.ok(Number.isFinite(first.fetchedAt));
  assert.equal(first.items.length, 2);
  assert.deepEqual(first.items.map((repo) => repo.name), ['openapi-kit', 'second']);

  const second = await api.searchRepositories(PARAMS);
  assert.equal(calls.length, 1);
  assert.deepEqual(second, first);

  await api.searchRepositories({ ...PARAMS, page: 2 });
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[1].url).searchParams.get('page'), '2');

  const keys = Array.from(storage.snapshot().keys());
  assert.equal(keys.length, 2);
  assert.ok(keys.every((key) => key.startsWith('reposcout:search:v1:https://api.github.com/search/repositories?')));
  const entry = JSON.parse(storage.getItem(keys[0]));
  assert.ok(entry.expiresAt > Date.now());
  assert.equal(entry.data.totalCount, 120);
});

test('sessionStorage cache survives a fresh module instance (page reload)', async () => {
  const storage = createMemoryStorage();
  const params = { ...PARAMS };

  const first = setup({
    sessionStorage: storage,
    fetchImpl: async () => jsonResponse(makeSearchPayload([makeRawRepo()])),
  });
  await first.api.searchRepositories(params);
  assert.equal(first.calls.length, 1);

  let secondFetchCount = 0;
  const second = setup({
    sessionStorage: storage,
    fetchImpl: async () => {
      secondFetchCount += 1;
      return jsonResponse(makeSearchPayload([makeRawRepo()]));
    },
  });
  const cached = await second.api.searchRepositories(params);
  assert.equal(secondFetchCount, 0);
  assert.equal(cached.items.length, 1);
});

test('expired cache entries are ignored, fetched again, and replaced', async () => {
  const storage = createMemoryStorage();
  const { api, calls } = setup({
    sessionStorage: storage,
    fetchImpl: async () => jsonResponse(makeSearchPayload([makeRawRepo()], { total: 1 })),
  });

  const cacheKey = `reposcout:search:v1:${api.buildSearchUrl(PARAMS)}`;
  storage.setItem(
    cacheKey,
    JSON.stringify({
      expiresAt: Date.now() - 1,
      data: { totalCount: 999, incompleteResults: false, items: [], fetchedAt: 1 },
    })
  );

  const result = await api.searchRepositories(PARAMS);
  assert.equal(calls.length, 1);
  assert.equal(result.totalCount, 1);

  const entry = JSON.parse(storage.getItem(cacheKey));
  assert.equal(entry.data.totalCount, 1);
  assert.ok(entry.expiresAt > Date.now());
});

test('storage failures fall back to the in-memory cache', async () => {
  const failingStorage = {
    getItem() {
      throw new Error('storage blocked');
    },
    setItem() {
      throw new Error('quota exceeded');
    },
    removeItem() {
      throw new Error('storage blocked');
    },
  };
  const { api, calls } = setup({
    sessionStorage: failingStorage,
    fetchImpl: async () => jsonResponse(makeSearchPayload([makeRawRepo()])),
  });

  const first = await api.searchRepositories(PARAMS);
  const second = await api.searchRepositories(PARAMS);
  assert.equal(calls.length, 1);
  assert.equal(first.items.length, 1);
  assert.deepEqual(second, first);
});

// ---------------------------------------------------------------------------
// Error classification and cancellation
// ---------------------------------------------------------------------------

function assertRejectsWith(promise, expected) {
  return assert.rejects(promise, (error) => {
    assert.equal(error.name, 'ApiError');
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(error[key], value, `expected error.${key} to equal ${JSON.stringify(value)}`);
    }
    return true;
  });
}

test('HTTP failures map to typed errors with rate-limit context', async () => {
  const resetSeconds = 1_800_000_000;

  await assertRejectsWith(
    setup({
      fetchImpl: async () =>
        jsonResponse(
          { message: 'Server Error' },
          { status: 500, headers: { 'x-ratelimit-reset': String(resetSeconds) } }
        ),
    }).api.searchRepositories(PARAMS),
    { type: 'HTTP', status: 500, resetAt: resetSeconds * 1000 }
  );

  await assertRejectsWith(
    setup({
      fetchImpl: async () => jsonResponse({ message: 'Validation Failed' }, { status: 422 }),
    }).api.searchRepositories(PARAMS),
    { type: 'VALIDATION', status: 422, resetAt: null }
  );

  await assertRejectsWith(
    setup({
      fetchImpl: async () =>
        jsonResponse(
          { message: 'API rate limit exceeded.' },
          { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(resetSeconds) } }
        ),
    }).api.searchRepositories(PARAMS),
    { type: 'RATE_LIMIT', status: 403, resetAt: resetSeconds * 1000 }
  );

  await assertRejectsWith(
    setup({
      fetchImpl: async () => jsonResponse({ message: 'API rate limit exceeded for 203.0.113.7.' }, { status: 403 }),
    }).api.searchRepositories(PARAMS),
    { type: 'RATE_LIMIT', status: 403, resetAt: null }
  );

  await assertRejectsWith(
    setup({
      fetchImpl: async () => jsonResponse({ message: 'Forbidden' }, { status: 403 }),
    }).api.searchRepositories(PARAMS),
    { type: 'HTTP', status: 403, resetAt: null }
  );
});

test('Retry-After provides the rate-limit reset time when the primary header is absent', async () => {
  const before = Date.now();
  let captured = null;
  await setup({
    fetchImpl: async () =>
      jsonResponse({ message: 'Too many requests' }, { status: 429, headers: { 'retry-after': '30' } }),
  })
    .api.searchRepositories(PARAMS)
    .catch((error) => {
      captured = error;
    });
  const after = Date.now();

  assert.equal(captured.name, 'ApiError');
  assert.equal(captured.type, 'RATE_LIMIT');
  assert.equal(captured.status, 429);
  assert.ok(captured.resetAt >= before + 30_000 && captured.resetAt <= after + 30_000);

  const resetDate = Math.floor((Date.now() + 120_000) / 1000) * 1000;
  let dateCaptured = null;
  await setup({
    fetchImpl: async () =>
      jsonResponse(
        { message: 'Too many requests' },
        { status: 429, headers: { 'retry-after': new Date(resetDate).toUTCString() } }
      ),
  })
    .api.searchRepositories(PARAMS)
    .catch((error) => {
      dateCaptured = error;
    });
  assert.equal(dateCaptured.resetAt, resetDate);
});

test('malformed successful responses map to INVALID_RESPONSE', async () => {
  const baseResponse = (json) => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    json,
  });

  await assertRejectsWith(
    setup({
      fetchImpl: async () =>
        baseResponse(async () => {
          throw new SyntaxError('Unexpected token < in JSON');
        }),
    }).api.searchRepositories(PARAMS),
    { type: 'INVALID_RESPONSE', status: null }
  );

  await assertRejectsWith(
    setup({ fetchImpl: async () => jsonResponse({ total_count: 1, items: 'nope' }) }).api.searchRepositories(PARAMS),
    { type: 'INVALID_RESPONSE' }
  );

  await assertRejectsWith(
    setup({ fetchImpl: async () => jsonResponse(null) }).api.searchRepositories(PARAMS),
    { type: 'INVALID_RESPONSE' }
  );
});

test('network failures keep the original cause', async () => {
  const boom = new Error('connection refused');
  let captured = null;
  await setup({
    fetchImpl: async () => {
      throw boom;
    },
  })
    .api.searchRepositories(PARAMS)
    .catch((error) => {
      captured = error;
    });
  assert.ok(captured);
  assert.equal(captured.type, 'NETWORK');
  assert.equal(captured.cause, boom);
});

test('an already-aborted external signal maps to ABORTED', async () => {
  const controller = new AbortController();
  controller.abort();
  const { api, calls } = setup({
    fetchImpl: async (url, options) => {
      if (options.signal.aborted) {
        const error = new Error('The operation was aborted.');
        error.name = 'AbortError';
        throw error;
      }
      return jsonResponse(makeSearchPayload([makeRawRepo()]));
    },
  });
  await assertRejectsWith(api.searchRepositories({ ...PARAMS, signal: controller.signal }), {
    type: 'ABORTED',
  });
  assert.equal(calls[0].options.signal.aborted, true);
});

test('aborting while a request is in flight maps to ABORTED', async () => {
  const controller = new AbortController();
  const { api } = setup({
    fetchImpl: (url, options) =>
      new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          const error = new Error('The operation was aborted.');
          error.name = 'AbortError';
          reject(error);
        });
      }),
  });

  const pending = api.searchRepositories({ ...PARAMS, signal: controller.signal });
  await waitTick();
  controller.abort();
  await assertRejectsWith(pending, { type: 'ABORTED' });
});

test('timeouts during fetch map to TIMEOUT and clean up the timer', async () => {
  let triggerTimeout = null;
  let clearedId = null;
  const timers = {
    setTimeout: (callback) => {
      triggerTimeout = callback;
      return 99;
    },
    clearTimeout: (id) => {
      clearedId = id;
    },
  };
  const { api } = setup({
    timers,
    fetchImpl: (url, options) =>
      new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          const error = new Error('The operation was aborted.');
          error.name = 'AbortError';
          reject(error);
        });
      }),
  });

  const pending = api.searchRepositories(PARAMS);
  await waitTick();
  assert.equal(typeof triggerTimeout, 'function');
  triggerTimeout();
  await assertRejectsWith(pending, { type: 'TIMEOUT' });
  assert.equal(clearedId, 99);
});

test('timeouts while parsing the response body map to TIMEOUT', async () => {
  let triggerTimeout = null;
  const timers = {
    setTimeout: (callback) => {
      triggerTimeout = callback;
      return 7;
    },
    clearTimeout: () => {},
  };
  const { api } = setup({
    timers,
    fetchImpl: async (url, options) => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            const error = new Error('The operation was aborted.');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    }),
  });

  const pending = api.searchRepositories(PARAMS);
  await waitTick();
  assert.equal(typeof triggerTimeout, 'function');
  triggerTimeout();
  await assertRejectsWith(pending, { type: 'TIMEOUT' });
});
