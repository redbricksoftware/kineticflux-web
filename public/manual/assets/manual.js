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
  // ─── Keyboard: Enter/Space toggle for <details> summaries ──
  function initDetailsKeyboard(sidebar) {
    sidebar.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target;
      if (target.tagName !== 'SUMMARY') return;
      // Only intercept Space — Enter is already handled natively.
      // Space is not natively bound to <summary> in all browsers.
      if (e.key === ' ') {
        e.preventDefault();
        target.click();
      }
    });
  }

  // ─── ARIA: sync aria-expanded on <details> ──────────────────
  function syncAriaExpanded(details) {
    const summary = details.querySelector(':scope > summary');
    if (!summary) return;
    summary.setAttribute('aria-expanded', details.open ? 'true' : 'false');
  }

  // ─── ARIA: mark current page link ───────────────────────────
  function markActiveCurrent(sidebar) {
    const currentPath = location.pathname.replace(/\/$/, '') || '/';
    const currentHash = location.hash;

    // Clear any previous aria-current marks.
    sidebar.querySelectorAll('[aria-current]').forEach((el) => el.removeAttribute('aria-current'));

    // Match chapter-level links (inside <summary>) and plain nav-links.
    sidebar.querySelectorAll('a').forEach((a) => {
      const href = a.getAttribute('href') || '';
      // Build the path + hash from the href for comparison.
      let hrefPath = href.split('#')[0].replace(/\/$/, '') || '/';
      const hrefHash = href.includes('#') ? '#' + href.split('#')[1] : '';

      if (currentHash) {
        // Hash navigation: exact path + hash match.
        if (hrefPath === currentPath && hrefHash === currentHash) {
          a.setAttribute('aria-current', 'page');
        }
      } else {
        // Chapter-level: path match, no hash required.
        if (hrefPath === currentPath && !hrefHash) {
          a.setAttribute('aria-current', 'page');
        }
      }
    });
  }

  function initNav() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    const state = readState();
    const activeChapter = document.body.dataset.chapter;

    // Give each details > summary an id for aria-controls, and wire aria-expanded.
    let detailsIdx = 0;
    sidebar.querySelectorAll('details').forEach((d) => {
      const summary = d.querySelector(':scope > summary');
      if (summary && !summary.id) {
        summary.id = 'nav-summary-' + (++detailsIdx);
      }
      syncAriaExpanded(d);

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

    // Re-sync aria-expanded whenever a <details> toggles.
    sidebar.addEventListener('toggle', (e) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement)) return;
      syncAriaExpanded(d);
      const k = keyFor(d);
      if (!k) return;
      const s = readState();
      s[k] = d.open;
      writeState(s);
    }, true);

    const expandAll = document.getElementById('nav-expand-all');
    const collapseAll = document.getElementById('nav-collapse-all');
    if (expandAll) expandAll.addEventListener('click', () => sidebar.querySelectorAll('details').forEach((d) => { d.open = true; syncAriaExpanded(d); }));
    if (collapseAll) collapseAll.addEventListener('click', () => sidebar.querySelectorAll('details').forEach((d) => { d.open = false; syncAriaExpanded(d); }));

    initDetailsKeyboard(sidebar);
    markActiveCurrent(sidebar);

    // Re-mark on hash changes (single-page hash navigation).
    window.addEventListener('hashchange', () => markActiveCurrent(sidebar));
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

    // Wrap the search input in a role="search" landmark if not already wrapped.
    const wrapper = input.parentElement;
    if (wrapper && wrapper.getAttribute('role') !== 'search') {
      const searchRegion = document.createElement('div');
      searchRegion.setAttribute('role', 'search');
      searchRegion.setAttribute('aria-label', 'Search the manual');
      wrapper.insertBefore(searchRegion, input);
      searchRegion.appendChild(input);
    }

    // Add accessible label to the search input if missing.
    if (!input.getAttribute('aria-label') && !input.getAttribute('aria-labelledby')) {
      input.setAttribute('aria-label', 'Search the manual');
    }

    const out = document.createElement('div');
    out.id = 'nav-search-results';
    out.setAttribute('aria-live', 'polite');
    out.setAttribute('aria-label', 'Search results');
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
