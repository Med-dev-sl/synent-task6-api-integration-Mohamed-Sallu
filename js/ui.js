(function (global) {
  'use strict';

  const RepoScout = (global.RepoScout = global.RepoScout || {});
  const { CONFIG } = RepoScout;
  const U = RepoScout.utils;

  // Static, trusted SVG markup. API/user content is never assigned as HTML.
  const ICONS = Object.freeze({
    arrowRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    arrowUpRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.6Z"/></svg>',
    fork: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="5" r="2.2"/><circle cx="18" cy="5" r="2.2"/><circle cx="12" cy="19" r="2.2"/><path d="M6 7.2v2.3a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7.2M12 12.5v4.3"/></svg>',
    issue: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 4.2 2.7 17.4A2 2 0 0 0 4.4 20.4h15.2a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 16.5h.01"/></svg>',
    cloudOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.5 5.6A6.5 6.5 0 0 1 19 10.5a4.3 4.3 0 0 1 1.3 8.3M17.2 19H7a5 5 0 0 1-3.8-8.2"/></svg>',
    searchX: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2M8.5 8.5l5 5M13.5 8.5l-5 5"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/></svg>',
    code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
    plug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2.5v5.5M15 2.5v5.5M7 8h10v3a5 5 0 0 1-10 0V8ZM12 16v5.5"/></svg>',
    terminal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 9 3 3-3 3M13 15h4"/></svg>',
    monitor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M8 21h8M12 17v4"/></svg>',
    smartphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v5.5c0 4.5 3.1 7.8 7.5 9.5 4.4-1.7 7.5-5 7.5-9.5V6L12 3Z"/><path d="m9 12 2 2 4-4"/></svg>',
    database: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6M4.5 11.5v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6"/></svg>',
  });

  let refs = {};
  let pendingSearchFocus = false;
  let fallbackFocusTarget = null;

  function el(tag, props, ...children) {
    const node = document.createElement(tag);

    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value === null || value === undefined || value === false) continue;

        if (key === 'class') {
          node.className = value;
        } else if (key === 'text') {
          node.textContent = value;
        } else if (key === 'dataset') {
          for (const [dataKey, dataValue] of Object.entries(value)) {
            node.dataset[dataKey] = String(dataValue);
          }
        } else if (key === 'style') {
          for (const [styleKey, styleValue] of Object.entries(value)) {
            if (styleKey.startsWith('--')) node.style.setProperty(styleKey, String(styleValue));
            else node.style[styleKey] = styleValue;
          }
        } else if (key === 'on') {
          for (const [eventName, handler] of Object.entries(value)) {
            node.addEventListener(eventName, handler);
          }
        } else if (key in node) {
          node[key] = value;
        } else {
          node.setAttribute(key, value === true ? '' : String(value));
        }
      }
    }

    appendChildren(node, children);
    return node;
  }

  function appendChildren(node, children) {
    for (const child of children) {
      if (child === null || child === undefined || child === false || child === true) continue;
      if (Array.isArray(child)) {
        appendChildren(node, child);
      } else if (child.nodeType) {
        node.appendChild(child);
      } else {
        node.appendChild(document.createTextNode(String(child)));
      }
    }
  }

  function icon(name) {
    const node = el('span', { class: 'icon', 'aria-hidden': 'true' });
    // The only innerHTML assignment in the app, and its source is a frozen
    // constant map of hand-written SVG icons — never API or user data.
    node.innerHTML = ICONS[name] || '';
    return node;
  }

  function createAvatar(repo, extraClass = '') {
    const fallback = el('span', {
      class: `repo-card__avatar-fallback ${extraClass}`.trim(),
      'aria-hidden': 'true',
      text: U.getInitials(repo.owner),
    });

    if (!repo.avatarUrl) return fallback;

    const image = el('img', {
      class: `repo-card__avatar ${extraClass}`.trim(),
      src: repo.avatarUrl,
      alt: '',
      width: 38,
      height: 38,
      loading: 'lazy',
      decoding: 'async',
      referrerPolicy: 'no-referrer',
    });
    image.addEventListener('error', () => image.replaceWith(fallback), { once: true });
    return image;
  }

  function buildActivityBadge(repo) {
    const activity = U.getActivity(repo.pushedAt);
    const pushedLabel = repo.pushedAt
      ? `Last push ${U.formatRelativeTime(repo.pushedAt)}`
      : 'No recent push data';
    return el(
      'span',
      { class: `activity-badge activity-badge--${activity.id}`, title: pushedLabel },
      el('span', { class: 'activity-badge__dot', 'aria-hidden': 'true' }),
      activity.label
    );
  }

  function buildLanguage(language) {
    return el(
      'span',
      { class: 'repo-language' },
      el('span', {
        class: 'lang-dot',
        'aria-hidden': 'true',
        style: { '--lang-color': U.getLanguageColor(language) },
      }),
      language || 'Language unknown'
    );
  }

  function buildStat(iconName, visibleValue, accessibleLabel, modifier) {
    return el(
      'li',
      { class: `stat ${modifier}` },
      icon(iconName),
      el('span', { 'aria-hidden': 'true', text: visibleValue }),
      el('span', { class: 'sr-only', text: accessibleLabel })
    );
  }

  function buildRepoCard(repo, index) {
    const updatedText = repo.pushedAt
      ? `Updated ${U.formatRelativeTime(repo.pushedAt)}`
      : 'Update time unknown';
    const topics = repo.topics.slice(0, 4);
    const extraTopics = repo.topics.length - topics.length;

    const topicsList = el(
      'ul',
      { class: 'tag-list', 'aria-label': 'Repository topics' },
      topics.map((topic) => el('li', { class: 'tag', text: topic })),
      extraTopics > 0 ? el('li', { class: 'tag tag--more', text: `+${extraTopics}` }) : null
    );

    const description = repo.description
      ? el('p', { class: 'repo-card__desc', text: repo.description })
      : el('p', { class: 'repo-card__desc repo-card__desc--empty', text: 'No description provided.' });

    return el(
      'article',
      { class: 'repo-card', style: { '--i': index }, dataset: { repoId: String(repo.id) } },
      el(
        'header',
        { class: 'repo-card__head' },
        el(
          'a',
          {
            class: 'repo-card__identity',
            href: repo.htmlUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            title: `Open ${repo.fullName} on GitHub`,
          },
          createAvatar(repo),
          el(
            'span',
            { class: 'repo-card__names' },
            el('span', { class: 'repo-card__owner', text: repo.owner }),
            el('span', { class: 'repo-card__name', text: repo.name })
          )
        ),
        buildActivityBadge(repo)
      ),
      description,
      topicsList,
      el(
        'ul',
        { class: 'repo-card__stats', 'aria-label': 'Repository statistics' },
        buildStat('star', U.formatCompactNumber(repo.stars), `${U.formatNumber(repo.stars)} stars`, 'stat--stars'),
        buildStat('fork', U.formatCompactNumber(repo.forks), `${U.formatNumber(repo.forks)} forks`, 'stat--forks'),
        buildStat('issue', U.formatCompactNumber(repo.openIssues), `${U.formatNumber(repo.openIssues)} open issues`, 'stat--issues')
      ),
      el(
        'footer',
        { class: 'repo-card__footer' },
        el(
          'div',
          { class: 'repo-card__meta' },
          buildLanguage(repo.language),
          el('span', { class: 'repo-updated', text: updatedText })
        ),
        el(
          'button',
          {
            class: 'repo-card__details',
            type: 'button',
            dataset: { action: 'details', repoId: String(repo.id) },
            'aria-label': `View details for ${repo.fullName}`,
          },
          el('span', { text: 'Details' }),
          icon('arrowUpRight')
        )
      )
    );
  }

  function buildSkeletonCard() {
    return el(
      'div',
      { class: 'repo-card skeleton-card' },
      el(
        'div',
        { class: 'skeleton-card__head' },
        el('span', { class: 'sk sk--avatar' }),
        el(
          'div',
          { class: 'skeleton-card__names' },
          el('span', { class: 'sk sk--line sk--w-35' }),
          el('span', { class: 'sk sk--line sk--w-65' })
        )
      ),
      el(
        'div',
        { class: 'skeleton-card__body' },
        el('span', { class: 'sk sk--line sk--w-100' }),
        el('span', { class: 'sk sk--line sk--w-90' }),
        el('span', { class: 'sk sk--line sk--w-55' })
      ),
      el(
        'div',
        { class: 'skeleton-card__tags' },
        el('span', { class: 'sk sk--pill' }),
        el('span', { class: 'sk sk--pill' }),
        el('span', { class: 'sk sk--pill' })
      ),
      el(
        'div',
        { class: 'skeleton-card__footer' },
        el('span', { class: 'sk sk--line sk--w-30' }),
        el('span', { class: 'sk sk--line sk--w-20' })
      )
    );
  }

  function init({ categories, languages, sorts, handlers = {} }) {
    refs = {
      header: document.getElementById('site-header'),
      explore: document.getElementById('explore'),
      searchForm: document.getElementById('search-form'),
      searchInput: document.getElementById('search-input'),
      searchSubmit: document.getElementById('search-submit'),
      searchSubmitLabel: document.getElementById('search-submit-label'),
      categoryList: document.getElementById('category-list'),
      resultsTitle: document.getElementById('results-title'),
      resultsMeta: document.getElementById('results-meta'),
      resetFilters: document.getElementById('reset-filters'),
      resultsControls: document.querySelector('.results-controls'),
      goodFirstToggle: document.getElementById('good-first-toggle'),
      languageSelect: document.getElementById('language-select'),
      sortSelect: document.getElementById('sort-select'),
      resultsRegion: document.getElementById('results-region'),
      resultsFooter: document.getElementById('results-footer'),
      dialog: document.getElementById('repo-dialog'),
      dialogContent: document.getElementById('dialog-content'),
      dialogClose: document.getElementById('dialog-close'),
      announcer: document.getElementById('sr-announcer'),
    };

    refs.categoryList.replaceChildren(
      ...categories.map((category) =>
        el(
          'button',
          {
            class: 'category-chip',
            type: 'button',
            dataset: { categoryId: category.id },
            'aria-pressed': 'false',
          },
          icon(category.icon),
          el('span', { text: category.label })
        )
      )
    );

    refs.languageSelect.replaceChildren(
      el('option', { value: '', text: 'All languages' }),
      ...languages.map((language) => el('option', { value: language, text: language }))
    );

    refs.sortSelect.replaceChildren(
      ...sorts.map((sort) => el('option', { value: sort.id, text: sort.label }))
    );

    const invoke = (name, ...args) => {
      const handler = handlers[name];
      if (typeof handler === 'function') handler(...args);
    };

    refs.searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      invoke('onSearchSubmit');
    });

    // Fires when the native clear (×) control empties a search input.
    refs.searchInput.addEventListener('search', () => {
      if (!refs.searchInput.value.trim()) invoke('onSearchCleared');
    });

    refs.categoryList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-category-id]');
      if (button) invoke('onCategoryChange', button.dataset.categoryId);
    });

    refs.goodFirstToggle.addEventListener('click', () => invoke('onGoodFirstToggle'));
    refs.languageSelect.addEventListener('change', () => invoke('onFilterChange'));
    refs.sortSelect.addEventListener('change', () => invoke('onFilterChange'));
    refs.resetFilters.addEventListener('click', () => invoke('onResetFilters'));

    refs.resultsRegion.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-action]');
      if (!trigger || !refs.resultsRegion.contains(trigger)) return;
      const { action, repoId } = trigger.dataset;
      if (action === 'details') invoke('onDetails', repoId);
      else invoke('onResultAction', action);
    });

    refs.resultsFooter.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-action]');
      if (!trigger || !refs.resultsFooter.contains(trigger)) return;
      if (trigger.dataset.action === 'load-more' || trigger.dataset.action === 'retry-load-more') {
        invoke('onLoadMore');
      }
    });

    document.querySelectorAll('.suggestion-chip').forEach((button) => {
      button.addEventListener('click', () => invoke('onSuggestionClick', button.dataset.suggestion || ''));
    });

    refs.dialogClose.addEventListener('click', closeDialog);
    refs.dialog.addEventListener('click', (event) => {
      if (event.target === refs.dialog) closeDialog();
    });
    refs.dialog.addEventListener('close', handleDialogClosed);
    refs.dialog.addEventListener('keydown', handleDialogKeydown);
  }

  function setActiveCategory(categoryId) {
    refs.categoryList.querySelectorAll('.category-chip').forEach((button) => {
      button.setAttribute('aria-pressed', button.dataset.categoryId === categoryId ? 'true' : 'false');
    });
  }

  function getControls() {
    return {
      query: refs.searchInput.value,
      language: refs.languageSelect.value,
      goodFirstIssues: refs.goodFirstToggle.getAttribute('aria-pressed') === 'true',
      sort: refs.sortSelect.value,
    };
  }

  function setControls({ query, language, goodFirstIssues, sort }) {
    refs.searchInput.value = query;
    refs.languageSelect.value = language;
    refs.sortSelect.value = sort;
    refs.goodFirstToggle.setAttribute('aria-pressed', goodFirstIssues ? 'true' : 'false');
  }

  function setGoodFirst(pressed) {
    refs.goodFirstToggle.setAttribute('aria-pressed', pressed ? 'true' : 'false');
  }

  function prefersReducedMotion() {
    return Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function revealExplore() {
    if (!refs.explore) return;
    const rect = refs.explore.getBoundingClientRect();
    if (rect.top > global.innerHeight * 0.35) {
      refs.explore.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function setResetVisible(visible) {
    refs.resetFilters.hidden = !visible;
  }

  function setBusy(isBusy) {
    refs.resultsRegion.setAttribute('aria-busy', isBusy ? 'true' : 'false');
    refs.resultsControls.classList.toggle('is-busy', isBusy);
  }

  function setSearchBusy(isBusy) {
    refs.searchSubmit.classList.toggle('is-loading', isBusy);
    refs.searchSubmit.setAttribute('aria-busy', isBusy ? 'true' : 'false');
    refs.searchSubmitLabel.textContent = isBusy ? 'Searching' : 'Search';
  }

  function setCategoryTitle(label) {
    refs.resultsTitle.textContent = label;
  }

  function setResultsMeta(text) {
    refs.resultsMeta.textContent = text;
  }

  function renderSkeleton(count = 6) {
    // If the previous results contained focus (e.g. the user pressed "Try again"),
    // remember to restore it once the new outcome renders.
    pendingSearchFocus = refs.resultsRegion.contains(document.activeElement);
    const cards = Array.from({ length: count }, () => buildSkeletonCard());
    refs.resultsRegion.replaceChildren(
      el('div', { class: 'repo-grid', 'aria-hidden': 'true' }, cards),
      el('span', { class: 'sr-only', text: 'Loading repositories from GitHub.' })
    );
    refs.resultsFooter.hidden = true;
    refs.resultsFooter.replaceChildren();
  }

  function renderRepositories(repositories) {
    refs.resultsRegion.replaceChildren(
      el('div', { class: 'repo-grid' }, repositories.map((repo, index) => buildRepoCard(repo, index)))
    );
    if (pendingSearchFocus) {
      pendingSearchFocus = false;
      focusCardDetailsAt(0);
    }
  }

  function appendRepositories(repositories) {
    if (!repositories.length) return;
    const grid = refs.resultsRegion.querySelector('.repo-grid');
    if (!grid) {
      renderRepositories(repositories);
      return;
    }
    const fragment = document.createDocumentFragment();
    repositories.forEach((repo, index) => fragment.appendChild(buildRepoCard(repo, index)));
    grid.appendChild(fragment);
  }

  function renderEmpty({ hasFilters, canBrowseAll }) {
    const actions = [];
    if (hasFilters) {
      actions.push(
        el('button', { class: 'btn btn--primary', type: 'button', dataset: { action: 'clear-filters' } }, el('span', { text: 'Clear filters' }))
      );
    }
    if (canBrowseAll) {
      actions.push(
        el(
          'button',
          { class: `btn ${hasFilters ? 'btn--secondary' : 'btn--primary'}`, type: 'button', dataset: { action: 'browse-all' } },
          el('span', { text: 'Browse all repositories' })
        )
      );
    }
    if (!actions.length) {
      actions.push(
        el(
          'button',
          { class: 'btn btn--primary', type: 'button', dataset: { action: 'retry' } },
          icon('refresh'),
          el('span', { text: 'Try again' })
        )
      );
    }

    const message = hasFilters
      ? 'Nothing matched this exact combination. Try a broader keyword, a different language, or turn off the good-first-issue filter.'
      : 'This category came back empty. Try another lane or browse everything GitHub has to offer.';

    const card = el(
      'div',
      { class: 'state-card' },
      el('span', { class: 'state-card__icon' }, icon('searchX')),
      el('h3', { text: 'No repositories in this corner of GitHub' }),
      el('p', { text: message }),
      el('div', { class: 'state-card__actions' }, actions)
    );
    refs.resultsRegion.replaceChildren(card);
    if (pendingSearchFocus) {
      pendingSearchFocus = false;
      const action = card.querySelector('.state-card__actions .btn');
      if (action) action.focus({ preventScroll: true });
    }
  }

  function describeError(error) {
    const type = error && error.type;

    if (type === 'RATE_LIMIT') {
      let message =
        'GitHub limits anonymous searches to 10 requests per minute, and that limit has been reached for your connection.';
      if (error.resetAt && error.resetAt > Date.now() + 1000) {
        message += ` The limit resets at ${U.formatClockTime(error.resetAt)} (${U.formatCountdown(error.resetAt)}).`;
      } else if (error.resetAt) {
        message += ' The limit should reset any moment now — give it another try.';
      } else {
        message += ' Wait about a minute, then try again.';
      }
      return {
        title: 'GitHub needs a short breather',
        message,
        shortMessage: 'GitHub’s search limit was reached. Wait a moment, then try again.',
        icon: 'clock',
      };
    }

    if (type === 'NETWORK') {
      return {
        title: 'We couldn’t reach GitHub',
        message: 'The connection seems to have dropped. Check your internet connection, then run the search again.',
        shortMessage: 'The connection dropped while loading more repositories.',
        icon: 'cloudOff',
      };
    }

    if (type === 'TIMEOUT') {
      return {
        title: 'GitHub took too long to answer',
        message: `The request timed out after ${Math.round(CONFIG.REQUEST_TIMEOUT_MS / 1000)} seconds. This is usually temporary — give it another try.`,
        shortMessage: 'The request timed out. Please try again.',
        icon: 'clock',
      };
    }

    if (type === 'VALIDATION') {
      return {
        title: 'That search needs a small tweak',
        message:
          'GitHub couldn’t understand the search query. Try removing special characters or advanced qualifiers, then search again.',
        shortMessage: 'GitHub couldn’t process that search.',
        icon: 'searchX',
      };
    }

    if (type === 'INVALID_RESPONSE') {
      return {
        title: 'GitHub sent something unexpected',
        message: 'The response didn’t look like a repository list. This is usually brief — try the search again in a moment.',
        shortMessage: 'GitHub returned an unexpected response.',
        icon: 'alert',
      };
    }

    if (type === 'HTTP') {
      return {
        title: 'GitHub couldn’t complete that search',
        message: `GitHub responded with an error (HTTP ${error.status}). It may be temporary, so try again in a moment.`,
        shortMessage: `GitHub responded with HTTP ${error.status}. Please try again.`,
        icon: 'alert',
      };
    }

    return {
      title: 'Something went wrong on the way to GitHub',
      message: 'An unexpected error interrupted the search. Please try again in a moment.',
      shortMessage: 'An unexpected error interrupted the request.',
      icon: 'alert',
    };
  }

  function renderError(error) {
    const copy = describeError(error);
    const focusInside = pendingSearchFocus || refs.resultsRegion.contains(document.activeElement);
    pendingSearchFocus = false;
    const card = el(
      'div',
      { class: 'state-card state-card--error', role: 'alert', tabindex: '-1' },
      el('span', { class: 'state-card__icon' }, icon(copy.icon)),
      el('h3', { text: copy.title }),
      el('p', { text: copy.message }),
      el(
        'div',
        { class: 'state-card__actions' },
        el(
          'button',
          { class: 'btn btn--primary', type: 'button', dataset: { action: 'retry' } },
          icon('refresh'),
          el('span', { text: 'Try again' })
        ),
        el(
          'a',
          {
            class: 'btn btn--secondary',
            href: 'https://github.com/explore',
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          el('span', { text: 'Explore GitHub' }),
          icon('arrowUpRight')
        )
      )
    );
    refs.resultsRegion.replaceChildren(card);
    if (focusInside) card.focus({ preventScroll: true });
  }

  function renderFooter({ hasMore = false, loadingMore = false, remaining = 0, error = null } = {}) {
    if (error) {
      const copy = describeError(error);
      refs.resultsFooter.hidden = false;
      refs.resultsFooter.replaceChildren(
        el(
          'div',
          { class: 'load-more-error', role: 'alert' },
          icon(copy.icon),
          el('p', { text: copy.shortMessage }),
          el(
            'button',
            { class: 'btn btn--secondary btn--small', type: 'button', dataset: { action: 'retry-load-more' } },
            icon('refresh'),
            el('span', { text: 'Try again' })
          )
        )
      );
      return;
    }

    if (!hasMore && !loadingMore) {
      refs.resultsFooter.hidden = true;
      refs.resultsFooter.replaceChildren();
      return;
    }

    refs.resultsFooter.hidden = false;
    refs.resultsFooter.replaceChildren(
      el(
        'div',
        { class: 'load-more' },
        el(
          'button',
          {
            class: 'btn btn--secondary load-more-button',
            type: 'button',
            dataset: { action: 'load-more' },
            disabled: loadingMore,
            'aria-busy': loadingMore ? 'true' : 'false',
          },
          loadingMore ? el('span', { class: 'btn-spinner', 'aria-hidden': 'true' }) : icon('chevronDown'),
          el('span', { text: loadingMore ? 'Loading repositories…' : 'Load more repositories' })
        ),
        el('p', {
          class: 'load-more__note',
          text: loadingMore ? 'Fetching the next batch…' : `${U.formatNumber(remaining)} more available`,
        })
      )
    );
  }

  function focusLoadMoreControl() {
    const control = refs.resultsFooter.querySelector('[data-action="load-more"], [data-action="retry-load-more"]');
    if (control && !control.disabled) {
      control.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  function focusCardDetailsAt(index) {
    const target = refs.resultsRegion.querySelectorAll('.repo-card__details')[index];
    if (!target) return false;
    target.focus({ preventScroll: true });
    return true;
  }

  function focusLastCardDetails() {
    const buttons = refs.resultsRegion.querySelectorAll('.repo-card__details');
    const target = buttons[buttons.length - 1];
    if (!target) return false;
    target.focus({ preventScroll: true });
    return true;
  }

  function buildActionLink({ href, label, iconName, primary = false }) {
    return el(
      'a',
      {
        class: `action-link${primary ? ' action-link--primary' : ''}`,
        href,
        target: '_blank',
        rel: 'noopener noreferrer',
      },
      el('span', { class: 'action-link__icon' }, icon(iconName)),
      el('span', { text: label }),
      icon('arrowUpRight')
    );
  }

  function buildDialogContent(repo) {
    const activity = U.getActivity(repo.pushedAt);
    const topics = repo.topics;
    const issueNote = repo.hasIssues
      ? repo.openIssues > 0
        ? `${U.formatNumber(repo.openIssues)} open issue${repo.openIssues === 1 ? '' : 's'} are waiting for a fresh perspective.`
        : 'The issue tracker is open — check it for fresh tasks.'
      : 'Issue tracking is turned off for this repository, but you can still learn from the code.';

    const actions = [
      buildActionLink({ href: repo.htmlUrl, label: 'Open repository', iconName: 'code', primary: true }),
    ];
    if (repo.hasIssues) {
      actions.push(
        buildActionLink({ href: U.getIssuesUrl(repo.htmlUrl), label: 'Browse open issues', iconName: 'issue' }),
        buildActionLink({
          href: U.getGoodFirstIssuesUrl(repo.htmlUrl),
          label: 'Find good first issues',
          iconName: 'sparkles',
        })
      );
    }
    if (repo.homepage) {
      actions.push(buildActionLink({ href: repo.homepage, label: 'Visit project website', iconName: 'globe' }));
    }

    return el(
      'div',
      { class: 'dialog-body' },
      el(
        'div',
        { class: 'dialog-hero' },
        el(
          'div',
          { class: 'dialog-hero__identity' },
          createAvatar(repo, 'repo-card__avatar--large'),
          el(
            'div',
            { class: 'dialog-hero__names' },
            el('p', { class: 'dialog-hero__owner', text: repo.owner }),
            el('h2', { class: 'dialog-hero__title', id: 'dialog-title', text: repo.name })
          )
        ),
        el(
          'div',
          { class: 'dialog-pills' },
          el(
            'span',
            { class: `activity-badge activity-badge--${activity.id}` },
            el('span', { class: 'activity-badge__dot', 'aria-hidden': 'true' }),
            activity.label
          ),
          buildLanguage(repo.language),
          repo.license
            ? el(
                'span',
                { class: 'pill' },
                icon('check'),
                el('span', { text: repo.license })
              )
            : null
        )
      ),
      el('p', {
        class: `dialog-desc${repo.description ? '' : ' dialog-desc--empty'}`,
        text: repo.description || 'This repository doesn’t have a description yet.',
      }),
      topics.length
        ? el(
            'ul',
            { class: 'tag-list dialog-topics', 'aria-label': 'Repository topics' },
            topics.map((topic) => el('li', { class: 'tag', text: topic }))
          )
        : null,
      el(
        'dl',
        { class: 'dialog-stats' },
        el('div', { class: 'dialog-stat' }, el('dt', { text: 'Stars' }), el('dd', { text: U.formatNumber(repo.stars) })),
        el('div', { class: 'dialog-stat' }, el('dt', { text: 'Forks' }), el('dd', { text: U.formatNumber(repo.forks) })),
        el('div', { class: 'dialog-stat' }, el('dt', { text: 'Open issues' }), el('dd', { text: U.formatNumber(repo.openIssues) })),
        el(
          'div',
          { class: 'dialog-stat' },
          el('dt', { text: 'Last push' }),
          el('dd', { text: repo.pushedAt ? U.formatRelativeTime(repo.pushedAt) : 'Unknown' })
        )
      ),
      el(
        'section',
        { class: 'dialog-section', 'aria-labelledby': 'dialog-actions-title' },
        el('h3', { id: 'dialog-actions-title', text: 'Use it or contribute' }),
        el('p', { class: 'dialog-section__note', text: issueNote }),
        el('div', { class: 'dialog-actions' }, actions)
      ),
      el(
        'p',
        { class: 'dialog-footnote' },
        `Created ${U.formatFullDate(repo.createdAt)} · Data comes from GitHub’s public REST API and may change after this page loaded.`
      )
    );
  }

  function supportsModalDialog() {
    return typeof refs.dialog.showModal === 'function';
  }

  function handleDialogKeydown(event) {
    if (!supportsModalDialog() && event.key === 'Escape') {
      event.preventDefault();
      closeDialog();
    }
  }

  function handleDialogClosed() {
    document.documentElement.classList.remove('dialog-open');
    if (fallbackFocusTarget) {
      const target = fallbackFocusTarget;
      fallbackFocusTarget = null;
      if (target && typeof target.focus === 'function' && target.isConnected) {
        target.focus({ preventScroll: true });
      }
    }
  }

  function openDialog(repo) {
    refs.dialogContent.replaceChildren(buildDialogContent(repo));
    refs.dialogContent.scrollTop = 0;
    if (supportsModalDialog()) {
      if (!refs.dialog.open) refs.dialog.showModal();
    } else {
      fallbackFocusTarget = document.activeElement;
      refs.dialog.setAttribute('open', '');
      refs.dialogClose.focus({ preventScroll: true });
    }
    document.documentElement.classList.add('dialog-open');
  }

  function closeDialog() {
    if (supportsModalDialog() && typeof refs.dialog.close === 'function' && refs.dialog.open) {
      refs.dialog.close();
    } else {
      refs.dialog.removeAttribute('open');
      handleDialogClosed();
    }
    document.documentElement.classList.remove('dialog-open');
  }

  function announce(message) {
    refs.announcer.textContent = message;
  }

  RepoScout.ui = Object.freeze({
    init,
    getControls,
    setControls,
    setGoodFirst,
    setActiveCategory,
    setResetVisible,
    setBusy,
    setSearchBusy,
    setCategoryTitle,
    setResultsMeta,
    revealExplore,
    renderSkeleton,
    renderRepositories,
    appendRepositories,
    renderEmpty,
    renderError,
    renderFooter,
    focusLoadMoreControl,
    focusCardDetailsAt,
    focusLastCardDetails,
    openDialog,
    closeDialog,
    announce,
  });
})(window);
