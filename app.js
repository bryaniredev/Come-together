/* ==========================================================================
   Come Together — app.js
   Tab 1: every GitHub Pages site for the account, fetched live from GitHub.
   Tab 2: your own saved links (stored in this browser's localStorage).
   ========================================================================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ---------- Context & config ---------- */

const DEFAULT_USER = "bryaniredev";
const DEFAULT_SELF_REPO = "Come-together";

// On <user>.github.io the username and this repo's name come from the URL,
// so the site keeps working if it's forked or renamed.
const CTX = (() => {
  const match = location.hostname.toLowerCase().match(/^([a-z0-9-]+)\.github\.io$/);
  const user = match ? match[1] : DEFAULT_USER;
  const firstSegment = location.pathname.split("/").filter(Boolean)[0];
  const selfRepo = match
    ? firstSegment && !firstSegment.includes(".") ? decodeURIComponent(firstSegment) : `${user}.github.io`
    : DEFAULT_SELF_REPO;
  return { user, selfRepo };
})();

// Every app on <user>.github.io shares one origin (and one localStorage),
// so keys are namespaced to avoid clashing with the other apps.
const KEYS = {
  links: "come-together:links:v1",
  repos: "come-together:repos:v1",
  theme: "come-together:theme",
  sort: "come-together:sort",
};
const REPO_TTL = 10 * 60 * 1000;
const TABS = ["pages", "links"];

// Used if GitHub can't be reached and nothing is cached yet.
const SNAPSHOT = {
  takenAt: "2026-11-29T04:45:00Z",
  repos: [
    { name: "Come-together", language: null, pushed_at: "2026-11-29T04:37:44Z" },
    { name: "What-the-world-needs-now", language: "Python", pushed_at: "2026-11-23T06:04:07Z" },
    { name: "claude", language: "TypeScript", pushed_at: "2026-11-23T05:22:50Z" },
    { name: "Gettinguptospeed", language: "JavaScript", pushed_at: "2026-11-17T05:19:38Z" },
    { name: "News-feed", language: "JavaScript", pushed_at: "2026-10-26T04:58:33Z" },
    { name: "Scrape", language: "Python", pushed_at: "2026-10-11T16:35:20Z" },
    { name: "Suretofind", language: "JavaScript", pushed_at: "2026-09-02T17:48:38Z" },
    { name: "Mino-report", language: "HTML", pushed_at: "2026-05-22T12:32:48Z" },
    { name: "Simple-workout", language: "JavaScript", pushed_at: "2026-04-14T05:39:38Z" },
    { name: "React-tdd", language: "JavaScript", pushed_at: "2026-04-13T03:56:52Z" },
    { name: "devcheatsheets", language: "TypeScript", pushed_at: "2025-06-24T17:06:23Z" },
  ],
};

const LANG_COLORS = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5", HTML: "#e34c26", CSS: "#663399",
  SCSS: "#c6538c", Vue: "#41b883", Svelte: "#ff3e00", Astro: "#ff5a03", Go: "#00ADD8", Rust: "#dea584",
  Java: "#b07219", Kotlin: "#A97BFF", Swift: "#F05138", Ruby: "#701516", PHP: "#4F5D95", Shell: "#89e051",
  "C#": "#178600", "C++": "#f34b7d", C: "#555555", Dart: "#00B4AB", MDX: "#fcb32c", "Jupyter Notebook": "#DA5B0B",
};

/* ---------- Small utilities ---------- */

const store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const escRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const icon = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;

function hash(str) {
  let h = 2166136261;
  for (const ch of str) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function terms(query) {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function matches(haystack, ts) {
  const hay = haystack.toLowerCase();
  return ts.every((t) => hay.includes(t));
}

// Escape text and wrap any search-term matches in <mark>.
function hl(text, ts) {
  const value = String(text ?? "");
  if (!ts.length) return esc(value);
  const re = new RegExp(`(${ts.map(escRe).join("|")})`, "ig");
  return value
    .split(re)
    .map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part)))
    .join("");
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function timeAgo(date) {
  const diff = (new Date(date).getTime() - Date.now()) / 1000;
  if (!Number.isFinite(diff)) return "";
  const units = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, seconds] of units) {
    if (Math.abs(diff) >= seconds) return rtf.format(Math.round(diff / seconds), unit);
  }
  return "just now";
}

function prettify(name) {
  const words = name.replace(/\.github\.io$/i, "").replace(/[-_.]+/g, " ").replace(/\s+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function initials(title) {
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  const word = words[0] || "?";
  return word.charAt(0).toUpperCase() + word.charAt(1).toLowerCase();
}

function firstGlyph(text) {
  return ([...String(text).trim()][0] || "•").toUpperCase();
}

function urlParts(url) {
  try {
    const u = new URL(url);
    const host = u.host.replace(/^www\./, "");
    const rest = (u.pathname === "/" ? "" : u.pathname) + u.search + u.hash;
    return { hostname: u.hostname, host, display: (host + rest).replace(/\/$/, "") };
  } catch {
    return { hostname: "", host: url, display: url };
  }
}

const faviconUrl = (hostname) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`;

// Accepts "example.com", "https://example.com/x", etc. Returns a normalised href or null.
function parseUrl(input) {
  const raw = String(input ?? "").trim();
  if (!raw || /\s/.test(raw)) return null;
  const withScheme = /^[a-z][a-z\d+\-.]*:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, "")}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    if (/^[.-]|[.-]$/.test(u.hostname)) return null;
    return u.href;
  } catch {
    return null;
  }
}

const urlKey = (url) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "").toLowerCase();
const sameUrl = (a, b) => urlKey(a) === urlKey(b);

function suggestName(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const segments = u.pathname.split("/").filter(Boolean);
    if (/\.github\.io$/.test(host) && segments[0]) return prettify(decodeURIComponent(segments[0]));
    const label = segments[0] ? `${host}/${decodeURIComponent(segments[0])}` : host;
    return label.length > 48 ? `${label.slice(0, 47)}…` : label;
  } catch {
    return "Untitled link";
  }
}

/* ---------- State ---------- */

function loadLinks() {
  const raw = store.get(KEYS.links, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l) => l && typeof l.url === "string")
    .map((l) => ({ id: String(l.id || uid()), name: String(l.name || suggestName(l.url)), url: l.url, addedAt: Number(l.addedAt) || Date.now() }));
}

const cachedRepos = store.get(KEYS.repos);
const hasCache = cachedRepos?.user === CTX.user && Array.isArray(cachedRepos.repos);

const state = {
  tab: "pages",
  queries: { pages: "", links: "" },
  sort: store.get(KEYS.sort, "updated"),
  repos: hasCache ? cachedRepos.repos.map(normalizeRepo) : [],
  reposSource: hasCache ? "cache" : null, // "live" | "cache" | "snapshot"
  reposSyncedAt: hasCache ? cachedRepos.at : null,
  reposError: null,
  loading: !hasCache,
  lastAttemptAt: 0,
  links: loadLinks(),
  editingId: null,
};

function saveLinks() {
  if (!store.set(KEYS.links, state.links)) {
    toast("Couldn't save. This browser is blocking local storage.", { tone: "danger", icon: "alert" });
  }
}

/* ---------- Elements ---------- */

const els = {
  root: document.documentElement,
  controls: $("#controls"),
  sentinel: $("#controls-sentinel"),
  tablist: $(".tabs"),
  tabs: $$('[role="tab"]'),
  indicator: $(".tab-indicator"),
  panels: { pages: $("#panel-pages"), links: $("#panel-links") },
  search: $("#search"),
  searchClear: $("#search-clear"),
  countPages: $("#count-pages"),
  countLinks: $("#count-links"),
  pagesStatus: $("#pages-status"),
  pagesGrid: $("#pages-grid"),
  pagesEmpty: $("#pages-empty"),
  sort: $("#sort"),
  refresh: $("#refresh"),
  form: $("#add-form"),
  url: $("#link-url"),
  name: $("#link-name"),
  urlIcon: $("#url-icon"),
  urlError: $("#url-error"),
  linksBar: $("#links-bar"),
  linksMeta: $("#links-meta"),
  linkList: $("#link-list"),
  linksEmpty: $("#links-empty"),
  importBtn: $("#import-btn"),
  exportBtn: $("#export-btn"),
  importFile: $("#import-file"),
  themeBtn: $("#theme-toggle"),
  themeColor: $("#theme-color"),
  toasts: $("#toasts"),
  announcer: $("#announcer"),
  avatar: $("#avatar"),
  profileChip: $("#profile-chip"),
  profileName: $("#profile-name"),
  ql: {
    dialog: $("#quicklook"),
    title: $("#ql-title"),
    url: $("#ql-url"),
    open: $("#ql-open"),
    close: $("#ql-close"),
    stage: $("#ql-stage"),
    frame: $("#ql-frame"),
    sizes: $$("#quicklook [data-size]"),
  },
};

function announce(message) {
  els.announcer.textContent = "";
  requestAnimationFrame(() => (els.announcer.textContent = message));
}

/* ---------- Toasts ---------- */

function toast(message, { tone = "default", icon: iconName, action, onAction, duration = 3800 } = {}) {
  const el = document.createElement("div");
  el.className = `toast ${tone}`;
  el.innerHTML = `${iconName ? icon(iconName) : ""}<span class="toast-msg"></span>${
    action ? `<button type="button" class="toast-action">${esc(action)}</button>` : ""
  }`;
  el.querySelector(".toast-msg").textContent = message;

  let timer;
  const dismiss = () => {
    if (el.dataset.leaving) return;
    el.dataset.leaving = "1";
    clearTimeout(timer);
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 230);
  };
  const arm = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(dismiss, ms);
  };

  if (action) {
    el.querySelector(".toast-action").addEventListener("click", () => {
      onAction?.();
      dismiss();
    });
  }
  el.addEventListener("pointerenter", () => clearTimeout(timer));
  el.addEventListener("pointerleave", () => arm(1500));

  els.toasts.append(el);
  while (els.toasts.children.length > 3) els.toasts.firstElementChild.remove();
  arm(duration);
  return dismiss;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Link copied to clipboard", { tone: "success", icon: "check", duration: 2200 });
  } catch {
    toast("Couldn't copy. Your browser blocked clipboard access.", { tone: "danger", icon: "alert" });
  }
}

/* ---------- Theme ---------- */

const THEMES = ["system", "light", "dark"];
const THEME_ICONS = { system: "monitor", light: "sun", dark: "moon" };
const THEME_LABELS = { system: "Theme: match system", light: "Theme: light", dark: "Theme: dark" };

function currentTheme() {
  const saved = store.get(KEYS.theme, "system");
  return THEMES.includes(saved) ? saved : "system";
}

function applyTheme(mode) {
  if (mode === "system") delete els.root.dataset.theme;
  else els.root.dataset.theme = mode;
  els.themeBtn.querySelector("use").setAttribute("href", `#i-${THEME_ICONS[mode]}`);
  els.themeBtn.dataset.tip = THEME_LABELS[mode];
  els.themeBtn.setAttribute("aria-label", `${THEME_LABELS[mode]}. Click to change.`);
  syncThemeColor();
}

function syncThemeColor() {
  els.themeColor.setAttribute("content", getComputedStyle(document.body).backgroundColor || "#f4f3ee");
}

els.themeBtn.addEventListener("click", () => {
  const next = THEMES[(THEMES.indexOf(currentTheme()) + 1) % THEMES.length];
  store.set(KEYS.theme, next);
  const run = () => applyTheme(next);
  if (document.startViewTransition && !reduceMotion()) document.startViewTransition(run);
  else run();
  toast(THEME_LABELS[next], { icon: THEME_ICONS[next], duration: 1600 });
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncThemeColor);

/* ---------- Tabs ---------- */

function moveIndicator() {
  const active = els.tabs.find((tab) => tab.dataset.tab === state.tab);
  if (!active) return;
  els.indicator.style.width = `${active.offsetWidth}px`;
  els.indicator.style.transform = `translateX(${active.offsetLeft}px)`;
}

function setTab(tab, { focus = false, initial = false } = {}) {
  if (!TABS.includes(tab)) tab = "pages";
  const prev = state.tab;
  const changed = prev !== tab;
  state.tab = tab;

  for (const button of els.tabs) {
    const active = button.dataset.tab === tab;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    if (active && focus) button.focus();
  }
  for (const [name, panel] of Object.entries(els.panels)) panel.hidden = name !== tab;

  els.search.value = state.queries[tab];
  els.search.placeholder = tab === "pages" ? "Search apps…" : "Search links…";
  syncSearchClear();
  moveIndicator();

  if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);

  if (changed && !initial && !reduceMotion()) {
    const dir = TABS.indexOf(tab) > TABS.indexOf(prev) ? 1 : -1;
    els.panels[tab].animate(
      [{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: "none" }],
      { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
  }

  const animate = initial || changed;
  if (tab === "pages") renderPages({ animate });
  else renderLinks({ animate });

  // If you switch tabs from far down the page, jump back to the top of the new panel.
  const anchor = els.sentinel.offsetTop;
  if (changed && !initial && window.scrollY > anchor) {
    window.scrollTo({ top: anchor, behavior: reduceMotion() ? "auto" : "smooth" });
  }
}

els.tabs.forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));

els.tablist.addEventListener("keydown", (e) => {
  const i = TABS.indexOf(state.tab);
  const next = {
    ArrowRight: TABS[(i + 1) % TABS.length],
    ArrowLeft: TABS[(i - 1 + TABS.length) % TABS.length],
    Home: TABS[0],
    End: TABS[TABS.length - 1],
  }[e.key];
  if (next) {
    e.preventDefault();
    setTab(next, { focus: true });
  }
});

window.addEventListener("hashchange", () => {
  const tab = location.hash.slice(1);
  if (TABS.includes(tab) && tab !== state.tab) setTab(tab);
});

// Swipe left/right on touch screens to change tabs.
(() => {
  let start = null;
  const main = $("main");
  main.addEventListener(
    "touchstart",
    (e) => {
      const target = e.target;
      if (e.touches.length !== 1 || target.closest("input, textarea, select, .drag-handle, .edit-form")) {
        start = null;
        return;
      }
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, at: Date.now() };
    },
    { passive: true },
  );
  main.addEventListener(
    "touchend",
    (e) => {
      if (!start || drag) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 45 && Date.now() - start.at < 600) {
        const next = TABS[TABS.indexOf(state.tab) + (dx < 0 ? 1 : -1)];
        if (next) setTab(next);
      }
      start = null;
    },
    { passive: true },
  );
})();

/* ---------- Search ---------- */

function syncSearchClear() {
  els.searchClear.hidden = !els.search.value;
}

function rerenderCurrent() {
  if (state.tab === "pages") renderPages();
  else renderLinks();
}

function clearSearch() {
  els.search.value = "";
  state.queries[state.tab] = "";
  syncSearchClear();
  rerenderCurrent();
}

els.search.addEventListener("input", () => {
  state.queries[state.tab] = els.search.value;
  syncSearchClear();
  rerenderCurrent();
});

els.search.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    if (els.search.value) clearSearch();
    else els.search.blur();
  } else if (e.key === "Enter") {
    // Enter opens the first result.
    const first = els.panels[state.tab].querySelector(".stretched");
    if (first && els.search.value.trim()) first.click();
  }
});

els.searchClear.addEventListener("click", () => {
  clearSearch();
  els.search.focus();
});

document.addEventListener("keydown", (e) => {
  if (els.ql.dialog.open || e.defaultPrevented) return;
  const typing = e.target.closest?.("input, textarea, select, [contenteditable='true']");
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    els.search.focus();
    els.search.select();
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "/") {
    e.preventDefault();
    els.search.focus();
    els.search.select();
  } else if (e.key === "1" || e.key === "2") {
    setTab(TABS[Number(e.key) - 1]);
  }
});

/* ---------- Tab 1: GitHub Pages ---------- */

function normalizeRepo(r) {
  const owner = CTX.user.toLowerCase();
  const isUserSite = r.name.toLowerCase() === `${owner}.github.io`;
  return {
    name: r.name,
    title: prettify(r.name),
    url: isUserSite ? `https://${owner}.github.io/` : `https://${owner}.github.io/${r.name}/`,
    repoUrl: r.html_url || `https://github.com/${CTX.user}/${r.name}`,
    language: r.language || null,
    description: r.description || "",
    pushedAt: r.pushed_at,
    archived: Boolean(r.archived),
    isSelf: r.name.toLowerCase() === CTX.selfRepo.toLowerCase(),
  };
}

async function fetchPagesRepos() {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(CTX.user)}/repos?per_page=100&page=${page}&type=owner&sort=pushed`,
      { headers: { Accept: "application/vnd.github+json" } },
    );
    if (!res.ok) {
      const err = new Error(`GitHub returned ${res.status}`);
      if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
        err.rateLimited = true;
        err.resetAt = Number(res.headers.get("x-ratelimit-reset")) * 1000 || null;
      }
      if (res.status === 404) err.message = `No GitHub user called “${CTX.user}”`;
      throw err;
    }
    const batch = await res.json();
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all
    .filter((r) => r.has_pages)
    .map(({ name, language, description, pushed_at, html_url, archived }) => ({ name, language, description, pushed_at, html_url, archived }));
}

function describeError(err) {
  if (err?.rateLimited) {
    const at = err.resetAt ? new Date(err.resetAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;
    return at ? `GitHub's hourly limit was hit (resets at ${at})` : "GitHub's hourly limit was hit";
  }
  if (!navigator.onLine) return "you're offline";
  return err?.message && !/failed to fetch|load failed|networkerror/i.test(err.message) ? err.message : "GitHub couldn't be reached";
}

let reposInflight = null;
function loadRepos({ force = false } = {}) {
  if (reposInflight) return reposInflight;
  const fresh = state.reposSource !== "snapshot" && state.reposSyncedAt && Date.now() - state.reposSyncedAt < REPO_TTL;
  if (fresh && !force) return Promise.resolve();
  // Don't hammer GitHub (60 requests/hour without sign-in) after a failure.
  if (!force && state.lastAttemptAt && Date.now() - state.lastAttemptAt < 60_000) return Promise.resolve();
  state.lastAttemptAt = Date.now();

  const hadNothing = state.repos.length === 0;
  state.loading = true;
  els.refresh.classList.add("spinning");
  els.refresh.disabled = true;
  renderPagesStatus();
  if (hadNothing) renderPages();

  reposInflight = (async () => {
    try {
      const raw = await fetchPagesRepos();
      state.repos = raw.map(normalizeRepo);
      state.reposSource = "live";
      state.reposSyncedAt = Date.now();
      state.reposError = null;
      store.set(KEYS.repos, { user: CTX.user, at: state.reposSyncedAt, repos: raw });
      if (force) toast(`Up to date · ${plural(state.repos.length, "app")}`, { tone: "success", icon: "check", duration: 2200 });
    } catch (err) {
      state.reposError = describeError(err);
      if (!state.repos.length) {
        state.repos = SNAPSHOT.repos.map(normalizeRepo);
        state.reposSource = "snapshot";
        state.reposSyncedAt = Date.parse(SNAPSHOT.takenAt);
      }
      if (force) toast(`Couldn't refresh: ${state.reposError}`, { tone: "danger", icon: "alert" });
    } finally {
      state.loading = false;
      reposInflight = null;
      els.refresh.classList.remove("spinning");
      els.refresh.disabled = false;
      renderPages({ animate: hadNothing && state.tab === "pages" });
    }
  })();
  return reposInflight;
}

function renderPagesStatus() {
  const profile = `<a href="https://github.com/${esc(CTX.user)}" target="_blank" rel="noopener">github.com/${esc(CTX.user)}</a>`;
  let dot = "";
  let text;
  if (state.loading && !state.repos.length) {
    dot = "loading";
    text = `Fetching your sites from ${profile}…`;
  } else if (state.reposSource === "snapshot") {
    dot = "warn";
    text = `${esc(state.reposError || "GitHub couldn't be reached")}. Showing a saved list.`;
  } else if (state.reposError) {
    dot = "warn";
    text = `${esc(state.reposError)}. Showing the list from ${esc(timeAgo(state.reposSyncedAt))}.`;
  } else if (state.loading) {
    dot = "loading";
    text = `Checking ${profile} for changes…`;
  } else {
    text = `Live from ${profile} · synced ${esc(timeAgo(state.reposSyncedAt))}`;
  }
  els.pagesStatus.innerHTML = `<span class="dot ${dot}"></span><span>${text}</span>`;
}

const SORTERS = {
  updated: (a, b) => new Date(b.pushedAt) - new Date(a.pushedAt),
  name: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
  language: (a, b) => (a.language || "￿").localeCompare(b.language || "￿") || a.title.localeCompare(b.title),
};

function coverStyle(name) {
  const h = hash(name);
  const h1 = h % 360;
  const h2 = (h1 + 30 + ((h >>> 9) % 70)) % 360;
  const h3 = (h1 + 150 + ((h >>> 17) % 90)) % 360;
  const pos = (shift) => ((h >>> shift) % 100) + "%";
  return `--h1:${h1};--h2:${h2};--h3:${h3};--x1:${pos(2)};--y1:${pos(5)};--x2:${pos(11)};--y2:${pos(14)};--x3:${pos(20)};--y3:${pos(23)}`;
}

function repoCard(r, i, ts) {
  const host = r.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const langColor = LANG_COLORS[r.language] || "var(--text-3)";
  const badges = [
    r.isSelf ? `<span class="badge">You're here</span>` : "",
    r.archived ? `<span class="badge muted">Archived</span>` : "",
  ].join("");
  return `
    <article class="card" style="--i:${i};${coverStyle(r.name)}">
      <div class="cover" aria-hidden="true">
        <div class="cover-art"></div>
        <span class="monogram">${esc(initials(r.title))}</span>
        <span class="open-pill">Open ${icon("arrow-up-right")}</span>
      </div>
      <div class="card-body">
        <div class="card-title-row">
          <h3 class="card-title"><a class="stretched" href="${esc(r.url)}" target="_blank" rel="noopener">${hl(r.title, ts)}</a></h3>
          ${badges}
        </div>
        <p class="card-url">${hl(host, ts)}</p>
        ${r.description ? `<p class="card-desc">${hl(r.description, ts)}</p>` : ""}
      </div>
      <div class="card-foot">
        <div class="meta">
          ${r.language ? `<span class="lang"><i style="background:${langColor}"></i>${hl(r.language, ts)}</span>` : ""}
          ${r.pushedAt ? `<span class="when" title="Last updated ${esc(new Date(r.pushedAt).toLocaleString())}">${icon("clock")}<span>${esc(timeAgo(r.pushedAt))}</span></span>` : ""}
        </div>
        <div class="actions">
          <button class="icon-btn" type="button" data-action="preview" data-name="${esc(r.name)}" aria-label="Quick look at ${esc(r.title)}" data-tip="Quick look">${icon("eye")}</button>
          <button class="icon-btn" type="button" data-action="copy" data-url="${esc(r.url)}" aria-label="Copy link to ${esc(r.title)}" data-tip="Copy link">${icon("copy")}</button>
          <a class="icon-btn" href="${esc(r.repoUrl)}" target="_blank" rel="noopener" aria-label="Source code for ${esc(r.title)} on GitHub" data-tip="Source" data-tip-pos="end">${icon("code")}</a>
        </div>
      </div>
    </article>`;
}

const SKELETON = `
  <div class="card skeleton" aria-hidden="true">
    <div class="cover shimmer"></div>
    <div class="card-body"><div class="sk-line w70 shimmer"></div><div class="sk-line w45 shimmer"></div></div>
    <div class="card-foot"><div class="sk-line w30 shimmer"></div></div>
  </div>`;

const EMPTY_ART = `
  <svg class="art" viewBox="0 0 120 90" aria-hidden="true">
    <rect x="22" y="16" width="76" height="56" rx="12" fill="var(--accent-soft)" transform="rotate(-8 60 44)"/>
    <rect x="22" y="18" width="76" height="56" rx="12" fill="var(--surface)" stroke="var(--border-strong)"/>
    <rect x="32" y="30" width="34" height="7" rx="3.5" fill="var(--accent)" opacity=".75"/>
    <rect x="32" y="44" width="54" height="5" rx="2.5" fill="var(--border-strong)"/>
    <rect x="32" y="55" width="40" height="5" rx="2.5" fill="var(--border-strong)"/>
    <circle cx="96" cy="20" r="10" fill="var(--accent-2)" opacity=".85"/>
  </svg>`;

function renderPages({ animate = false } = {}) {
  els.countPages.textContent = state.repos.length ? state.repos.length : "";
  renderPagesStatus();

  if (state.loading && !state.repos.length) {
    els.pagesGrid.classList.remove("animate");
    els.pagesGrid.setAttribute("aria-busy", "true");
    els.pagesGrid.innerHTML = SKELETON.repeat(6);
    els.pagesEmpty.hidden = true;
    requestAnimationFrame(moveIndicator);
    return;
  }
  els.pagesGrid.removeAttribute("aria-busy");

  const ts = terms(state.queries.pages);
  const list = state.repos
    .filter((r) => matches(`${r.title} ${r.name} ${r.language || ""} ${r.description}`, ts))
    .sort(SORTERS[state.sort] || SORTERS.updated);

  els.pagesGrid.classList.toggle("animate", animate && !reduceMotion());
  els.pagesGrid.innerHTML = list.map((r, i) => repoCard(r, i, ts)).join("");

  if (!list.length) {
    els.pagesEmpty.hidden = false;
    els.pagesEmpty.innerHTML = ts.length
      ? `${EMPTY_ART}<h3>No apps match “${esc(state.queries.pages.trim())}”</h3><p>Try another word, or clear the search to see everything.</p>
         <button class="btn ghost sm" type="button" data-action="clear-search">${icon("x")}<span>Clear search</span></button>`
      : `${EMPTY_ART}<h3>No GitHub Pages sites yet</h3><p>When a repo on <strong>@${esc(CTX.user)}</strong> has GitHub Pages turned on, it shows up here automatically.</p>`;
  } else {
    els.pagesEmpty.hidden = true;
  }
  requestAnimationFrame(moveIndicator);
}

els.pagesGrid.addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (!button) return;
  if (button.dataset.action === "preview") openQuickLook(state.repos.find((r) => r.name === button.dataset.name));
  if (button.dataset.action === "copy") copyText(button.dataset.url);
});

els.sort.value = SORTERS[state.sort] ? state.sort : "updated";
els.sort.addEventListener("change", () => {
  state.sort = els.sort.value;
  store.set(KEYS.sort, state.sort);
  renderPages({ animate: true });
});

els.refresh.addEventListener("click", () => loadRepos({ force: true }));

/* ---------- Quick look ---------- */

function openQuickLook(repo) {
  if (!repo) return;
  const { ql } = els;
  ql.title.textContent = repo.title;
  ql.url.textContent = repo.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  ql.url.href = repo.url;
  ql.open.href = repo.url;
  ql.stage.classList.add("loading");
  ql.frame.src = repo.url;
  ql.dialog.classList.remove("closing");
  ql.dialog.showModal();
}

function closeQuickLook() {
  const { dialog } = els.ql;
  if (!dialog.open || dialog.classList.contains("closing")) return;
  if (reduceMotion()) {
    dialog.close();
    return;
  }
  dialog.classList.add("closing");
  const done = () => {
    dialog.classList.remove("closing");
    dialog.close();
  };
  dialog.addEventListener("animationend", done, { once: true });
  setTimeout(() => dialog.open && done(), 300);
}

function setPreviewSize(size) {
  els.ql.stage.dataset.size = size;
  els.ql.sizes.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.size === size)));
}

els.ql.frame.addEventListener("load", () => els.ql.stage.classList.remove("loading"));
els.ql.close.addEventListener("click", closeQuickLook);
els.ql.sizes.forEach((b) => b.addEventListener("click", () => setPreviewSize(b.dataset.size)));
els.ql.dialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  closeQuickLook();
});
els.ql.dialog.addEventListener("click", (e) => {
  if (e.target === els.ql.dialog) closeQuickLook();
});
els.ql.dialog.addEventListener("close", () => {
  els.ql.frame.removeAttribute("src");
  setPreviewSize("desktop");
});

/* ---------- Tab 2: My Links ---------- */

function linkRow(l, i, ts) {
  const { hostname, display } = urlParts(l.url);
  const hue = hash(hostname || l.url) % 360;
  return `
    <li class="link-item" data-id="${esc(l.id)}" style="--i:${i};--h:${hue}">
      <button class="drag-handle" type="button" aria-label="Reorder ${esc(l.name)}. Use the up and down arrow keys.">${icon("grip")}</button>
      <span class="favicon" aria-hidden="true">
        <span>${esc(firstGlyph(l.name || hostname))}</span>
        ${hostname ? `<img src="${esc(faviconUrl(hostname))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
      </span>
      <div class="link-text">
        <a class="link-name stretched" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.url)}">${hl(l.name, ts)}</a>
        <span class="link-url">${hl(display, ts)}</span>
      </div>
      <div class="link-actions">
        <button class="icon-btn" type="button" data-action="copy" aria-label="Copy ${esc(l.name)} link" data-tip="Copy link">${icon("copy")}</button>
        <button class="icon-btn" type="button" data-action="edit" aria-label="Edit ${esc(l.name)}" data-tip="Edit">${icon("pencil")}</button>
        <button class="icon-btn danger" type="button" data-action="delete" aria-label="Delete ${esc(l.name)}" data-tip="Delete" data-tip-pos="end">${icon("trash")}</button>
        <span class="open-hint" aria-hidden="true">${icon("arrow-up-right")}</span>
      </div>
    </li>`;
}

function linkEditRow(l) {
  return `
    <li class="link-item editing" data-id="${esc(l.id)}">
      <form class="edit-form" data-edit="${esc(l.id)}" novalidate autocomplete="off">
        <input class="input sm" name="name" type="text" value="${esc(l.name)}" aria-label="Name" placeholder="Name" maxlength="120">
        <input class="input sm" name="url" type="text" inputmode="url" value="${esc(l.url)}" aria-label="URL" placeholder="https://…">
        <div class="edit-actions">
          <button class="btn ghost sm" type="button" data-action="cancel-edit">Cancel</button>
          <button class="btn primary sm" type="submit">${icon("check")}<span>Save</span></button>
        </div>
      </form>
    </li>`;
}

const itemEl = (id) => els.linkList.querySelector(`[data-id="${CSS.escape(id)}"]`);

function renderLinks({ animate = false, highlightId = null, isNew = false, focusEdit = true } = {}) {
  const total = state.links.length;
  els.countLinks.textContent = total ? total : "";

  const ts = terms(state.queries.links);
  const list = state.links.filter((l) => matches(`${l.name} ${l.url}`, ts));

  els.linkList.classList.toggle("searching", ts.length > 0);
  els.linkList.classList.toggle("single", total < 2);
  els.linkList.classList.toggle("animate", animate && !reduceMotion());
  els.linkList.innerHTML = list.map((l, i) => (l.id === state.editingId ? linkEditRow(l) : linkRow(l, i, ts))).join("");

  els.linksBar.hidden = total === 0;
  els.linksMeta.textContent = ts.length
    ? `${list.length} of ${plural(total, "link")}`
    : total > 1
      ? `${plural(total, "link")} · drag to reorder`
      : plural(total, "link");

  if (!total) {
    els.linksEmpty.hidden = false;
    els.linksEmpty.innerHTML = `${EMPTY_ART}<h3>No links yet</h3>
      <p>Add a URL above and give it a name. Everything you save stays right here, ready to open in one tap.</p>
      <button class="btn ghost sm" type="button" data-action="import">${icon("upload")}<span>Import a saved list</span></button>`;
  } else if (!list.length) {
    els.linksEmpty.hidden = false;
    els.linksEmpty.innerHTML = `${EMPTY_ART}<h3>No links match “${esc(state.queries.links.trim())}”</h3>
      <p>Try a different word or clear the search.</p>
      <button class="btn ghost sm" type="button" data-action="clear-search">${icon("x")}<span>Clear search</span></button>`;
  } else {
    els.linksEmpty.hidden = true;
  }

  if (highlightId) {
    const el = itemEl(highlightId);
    if (el) {
      el.classList.add(isNew ? "is-new" : "flash");
      el.addEventListener("animationend", () => el.classList.remove("is-new", "flash"), { once: true });
      const r = el.getBoundingClientRect();
      if (r.top < 140 || r.bottom > innerHeight) el.scrollIntoView({ block: "center", behavior: reduceMotion() ? "auto" : "smooth" });
    }
  }
  if (state.editingId && focusEdit) {
    const input = itemEl(state.editingId)?.querySelector('[name="name"]');
    input?.focus();
    input?.select();
  }
  requestAnimationFrame(moveIndicator);
}

/* Add form */

function setUrlError(message) {
  els.urlError.textContent = message;
  els.url.setAttribute("aria-invalid", message ? "true" : "false");
  if (message && !reduceMotion()) {
    els.url.animate(
      [{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }],
      { duration: 320, easing: "ease-out" },
    );
  }
}

let previewTimer;
function updateUrlPreview() {
  const url = parseUrl(els.url.value);
  els.name.placeholder = url ? suggestName(url) : "What should it be called?";
  const hostname = url ? new URL(url).hostname : "";
  if (els.urlIcon.dataset.host === hostname) return;
  els.urlIcon.dataset.host = hostname;
  if (!hostname) {
    els.urlIcon.innerHTML = icon("link");
    return;
  }
  const img = new Image();
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  img.onload = () => {
    if (els.urlIcon.dataset.host === hostname && img.naturalWidth > 16) els.urlIcon.replaceChildren(img);
  };
  img.src = faviconUrl(hostname);
}

els.url.addEventListener("input", () => {
  if (els.urlError.textContent) setUrlError("");
  clearTimeout(previewTimer);
  previewTimer = setTimeout(updateUrlPreview, 280);
});
els.url.addEventListener("paste", () => setTimeout(updateUrlPreview, 0));

// Enter in the URL field jumps to the name field first (unless a name is already filled in).
els.url.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !els.name.value.trim() && parseUrl(els.url.value)) {
    e.preventDefault();
    updateUrlPreview();
    els.name.focus();
  }
});

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const url = parseUrl(els.url.value);
  if (!url) {
    setUrlError(els.url.value.trim() ? "That doesn't look like a web address. Try something like example.com" : "Paste or type a URL first.");
    els.url.focus();
    return;
  }
  const existing = state.links.find((l) => sameUrl(l.url, url));
  if (existing) {
    if (state.queries.links) clearSearch();
    renderLinks({ highlightId: existing.id });
    toast(`Already saved as “${existing.name}”`, { icon: "bookmark" });
    return;
  }

  const link = { id: uid(), name: els.name.value.trim() || suggestName(url), url, addedAt: Date.now() };
  state.links.unshift(link);
  saveLinks();

  els.form.reset();
  setUrlError("");
  updateUrlPreview();
  if (state.queries.links) {
    state.queries.links = "";
    els.search.value = "";
    syncSearchClear();
  }
  renderLinks({ highlightId: link.id, isNew: true });
  els.url.focus();
  toast(`Added “${link.name}”`, { tone: "success", icon: "check", duration: 2600 });
});

/* List actions */

function deleteLink(id) {
  const index = state.links.findIndex((l) => l.id === id);
  if (index < 0) return;
  const [removed] = state.links.splice(index, 1);
  saveLinks();

  const restore = () => {
    if (state.links.some((l) => l.id === removed.id)) return;
    state.links.splice(Math.min(index, state.links.length), 0, removed);
    saveLinks();
    renderLinks({ highlightId: removed.id });
  };

  const el = itemEl(id);
  if (el && !reduceMotion()) {
    const h = el.offsetHeight;
    el.style.overflow = "hidden";
    el.style.pointerEvents = "none";
    el.animate(
      [
        { height: `${h}px`, opacity: 1, transform: "none" },
        { height: `${h}px`, opacity: 0, transform: "translateX(28px)", offset: 0.55 },
        { height: "0px", opacity: 0, paddingTop: 0, paddingBottom: 0, marginBottom: "-8px", borderWidth: 0, transform: "translateX(28px)" },
      ],
      { duration: 340, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" },
    ).finished.then(() => renderLinks(), () => renderLinks());
  } else {
    renderLinks();
  }

  toast(`Deleted “${removed.name}”`, { icon: "trash", action: "Undo", onAction: restore, duration: 6000 });
}

function saveEdit(form) {
  const id = form.dataset.edit;
  const link = state.links.find((l) => l.id === id);
  if (!link) return;
  const urlInput = form.querySelector('[name="url"]');
  const nameInput = form.querySelector('[name="name"]');
  const url = parseUrl(urlInput.value);
  if (!url) {
    urlInput.setAttribute("aria-invalid", "true");
    urlInput.focus();
    toast("That doesn't look like a web address", { tone: "danger", icon: "alert" });
    return;
  }
  const clash = state.links.find((l) => l.id !== id && sameUrl(l.url, url));
  if (clash) {
    urlInput.setAttribute("aria-invalid", "true");
    urlInput.focus();
    toast(`That URL is already saved as “${clash.name}”`, { tone: "danger", icon: "alert" });
    return;
  }
  link.url = url;
  link.name = nameInput.value.trim() || suggestName(url);
  state.editingId = null;
  saveLinks();
  renderLinks({ highlightId: id });
  itemEl(id)?.querySelector('[data-action="edit"]')?.focus({ preventScroll: true });
  toast("Changes saved", { tone: "success", icon: "check", duration: 2000 });
}

function cancelEdit() {
  const id = state.editingId;
  state.editingId = null;
  renderLinks();
  if (id) itemEl(id)?.querySelector('[data-action="edit"]')?.focus({ preventScroll: true });
}

els.linkList.addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (!button) return;
  const id = button.closest(".link-item")?.dataset.id;
  const link = state.links.find((l) => l.id === id);
  switch (button.dataset.action) {
    case "copy":
      if (link) copyText(link.url);
      break;
    case "edit":
      state.editingId = id;
      renderLinks();
      break;
    case "delete":
      deleteLink(id);
      break;
    case "cancel-edit":
      cancelEdit();
      break;
  }
});

els.linkList.addEventListener("submit", (e) => {
  const form = e.target.closest(".edit-form");
  if (!form) return;
  e.preventDefault();
  saveEdit(form);
});

els.linkList.addEventListener("input", (e) => {
  if (e.target.matches(".edit-form .input")) e.target.removeAttribute("aria-invalid");
});

els.linkList.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && e.target.closest(".edit-form")) {
    e.preventDefault();
    cancelEdit();
    return;
  }
  // Keyboard reordering from the drag handle.
  const handle = e.target.closest(".drag-handle");
  if (handle && (e.key === "ArrowUp" || e.key === "ArrowDown") && !terms(state.queries.links).length) {
    e.preventDefault();
    const id = handle.closest(".link-item").dataset.id;
    const i = state.links.findIndex((l) => l.id === id);
    const j = i + (e.key === "ArrowUp" ? -1 : 1);
    if (j < 0 || j >= state.links.length) return;
    [state.links[i], state.links[j]] = [state.links[j], state.links[i]];
    saveLinks();
    renderLinks();
    itemEl(id)?.querySelector(".drag-handle")?.focus();
    announce(`Moved to position ${j + 1} of ${state.links.length}`);
  }
});

// Favicons: show the real icon once it loads, keep the letter tile otherwise.
els.linkList.addEventListener(
  "load",
  (e) => {
    const img = e.target;
    if (img.tagName === "IMG" && img.naturalWidth > 16) img.parentElement.classList.add("has-icon");
  },
  true,
);
els.linkList.addEventListener(
  "error",
  (e) => {
    if (e.target.tagName === "IMG") e.target.remove();
  },
  true,
);

/* Drag to reorder (mouse + touch via pointer events) */

let drag = null;

els.linkList.addEventListener("pointerdown", (e) => {
  const handle = e.target.closest(".drag-handle");
  if (!handle || e.button !== 0 || drag || state.editingId || terms(state.queries.links).length) return;
  const items = [...els.linkList.children];
  if (items.length < 2) return;
  e.preventDefault();

  const item = handle.closest(".link-item");
  const index = items.indexOf(item);
  const gap = parseFloat(getComputedStyle(els.linkList).rowGap) || 0;
  const rects = items.map((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top + window.scrollY, height: r.height };
  });

  drag = { handle, item, items, index, target: index, rects, gap, pointerId: e.pointerId, startY: e.clientY + window.scrollY, pointerY: e.clientY };
  handle.setPointerCapture(e.pointerId);
  item.classList.add("dragging");
  els.linkList.classList.add("is-dragging");
  document.body.style.cursor = "grabbing";
  drag.raf = requestAnimationFrame(autoScroll);
});

function updateDrag() {
  const { rects, index, item, gap } = drag;
  const self = rects[index];
  const first = rects[0];
  const last = rects[rects.length - 1];
  let dy = drag.pointerY + window.scrollY - drag.startY;
  dy = Math.max(first.top - self.top - 10, Math.min(last.top + last.height - (self.top + self.height) + 10, dy));
  item.style.transform = `translateY(${dy}px) scale(1.015)`;

  const center = self.top + self.height / 2 + dy;
  let target = 0;
  rects.forEach((r, i) => {
    if (i !== index && center > r.top + r.height / 2) target++;
  });
  if (target === drag.target) return;
  drag.target = target;
  const step = self.height + gap;
  drag.items.forEach((el, i) => {
    if (i === index) return;
    let shift = 0;
    if (index < target && i > index && i <= target) shift = -step;
    if (index > target && i < index && i >= target) shift = step;
    el.style.transform = shift ? `translateY(${shift}px)` : "";
  });
}

function autoScroll() {
  if (!drag) return;
  const edgeTop = els.controls.getBoundingClientRect().bottom + 40;
  const edgeBottom = innerHeight - 60;
  let v = 0;
  if (drag.pointerY < edgeTop) v = -Math.min(18, Math.ceil((edgeTop - drag.pointerY) / 5));
  else if (drag.pointerY > edgeBottom) v = Math.min(18, Math.ceil((drag.pointerY - edgeBottom) / 5));
  if (v) {
    window.scrollBy(0, v);
    updateDrag();
  }
  drag.raf = requestAnimationFrame(autoScroll);
}

els.linkList.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  drag.pointerY = e.clientY;
  updateDrag();
});

function endDrag(e) {
  if (!drag || (e && e.pointerId !== drag.pointerId)) return;
  const { item, index, target, rects, gap } = drag;
  cancelAnimationFrame(drag.raf);
  drag = null;
  document.body.style.cursor = "";

  const finish = () => {
    els.linkList.classList.remove("is-dragging");
    if (target !== index) {
      const [moved] = state.links.splice(index, 1);
      state.links.splice(target, 0, moved);
      saveLinks();
      announce(`Moved to position ${target + 1} of ${state.links.length}`);
    }
    renderLinks();
  };

  if (target === index) {
    // Dropped where it started: just tidy up, no re-render (keeps focus).
    els.linkList.classList.remove("is-dragging");
    item.classList.remove("dragging");
    item.style.transform = "";
    return;
  }
  if (reduceMotion()) {
    finish();
    return;
  }
  // Glide the dragged row into its new slot, then commit.
  let offset = 0;
  if (target > index) for (let i = index + 1; i <= target; i++) offset += rects[i].height + gap;
  else for (let i = target; i < index; i++) offset -= rects[i].height + gap;
  item.classList.remove("dragging");
  item.classList.add("dropping");
  item.style.transform = `translateY(${offset}px)`;
  setTimeout(finish, 200);
}

els.linkList.addEventListener("pointerup", endDrag);
els.linkList.addEventListener("pointercancel", endDrag);
els.linkList.addEventListener("lostpointercapture", endDrag);

/* Import / export */

function exportLinks() {
  if (!state.links.length) return;
  const data = {
    app: "come-together",
    version: 1,
    exportedAt: new Date().toISOString(),
    links: state.links.map(({ name, url, addedAt }) => ({ name, url, addedAt })),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `come-together-links-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Exported ${plural(state.links.length, "link")}`, { tone: "success", icon: "download" });
}

async function importLinks(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast("That file isn't valid JSON", { tone: "danger", icon: "alert" });
    return;
  }
  const incoming = Array.isArray(data) ? data : data?.links;
  if (!Array.isArray(incoming)) {
    toast("No links found in that file", { tone: "danger", icon: "alert" });
    return;
  }
  let added = 0;
  let skipped = 0;
  for (const item of incoming) {
    const url = parseUrl(typeof item === "string" ? item : item?.url);
    if (!url || state.links.some((l) => sameUrl(l.url, url))) {
      skipped++;
      continue;
    }
    const name = typeof item === "object" && item?.name ? String(item.name).trim().slice(0, 120) : "";
    state.links.push({ id: uid(), name: name || suggestName(url), url, addedAt: Number(item?.addedAt) || Date.now() });
    added++;
  }
  saveLinks();
  renderLinks({ animate: true });
  toast(`Imported ${plural(added, "link")}${skipped ? ` · skipped ${skipped}` : ""}`, { tone: added ? "success" : "default", icon: "upload" });
}

els.exportBtn.addEventListener("click", exportLinks);
els.importBtn.addEventListener("click", () => els.importFile.click());
els.importFile.addEventListener("change", () => {
  const file = els.importFile.files?.[0];
  if (file) importLinks(file);
  els.importFile.value = "";
});

/* Shared empty-state buttons */

document.addEventListener("click", (e) => {
  const button = e.target.closest(".empty [data-action]");
  if (!button) return;
  if (button.dataset.action === "clear-search") {
    clearSearch();
    els.search.focus();
  } else if (button.dataset.action === "import") {
    els.importFile.click();
  }
});

// Keep several open tabs of this page in sync.
window.addEventListener("storage", (e) => {
  if (e.key === KEYS.links) {
    state.links = loadLinks();
    if (state.editingId && !state.links.some((l) => l.id === state.editingId)) state.editingId = null;
    renderLinks({ focusEdit: false });
  }
});

/* ---------- Sticky bar & boot ---------- */

new IntersectionObserver(([entry]) => els.controls.classList.toggle("stuck", !entry.isIntersecting)).observe(els.sentinel);

function boot() {
  applyTheme(currentTheme());

  els.profileChip.href = `https://github.com/${CTX.user}`;
  els.profileName.textContent = `@${CTX.user}`;
  els.avatar.src = `https://github.com/${encodeURIComponent(CTX.user)}.png?size=64`;
  els.avatar.addEventListener("error", () => els.avatar.remove(), { once: true });

  const initialTab = location.hash.slice(1);
  renderLinks();
  setTab(TABS.includes(initialTab) ? initialTab : "pages", { initial: true });
  if (state.tab !== "pages") renderPages();

  loadRepos();

  addEventListener("resize", moveIndicator);
  document.fonts?.ready.then(moveIndicator);
  requestAnimationFrame(() => requestAnimationFrame(() => els.root.classList.add("ready")));

  setInterval(renderPagesStatus, 60_000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadRepos();
  });
}

boot();
