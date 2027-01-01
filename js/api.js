(function (global) {
  'use strict';

  const RepoScout = (global.RepoScout = global.RepoScout || {});
  const { CONFIG } = RepoScout;

  class ApiError extends Error {
    constructor(message, details = {}) {
      super(message);
      this.name = 'ApiError';
      this.type = details.type || 'UNKNOWN';
      this.status = details.status ?? null;
      this.resetAt = details.resetAt ?? null;
      this.cause = details.cause;
    }
  }

  const memoryCache = new Map();

  function getSessionStorage() {
    try {
      return global.sessionStorage;
    } catch (error) {
      return null;
    }
  }

  function readCache(key) {
    const cached = memoryCache.get(key);
    if (cached) {
      if (cached.expiresAt > Date.now()) return cached.data;
      memoryCache.delete(key);
    }

    const storage = getSessionStorage();
    if (!storage) return null;

    try {
      const raw = storage.getItem(key);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= Date.now() || !entry.data) {
        storage.removeItem(key);
        return null;
      }
      memoryCache.set(key, entry);
      return entry.data;
    } catch (error) {
      return null;
    }
  }

  function writeCache(key, data) {
    const entry = { expiresAt: Date.now() + CONFIG.CACHE_TTL_MS, data };
    memoryCache.set(key, entry);
    const storage = getSessionStorage();
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify(entry));
    } catch (error) {
      // Storage can be full or disabled (private mode); the in-memory cache still works.
    }
  }

  function createRequestSignal(externalSignal, timeoutMs) {
    const controller = new AbortController();
    let timedOut = false;

    const timer = global.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const forwardAbort = () => controller.abort();

    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', forwardAbort, { once: true });
    }

    return {
      signal: controller.signal,
      timedOut: () => timedOut,
      cleanup() {
        global.clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', forwardAbort);
      },
    };
  }

  function toSafeHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    let candidate = value.trim();
    if (!/^https?:\/\//i.test(candidate)) {
      if (/\s/.test(candidate) || candidate.startsWith('/')) return null;
      candidate = `https://${candidate}`;
    }
    try {
      const url = new URL(candidate);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      return url.toString();
    } catch (error) {
      return null;
    }
  }

  function toGitHubUrl(value, owner, name) {
    try {
      const url = new URL(String(value));
      if (url.protocol === 'https:' && url.hostname === 'github.com') return url.toString();
    } catch (error) {
      // Fall through to a URL assembled from validated path segments.
    }
    const safeOwner = encodeURIComponent(String(owner || ''));
    const safeName = encodeURIComponent(String(name || ''));
    return safeOwner && safeName ? `https://github.com/${safeOwner}/${safeName}` : 'https://github.com';
  }

  function toAvatarUrl(value) {
    if (typeof value !== 'string' || !value) return null;
    try {
      const url = new URL(value);
      const isGitHubHost = url.hostname === 'github.com' || url.hostname.endsWith('.githubusercontent.com');
      return url.protocol === 'https:' && isGitHubHost ? url.toString() : null;
    } catch (error) {
      return null;
    }
  }

  function normalizeRepository(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const ownerLogin = raw.owner && typeof raw.owner.login === 'string' ? raw.owner.login : '';
    const name = typeof raw.name === 'string' ? raw.name : '';
    if (!ownerLogin || !name) return null;

    const license =
      raw.license && typeof raw.license === 'object'
        ? raw.license.spdx_id && raw.license.spdx_id !== 'NOASSERTION'
          ? raw.license.spdx_id
          : raw.license.name || null
        : null;

    return {
      id: raw.id,
      name,
      owner: ownerLogin,
      fullName: typeof raw.full_name === 'string' ? raw.full_name : `${ownerLogin}/${name}`,
      avatarUrl: toAvatarUrl(raw.owner && raw.owner.avatar_url),
      description: typeof raw.description === 'string' ? raw.description.trim() : '',
      htmlUrl: toGitHubUrl(raw.html_url, ownerLogin, name),
      homepage: toSafeHttpUrl(raw.homepage),
      language: typeof raw.language === 'string' ? raw.language : null,
      stars: Number.isFinite(raw.stargazers_count) ? raw.stargazers_count : 0,
      forks: Number.isFinite(raw.forks_count) ? raw.forks_count : 0,
      openIssues: Number.isFinite(raw.open_issues_count) ? raw.open_issues_count : 0,
      topics: Array.isArray(raw.topics)
        ? raw.topics.filter((topic) => typeof topic === 'string' && topic.trim()).slice(0, 12)
        : [],
      license,
      defaultBranch: typeof raw.default_branch === 'string' ? raw.default_branch : 'main',
      createdAt: raw.created_at || null,
      updatedAt: raw.updated_at || null,
      pushedAt: raw.pushed_at || null,
      archived: Boolean(raw.archived),
      hasIssues: raw.has_issues !== false,
    };
  }

  function buildSearchUrl({ q, sort, order, page, perPage }) {
    const url = new URL(`${CONFIG.API_BASE_URL}/search/repositories`);
    url.searchParams.set('q', q);
    if (sort) url.searchParams.set('sort', sort);
    if (order) url.searchParams.set('order', order);
    url.searchParams.set('per_page', String(perPage));
    url.searchParams.set('page', String(page));
    return url.toString();
  }

  async function requestJson(url, { signal } = {}) {
    const requestSignal = createRequestSignal(signal, CONFIG.REQUEST_TIMEOUT_MS);
    let response;
    let payload = null;

    try {
      response = await global.fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/vnd.github+json' },
        signal: requestSignal.signal,
      });

      try {
        payload = await response.json();
      } catch (error) {
        if (requestSignal.timedOut()) {
          throw new ApiError('The request to GitHub timed out.', { type: 'TIMEOUT', cause: error });
        }
        if (signal && signal.aborted) {
          throw new ApiError('The request was cancelled.', { type: 'ABORTED', cause: error });
        }
        payload = null;
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (requestSignal.timedOut()) {
        throw new ApiError('The request to GitHub timed out.', { type: 'TIMEOUT', cause: error });
      }
      if (signal && signal.aborted) {
        throw new ApiError('The request was cancelled.', { type: 'ABORTED', cause: error });
      }
      throw new ApiError('The network request to GitHub failed.', { type: 'NETWORK', cause: error });
    } finally {
      requestSignal.cleanup();
    }

    if (!response.ok) {
      const message = payload && typeof payload.message === 'string' ? payload.message : '';
      const remaining = response.headers.get('x-ratelimit-remaining');
      const resetHeader = Number(response.headers.get('x-ratelimit-reset'));
      const resetAt = Number.isFinite(resetHeader) && resetHeader > 0 ? resetHeader * 1000 : null;
      const retryAfter = Number(response.headers.get('retry-after')) || null;
      const isRateLimited =
        response.status === 429 ||
        (response.status === 403 && (remaining === '0' || /rate limit/i.test(message)));

      if (isRateLimited) {
        throw new ApiError('GitHub rate limit reached.', {
          type: 'RATE_LIMIT',
          status: response.status,
          resetAt,
        });
      }

      if (response.status === 422) {
        throw new ApiError('GitHub could not process the search query.', {
          type: 'VALIDATION',
          status: response.status,
        });
      }

      throw new ApiError(`GitHub responded with HTTP ${response.status}.`, {
        type: 'HTTP',
        status: response.status,
        resetAt,
        retryAfter,
      });
    }

    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.items)) {
      throw new ApiError('GitHub returned an unexpected response.', { type: 'INVALID_RESPONSE' });
    }

    return payload;
  }

  async function searchRepositories({ q, sort, order, page = 1, perPage = CONFIG.PER_PAGE, signal }) {
    const url = buildSearchUrl({ q, sort, order, page, perPage });
    const cacheKey = `${CONFIG.CACHE_PREFIX}${url}`;
    const cached = readCache(cacheKey);
    if (cached) return cached;

    const payload = await requestJson(url, { signal });
    const result = {
      totalCount: Number.isFinite(payload.total_count) ? payload.total_count : 0,
      incompleteResults: Boolean(payload.incomplete_results),
      items: payload.items.map(normalizeRepository).filter(Boolean),
      fetchedAt: Date.now(),
    };

    writeCache(cacheKey, result);
    return result;
  }

  RepoScout.api = Object.freeze({
    ApiError,
    normalizeRepository,
    buildSearchUrl,
    searchRepositories,
  });
})(window);
