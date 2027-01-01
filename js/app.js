(function (global) {
  'use strict';

  const RepoScout = global.RepoScout;
  const { CONFIG, CATEGORIES, LANGUAGES, SORTS } = RepoScout;
  const { api, ui: UI, utils: U } = RepoScout;

  const HISTORY_PUSH = 'push';
  const HISTORY_REPLACE = 'replace';
  const HISTORY_NONE = 'none';
  const MAX_QUERY_LENGTH = 120;

  // The single source of truth for filters and results. The DOM mirrors this
  // state through the UI module; URL query parameters mirror the filters so
  // searches can be shared, refreshed, and navigated with Back/Forward.
  const state = {
    categoryId: CONFIG.DEFAULT_CATEGORY_ID,
    query: '',
    language: '',
    goodFirstIssues: false,
    sort: CONFIG.DEFAULT_SORT_ID,
    page: 0,
    items: [],
    totalCount: 0,
    incompleteResults: false,
    reachedEnd: false,
    status: 'idle',
    loadingMore: false,
    loadMoreError: null,
    error: null,
    activeController: null,
    requestSeq: 0,
  };

  // -------------------------------------------------------------------------
  // State and filter helpers
  // -------------------------------------------------------------------------

  function getCategory(id = state.categoryId) {
    return (
      CATEGORIES.find((category) => category.id === id) ||
      CATEGORIES.find((category) => category.id === CONFIG.DEFAULT_CATEGORY_ID) ||
      CATEGORIES[0]
    );
  }

  function getSort(id = state.sort) {
    return (
      SORTS.find((sort) => sort.id === id) ||
      SORTS.find((sort) => sort.id === CONFIG.DEFAULT_SORT_ID) ||
      SORTS[0]
    );
  }

  function getLanguage(value) {
    return LANGUAGES.includes(value) ? value : '';
  }

  function sanitizeQuery(value) {
    return String(value || '').trim().slice(0, MAX_QUERY_LENGTH);
  }

  function getFilterSnapshot() {
    return {
      categoryId: state.categoryId,
      query: state.query,
      language: state.language,
      goodFirstIssues: state.goodFirstIssues,
      sort: state.sort,
    };
  }

  function hasActiveFilters() {
    return Boolean(
      state.query ||
        state.language ||
        state.goodFirstIssues ||
        state.sort !== CONFIG.DEFAULT_SORT_ID
    );
  }

  function syncFiltersFromControls() {
    const controls = UI.getControls();
    state.query = sanitizeQuery(controls.query);
    state.language = getLanguage(controls.language);
    state.goodFirstIssues = Boolean(controls.goodFirstIssues);
    state.sort = getSort(controls.sort).id;
  }

  function applyFiltersToUI() {
    UI.setControls(getFilterSnapshot());
    UI.setActiveCategory(state.categoryId);
    UI.setCategoryTitle(getCategory().label);
    UI.setResetVisible(hasActiveFilters());
  }

  function readFiltersFromUrl() {
    const params = new URLSearchParams(global.location.search);
    const category = CATEGORIES.find((item) => item.id === params.get('category'));
    state.categoryId = category ? category.id : CONFIG.DEFAULT_CATEGORY_ID;
    state.query = sanitizeQuery(params.get('q'));
    state.language = getLanguage(params.get('language') || '');
    state.goodFirstIssues = params.get('gfi') === '1';
    state.sort = getSort(params.get('sort') || CONFIG.DEFAULT_SORT_ID).id;
  }

  function buildUrlFromState() {
    const params = new URLSearchParams();
    if (state.categoryId !== CONFIG.DEFAULT_CATEGORY_ID) params.set('category', state.categoryId);
    if (state.query) params.set('q', state.query);
    if (state.language) params.set('language', state.language);
    if (state.goodFirstIssues) params.set('gfi', '1');
    if (state.sort !== CONFIG.DEFAULT_SORT_ID) params.set('sort', state.sort);
    const query = params.toString();
    const { pathname, hash } = global.location;
    return `${pathname}${query ? `?${query}` : ''}${hash}`;
  }

  function syncUrl(mode) {
    if (mode === HISTORY_NONE) return;
    const nextUrl = buildUrlFromState();
    const currentUrl = `${global.location.pathname}${global.location.search}${global.location.hash}`;
    if (nextUrl === currentUrl) return;
    try {
      if (mode === HISTORY_PUSH) global.history.pushState({ reposcout: true }, '', nextUrl);
      else if (mode === HISTORY_REPLACE) global.history.replaceState({ reposcout: true }, '', nextUrl);
    } catch {
      // History updates can be blocked for file:// documents or sandboxed frames.
      // The app keeps working; only address-bar syncing is unavailable.
    }
  }

  // -------------------------------------------------------------------------
  // Derived view data
  // -------------------------------------------------------------------------

  function buildQuery() {
    const parts = [getCategory().query];
    if (state.goodFirstIssues) parts.push('good-first-issues:>0');
    if (state.language) parts.push(`language:"${state.language}"`);
    if (state.query) parts.push(state.query);
    return parts.join(' ');
  }

  function buildRequestParams(page) {
    const sort = getSort();
    return {
      q: buildQuery(),
      sort: sort.id,
      order: sort.order,
      page,
      perPage: CONFIG.PER_PAGE,
    };
  }

  function getTotal() {
    return Math.max(state.totalCount, state.items.length);
  }

  function getAccessibleTotal() {
    return Math.min(getTotal(), CONFIG.MAX_RESULTS);
  }

  function hasMore() {
    return !state.reachedEnd && state.items.length < getAccessibleTotal();
  }

  function buildMeta() {
    const total = getTotal();
    const loaded = state.items.length;
    if (total === 0) return 'No repositories matched your filters.';

    let text;
    if (loaded >= total) {
      text = `${U.formatNumber(total)} repositories found`;
    } else if (total > CONFIG.MAX_RESULTS && loaded >= CONFIG.MAX_RESULTS) {
      text = `Showing ${U.formatNumber(loaded)} of ${U.formatNumber(total)} repositories · GitHub’s ${U.formatNumber(CONFIG.MAX_RESULTS)}-result cap reached`;
    } else {
      text = `Showing ${U.formatNumber(loaded)} of ${U.formatNumber(total)} repositories`;
    }

    if (state.incompleteResults) text += ' · Some results are unavailable.';
    return text;
  }

  function getFooterState(error = null) {
    return {
      hasMore: hasMore(),
      loadingMore: state.loadingMore,
      remaining: Math.max(0, getAccessibleTotal() - state.items.length),
      error,
    };
  }

  function findRepo(id) {
    return state.items.find((repo) => String(repo.id) === String(id)) || null;
  }

  // -------------------------------------------------------------------------
  // Data loading
  // -------------------------------------------------------------------------

  async function runSearch({ history = HISTORY_PUSH } = {}) {
    const category = getCategory();
    const seq = ++state.requestSeq;
    if (state.activeController) state.activeController.abort();
    const controller = new AbortController();
    state.activeController = controller;

    state.page = 1;
    state.items = [];
    state.totalCount = 0;
    state.incompleteResults = false;
    state.reachedEnd = false;
    state.status = 'loading';
    state.loadingMore = false;
    state.loadMoreError = null;
    state.error = null;

    syncUrl(history);
    UI.setActiveCategory(state.categoryId);
    UI.setCategoryTitle(category.label);
    UI.setResetVisible(hasActiveFilters());
    UI.setSearchBusy(true);
    UI.setBusy(true);
    UI.setResultsMeta('Searching GitHub for repositories…');
    UI.renderSkeleton(6);

    try {
      const result = await api.searchRepositories({
        ...buildRequestParams(1),
        signal: controller.signal,
      });

      if (seq !== state.requestSeq) return;

      state.items = result.items;
      state.totalCount = result.totalCount;
      state.incompleteResults = result.incompleteResults;
      state.status = 'success';
      state.reachedEnd = result.items.length === 0;

      UI.setSearchBusy(false);
      UI.setBusy(false);

      if (result.items.length === 0) {
        UI.setResultsMeta('No repositories matched your filters.');
        UI.renderEmpty({
          hasFilters: hasActiveFilters(),
          canBrowseAll: state.categoryId !== 'all',
        });
        UI.renderFooter({});
        UI.announce('No repositories found.');
        return;
      }

      UI.setResultsMeta(buildMeta());
      UI.renderRepositories(result.items);
      UI.renderFooter(getFooterState());
      UI.announce(`${result.items.length} repositories loaded.`);
    } catch (error) {
      if (seq !== state.requestSeq || (error && error.type === 'ABORTED')) return;

      console.error('[RepoScout] Search failed:', error);
      state.status = 'error';
      state.error = error;

      UI.setSearchBusy(false);
      UI.setBusy(false);
      UI.setResultsMeta('Search unavailable.');
      UI.renderError(error);
      UI.renderFooter({});
      UI.announce('The search could not be completed.');
    }
  }

  async function loadMore() {
    if (state.status !== 'success' || state.loadingMore || !hasMore()) return;

    const seq = state.requestSeq;
    if (state.activeController) state.activeController.abort();
    const controller = new AbortController();
    state.activeController = controller;

    state.loadingMore = true;
    state.loadMoreError = null;

    const nextPage = state.page + 1;
    const previousCount = state.items.length;

    UI.renderFooter(getFooterState());

    try {
      const result = await api.searchRepositories({
        ...buildRequestParams(nextPage),
        signal: controller.signal,
      });

      if (seq !== state.requestSeq) return;

      state.loadingMore = false;
      state.page = nextPage;
      state.totalCount = result.totalCount;
      state.incompleteResults = state.incompleteResults || result.incompleteResults;

      const seen = new Set(state.items.map((repo) => repo.id));
      const fresh = result.items.filter((repo) => !seen.has(repo.id));

      if (fresh.length === 0) {
        state.reachedEnd = true;
        UI.renderFooter(getFooterState());
        UI.announce('No more repositories to load.');
        if (!UI.focusLoadMoreControl()) UI.focusLastCardDetails();
        return;
      }

      state.items = state.items.concat(fresh);
      UI.appendRepositories(fresh);
      UI.setResultsMeta(buildMeta());
      UI.renderFooter(getFooterState());
      UI.announce(`${fresh.length} more repositories loaded.`);

      if (!UI.focusLoadMoreControl()) UI.focusCardDetailsAt(previousCount);
    } catch (error) {
      if (seq !== state.requestSeq || (error && error.type === 'ABORTED')) return;

      console.error('[RepoScout] Loading more repositories failed:', error);
      state.loadingMore = false;
      state.loadMoreError = error;
      UI.renderFooter(getFooterState(error));
      UI.focusLoadMoreControl();
      UI.announce('More repositories could not be loaded.');
    }
  }

  // -------------------------------------------------------------------------
  // User actions
  // -------------------------------------------------------------------------

  function setDefaultFilters() {
    state.query = '';
    state.language = '';
    state.goodFirstIssues = false;
    state.sort = CONFIG.DEFAULT_SORT_ID;
  }

  function handleResetFilters() {
    setDefaultFilters();
    applyFiltersToUI();
    runSearch({ history: HISTORY_PUSH });
  }

  function handleBrowseAll() {
    state.categoryId = 'all';
    setDefaultFilters();
    applyFiltersToUI();
    runSearch({ history: HISTORY_PUSH });
  }

  function handleSearchSubmit() {
    syncFiltersFromControls();
    runSearch();
    UI.revealExplore();
  }

  function handleSearchCleared() {
    if (!state.query) return;
    syncFiltersFromControls();
    if (!state.query) runSearch();
  }

  function handleSuggestionClick(value) {
    state.query = sanitizeQuery(value);
    applyFiltersToUI();
    runSearch();
    UI.revealExplore();
  }

  function handleCategoryChange(categoryId) {
    if (categoryId === state.categoryId || !CATEGORIES.some((item) => item.id === categoryId)) return;
    state.categoryId = categoryId;
    syncFiltersFromControls();
    runSearch();
  }

  function handleGoodFirstToggle() {
    state.goodFirstIssues = !state.goodFirstIssues;
    UI.setGoodFirst(state.goodFirstIssues);
    syncFiltersFromControls();
    runSearch();
  }

  function handleFilterChange() {
    syncFiltersFromControls();
    runSearch();
  }

  function handleDetails(repoId) {
    const repo = findRepo(repoId);
    if (repo) UI.openDialog(repo);
  }

  function handleResultAction(action) {
    if (action === 'retry') {
      syncFiltersFromControls();
      runSearch();
    } else if (action === 'clear-filters') {
      handleResetFilters();
    } else if (action === 'browse-all') {
      handleBrowseAll();
    }
  }

  function handleLoadMore() {
    loadMore();
  }

  function handlePopState() {
    const previous = getFilterSnapshot();
    readFiltersFromUrl();
    const next = getFilterSnapshot();
    applyFiltersToUI();
    const filtersChanged = Object.keys(previous).some((key) => previous[key] !== next[key]);
    if (filtersChanged) runSearch({ history: HISTORY_NONE });
  }

  // -------------------------------------------------------------------------
  // Bootstrap
  // -------------------------------------------------------------------------

  function init() {
    state.categoryId = CONFIG.DEFAULT_CATEGORY_ID;
    state.sort = CONFIG.DEFAULT_SORT_ID;

    UI.init({
      categories: CATEGORIES,
      languages: LANGUAGES,
      sorts: SORTS,
      handlers: {
        onSearchSubmit: handleSearchSubmit,
        onSearchCleared: handleSearchCleared,
        onSuggestionClick: handleSuggestionClick,
        onCategoryChange: handleCategoryChange,
        onGoodFirstToggle: handleGoodFirstToggle,
        onFilterChange: handleFilterChange,
        onResetFilters: handleResetFilters,
        onDetails: handleDetails,
        onResultAction: handleResultAction,
        onLoadMore: handleLoadMore,
      },
    });

    readFiltersFromUrl();
    applyFiltersToUI();

    global.addEventListener('popstate', handlePopState);
    runSearch({ history: HISTORY_REPLACE });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
