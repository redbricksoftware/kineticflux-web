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

  // ─── Theme ──────────────────────────────────────────────────
  const THEME_KEY = 'kf_manual_theme';
  function resolveTheme(stored, prefersDark) {
    if (stored === 'dark' || stored === 'light') return stored;
    return prefersDark ? 'dark' : 'light';
  }
  function applyTheme(theme) {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
  function initTheme() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const isDark = document.documentElement.classList.contains('dark');
      const next = isDark ? 'light' : 'dark';
      try { localStorage.setItem(THEME_KEY, next); } catch (_e) {}
      applyTheme(next);
    });
  }

  // ─── Right-rail scroll-spy ──────────────────────────────────
  function pickActiveToc(visible) {
    if (!visible || visible.length === 0) return null;
    return visible.slice().sort((a, b) => b.ratio - a.ratio)[0].id;
  }
  function initScrollSpy() {
    const links = Array.from(document.querySelectorAll('[data-toc-link]'));
    if (links.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const ratios = {};
    const setActive = () => {
      const id = pickActiveToc(Object.keys(ratios).map((id) => ({ id, ratio: ratios[id] })).filter((e) => e.ratio > 0));
      links.forEach((l) => l.toggleAttribute('data-active', l.getAttribute('href') === '#' + id));
    };
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => { ratios[e.target.id] = e.isIntersecting ? e.intersectionRatio : 0; });
      setActive();
    }, { rootMargin: '0px 0px -60% 0px', threshold: [0, 0.25, 0.5, 1] });
    links.forEach((l) => { const t = document.getElementById(l.getAttribute('href').slice(1)); if (t) obs.observe(t); });
  }

  // ─── Copy buttons on code blocks ────────────────────────────
  function initCopyButtons() {
    document.querySelectorAll('pre').forEach((pre) => {
      if (pre.querySelector('[data-copy]')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-copy', '');
      // Light theme: dark text on shiki's white code bg. Dark theme: light text.
      btn.className = 'absolute right-2 top-2 rounded border border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:border-white/20 dark:text-zinc-300 dark:hover:bg-white/10';
      btn.textContent = 'Copy';
      pre.classList.add('relative');
      btn.addEventListener('click', async () => {
        const code = pre.querySelector('code') || pre;
        try { await navigator.clipboard.writeText(code.textContent || ''); btn.textContent = 'Copied'; setTimeout(() => (btn.textContent = 'Copy'), 1500); } catch (_e) {}
      });
      pre.appendChild(btn);
    });
  }

  function initSearch() {
    const dialog = document.getElementById('search-dialog');
    const input = document.getElementById('search-input');
    const out = document.getElementById('search-results');
    const openBtn = document.getElementById('search-button');
    if (!dialog || !input || !out) return;

    const open = () => { dialog.hidden = false; input.value = ''; out.innerHTML = ''; input.focus(); };
    const close = () => { dialog.hidden = true; };

    if (openBtn) openBtn.addEventListener('click', open);
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open(); }
      if (e.key === 'Escape' && !dialog.hidden) close();
    });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });

    input.addEventListener('input', async () => {
      const q = input.value;
      if (!q.trim()) { out.innerHTML = ''; return; }
      try {
        const idx = await loadIndex();
        out.innerHTML = '';
        rankSearch(idx, q).forEach((r) => {
          const a = document.createElement('a');
          a.href = r.url; a.className = 'search-result block rounded px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/5';
          a.textContent = r.title;
          out.appendChild(a);
        });
      } catch (_e) { out.innerHTML = ''; }
    });
  }

  // Expose for unit tests.
  if (typeof window !== 'undefined') {
    window.__manualTestHooks__ = { rankSearch, resolveTheme, pickActiveToc };
  }

  async function hydrateSidebar() {
    const aside = document.getElementById('manual-sidebar');
    if (!aside) return;
    const src = aside.dataset.sidebarSrc;
    if (!src) return;
    try {
      const res = await fetch(src);
      if (!res.ok) return;
      aside.innerHTML = await res.text();
      const tpl = document.getElementById('sidebar-active-group');
      if (tpl && tpl.dataset.vendorHref) {
        const match = aside.querySelector('a[href="' + tpl.dataset.vendorHref + '"]');
        if (match && tpl.content) {
          match.replaceWith(tpl.content.cloneNode(true));
        }
      }
    } catch (_e) {
      /* offline or unavailable: leave placeholder empty */
    }
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', async () => {
      await hydrateSidebar();
      initNav();
      initTheme();
      initSearch();
      initScrollSpy();
      initCopyButtons();
    });
  }
})();
