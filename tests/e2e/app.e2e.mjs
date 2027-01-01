import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECT_ROOT, launchBrowser, sleep, startStaticServer } from './harness.mjs';
import { createMockGitHub } from './mock-github.mjs';

// ---------------------------------------------------------------------------
// Tiny test harness
// ---------------------------------------------------------------------------

const checks = [];

function check(name, pass, detail = '') {
  const passed = Boolean(pass);
  checks.push({ name, pass: passed, detail });
  if (!passed) console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
}

const detailOf = (value) => JSON.stringify(value);

const mock = createMockGitHub();
const server = await startStaticServer();
const browser = await launchBrowser({ mock: mock.handle });
const { evaluate, waitFor, send } = browser;
const appUrl = server.url;

const screenshotsDir = process.env.E2E_SCREENSHOTS_DIR ? path.resolve(process.env.E2E_SCREENSHOTS_DIR) : null;
if (screenshotsDir) await fs.mkdir(screenshotsDir, { recursive: true });
async function capture(name) {
  if (screenshotsDir) await browser.screenshot(path.join(screenshotsDir, name));
}

const PAGE_HELPERS = `
  window.__params = () => Object.fromEntries(new URLSearchParams(location.search));
  window.__lastCard = () => document.querySelector('.repo-card__details');
`;

async function waitForAppReady() {
  await waitFor(
    `document.readyState !== 'loading' &&
      document.getElementById('results-region')?.getAttribute('aria-busy') === 'false' &&
      (document.querySelectorAll('.repo-card').length > 0 || Boolean(document.querySelector('.state-card')))`,
    { timeout: 15000, label: 'initial results' }
  );
  await evaluate(`(async () => {
    if (document.fonts && document.fonts.ready) {
      await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 2500))]);
    }
    return true;
  })()`);
  await evaluate(PAGE_HELPERS);
}

async function openPage(query = '') {
  await browser.navigate(`${appUrl}${query}`);
  await waitForAppReady();
  await evaluate(PAGE_HELPERS);
}

async function settleSearch(expectedCards = 12) {
  await sleep(80);
  await waitFor(
    `document.getElementById('results-region')?.getAttribute('aria-busy') === 'false' &&
      document.querySelectorAll('.repo-card').length === ${expectedCards}`,
    { timeout: 12000, label: `${expectedCards} repository cards` }
  );
  await sleep(60);
}

async function waitForState(selector) {
  await waitFor(
    `Boolean(document.querySelector(${JSON.stringify(selector)})) &&
      document.getElementById('results-region')?.getAttribute('aria-busy') === 'false'`,
    { timeout: 12000, label: selector }
  );
  await sleep(60);
}

async function submitSearch(query) {
  await evaluate(`(() => {
    const input = document.getElementById('search-input');
    input.value = ${JSON.stringify(query)};
    document.getElementById('search-form').requestSubmit();
    return true;
  })()`);
}

async function submitAndWaitForError(query) {
  await submitSearch(query);
  await waitForState('.state-card--error');
  return evaluate(`(() => ({
    title: document.querySelector('.state-card--error h3')?.textContent || '',
    text: document.querySelector('.state-card--error p')?.textContent || '',
    role: document.querySelector('.state-card--error')?.getAttribute('role') || '',
    meta: document.getElementById('results-meta').textContent,
    footerHidden: document.getElementById('results-footer').hidden,
    params: window.__params(),
  }))()`);
}

async function scrollToSelector(selector, offset = 84) {
  await evaluate(`(async () => {
    const el = document.querySelector(${JSON.stringify(selector)});
    const top = el.getBoundingClientRect().top + window.scrollY - ${offset};
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    return window.scrollY;
  })()`);
}

function lastRequest() {
  return new URL(mock.requests.at(-1));
}

let exitCode = 0;
try {
  // =========================================================================
  // 1. Desktop initial render (mocked API with realistic latency)
  // =========================================================================
  console.log('• Desktop initial render');
  await browser.setViewport(1440, 1050);
  await openPage('');

  const desktop = await evaluate(`(() => {
    const grid = document.querySelector('.repo-grid');
    const hero = document.querySelector('.hero__visual');
    return {
      innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      cards: document.querySelectorAll('.repo-card').length,
      meta: document.getElementById('results-meta').textContent,
      title: document.getElementById('results-title').textContent,
      activeCategory: document.querySelector('.category-chip[aria-pressed="true"]')?.dataset.categoryId,
      columns: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0,
      heroVisualDisplay: hero ? getComputedStyle(hero).display : null,
      footerText: document.getElementById('results-footer').textContent.replace(/\\s+/g, ' ').trim(),
      resetVisible: !document.getElementById('reset-filters').hidden,
      xss: window.__xss === true,
      firstDesc: document.querySelector('.repo-card__desc')?.textContent || '',
      firstAvatarFallback: document.querySelector('.repo-card__avatar-fallback')?.textContent || null,
      firstCardName: document.querySelector('.repo-card__name')?.textContent || null,
      search: location.search,
      params: window.__params(),
    };
  })()`);

  check('desktop renders 12 cards', desktop.cards === 12, String(desktop.cards));
  check('desktop meta shows total', desktop.meta === 'Showing 12 of 31 repositories', desktop.meta);
  check('desktop title defaults to APIs & SDKs', desktop.title === 'APIs & SDKs' && desktop.activeCategory === 'api', detailOf({ title: desktop.title, active: desktop.activeCategory }));
  check('desktop grid uses 3 columns', desktop.columns === 3, String(desktop.columns));
  check('desktop hero visual is visible', desktop.heroVisualDisplay === 'flex', String(desktop.heroVisualDisplay));
  check('desktop has no horizontal overflow', desktop.scrollWidth <= desktop.innerWidth, `${desktop.scrollWidth} > ${desktop.innerWidth}`);
  check('desktop reset is hidden initially', desktop.resetVisible === false);
  check('default URL has no query string', desktop.search === '', desktop.search);
  check('no initial API request query params leaked in URL', Object.keys(desktop.params).length === 0, detailOf(desktop.params));
  check('default request targets topic:api with stars sort', lastRequest().searchParams.get('q') === 'topic:api stars:>50 archived:false' && lastRequest().searchParams.get('sort') === 'stars' && lastRequest().searchParams.get('order') === 'desc' && lastRequest().searchParams.get('per_page') === '12' && lastRequest().searchParams.get('page') === '1', lastRequest().href);
  check('untrusted description is not executed', desktop.xss === false);
  check('description is shown as literal text', desktop.firstDesc.includes('<script>') && desktop.firstCardName === 'openapi-kit', desktop.firstDesc.slice(0, 70));
  check('avatar without URL falls back to initials', desktop.firstAvatarFallback === 'AC', String(desktop.firstAvatarFallback));
  check('footer offers load more with remaining count', /Load more repositories/.test(desktop.footerText) && /19 more available/.test(desktop.footerText), desktop.footerText);
  await capture('01-desktop-top.png');
  await scrollToSelector('#explore');
  await capture('02-desktop-explore.png');

  // =========================================================================
  // 2. Loading state, then success
  // =========================================================================
  console.log('• Loading state and search submit');
  const loading = await evaluate(`(async () => {
    const input = document.getElementById('search-input');
    input.value = 'vector database __slow';
    document.getElementById('search-form').requestSubmit();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return {
      meta: document.getElementById('results-meta').textContent,
      skeletons: document.querySelectorAll('.skeleton-card').length,
      busy: document.getElementById('results-region').getAttribute('aria-busy'),
      submitBusy: document.getElementById('search-submit').getAttribute('aria-busy'),
      submitLoading: document.getElementById('search-submit').classList.contains('is-loading'),
      label: document.getElementById('search-submit-label').textContent,
      footerHidden: document.getElementById('results-footer').hidden,
      params: window.__params(),
    };
  })()`);

  check('loading shows 6 skeleton cards', loading.skeletons === 6, String(loading.skeletons));
  check('loading sets busy flags on results and button', loading.busy === 'true' && loading.submitBusy === 'true', detailOf(loading));
  check('loading swaps search label', loading.label === 'Searching' && loading.submitLoading === true, loading.label);
  check('loading swaps result meta copy', loading.meta === 'Searching GitHub for repositories…', loading.meta);
  check('loading hides the footer', loading.footerHidden === true);
  check('search submit writes query to URL immediately', loading.params.q === 'vector database __slow', detailOf(loading.params));
  await evaluate(`document.getElementById('explore').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await sleep(120);
  await capture('03-loading-skeleton.png');

  await waitFor(
    `document.querySelectorAll('.repo-card').length === 12 &&
      document.getElementById('results-region').getAttribute('aria-busy') === 'false'`,
    { timeout: 12000, label: 'slow search results' }
  );
  const afterSearch = await evaluate(`({
    meta: document.getElementById('results-meta').textContent,
    resetVisible: !document.getElementById('reset-filters').hidden,
    label: document.getElementById('search-submit-label').textContent,
    submitBusy: document.getElementById('search-submit').getAttribute('aria-busy'),
    params: window.__params(),
  })`);
  check('slow search completes and restores controls', afterSearch.meta === 'Showing 12 of 31 repositories' && afterSearch.resetVisible === true && afterSearch.label === 'Search' && afterSearch.submitBusy === 'false', detailOf(afterSearch));
  check('search request includes text and category qualifiers', lastRequest().searchParams.get('q') === 'topic:api stars:>50 archived:false vector database __slow', lastRequest().searchParams.get('q'));

  // =========================================================================
  // 3. Cache: the same query does not hit the network twice
  // =========================================================================
  console.log('• Cache');
  const requestCountBeforeCache = mock.requests.length;
  await evaluate(`(async () => {
    document.getElementById('search-form').requestSubmit();
    await new Promise((resolve) => setTimeout(resolve, 250));
    return true;
  })()`);
  check('repeat search is served from cache', mock.requests.length === requestCountBeforeCache, `${mock.requests.length - requestCountBeforeCache} extra request(s)`);
  const cachedState = await evaluate(`({
    cards: document.querySelectorAll('.repo-card').length,
    meta: document.getElementById('results-meta').textContent,
    hasStorageEntry: Object.keys(sessionStorage).some((key) => key.startsWith('reposcout:search:v1:')),
    historyState: history.state && history.state.reposcout === true,
  })`);
  check('cached results render and persist to sessionStorage', cachedState.cards === 12 && cachedState.meta === 'Showing 12 of 31 repositories' && cachedState.hasStorageEntry, detailOf(cachedState));
  check('search history entries are tagged', cachedState.historyState === true);

  // =========================================================================
  // 4. Filters + URL state
  // =========================================================================
  console.log('• Filters and URL state');
  await evaluate(`document.getElementById('good-first-toggle').click()`);
  await settleSearch(12);
  const gfi = await evaluate(`({
    pressed: document.getElementById('good-first-toggle').getAttribute('aria-pressed'),
    params: window.__params(),
  })`);
  check('good-first-issues toggle adds qualifier', gfi.pressed === 'true' && gfi.params.gfi === '1' && lastRequest().searchParams.get('q').includes('good-first-issues:>0'), detailOf({ gfi, q: lastRequest().searchParams.get('q') }));
  check('good-first-issues toggle preserves submitted query in URL', gfi.params.q === 'vector database __slow', detailOf(gfi.params));

  await evaluate(`(() => {
    const select = document.getElementById('language-select');
    select.value = 'Python';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await settleSearch(12);
  const languageFilter = await evaluate(`({ params: window.__params(), value: document.getElementById('language-select').value })`);
  const languageQuery = lastRequest().searchParams.get('q');
  check('language filter adds qualifier and URL parameter', languageFilter.value === 'Python' && languageFilter.params.language === 'Python' && languageQuery.includes('language:"Python"') && languageQuery.includes('good-first-issues:>0'), detailOf({ params: languageFilter.params, q: languageQuery }));

  await evaluate(`(() => {
    const select = document.getElementById('sort-select');
    select.value = 'updated';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await settleSearch(12);
  const sorted = await evaluate(`({ params: window.__params(), value: document.getElementById('sort-select').value })`);
  check('sort change updates request and URL', sorted.value === 'updated' && sorted.params.sort === 'updated' && lastRequest().searchParams.get('sort') === 'updated' && lastRequest().searchParams.get('order') === 'desc', detailOf(sorted));

  await evaluate(`document.querySelector('[data-category-id="security"]').click()`);
  await settleSearch(12);
  const category = await evaluate(`({
    title: document.getElementById('results-title').textContent,
    active: document.querySelector('.category-chip[aria-pressed="true"]')?.dataset.categoryId,
    params: window.__params(),
  })`);
  check('category change updates title, query, and URL', category.title === 'Security' && category.active === 'security' && category.params.category === 'security' && lastRequest().searchParams.get('q').includes('topic:security'), detailOf({ category, q: lastRequest().searchParams.get('q') }));
  check('category URL keeps other active filters', category.params.q === 'vector database __slow' && category.params.language === 'Python' && category.params.gfi === '1' && category.params.sort === 'updated', detailOf(category.params));

  await evaluate(`document.getElementById('reset-filters').click()`);
  await settleSearch(12);
  const reset = await evaluate(`({
    query: document.getElementById('search-input').value,
    language: document.getElementById('language-select').value,
    pressed: document.getElementById('good-first-toggle').getAttribute('aria-pressed'),
    sort: document.getElementById('sort-select').value,
    resetHidden: document.getElementById('reset-filters').hidden,
    title: document.getElementById('results-title').textContent,
    params: window.__params(),
    search: location.search,
  })`);
  check('reset restores default filters while keeping the category', reset.query === '' && reset.language === '' && reset.pressed === 'false' && reset.sort === 'stars' && reset.resetHidden === true && reset.title === 'Security', detailOf(reset));
  check('reset rewrites URL to the category only', reset.search === '?category=security' && detailOf(reset.params) === detailOf({ category: 'security' }), reset.search);
  check('reset request returns to the category base query', lastRequest().searchParams.get('q') === 'topic:security stars:>50 archived:false', lastRequest().searchParams.get('q'));

  // =========================================================================
  // 5. Suggested search from the hero
  // =========================================================================
  console.log('• Suggested searches');
  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
  await sleep(150);
  await evaluate(`document.querySelector('[data-suggestion="self-hosted"]').click()`);
  await settleSearch(12);
  await sleep(650);
  const suggestion = await evaluate(`({
    value: document.getElementById('search-input').value,
    params: window.__params(),
    scrollY: Math.round(window.scrollY),
    exploreTop: Math.round(document.getElementById('explore').getBoundingClientRect().top),
    resetVisible: !document.getElementById('reset-filters').hidden,
  })`);
  check('suggestion populates search and URL', suggestion.value === 'self-hosted' && suggestion.params.q === 'self-hosted' && suggestion.params.category === 'security' && suggestion.resetVisible === true, detailOf(suggestion));
  check('suggestion scrolls results into view', suggestion.scrollY > 150 && suggestion.exploreTop > -100 && suggestion.exploreTop < 250, detailOf({ scrollY: suggestion.scrollY, exploreTop: suggestion.exploreTop }));

  // =========================================================================
  // 6. Details dialog
  // =========================================================================
  console.log('• Details dialog');
  await scrollToSelector('#explore');
  await evaluate(`(() => {
    const button = document.querySelector('.repo-card__details');
    button.focus();
    button.click();
    return true;
  })()`);
  await waitFor(`document.getElementById('repo-dialog').open`);
  await sleep(350);
  const dialog = await evaluate(`(() => {
    const dialog = document.getElementById('repo-dialog');
    const links = Array.from(dialog.querySelectorAll('.action-link')).map((link) => ({
      text: link.textContent.trim(),
      href: link.getAttribute('href'),
      target: link.getAttribute('target'),
      rel: link.getAttribute('rel'),
    }));
    const content = dialog.querySelector('.repo-dialog__content');
    return {
      open: dialog.open,
      title: document.getElementById('dialog-title')?.textContent,
      labelledBy: dialog.getAttribute('aria-labelledby'),
      desc: dialog.querySelector('.dialog-desc')?.textContent || '',
      links,
      stats: Array.from(dialog.querySelectorAll('.dialog-stat')).map((item) => item.textContent.trim()),
      htmlClass: document.documentElement.classList.contains('dialog-open'),
      xss: window.__xss === true,
      activeInside: dialog.contains(document.activeElement),
      scrollContainer: content.scrollHeight >= content.clientHeight,
    };
  })()`);
  check('dialog opens with repo title and accessible label', dialog.open === true && dialog.title === 'openapi-kit' && dialog.labelledBy === 'dialog-title', detailOf({ open: dialog.open, title: dialog.title }));
  check('dialog renders untrusted description as text', dialog.desc.includes('<script>') && dialog.xss === false, dialog.desc.slice(0, 80));
  check('dialog shows safe external actions for a repo without issues', dialog.links.length === 2 && dialog.links.every((link) => link.href.startsWith('https://') && link.target === '_blank' && link.rel.includes('noopener') && link.rel.includes('noreferrer')), detailOf(dialog.links));
  check('dialog shows repo website when available', dialog.links.some((link) => link.text === 'Visit project website' && link.href === 'https://example.dev/openapi-kit'), detailOf(dialog.links));
  check('dialog shows four stats', dialog.stats.length === 4, detailOf(dialog.stats));
  check('dialog locks background scroll and traps initial focus', dialog.htmlClass === true && dialog.activeInside === true, detailOf({ htmlClass: dialog.htmlClass, activeInside: dialog.activeInside }));
  await capture('04-dialog-details.png');

  // Escape closes the native dialog and returns focus to its trigger.
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await waitFor(`!document.getElementById('repo-dialog').open`);
  await sleep(180);
  const closedByEscape = await evaluate(`({
    open: document.getElementById('repo-dialog').open,
    htmlClass: document.documentElement.classList.contains('dialog-open'),
    focusRestored: Boolean(document.activeElement?.closest('.repo-card')?.dataset.repoId === '9000' && document.activeElement.classList.contains('repo-card__details')),
  })`);
  check('Escape closes the dialog, unlocks scroll, and restores focus', closedByEscape.open === false && closedByEscape.htmlClass === false && closedByEscape.focusRestored === true, detailOf(closedByEscape));

  // Repo #6 has issues enabled and no homepage.
  await evaluate(`(() => {
    const button = document.querySelectorAll('.repo-card__details')[6];
    button.focus();
    button.click();
    return true;
  })()`);
  await waitFor(`document.getElementById('repo-dialog').open`);
  await sleep(300);
  const issueDialog = await evaluate(`(() => {
    const dialog = document.getElementById('repo-dialog');
    return {
      title: document.getElementById('dialog-title')?.textContent,
      links: Array.from(dialog.querySelectorAll('.action-link')).map((link) => ({
        text: link.textContent.trim(),
        href: link.getAttribute('href'),
        target: link.getAttribute('target'),
        rel: link.getAttribute('rel'),
      })),
    };
  })()`);
  check('dialog includes issue and good-first links when issues are enabled', issueDialog.title === 'cloud-mesh' && issueDialog.links.some((link) => link.href.endsWith('/issues')) && issueDialog.links.some((link) => link.href.includes('good+first+issue')), detailOf(issueDialog));
  check('dialog hides website when homepage is absent', issueDialog.links.length === 3 && !issueDialog.links.some((link) => /website/i.test(link.text)), detailOf(issueDialog.links));
  await capture('05-dialog-issues.png');
  await evaluate(`document.getElementById('dialog-close').click()`);
  await waitFor(`!document.getElementById('repo-dialog').open`);
  await sleep(160);
  const closedByButton = await evaluate(`({
    open: document.getElementById('repo-dialog').open,
    htmlClass: document.documentElement.classList.contains('dialog-open'),
    focusRestored: document.activeElement?.closest('.repo-card')?.dataset.repoId === '9006',
  })`);
  check('close button closes the dialog and restores focus', closedByButton.open === false && closedByButton.htmlClass === false && closedByButton.focusRestored === true, detailOf(closedByButton));

  // Backdrop click (the dialog element itself) closes the dialog.
  await evaluate(`(() => {
    const button = document.querySelector('.repo-card__details');
    button.focus();
    button.click();
    return true;
  })()`);
  await waitFor(`document.getElementById('repo-dialog').open`);
  await evaluate(`document.getElementById('repo-dialog').click()`);
  await waitFor(`!document.getElementById('repo-dialog').open`);
  check('backdrop click closes the dialog', (await evaluate(`document.getElementById('repo-dialog').open`)) === false);

  // =========================================================================
  // 7. Load more, focus management, and exhaustion
  // =========================================================================
  console.log('• Pagination');
  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
  const paramsBeforeLoadMore = await evaluate(`location.search`);
  await evaluate(`(() => {
    const button = document.querySelector('[data-action="load-more"]');
    button.focus();
    button.click();
    return true;
  })()`);
  await waitFor(`document.querySelectorAll('.repo-card').length === 24`, { timeout: 8000, label: 'page 2' });
  await sleep(60);
  const pageTwo = await evaluate(`({
    meta: document.getElementById('results-meta').textContent,
    footer: document.getElementById('results-footer').textContent.replace(/\\s+/g, ' ').trim(),
    focused: document.activeElement?.getAttribute('data-action'),
    search: location.search,
  })`);
  check('load more appends page 2 and updates counts', pageTwo.meta === 'Showing 24 of 31 repositories' && /7 more available/.test(pageTwo.footer), detailOf(pageTwo));
  check('focus stays on load-more control after append', pageTwo.focused === 'load-more', String(pageTwo.focused));
  check('load more does not change filters in the URL', pageTwo.search === paramsBeforeLoadMore, detailOf({ before: paramsBeforeLoadMore, after: pageTwo.search }));

  await evaluate(`document.querySelector('[data-action="load-more"]').click()`);
  await waitFor(`document.querySelectorAll('.repo-card').length === 31`, { timeout: 8000, label: 'page 3' });
  await sleep(60);
  const pageThree = await evaluate(`({
    meta: document.getElementById('results-meta').textContent,
    footerHidden: document.getElementById('results-footer').hidden,
    focusedClass: document.activeElement?.className || '',
    focusedRepoId: document.activeElement?.closest('.repo-card')?.dataset.repoId || null,
    search: location.search,
  })`);
  check('final page reports full count and hides footer', pageThree.meta === '31 repositories found' && pageThree.footerHidden === true, detailOf(pageThree));
  check('focus moves to first newly added card after exhaustion', /repo-card__details/.test(pageThree.focusedClass) && pageThree.focusedRepoId === '9024', detailOf(pageThree));
  check('exhaustion keeps URL unchanged', pageThree.search === paramsBeforeLoadMore);

  // =========================================================================
  // 8. Load-more failure and inline retry
  // =========================================================================
  console.log('• Load-more retry');
  await submitSearch('__failnext');
  await settleSearch(12);
  await evaluate(`document.querySelector('[data-action="load-more"]').click()`);
  await waitForState('.load-more-error');
  const loadMoreError = await evaluate(`({
    text: document.querySelector('.load-more-error p')?.textContent || '',
    role: document.querySelector('.load-more-error')?.getAttribute('role') || '',
    cards: document.querySelectorAll('.repo-card').length,
    focused: document.activeElement?.getAttribute('data-action'),
    meta: document.getElementById('results-meta').textContent,
    params: window.__params(),
  })`);
  check('load-more failure keeps cards and shows an inline alert', loadMoreError.cards === 12 && loadMoreError.text.includes('HTTP 500') && loadMoreError.role === 'alert', detailOf(loadMoreError));
  check('load-more failure focuses its retry action', loadMoreError.focused === 'retry-load-more', String(loadMoreError.focused));
  check('load-more failure leaves counts and URL intact', loadMoreError.meta === 'Showing 12 of 31 repositories' && loadMoreError.params.q === '__failnext', detailOf({ meta: loadMoreError.meta, params: loadMoreError.params }));
  await capture('06-load-more-error.png');

  await evaluate(`document.querySelector('[data-action="retry-load-more"]').click()`);
  await waitFor(`document.querySelectorAll('.repo-card').length === 24`, { timeout: 8000, label: 'load-more retry' });
  await sleep(60);
  const loadMoreRetried = await evaluate(`({
    cards: document.querySelectorAll('.repo-card').length,
    errorGone: !document.querySelector('.load-more-error'),
    meta: document.getElementById('results-meta').textContent,
    focused: document.activeElement?.getAttribute('data-action'),
  })`);
  check('load-more retry recovers without losing cards', loadMoreRetried.cards === 24 && loadMoreRetried.errorGone === true && loadMoreRetried.meta === 'Showing 24 of 31 repositories' && loadMoreRetried.focused === 'load-more', detailOf(loadMoreRetried));

  // =========================================================================
  // 9. Empty state and browse-all recovery
  // =========================================================================
  console.log('• Empty state');
  await submitSearch('__empty');
  await waitForState('.state-card');
  const empty = await evaluate(`({
    title: document.querySelector('.state-card h3')?.textContent || '',
    actions: Array.from(document.querySelectorAll('.state-card [data-action]')).map((button) => button.dataset.action),
    meta: document.getElementById('results-meta').textContent,
    footerHidden: document.getElementById('results-footer').hidden,
    params: window.__params(),
  })`);
  check('empty state renders helpful recovery actions', /No repositories/.test(empty.title) && empty.actions.includes('clear-filters') && empty.actions.includes('browse-all') && empty.meta === 'No repositories matched your filters.' && empty.footerHidden === true && empty.params.q === '__empty', detailOf(empty));
  await capture('07-empty-state.png');

  await evaluate(`(() => {
    const button = document.querySelector('.state-card [data-action="browse-all"]');
    button.focus();
    button.click();
    return true;
  })()`);
  await settleSearch(12);
  const browseAll = await evaluate(`({
    active: document.querySelector('.category-chip[aria-pressed="true"]')?.dataset.categoryId,
    query: document.getElementById('search-input').value,
    resetHidden: document.getElementById('reset-filters').hidden,
    title: document.getElementById('results-title').textContent,
    search: location.search,
    focused: Boolean(document.activeElement?.classList.contains('repo-card__details') && document.activeElement.closest('.repo-card')?.dataset.repoId === '9000'),
  })`);
  check('browse all resets filters and selects all-repositories view', browseAll.active === 'all' && browseAll.query === '' && browseAll.resetHidden === true && browseAll.title === 'All repositories' && browseAll.search === '?category=all', detailOf(browseAll));
  check('browse all query uses the all-repositories base', lastRequest().searchParams.get('q') === 'stars:>100 archived:false', lastRequest().searchParams.get('q'));
  check('focus moves into results after an in-results recovery action', browseAll.focused === true, String(browseAll.focused));

  // =========================================================================
  // 10. Error states, retry focus, and recovery
  // =========================================================================
  console.log('• Error states');
  const rateError = await submitAndWaitForError('__ratelimit');
  check('rate limit error explains limit and reset time', rateError.title === 'GitHub needs a short breather' && /10 requests per minute/.test(rateError.text) && /resets at/.test(rateError.text) && /in about 2 minutes/.test(rateError.text) && rateError.role === 'alert' && rateError.footerHidden === true, detailOf(rateError));
  check('rate limit error writes query to URL', rateError.params.q === '__ratelimit' && rateError.params.category === 'all', detailOf(rateError.params));
  await capture('08-rate-limit-error.png');

  // Retry that fails again keeps focus on the error context.
  await evaluate(`(() => {
    const button = document.querySelector('.state-card--error [data-action="retry"]');
    button.focus();
    button.click();
    return true;
  })()`);
  await waitForState('.state-card--error');
  const retryFailedFocus = await evaluate(`({
    activeIsErrorCard: document.activeElement?.classList.contains('state-card--error') === true,
    title: document.querySelector('.state-card--error h3')?.textContent || '',
  })`);
  check('failed retry moves focus to the error card', retryFailedFocus.activeIsErrorCard === true && retryFailedFocus.title === 'GitHub needs a short breather', detailOf(retryFailedFocus));

  const validationError = await submitAndWaitForError('__validation');
  check('422 validation error is explained', validationError.title === 'That search needs a small tweak' && validationError.role === 'alert', detailOf(validationError));

  const networkError = await submitAndWaitForError('__network');
  check('network failure maps to connection guidance', networkError.title === 'We couldn’t reach GitHub' && /internet connection/.test(networkError.text), detailOf(networkError));

  const httpError = await submitAndWaitForError('__http');
  check('HTTP 500 error includes the status', httpError.title === 'GitHub couldn’t complete that search' && /HTTP 500/.test(httpError.text) && httpError.params.q === '__http', detailOf(httpError));

  // A failed first attempt followed by a successful retry restores focus to content.
  const recoverableError = await submitAndWaitForError('__failonce');
  check('recoverable request shows error state', /HTTP 500/.test(recoverableError.text), detailOf(recoverableError));
  await evaluate(`(() => {
    const button = document.querySelector('.state-card--error [data-action="retry"]');
    button.focus();
    button.click();
    return true;
  })()`);
  await settleSearch(12);
  const recovered = await evaluate(`({
    meta: document.getElementById('results-meta').textContent,
    errorGone: !document.querySelector('.state-card--error'),
    focused: Boolean(document.activeElement?.classList.contains('repo-card__details') && document.activeElement.closest('.repo-card')?.dataset.repoId === '9000'),
    params: window.__params(),
  })`);
  check('successful retry renders results and returns focus to the first card', recovered.meta === 'Showing 12 of 31 repositories' && recovered.errorGone === true && recovered.focused === true && recovered.params.q === '__failonce', detailOf(recovered));

  // =========================================================================
  // 11. Deep links, URL normalization, and browser history
  // =========================================================================
  console.log('• Deep links and history');
  await openPage('?category=security&q=oauth&language=Python&gfi=1&sort=updated');
  const deepLink = await evaluate(`({
    search: location.search,
    title: document.getElementById('results-title').textContent,
    active: document.querySelector('.category-chip[aria-pressed="true"]')?.dataset.categoryId,
    query: document.getElementById('search-input').value,
    language: document.getElementById('language-select').value,
    pressed: document.getElementById('good-first-toggle').getAttribute('aria-pressed'),
    sort: document.getElementById('sort-select').value,
    resetVisible: !document.getElementById('reset-filters').hidden,
    meta: document.getElementById('results-meta').textContent,
    cards: document.querySelectorAll('.repo-card').length,
  })`);
  check('deep link restores every filter and the URL', deepLink.search === '?category=security&q=oauth&language=Python&gfi=1&sort=updated' && deepLink.title === 'Security' && deepLink.active === 'security' && deepLink.query === 'oauth' && deepLink.language === 'Python' && deepLink.pressed === 'true' && deepLink.sort === 'updated' && deepLink.resetVisible === true && deepLink.meta === 'Showing 12 of 31 repositories' && deepLink.cards === 12, detailOf(deepLink));
  const deepRequest = lastRequest();
  check('deep link request combines category, query, language, gfi, and sort', deepRequest.searchParams.get('q') === 'topic:security stars:>50 archived:false good-first-issues:>0 language:"Python" oauth' && deepRequest.searchParams.get('sort') === 'updated' && deepRequest.searchParams.get('order') === 'desc', deepRequest.href);

  // The default query was cached during the first page load; clear the cache so
  // the normalized deep link performs a fresh request we can inspect.
  await evaluate('sessionStorage.clear(); true');
  await openPage('?category=not-real&language=COBOL&sort=weird&gfi=0&q=%20%20');
  const invalidDeepLink = await evaluate(`({
    search: location.search,
    title: document.getElementById('results-title').textContent,
    active: document.querySelector('.category-chip[aria-pressed="true"]')?.dataset.categoryId,
    query: document.getElementById('search-input').value,
    language: document.getElementById('language-select').value,
    pressed: document.getElementById('good-first-toggle').getAttribute('aria-pressed'),
    sort: document.getElementById('sort-select').value,
    resetHidden: document.getElementById('reset-filters').hidden,
  })`);
  check('invalid URL filters fall back to defaults and are normalized away', invalidDeepLink.search === '' && invalidDeepLink.title === 'APIs & SDKs' && invalidDeepLink.active === 'api' && invalidDeepLink.query === '' && invalidDeepLink.language === '' && invalidDeepLink.pressed === 'false' && invalidDeepLink.sort === 'stars' && invalidDeepLink.resetHidden === true, detailOf(invalidDeepLink));
  check('normalized deep link request uses default API query', lastRequest().searchParams.get('q') === 'topic:api stars:>50 archived:false' && lastRequest().searchParams.get('sort') === 'stars', lastRequest().href);

  // Build a small history stack and traverse it with Back/Forward.
  await openPage('');
  await submitSearch('alpha');
  await settleSearch(12);
  const historyStepOne = await evaluate(`location.search`);
  await evaluate(`document.querySelector('[data-category-id="security"]').click()`);
  await settleSearch(12);
  const historyStepTwo = await evaluate(`location.search`);
  await evaluate(`(() => {
    const select = document.getElementById('sort-select');
    select.value = 'updated';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await settleSearch(12);
  const historyStepThree = await evaluate(`location.search`);
  check('filter actions push distinct history entries', historyStepOne === '?q=alpha' && historyStepTwo === '?category=security&q=alpha' && historyStepThree === '?category=security&q=alpha&sort=updated', detailOf({ historyStepOne, historyStepTwo, historyStepThree }));
  const historyLengthBeforeTraversal = await evaluate(`history.length`);

  await evaluate(`history.back()`);
  await waitFor(
    `location.search === '?category=security&q=alpha' &&
      document.getElementById('results-region').getAttribute('aria-busy') === 'false' &&
      document.querySelectorAll('.repo-card').length === 12`,
    { timeout: 8000, label: 'history back to security + alpha' }
  );
  await sleep(80);
  const backOne = await evaluate(`({
    title: document.getElementById('results-title').textContent,
    active: document.querySelector('.category-chip[aria-pressed="true"]')?.dataset.categoryId,
    sort: document.getElementById('sort-select').value,
    resetVisible: !document.getElementById('reset-filters').hidden,
    search: location.search,
    meta: document.getElementById('results-meta').textContent,
  })`);
  check('Back restores the previous filter state without refetching UI drift', backOne.title === 'Security' && backOne.active === 'security' && backOne.sort === 'stars' && backOne.resetVisible === true && backOne.search === '?category=security&q=alpha' && backOne.meta === 'Showing 12 of 31 repositories', detailOf(backOne));

  await evaluate(`history.back()`);
  await waitFor(
    `location.search === '?q=alpha' &&
      document.getElementById('results-region').getAttribute('aria-busy') === 'false' &&
      document.querySelectorAll('.repo-card').length === 12`,
    { timeout: 8000, label: 'history back to alpha' }
  );
  await sleep(80);
  const backTwo = await evaluate(`({
    title: document.getElementById('results-title').textContent,
    active: document.querySelector('.category-chip[aria-pressed="true"]')?.dataset.categoryId,
    sort: document.getElementById('sort-select').value,
    search: location.search,
  })`);
  check('second Back restores category and sort defaults', backTwo.title === 'APIs & SDKs' && backTwo.active === 'api' && backTwo.sort === 'stars' && backTwo.search === '?q=alpha', detailOf(backTwo));

  await evaluate(`history.forward()`);
  await waitFor(
    `location.search === '?category=security&q=alpha' &&
      document.getElementById('results-region').getAttribute('aria-busy') === 'false' &&
      document.querySelectorAll('.repo-card').length === 12`,
    { timeout: 8000, label: 'history forward to security + alpha' }
  );
  await sleep(80);
  const forwardOne = await evaluate(`({ title: document.getElementById('results-title').textContent, sort: document.getElementById('sort-select').value, search: location.search })`);
  check('Forward restores the category state', forwardOne.title === 'Security' && forwardOne.sort === 'stars' && forwardOne.search === '?category=security&q=alpha', detailOf(forwardOne));

  await evaluate(`history.forward()`);
  await waitFor(
    `location.search === '?category=security&q=alpha&sort=updated' &&
      document.getElementById('results-region').getAttribute('aria-busy') === 'false' &&
      document.querySelectorAll('.repo-card').length === 12`,
    { timeout: 8000, label: 'history forward to updated sort' }
  );
  await sleep(80);
  const forwardTwo = await evaluate(`({ sort: document.getElementById('sort-select').value, search: location.search, historyLength: history.length })`);
  check('second Forward restores the sort state', forwardTwo.sort === 'updated' && forwardTwo.search === '?category=security&q=alpha&sort=updated', detailOf(forwardTwo));
  check('Back/Forward traversal does not add history entries', forwardTwo.historyLength === historyLengthBeforeTraversal, `${forwardTwo.historyLength} vs ${historyLengthBeforeTraversal}`);

  // =========================================================================
  // 12. Responsive layouts (1024, 768, 390, 320)
  // =========================================================================
  console.log('• Responsive layouts');
  await browser.setViewport(1440, 1050);
  await openPage('');

  const responsive = {};
  async function measureViewport(name, width, height, mobile) {
    await browser.setViewport(width, height, mobile);
    await sleep(450);
    await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
    await sleep(200);
    responsive[name] = await evaluate(`(() => {
      const grid = document.querySelector('.repo-grid');
      const hero = document.querySelector('.hero__visual');
      const navLink = document.querySelector('.site-nav__link');
      const submit = document.getElementById('search-submit');
      const submitLabel = document.getElementById('search-submit-label');
      const searchInput = document.getElementById('search-input');
      const card = document.querySelector('.repo-card');
      const category = document.querySelector('.category-chip');
      const controls = document.querySelector('.results-controls');
      const doc = document.documentElement;
      const rect = (el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) }; };
      return {
        innerWidth, innerHeight,
        scrollWidth: doc.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        columns: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0,
        heroColumns: getComputedStyle(document.querySelector('.hero__inner')).gridTemplateColumns.split(' ').length,
        heroVisual: hero ? getComputedStyle(hero).display : null,
        navLinkDisplay: navLink ? getComputedStyle(navLink).display : null,
        submitRect: rect(submit),
        submitLabelClip: getComputedStyle(submitLabel).position === 'absolute' && submitLabel.getBoundingClientRect().width <= 1,
        searchInputHeight: Math.round(searchInput.getBoundingClientRect().height),
        searchRect: rect(document.querySelector('.search')),
        h1Rect: rect(document.querySelector('.hero h1')),
        highlightRect: rect(document.querySelector('.hero__highlight')),
        controlsColumns: getComputedStyle(controls).gridTemplateColumns.split(' ').length,
        cardRect: card ? rect(card) : null,
        categoryHeight: category ? Math.round(category.getBoundingClientRect().height) : null,
        categoryScroller: (() => { const el = document.querySelector('.category-scroller'); return { clientWidth: el.clientWidth, scrollWidth: el.scrollWidth }; })(),
        heroCopyRight: Math.round(document.querySelector('.hero__copy').getBoundingClientRect().right),
        heroVisualLeft: hero ? Math.round(hero.getBoundingClientRect().left) : null,
        floatRects: Array.from(document.querySelectorAll('.float-card')).map((el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), display: getComputedStyle(el).display }; }),
        codeRect: rect(document.querySelector('.code-window')),
        selects: Array.from(document.querySelectorAll('.select-field select')).map((el) => ({ clientWidth: el.clientWidth, scrollWidth: el.scrollWidth, value: el.value })),
        footerDirection: getComputedStyle(document.querySelector('.site-footer__inner')).flexDirection,
      };
    })()`);
    const m = responsive[name];
    check(`${name} has no horizontal overflow`, m.scrollWidth <= width && m.bodyScrollWidth <= width, `${m.scrollWidth}/${m.bodyScrollWidth} vs ${width}`);
    check(`${name} cards stay inside the viewport`, m.cardRect && m.cardRect.left >= 0 && m.cardRect.right <= width, detailOf(m.cardRect));
    check(`${name} search stays inside the viewport`, m.searchRect.left >= 0 && m.searchRect.right <= width, detailOf(m.searchRect));
    check(`${name} headline stays inside the viewport`, m.h1Rect.left >= 0 && m.h1Rect.right <= width && m.highlightRect.right <= width, detailOf({ h1: m.h1Rect, highlight: m.highlightRect }));
    check(`${name} select labels are not clipped`, m.selects.every((select) => select.scrollWidth === select.clientWidth), detailOf(m.selects));
  }

  await measureViewport('laptop', 1024, 768, false);
  check('laptop keeps two-column hero with illustration', responsive.laptop.heroColumns === 2 && responsive.laptop.heroVisual === 'flex', detailOf({ hero: responsive.laptop.heroColumns, visual: responsive.laptop.heroVisual }));
  check('laptop hero columns do not overlap', responsive.laptop.heroCopyRight <= responsive.laptop.heroVisualLeft, detailOf({ copyRight: responsive.laptop.heroCopyRight, visualLeft: responsive.laptop.heroVisualLeft }));
  check('laptop illustration stays inside the viewport', responsive.laptop.codeRect.left >= 0 && responsive.laptop.codeRect.right <= 1024 && responsive.laptop.floatRects.every((rect) => rect.left >= 0 && rect.right <= 1024 && rect.bottom <= 768), detailOf({ code: responsive.laptop.codeRect, floats: responsive.laptop.floatRects }));
  check('laptop grid has two columns', responsive.laptop.columns === 2, String(responsive.laptop.columns));
  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
  await sleep(200);
  await capture('09-laptop-top.png');
  await scrollToSelector('#explore');
  await capture('10-laptop-explore.png');

  await measureViewport('tablet', 768, 1024, false);
  check('tablet grid has two columns', responsive.tablet.columns === 2, String(responsive.tablet.columns));
  check('tablet uses single-column hero without illustration', responsive.tablet.heroColumns === 1 && responsive.tablet.heroVisual === 'none', detailOf({ hero: responsive.tablet.heroColumns, visual: responsive.tablet.heroVisual }));

  await measureViewport('mobile', 390, 844, true);
  const mobile = responsive.mobile;
  check('mobile uses single-column cards and stacked hero', mobile.columns === 1 && mobile.heroColumns === 1 && mobile.heroVisual === 'none', detailOf({ columns: mobile.columns, hero: mobile.heroColumns, visual: mobile.heroVisual }));
  check('mobile hides desktop nav links', mobile.navLinkDisplay === 'none', String(mobile.navLinkDisplay));
  check('mobile search button is icon-only and meets touch size', mobile.submitLabelClip === true && mobile.submitRect.width >= 44 && mobile.submitRect.height >= 44, detailOf(mobile.submitRect));
  check('mobile search input meets touch height', mobile.searchInputHeight >= 44, String(mobile.searchInputHeight));
  check('mobile category chips scroll horizontally', mobile.categoryScroller.scrollWidth > mobile.categoryScroller.clientWidth, detailOf(mobile.categoryScroller));

  await measureViewport('small', 320, 700, true);
  const small = responsive.small;
  check('small screens use single-column cards', small.columns === 1, String(small.columns));
  check('small screens stack filter controls into one column', small.controlsColumns === 1, String(small.controlsColumns));

  await browser.setViewport(390, 844, true);
  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
  await sleep(300);
  await capture('11-mobile-top.png');
  await scrollToSelector('#explore', 64);
  await capture('12-mobile-explore.png');
  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
  await sleep(200);

  // Mobile search flow
  console.log('• Mobile flows');
  await evaluate(`document.querySelector('[data-suggestion="cli tool"]').click()`);
  await settleSearch(12);
  await sleep(650);
  const mobileSearch = await evaluate(`({
    value: document.getElementById('search-input').value,
    params: window.__params(),
    scrollY: Math.round(window.scrollY),
    exploreTop: Math.round(document.getElementById('explore').getBoundingClientRect().top),
  })`);
  check('mobile suggestion search scrolls results into view and updates URL', mobileSearch.value === 'cli tool' && mobileSearch.params.q === 'cli tool' && mobileSearch.scrollY > 150 && mobileSearch.exploreTop > -100 && mobileSearch.exploreTop < 250, detailOf(mobileSearch));
  await capture('13-mobile-search-results.png');

  // Mobile dialog
  await evaluate(`document.querySelector('.repo-card__details').click()`);
  await waitFor(`document.getElementById('repo-dialog').open`);
  await sleep(350);
  const mobileDialog = await evaluate(`(() => {
    const dialog = document.getElementById('repo-dialog');
    const rect = dialog.getBoundingClientRect();
    const content = dialog.querySelector('.repo-dialog__content');
    const close = dialog.querySelector('.repo-dialog__close').getBoundingClientRect();
    return {
      left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom),
      innerWidth, innerHeight,
      actionsColumns: getComputedStyle(dialog.querySelector('.dialog-actions')).gridTemplateColumns.split(' ').length,
      statsColumns: getComputedStyle(dialog.querySelector('.dialog-stats')).gridTemplateColumns.split(' ').length,
      scrolls: content.scrollHeight > content.clientHeight,
      closeInView: close.top >= rect.top && close.right <= rect.right,
    };
  })()`);
  check('mobile dialog fits inside the viewport', mobileDialog.left >= 0 && mobileDialog.right <= 390 && mobileDialog.top >= 0 && mobileDialog.bottom <= 844, detailOf(mobileDialog));
  check('mobile dialog stacks actions and stats appropriately', mobileDialog.actionsColumns === 1 && mobileDialog.statsColumns === 2, detailOf(mobileDialog));
  check('mobile dialog close button stays in view', mobileDialog.closeInView === true, detailOf(mobileDialog));
  await capture('14-mobile-dialog.png');
  await evaluate(`document.getElementById('dialog-close').click()`);
  await waitFor(`!document.getElementById('repo-dialog').open`);

  await browser.setViewport(320, 700, true);
  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
  await sleep(300);
  await capture('15-small-top.png');
  await scrollToSelector('#explore', 64);
  await capture('16-small-explore.png');

  // =========================================================================
  // 13. Accessibility and document sanity
  // =========================================================================
  console.log('• Accessibility sanity');
  await browser.setViewport(1440, 1050);
  await openPage('');
  const a11y = await evaluate(`(() => {
    const unlabeled = [];
    for (const el of document.querySelectorAll('button, a[href], input, select, textarea')) {
      if (el.closest('[hidden]')) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim() ||
        (el.labels && el.labels.length ? Array.from(el.labels).map((label) => label.textContent.trim()).join(' ') : '');
      if (!name) unlabeled.push(el.outerHTML.slice(0, 120));
    }
    const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id);
    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
      .filter((heading) => !heading.closest('dialog:not([open])'))
      .map((heading) => ({ level: Number(heading.tagName.slice(1)), text: heading.textContent.trim().replace(/\\s+/g, ' ').slice(0, 50) }));
    const outlineValid = headings.length > 0 && headings[0].level === 1 && headings.every((heading, index) => index === 0 || heading.level <= headings[index - 1].level + 1);
    const liveRegions = Array.from(document.querySelectorAll('[aria-live], [role="status"], [role="alert"]'))
      .map((el) => (el.getAttribute('role') || '') + '/' + (el.getAttribute('aria-live') || '') + '#' + el.id);
    const meta = document.getElementById('results-meta');
    const buttonsMissingType = Array.from(document.querySelectorAll('button')).filter((button) => button.getAttribute('type') !== 'button' && button.getAttribute('type') !== 'submit').length;
    return {
      unlabeled,
      dupIds: ids.filter((id, index) => ids.indexOf(id) !== index),
      headings,
      outlineValid,
      imagesNoAlt: Array.from(document.querySelectorAll('img')).filter((img) => !img.hasAttribute('alt')).length,
      liveRegions,
      metaLive: Boolean(meta.getAttribute('aria-live') || meta.getAttribute('role')),
      lang: document.documentElement.lang,
      skip: document.querySelector('.skip-link')?.getAttribute('href'),
      landmarks: ['header', 'main#main-content', 'footer'].every((selector) => Boolean(document.querySelector(selector))),
      buttonsMissingType,
      ariaBusy: document.getElementById('results-region').getAttribute('aria-busy'),
      h1Count: document.querySelectorAll('h1').length,
    };
  })()`);
  check('all interactive controls have accessible names', a11y.unlabeled.length === 0, detailOf(a11y.unlabeled));
  check('document has no duplicate IDs', a11y.dupIds.length === 0, detailOf(a11y.dupIds));
  check('heading outline is valid with exactly one h1', a11y.outlineValid && a11y.h1Count === 1, detailOf(a11y.headings));
  check('only the single announcer is a live region', a11y.liveRegions.length === 1 && a11y.liveRegions[0] === 'status/polite#sr-announcer' && a11y.metaLive === false, detailOf({ liveRegions: a11y.liveRegions, metaLive: a11y.metaLive }));
  check('images have alt text and buttons declare a type', a11y.imagesNoAlt === 0 && a11y.buttonsMissingType === 0, detailOf({ imagesNoAlt: a11y.imagesNoAlt, buttonsMissingType: a11y.buttonsMissingType }));
  check('page declares language, skip link, and landmarks', a11y.lang === 'en' && a11y.skip === '#main-content' && a11y.landmarks === true, detailOf({ lang: a11y.lang, skip: a11y.skip, landmarks: a11y.landmarks }));
  check('results region is no longer busy after load', a11y.ariaBusy === 'false', String(a11y.ariaBusy));

  // =========================================================================
  // 14. Direct file:// usage (classic scripts, no dev server)
  // =========================================================================
  console.log('• Direct file:// usage');
  const fileUrl = pathToFileURL(path.join(PROJECT_ROOT, 'index.html')).href;
  await browser.navigate(fileUrl);
  await waitForAppReady();
  const fileOpen = await evaluate(`({
    protocol: location.protocol,
    cards: document.querySelectorAll('.repo-card').length,
    meta: document.getElementById('results-meta').textContent,
  })`);
  check('file:// open renders results with classic scripts', fileOpen.protocol === 'file:' && fileOpen.cards === 12 && fileOpen.meta === 'Showing 12 of 31 repositories', detailOf(fileOpen));
  await submitSearch('stripe api');
  await settleSearch(12);
  const fileSearch = await evaluate(`({
    protocol: location.protocol,
    query: document.getElementById('search-input').value,
    cards: document.querySelectorAll('.repo-card').length,
  })`);
  check('file:// search works without history failures', fileSearch.protocol === 'file:' && fileSearch.query === 'stripe api' && fileSearch.cards === 12, detailOf(fileSearch));

  // =========================================================================
  // 15. Console / page error hygiene
  // =========================================================================
  console.log('• Error logging hygiene');
  const expectedLogs = browser.consoleErrors.filter((message) => message.startsWith('[RepoScout]'));
  const unexpectedLogs = browser.consoleErrors.filter((message) => !message.startsWith('[RepoScout]'));
  check('no uncaught page exceptions', browser.pageErrors.length === 0, detailOf(browser.pageErrors));
  check('no unexpected console errors', unexpectedLogs.length === 0, detailOf(unexpectedLogs.slice(0, 3)));
  check('handled API failures are logged for developers', expectedLogs.length >= 5 && expectedLogs.some((message) => message.includes('Loading more repositories failed')), String(expectedLogs.length));

  const failed = checks.filter((item) => !item.pass);
  console.log(`\n${checks.length - failed.length}/${checks.length} E2E checks passed.`);
  if (failed.length) {
    exitCode = 1;
    console.error(`\n${failed.length} failed checks:`);
    for (const item of failed) console.error(`  - ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
  }
  if (screenshotsDir) console.log(`Screenshots: ${screenshotsDir}`);
} catch (error) {
  exitCode = 1;
  console.error('\nE2E run aborted with an unexpected error:');
  console.error(error);
  if (screenshotsDir) {
    try {
      await capture('failure.png');
    } catch {
      // Ignore a screenshot failure while already handling an error.
    }
  }
} finally {
  await browser.close();
  await server.close();
}

if (exitCode !== 0) process.exitCode = exitCode;
