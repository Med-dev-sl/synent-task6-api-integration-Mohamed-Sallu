(function (global) {
  'use strict';

  const RepoScout = (global.RepoScout = global.RepoScout || {});

  RepoScout.CONFIG = Object.freeze({
    API_BASE_URL: 'https://api.github.com',
    PER_PAGE: 12,
    MAX_RESULTS: 1000,
    REQUEST_TIMEOUT_MS: 30000,
    CACHE_TTL_MS: 5 * 60 * 1000,
    CACHE_PREFIX: 'reposcout:search:v1:',
    DEFAULT_CATEGORY_ID: 'api',
    DEFAULT_SORT_ID: 'stars',
  });

  RepoScout.CATEGORIES = Object.freeze([
    Object.freeze({ id: 'all', label: 'All repositories', icon: 'grid', query: 'stars:>100 archived:false' }),
    Object.freeze({ id: 'api', label: 'APIs & SDKs', icon: 'plug', query: 'topic:api stars:>50 archived:false' }),
    Object.freeze({ id: 'ai', label: 'AI & ML', icon: 'sparkles', query: 'topic:machine-learning stars:>50 archived:false' }),
    Object.freeze({ id: 'devtools', label: 'Dev tools', icon: 'terminal', query: 'topic:developer-tools stars:>50 archived:false' }),
    Object.freeze({ id: 'web', label: 'Web & frontend', icon: 'monitor', query: 'topic:frontend stars:>50 archived:false' }),
    Object.freeze({ id: 'mobile', label: 'Mobile', icon: 'smartphone', query: 'topic:mobile-app stars:>50 archived:false' }),
    Object.freeze({ id: 'security', label: 'Security', icon: 'shield', query: 'topic:security stars:>50 archived:false' }),
    Object.freeze({ id: 'data', label: 'Data science', icon: 'database', query: 'topic:data-science stars:>50 archived:false' }),
  ]);

  RepoScout.LANGUAGES = Object.freeze([
    'JavaScript',
    'TypeScript',
    'Python',
    'Go',
    'Rust',
    'Java',
    'C++',
    'C#',
    'PHP',
    'Ruby',
    'Swift',
    'Kotlin',
  ]);

  RepoScout.SORTS = Object.freeze([
    Object.freeze({ id: 'stars', label: 'Most stars', order: 'desc' }),
    Object.freeze({ id: 'forks', label: 'Most forks', order: 'desc' }),
    Object.freeze({ id: 'updated', label: 'Recently updated', order: 'desc' }),
  ]);
})(window);
