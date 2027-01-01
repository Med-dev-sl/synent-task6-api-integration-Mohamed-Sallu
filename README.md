# RepoScout

**Find open-source code worth building on.**

RepoScout is a responsive, dependency-free web app that uses the public GitHub REST API to help developers discover APIs, libraries, and codebases they can build on or contribute to. Pick a category, search by keyword, filter by language, sort by popularity or freshness, and toggle “Good first issues” to focus on contribution-friendly projects.

No build step, no framework, no runtime dependencies, no API key, and no account required.

---

## Screenshots

![RepoScout desktop homepage — Find code worth building on](docs/screenshots/desktop-home.png)

| Explore live GitHub repositories | Repository details |
| --- | --- |
| ![RepoScout repository search results](docs/screenshots/desktop-results.png) | ![RepoScout repository details dialog](docs/screenshots/details-dialog.png) |

| Mobile home | Mobile results |
| --- | --- |
| <img src="docs/screenshots/mobile-home.png" alt="RepoScout mobile homepage" width="320" /> | <img src="docs/screenshots/mobile-results.png" alt="RepoScout mobile search results" width="320" /> |

Screenshots show live data from the public GitHub search API.

---

## Features

- **Live GitHub search** via `GET https://api.github.com/search/repositories`
- **Curated categories** for APIs & SDKs, AI & ML, developer tools, web & frontend, mobile, security, and data science
- **Filters and sorting**
  - Keyword search across repository name, description, topics, and more
  - Programming language filter
  - “Good first issues” contributor-friendly filter
  - Sort by stars, forks, or recently updated
- **Dynamic results** with repository cards showing owner, avatar, description, topics, language, stars, forks, open issues, activity level, and last update
- **Details dialog** for each repository with full stats, contribution links (repository, issue tracker, good first issues), project website, and license
- **Loading state** with shimmer skeleton cards and busy indicators
- **Error handling** designed for the real world:
  - Network failures
  - 30-second request timeouts
  - GitHub anonymous search rate limits (with reset time)
  - Validation errors (`422`)
  - HTTP errors (`5xx`, etc.)
  - Unexpected response shapes
  - Load-more failures that preserve already-loaded results and offer a retry
- **Empty state** with ways to recover by clearing filters or browsing all repositories
- **Load more** pagination with duplicate protection, focus management, and a 1,000-result cap notice
- **Caching** in memory and `sessionStorage` (5-minute TTL) to reduce calls to GitHub’s 10-requests-per-minute anonymous search limit
- **Shareable URL state** for category, query, language, good-first-issues, and sort, with Back/Forward navigation and graceful fallback on `file://`
- **Responsive layout** tested from 320 px phones through wide desktops
- **Accessible by default** using semantic landmarks, native controls, visible focus states, a single ARIA live region, reduced-motion support, and a native `<dialog>` with a fallback
- **Automated quality gates**: unit tests, a real-browser end-to-end suite, ESLint, and CI

---

## Run it

The app is plain HTML, CSS, and JavaScript. Because it uses classic scripts rather than ES modules, **opening `index.html` directly in a browser works**. For the most consistent experience, serve the folder over HTTP:

```bash
# Python 3
python3 -m http.server 5173

# or via the npm helper
npm start
```

Then open <http://localhost:5173>.

No runtime install, build, or configuration is needed. Installing `node_modules` is optional and only required for the development tooling below.

---

## Project structure

```text
.
├── index.html                    # Semantic page structure and static shell
├── css/
│   └── styles.css                # Design tokens, components, states, responsive rules
├── js/
│   ├── config.js                 # API settings, categories, languages, sorts
│   ├── utils.js                  # Formatting, language colors, activity and URL helpers
│   ├── api.js                    # GitHub client: query URL, fetch, timeout, cache, errors, normalization
│   ├── ui.js                     # DOM rendering, refs/events, safe element builder, focus, dialog, icons
│   └── app.js                    # State, orchestration, URL sync, request lifecycle
├── assets/
│   └── favicon.svg
├── tests/
│   ├── unit/                     # Node test runner suites for config, utils, and API client
│   └── e2e/                      # Zero-dependency Chrome DevTools Protocol suite + GitHub mock
├── .github/workflows/ci.yml      # Lint, unit tests, and browser tests in CI
├── eslint.config.mjs             # Flat ESLint config for browser scripts and Node tests
├── package.json                  # Dev-only scripts and tooling; runtime stays dependency-free
├── LICENSE
└── README.md
```

Scripts are loaded in dependency order with `defer`:

```html
<script src="js/config.js" defer></script>
<script src="js/utils.js" defer></script>
<script src="js/api.js" defer></script>
<script src="js/ui.js" defer></script>
<script src="js/app.js" defer></script>
```

### Architecture at a glance

| Layer | Responsibility |
| --- | --- |
| `config.js` | Single source of truth for tunable values and filter options |
| `utils.js` | Pure formatting/derivation helpers |
| `api.js` | Network boundary. Builds the request, handles timeout and cancellation, translates HTTP failures into typed `ApiError`s, normalizes and sanitizes API data, and caches results |
| `ui.js` | View boundary. Owns DOM refs, node creation (`textContent` for all dynamic data), rendering, focus restoration, dialog behavior, and DOM event binding |
| `app.js` | Controller. Holds the single source of truth for filters/results, coordinates search/load-more flows, prevents race conditions, syncs URL state, and passes action handlers to `ui.js` |

Separation is deliberate: the API layer knows nothing about the DOM, the UI layer makes no network requests and holds no search state, and `app.js` is the only place that connects them. `ui.js` registers DOM listeners once and invokes callbacks supplied by `app.js` (`onSearchSubmit`, `onFilterChange`, `onDetails`, `onLoadMore`, and so on), so controllers never reach into the DOM directly.

---

## How it works

### Search query construction

The active category provides a base query, then active filters are combined with GitHub search qualifiers:

```text
topic:api stars:>50 archived:false good-first-issues:>0 language:"Python" vector database
```

| UI control | GitHub qualifier / parameter |
| --- | --- |
| Category | `topic:<name> stars:>N archived:false` |
| Keyword | Appended free-text term |
| Good first issues | `good-first-issues:>0` |
| Language | `language:"<Language>"` |
| Sort | `sort=stars\|forks\|updated&order=desc` |
| Pagination | `per_page=12&page=N` |

### Request lifecycle

1. A new search aborts any in-flight request, increments a request sequence number, and resets pagination.
2. The UI immediately shows six skeleton cards, a busy search button, and a status message.
3. The API client reads a fresh cache entry if one exists. Otherwise it calls GitHub with an `AbortController`-based 30-second timeout that also respects external cancellation.
4. Stale responses are ignored using the sequence number, so fast filter clicks can never paint out-of-order results.
5. On success, results are normalized (only the fields RepoScout needs are kept), cached, and rendered.
6. On failure, the error is logged for developers and translated into a typed message for users.
7. “Load more” appends the next page, de-duplicates by repository ID, and handles partial failure without discarding existing cards.

### Error types

`api.js` throws `ApiError` objects with a `type` property:

| Type | When |
| --- | --- |
| `RATE_LIMIT` | `429`, or `403` with `x-ratelimit-remaining: 0` or a rate-limit message |
| `VALIDATION` | `422` |
| `HTTP` | Other non-2xx responses |
| `NETWORK` | Fetch rejected (offline, DNS, blocked request) |
| `TIMEOUT` | Request exceeded 30 seconds |
| `ABORTED` | Superseded by a newer search; intentionally not shown to the user |
| `INVALID_RESPONSE` | Response was not a repository search payload |

`ui.js` maps these types to user-facing copy, including the rate-limit reset clock time and countdown.

### Security

Repository names, descriptions, topics, and owners are untrusted data. The UI:

- Builds nodes with DOM APIs and assigns all dynamic strings with `textContent`
- Uses `innerHTML` only for trusted, hard-coded SVG icon constants
- Validates repository URLs are on `https://github.com`
- Restricts avatar URLs to HTTPS GitHub hosts
- Normalizes project websites to HTTP(S) URLs
- Opens external links with `rel="noopener noreferrer"`

### Caching

Search responses are cached by full request URL in an in-memory `Map` and mirrored to `sessionStorage` with a 5-minute TTL. This is best-effort: storage can be unavailable in private mode, so failures are swallowed and the in-memory cache continues to work. Repeating a search or returning to a previously loaded page avoids additional GitHub calls.

### URL state

Filters are mirrored into the address bar so a search can be shared, refreshed, or navigated with browser Back/Forward. Defaults are omitted to keep URLs short:

| Parameter | Meaning | Default (omitted) |
| --- | --- | --- |
| `category` | Category ID such as `security` or `all` | `api` |
| `q` | Keyword query (trimmed, max 120 chars) | empty |
| `language` | One of the configured languages | empty |
| `gfi` | `1` when good-first-issues is enabled | off |
| `sort` | `stars`, `forks`, or `updated` | `stars` |

Unknown or malformed values fall back to defaults and are normalized away on load. Filter-changing actions push a history entry; initial load and normalization use `replaceState`; `popstate` re-applies filters and reruns the search without adding history. History calls are wrapped so the app still works when opened via `file://` or in sandboxed frames.

### Accessibility and focus

- One polite live region (`#sr-announcer`) announces result counts and errors; the visual result summary is not a second live region.
- `aria-busy` on the results region and search button communicates loading without removing controls from the tab order.
- When a retry or recovery action inside the results region triggers a render, focus moves to the new outcome (first result, error card, or primary empty-state action). Load-more keeps focus on the load-more control or moves to the first newly appended card.
- The native `<dialog>` traps initial focus, closes on Escape, close button, or backdrop click, and restores focus to its trigger. Browsers without `showModal()` receive equivalent manual focus/Escape handling.

---

## GitHub API notes and limits

- Endpoint: `GET https://api.github.com/search/repositories`
- Accept header: `application/vnd.github+json`
- No authentication token is used. Anonymous GitHub search is limited to **10 requests per minute per IP**, and GitHub returns at most **1,000 results per query**.
- These limits are outside the app’s control. RepoScout handles them explicitly:
  - Rate-limit errors show when the limit resets and offer a retry.
  - Pagination stops at 1,000 results and explains the cap in the result summary.
- Activity labels are derived from `pushed_at`: **Active** (pushed within 90 days), **Steady** (within a year), **Quiet** (over a year).
- GitHub’s search index is eventually consistent and can shift slightly between page requests. Load-more de-duplicates repositories by ID.

To use an authenticated token in production, the request would need to go through a small backend proxy; tokens should never be embedded in client-side code.

---

## Browser support

Targets current evergreen browsers: Chrome, Edge, Firefox, and Safari. Uses native `<dialog>` (with a graceful fallback if `showModal` is unavailable), `AbortController`, CSS custom properties, `clamp()`, `dvh` with a `vh` fallback, and `Intl` formatters.

Fonts are loaded from Google Fonts with system fallbacks, so the app remains usable offline or if the font request fails.

---

## Testing and development

Dev tooling is dev-only; nothing under `node_modules` is loaded by the app.

```bash
npm ci                  # install locked dev dependencies (ESLint + test tooling)
npm run lint            # ESLint across browser scripts and Node tests
npm run test:unit       # Node's built-in test runner; fast, no browser needed
npm run test:e2e        # real headless Chrome via the DevTools Protocol
npm test                # unit + e2e
```

- **Unit tests** (`tests/unit/`) load `config.js`, `utils.js`, and `api.js` into isolated VM contexts and cover formatting, URL/host sanitization, normalization fallbacks, query serialization, caching (memory, `sessionStorage`, expiry, storage failures), typed errors, `Retry-After`/rate-limit resets, malformed responses, network failures, aborts, and timeouts.
- **End-to-end tests** (`tests/e2e/`) serve the real app, launch headless Chrome, and intercept GitHub requests with a deterministic mock. They exercise loading, search, cache behavior, filters, suggestions, the details dialog, pagination and load-more recovery, empty/error states, deep links, URL normalization, Back/Forward history, responsive layouts at 1440/1024/768/390/320 px, XSS safety, focus management, and accessibility structure.
- The e2e runner is dependency-free and looks for Chrome/Chromium in standard locations. Set `CHROME_PATH` to override it. Set `E2E_SCREENSHOTS_DIR` to save screenshots of each major state for visual review.
- CI (`.github/workflows/ci.yml`) runs lint, unit tests, and the browser suite on every push and pull request.

### Manual test checklist

- Initial load shows skeletons, then repository cards and a result count
- Search submit, suggestion chips, Enter key, and clearing the native search input all run a search
- Category chips update the heading and query
- “Good first issues,” language, and sort all combine correctly; reset restores defaults
- Deep links restore controls/results; Back and Forward walk filter changes without adding entries
- Load more appends cards, announces the new count, and hides when exhausted
- Opening details shows links and stats; Escape, the close button, and backdrop click close it
- Empty, rate-limit, validation, network, HTTP, and load-more error states all render and recover
- Layout at 320, 390, 768, 1024, and 1440 px has no horizontal overflow
- Keyboard-only navigation reaches all controls with a visible focus ring
- Opening `index.html` directly from disk still works (URL sync may be unavailable)

---

## Credits

Repository data is provided by the [GitHub REST API](https://docs.github.com/en/rest/search/search#search-repositories). RepoScout is an independent project and is not affiliated with GitHub.
