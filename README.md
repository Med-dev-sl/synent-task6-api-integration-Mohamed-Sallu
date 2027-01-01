# RepoScout

**Find open-source code worth building on.**

RepoScout is a responsive, dependency-free web app that uses the public GitHub REST API to help developers discover APIs, libraries, and codebases they can build on or contribute to. Pick a category, search by keyword, filter by language, sort by popularity or freshness, and toggle “Good first issues” to focus on contribution-friendly projects.

No build step, no framework, no API key, and no account required.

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
- **Responsive layout** tested from 320 px phones through wide desktops
- **Accessible by default** using semantic landmarks, native controls, visible focus states, ARIA live regions, reduced-motion support, and a native `<dialog>`

---

## Run it

The app is plain HTML, CSS, and JavaScript. Because it uses classic scripts rather than ES modules, **opening `index.html` directly in a browser works**. For the most consistent experience, serve the folder over HTTP:

```bash
# Python 3
python3 -m http.server 5173

# or Node
npx serve .
```

Then open <http://localhost:5173>.

No install, build, or configuration is needed.

---

## Project structure

```text
.
├── index.html              # Semantic page structure and static shell
├── css/
│   └── styles.css          # Design tokens, components, states, responsive rules
├── js/
│   ├── config.js           # API settings, categories, languages, sorts
│   ├── utils.js            # Formatting, language colors, activity and URL helpers
│   ├── api.js              # GitHub client: query URL, fetch, timeout, cache, errors, normalization
│   ├── ui.js               # DOM rendering, safe element builder, skeletons, dialog, icons
│   └── app.js              # State, orchestration, request lifecycle, event delegation
├── assets/
│   └── favicon.svg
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
| `ui.js` | View boundary. All DOM creation lives here, built with `document.createElement` and `textContent` |
| `app.js` | Controller. Owns state, coordinates search/load-more flows, prevents race conditions, manages focus, and wires events |

Separation is deliberate: the API layer knows nothing about the DOM, the UI layer makes no network requests, and `app.js` is the only place that connects them.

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

## Manual test checklist

- Initial load shows skeletons, then repository cards and a result count
- Search submit, suggestion chips, Enter key, and clearing the native search input all run a search
- Category chips update the heading and query
- “Good first issues,” language, and sort all combine correctly; reset restores defaults
- Load more appends cards, announces the new count, and hides when exhausted
- Opening details shows links and stats; Escape, the close button, and backdrop click close it
- Empty, rate-limit, validation, network, HTTP, and load-more error states all render and recover
- Layout at 320, 390, 768, 1024, and 1440 px has no horizontal overflow
- Keyboard-only navigation reaches all controls with a visible focus ring

---

## Credits

Repository data is provided by the [GitHub REST API](https://docs.github.com/en/rest/search/search#search-repositories). RepoScout is an independent project and is not affiliated with GitHub.
