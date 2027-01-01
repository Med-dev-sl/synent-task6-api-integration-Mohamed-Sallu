const OWNERS = ['acme-labs', 'openfoundry', 'northstar-oss', 'tinyproj', 'vectorworks', 'lumen', 'harbor-dev'];
const NAMES = [
  'openapi-kit',
  'vector-forge',
  'tiny-queue',
  'signal-scout',
  'pipeline-rs',
  'schema-lens',
  'cloud-mesh',
  'issue-harbor',
  'data-pilot',
  'stream-gate',
  'query-nest',
  'build-cache',
];
const LANGUAGES = ['TypeScript', 'Python', 'Go', 'Rust', 'JavaScript', 'Java', null, 'C++'];
const TOPIC_SETS = [
  ['api', 'sdk', 'typescript', 'rest'],
  ['machine-learning', 'python', 'pytorch', 'llm', 'data-science'],
  ['cli', 'developer-tools', 'rust'],
  ['frontend', 'web', 'react'],
  ['security', 'oauth'],
  [],
  ['database', 'postgres', 'performance'],
];

/**
 * Emulates the GitHub search API closely enough to exercise every app state:
 * pagination, slow responses, arbitrary search failures, an empty result set,
 * and a single failed page that succeeds on retry.
 */
export function createMockGitHub({ total = 31, slowDelayMs = 3000, responseDelayMs = 320, errorDelayMs = 120 } = {}) {
  const requests = [];
  const failedPageTwiceOnce = new Set();
  const failedFirstPageOnce = new Set();

  function buildRepo(n) {
    const owner = OWNERS[n % OWNERS.length];
    const baseName = NAMES[n % NAMES.length];
    const name = n >= NAMES.length ? `${baseName}-${Math.floor(n / NAMES.length) + 1}` : baseName;
    const pushedDaysAgo = n === 2 ? 180 : n === 5 ? 460 : 1 + (n % 9) * 2;
    return {
      id: 9000 + n,
      name,
      full_name: `${owner}/${name}`,
      owner: { login: owner, avatar_url: '' },
      description:
        n === 0
          ? 'A friendly <script>window.__xss = true</script> API toolkit with "quoted" docs & zero-config clients.'
          : n % 6 === 0
            ? null
            : 'A modern, well-documented toolkit for building reliable services without the boilerplate. Ships with typed clients, sensible defaults, and a helpful community.',
      html_url: `https://github.com/${owner}/${name}`,
      homepage: n % 4 === 0 ? `https://example.dev/${name}` : '',
      language: LANGUAGES[n % LANGUAGES.length],
      stargazers_count: Math.max(58, 24800 - n * 763),
      forks_count: Math.max(5, 4300 - n * 131),
      open_issues_count: 4 + n * 3,
      topics: TOPIC_SETS[n % TOPIC_SETS.length],
      license: n % 5 === 0 ? null : { spdx_id: n % 2 ? 'MIT' : 'Apache-2.0' },
      default_branch: 'main',
      created_at: '2020-02-02T10:00:00Z',
      updated_at: new Date(Date.now() - n * 3600000).toISOString(),
      pushed_at: new Date(Date.now() - pushedDaysAgo * 86400000).toISOString(),
      archived: false,
      has_issues: n % 7 !== 0,
    };
  }

  function handle(rawUrl) {
    requests.push(rawUrl);
    const url = new URL(rawUrl);
    const q = url.searchParams.get('q') || '';
    const page = Number(url.searchParams.get('page') || '1');
    const perPage = Number(url.searchParams.get('per_page') || '12');
    const now = Math.floor(Date.now() / 1000);

    if (q.includes('__network')) return { networkFail: true, delay: errorDelayMs };
    if (q.includes('__ratelimit')) {
      return {
        status: 403,
        delay: errorDelayMs,
        headers: {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': String(now + 95),
          'x-ratelimit-limit': '10',
        },
        body: { message: 'API rate limit exceeded for 203.0.113.7.' },
      };
    }
    if (q.includes('__validation')) {
      return { status: 422, delay: errorDelayMs, body: { message: 'Validation Failed' } };
    }
    if (q.includes('__http')) {
      return { status: 500, delay: errorDelayMs, body: { message: 'Server Error' } };
    }
    if (q.includes('__failonce') && !failedFirstPageOnce.has(q)) {
      failedFirstPageOnce.add(q);
      return { status: 500, delay: errorDelayMs, body: { message: 'Temporary failure' } };
    }
    if (q.includes('__failnext') && page === 2 && !failedPageTwiceOnce.has(q)) {
      failedPageTwiceOnce.add(q);
      return { status: 500, delay: errorDelayMs, body: { message: 'Temporary failure' } };
    }
    if (q.includes('__empty')) {
      return {
        status: 200,
        delay: responseDelayMs,
        body: { total_count: 0, incomplete_results: false, items: [] },
      };
    }

    const items = [];
    for (let i = 0; i < perPage; i += 1) {
      const n = (page - 1) * perPage + i;
      if (n >= total) break;
      items.push(buildRepo(n));
    }
    return {
      status: 200,
      delay: q.includes('__slow') ? slowDelayMs : responseDelayMs,
      headers: {
        'x-ratelimit-remaining': '8',
        'x-ratelimit-limit': '10',
        'x-ratelimit-reset': String(now + 60),
      },
      body: { total_count: total, incomplete_results: false, items },
    };
  }

  return { handle, requests, buildRepo };
}
