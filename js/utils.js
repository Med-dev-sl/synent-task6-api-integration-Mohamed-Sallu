(function (global) {
  'use strict';

  const RepoScout = (global.RepoScout = global.RepoScout || {});

  const numberFormatter = new Intl.NumberFormat('en-US');
  const compactFormatter = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  const relativeFormatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const dateFormatter = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeFormatter = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  const LANGUAGE_COLORS = Object.freeze({
    JavaScript: '#e9c846',
    TypeScript: '#3178c6',
    Python: '#3572a5',
    Go: '#00add8',
    Rust: '#d9825b',
    Java: '#b07219',
    'C++': '#f34b7d',
    C: '#6b7280',
    'C#': '#178600',
    PHP: '#7a7fdb',
    Ruby: '#cc342d',
    Swift: '#f05138',
    Kotlin: '#a97bff',
    Shell: '#65a30d',
    HTML: '#e34c26',
    CSS: '#7c5cbf',
    Vue: '#41b883',
    Dart: '#00b4ab',
    Elixir: '#7b5ea7',
    Scala: '#c22d40',
    Lua: '#4f7cac',
    R: '#198ce7',
    'Jupyter Notebook': '#da5b0b',
    Dockerfile: '#4b6a75',
    Nix: '#7e7eff',
    Haskell: '#7b6bb0',
    Zig: '#d98a3c',
    Svelte: '#ff3e00',
    Astro: '#e8673c',
  });

  function formatNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? numberFormatter.format(number) : '0';
  }

  function formatCompactNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0';
    if (Math.abs(number) < 1000) return numberFormatter.format(number);
    return compactFormatter.format(number).replace(/\.0([A-Za-z])$/, '$1');
  }

  function formatRelativeTime(input, now = Date.now()) {
    const timestamp = Date.parse(input);
    if (!Number.isFinite(timestamp)) return '';
    const diffSeconds = (timestamp - now) / 1000;
    const absSeconds = Math.abs(diffSeconds);
    if (absSeconds < 45) return 'just now';

    const units = [
      ['year', 31536000],
      ['month', 2592000],
      ['week', 604800],
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
    ];

    for (const [unit, seconds] of units) {
      if (absSeconds >= seconds) {
        const amount = Math.sign(diffSeconds) * Math.round(absSeconds / seconds);
        return relativeFormatter.format(amount, unit);
      }
    }
    return 'just now';
  }

  function formatFullDate(input) {
    const timestamp = Date.parse(input);
    return Number.isFinite(timestamp) ? dateFormatter.format(timestamp) : 'Unknown';
  }

  function formatClockTime(timestamp) {
    return timeFormatter.format(timestamp);
  }

  function formatCountdown(timestamp, now = Date.now()) {
    const seconds = Math.ceil((timestamp - now) / 1000);
    if (seconds <= 0) return 'any moment now';
    if (seconds < 60) return `in ${seconds} second${seconds === 1 ? '' : 's'}`;
    const minutes = Math.ceil(seconds / 60);
    if (minutes < 60) return `in about ${minutes} minute${minutes === 1 ? '' : 's'}`;
    const hours = Math.ceil(minutes / 60);
    return `in about ${hours} hour${hours === 1 ? '' : 's'}`;
  }

  function getLanguageColor(language) {
    return LANGUAGE_COLORS[language] || '#7c8a81';
  }

  function getInitials(text) {
    return (
      String(text || '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 2)
        .toUpperCase() || 'GH'
    );
  }

  function getActivity(pushedAt, now = Date.now()) {
    const timestamp = Date.parse(pushedAt);
    if (!Number.isFinite(timestamp)) {
      return { id: 'unknown', label: 'No push data' };
    }
    const days = (now - timestamp) / 86400000;
    if (days <= 90) return { id: 'active', label: 'Active' };
    if (days <= 365) return { id: 'steady', label: 'Steady' };
    return { id: 'quiet', label: 'Quiet' };
  }

  function getIssuesUrl(repoUrl) {
    return `${repoUrl}/issues`;
  }

  function getGoodFirstIssuesUrl(repoUrl) {
    return `${repoUrl}/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22`;
  }

  RepoScout.utils = Object.freeze({
    formatNumber,
    formatCompactNumber,
    formatRelativeTime,
    formatFullDate,
    formatClockTime,
    formatCountdown,
    getLanguageColor,
    getInitials,
    getActivity,
    getIssuesUrl,
    getGoodFirstIssuesUrl,
  });
})(window);
