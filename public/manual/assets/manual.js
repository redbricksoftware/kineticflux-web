// meta/scripts/static-assets/manual.js
// Vanilla JS. Loaded by every page in /manual/. No build step.

(function () {
  'use strict';

  const LS_KEY = 'kf_manual_nav_state';

  // ─── Nav collapse state ─────────────────────────────────────
  function readState() {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {};
    } catch (_e) {
      return {};
    }
  }
  function writeState(state) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch (_e) {
      /* quota: ignore */
    }
  }
  function keyFor(details) {
    return details.dataset.chapter
      ? 'chapter:' + details.dataset.chapter
      : details.dataset.vendor
        ? 'vendor:' + details.dataset.vendor
        : null;
  }
  function initNav() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    const state = readState();
    const activeChapter = document.body.dataset.chapter;
    sidebar.querySelectorAll('details').forEach((d) => {
      const k = keyFor(d);
      if (!k) return;
      if (k === 'chapter:' + activeChapter) {
        d.open = true;
        return;
      }
      if (Object.prototype.hasOwnProperty.call(state, k)) {
        d.open = state[k];
      }
    });
    if (location.hash) {
      const target = sidebar.querySelector('a[href$="' + location.hash + '"]');
      if (target) {
        let n = target.parentElement;
        while (n && n !== sidebar) {
          if (n.tagName === 'DETAILS') n.open = true;
          n = n.parentElement;
        }
      }
    }
    sidebar.addEventListener('toggle', (e) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement)) return;
      const k = keyFor(d);
      if (!k) return;
      const s = readState();
      s[k] = d.open;
      writeState(s);
    }, true);

    const expandAll = document.getElementById('nav-expand-all');
    const collapseAll = document.getElementById('nav-collapse-all');
    if (expandAll) expandAll.addEventListener('click', () => sidebar.querySelectorAll('details').forEach((d) => (d.open = true)));
    if (collapseAll) collapseAll.addEventListener('click', () => sidebar.querySelectorAll('details').forEach((d) => (d.open = false)));
  }

  // ─── Search ─────────────────────────────────────────────────
  let indexCache = null;
  async function loadIndex() {
    if (indexCache) return indexCache;
    const res = await fetch('/manual/assets/search-index.json');
    if (!res.ok) throw new Error('search-index unavailable');
    indexCache = await res.json();
    return indexCache;
  }

  const KIND_PRIORITY = { component: 0, section: 1, chapter: 2, credential: 3 };

  function rankSearch(index, q) {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const scored = [];
    for (const e of index) {
      const title = (e.title || '').toLowerCase();
      const blurb = (e.blurb || '').toLowerCase();
      let score;
      if (title === needle) score = 0;
      else if (title.startsWith(needle)) score = 1;
      else if (title.includes(needle)) score = 2;
      else if (blurb.includes(needle)) score = 3;
      else continue;
      scored.push({ entry: e, score });
    }
    scored.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      const ka = KIND_PRIORITY[a.entry.kind] ?? 9;
      const kb = KIND_PRIORITY[b.entry.kind] ?? 9;
      if (ka !== kb) return ka - kb;
      return a.entry.title.localeCompare(b.entry.title);
    });
    return scored.slice(0, 8).map((s) => s.entry);
  }

  function initSearch() {
    const input = document.getElementById('nav-search');
    if (!input) return;
    const out = document.createElement('div');
    out.id = 'nav-search-results';
    input.parentElement.appendChild(out);

    function render(results) {
      out.innerHTML = '';
      results.forEach((r) => {
        const a = document.createElement('a');
        a.href = r.url;
        a.className = 'search-result';
        a.textContent = r.title;
        out.appendChild(a);
      });
    }

    input.addEventListener('input', async () => {
      const q = input.value;
      if (!q.trim()) {
        out.innerHTML = '';
        return;
      }
      try {
        const idx = await loadIndex();
        render(rankSearch(idx, q));
      } catch (e) {
        out.innerHTML = '';
      }
    });
  }

  // Expose for unit tests.
  if (typeof window !== 'undefined') {
    window.__manualTestHooks__ = { rankSearch };
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', () => {
      initNav();
      initSearch();
    });
  }
})();
