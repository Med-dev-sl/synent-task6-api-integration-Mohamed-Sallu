import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const SCRIPT_FILES = {
  config: 'js/config.js',
  utils: 'js/utils.js',
  api: 'js/api.js',
};

/**
 * Loads the browser scripts into an isolated VM context with just enough of a
 * browser surface to exercise them from Node.
 */
export function loadRepoScout(scriptNames, globals = {}) {
  const sandbox = {
    console,
    URL,
    URLSearchParams,
    AbortController,
    AbortSignal,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    fetch: (...args) => globalThis.fetch(...args),
    ...globals,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);

  for (const name of scriptNames) {
    const relativePath = SCRIPT_FILES[name];
    if (!relativePath) throw new Error(`Unknown script: ${name}`);
    const code = fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
    vm.runInContext(code, sandbox, { filename: relativePath });
  }

  return sandbox;
}

export function createMemoryStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    snapshot() {
      return new Map(store);
    },
  };
}

export function jsonResponse(body, { status = 200, headers = {} } = {}) {
  const headerMap = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), String(value)])
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headerMap.get(name.toLowerCase()) ?? null },
    json: async () => body,
  };
}

export function makeRawRepo(overrides = {}) {
  return {
    id: 42,
    name: 'openapi-kit',
    full_name: 'acme-labs/openapi-kit',
    owner: {
      login: 'acme-labs',
      avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
    },
    description: '  A toolkit for APIs.  ',
    html_url: 'https://github.com/acme-labs/openapi-kit',
    homepage: 'https://example.dev/openapi-kit',
    language: 'TypeScript',
    stargazers_count: 1200,
    forks_count: 34,
    open_issues_count: 5,
    topics: ['api', 'sdk'],
    license: { spdx_id: 'MIT', name: 'MIT License' },
    default_branch: 'main',
    created_at: '2021-03-12T10:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    pushed_at: '2026-01-01T00:00:00Z',
    archived: false,
    has_issues: true,
    ...overrides,
  };
}

export function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

export function makeSearchPayload(items, { total = items.length, incomplete = false } = {}) {
  return {
    total_count: total,
    incomplete_results: incomplete,
    items,
  };
}
