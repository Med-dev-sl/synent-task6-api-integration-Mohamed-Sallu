(function (global) {
  'use strict';

  const RepoScout = global.RepoScout;
  const { CONFIG, CATEGORIES, LANGUAGES, SORTS } = RepoScout;
  const { api, ui: UI, utils: U } = RepoScout;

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

  let refs = {};

  function getCategory(id = state.categoryId) {
    return CATEGORIES.find((category) => category.id === id) || CATEGORIES[0];
  }

  function getSort(id = state.sort) {
    return (
      SORTS.find((sort) => sort.id === id) ||
      SORTS.find((sort) => sort.id === CONFIG.DEFAULT_SORT_ID) ||
      SORTS[0]
    );
  }

  function readFilters() {
    state.query = refs.searchInput.value.trim();
    state.language = refs.languageSelect.value;
    state.goodFirstIssues = refs.goodFirstToggle.getAttribute('aria-pressed') === 'true';
    state.sort = getSort(refs.sortSelect.value).id;
  }

  function hasActiveFilters() {
    return Boolean(
      state.query ||
        state.language ||
        state.goodFirstIssues ||
        state.sort !== CONFIG.DEFAULT_SORT_ID
    );
  }

  function buildQuery() {
    const parts = [getCategory().query];
    if (state.goodFirstIssues) parts.push('good-first-issues:>0');
    if (state.language) parts.push(`language:"${state.language}"`);
    if (state.query) parts.push(state.query);
    return parts.join(' ');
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

  function prefersReducedMotion() {
    return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function revealExplore() {
    const explore = document.getElementById('explore');
    if (!explore) return;
    const rect = explore.getBoundingClientRect();
    if (rect.top > global.innerHeight * 0.35) {
      explore.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }

  async function runSearch() {
    readFilters();

    const category = getCategory();
    const sort = getSort();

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

    UI.setActiveCategory(state.categoryId);
    UI.setCategoryTitle(category.label);
    UI.setResetVisible(hasActiveFilters());
    UI.setSearchBusy(true);
    UI.setBusy(true);
    UI.setResultsMeta('Searching GitHub for repositories…');
    UI.renderSkeleton(6);

    try {
      const result = await api.searchRepositories({
        q: buildQuery(),
        sort: sort.id,
        order: sort.order,
        page: 1,
        perPage: CONFIG.PER_PAGE,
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

    const sort = getSort();
    const nextPage = state.page + 1;
    const previousCount = state.items.length;

    UI.renderFooter(getFooterState());

    try {
      const result = await api.searchRepositories({
        q: buildQuery(),
        sort: sort.id,
        order: sort.order,
        page: nextPage,
        perPage: CONFIG.PER_PAGE,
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
        if (!UI.focusLoadMoreControl()) {
          const cards = refs.resultsRegion.querySelectorAll('.repo-card');
          const lastCard = cards[cards.length - 1];
          const target = lastCard && lastCard.querySelector('.repo-card__details');
          if (target) target.focus({ preventScroll: true });
        }
        return;
      }

      state.items = state.items.concat(fresh);
      UI.appendRepositories(fresh);
      UI.setResultsMeta(buildMeta());
      UI.renderFooter(getFooterState());
      UI.announce(`${fresh.length} more repositories loaded.`);

      if (!UI.focusLoadMoreControl()) {
        const cards = refs.resultsRegion.querySelectorAll('.repo-card');
        const firstNewCard = cards[previousCount];
        const target = firstNewCard && firstNewCard.querySelector('.repo-card__details');
        if (target) target.focus({ preventScroll: true });
      }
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

  function setDefaultFilters() {
    state.query = '';
    state.language = '';
    state.goodFirstIssues = false;
    state.sort = CONFIG.DEFAULT_SORT_ID;
    UI.setControls({
      query: state.query,
      language: state.language,
      goodFirstIssues: state.goodFirstIssues,
      sort: state.sort,
    });
  }

  function handleResetFilters() {
    setDefaultFilters();
    runSearch();
  }

  function handleBrowseAll() {
    state.categoryId = 'all';
    setDefaultFilters();
    runSearch();
  }

  function handleResultsClick(event) {
    const trigger = event.target.closest('[data-action]');
    if (!trigger || !refs.resultsRegion.contains(trigger)) return;

    switch (trigger.dataset.action) {
      case 'details': {
        const repo = findRepo(trigger.dataset.repoId);
        if (repo) UI.openDialog(repo);
        break;
      }
      case 'retry':
        runSearch();
        break;
      case 'clear-filters':
        handleResetFilters();
        break;
      case 'browse-all':
        handleBrowseAll();
        break;
      default:
        break;
    }
  }

  function handleFooterClick(event) {
    const trigger = event.target.closest('[data-action]');
    if (!trigger || !refs.resultsFooter.contains(trigger)) return;

    if (trigger.dataset.action === 'load-more' || trigger.dataset.action === 'retry-load-more') {
      loadMore();
    }
  }

  function updateHeader() {
    refs.header.classList.toggle('is-scrolled', global.scrollY > 8);
  }

  function bindEvents() {
    global.addEventListener('scroll', updateHeader, { passive: true });
    updateHeader();

    refs.searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      runSearch();
      revealExplore();
    });

    // Fires when the native clear (×) control empties a search input.
    refs.searchInput.addEventListener('search', () => {
      if (!refs.searchInput.value.trim() && state.query) runSearch();
    });

    refs.categoryList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-category-id]');
      if (!button) return;
      const nextId = button.dataset.categoryId;
      if (nextId === state.categoryId) return;
      state.categoryId = nextId;
      runSearch();
    });

    refs.goodFirstToggle.addEventListener('click', () => {
      UI.toggleGoodFirst();
      runSearch();
    });

    refs.languageSelect.addEventListener('change', () => runSearch());
    refs.sortSelect.addEventListener('change', () => runSearch());

    refs.resetFilters.addEventListener('click', handleResetFilters);
    refs.resultsRegion.addEventListener('click', handleResultsClick);
    refs.resultsFooter.addEventListener('click', handleFooterClick);

    document.querySelectorAll('.suggestion-chip').forEach((button) => {
      button.addEventListener('click', () => {
        refs.searchInput.value = button.dataset.suggestion || '';
        runSearch();
        revealExplore();
      });
    });
  }

  function init() {
    refs = UI.init({
      categories: CATEGORIES,
      languages: LANGUAGES,
      sorts: SORTS,
    });

    state.categoryId = CONFIG.DEFAULT_CATEGORY_ID;
    state.sort = CONFIG.DEFAULT_SORT_ID;

    UI.setCategoryTitle(getCategory().label);
    UI.setActiveCategory(state.categoryId);
    UI.setControls({
      query: state.query,
      language: state.language,
      goodFirstIssues: state.goodFirstIssues,
      sort: state.sort,
    });
    UI.setResetVisible(false);

    bindEvents();
    runSearch();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
