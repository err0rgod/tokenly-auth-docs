import { renderPage } from "./markdown.js";

import architectureMd from "../docs/architecture.md?raw";
import exceptionsMd from "../docs/exceptions.md?raw";
import indexMd from "../docs/index.md?raw";
import jwtMd from "../docs/jwt.md?raw";
import middlewareMd from "../docs/middleware.md?raw";
import migrationMd from "../docs/migration.md?raw";
import otpMd from "../docs/otp.md?raw";
import passwordsMd from "../docs/passwords.md?raw";
import rateLimitingMd from "../docs/rate-limiting.md?raw";
import refreshRotationMd from "../docs/refresh-rotation.md?raw";
import storageMd from "../docs/storage.md?raw";
import validatorsMd from "../docs/validators.md?raw";

// Page registry. docs/*.md is the single source of truth for content;
// this list only adds routing + navigation metadata.
const pages = [
  {
    id: "home",
    section: "Start",
    title: "Overview",
    summary: "Database-agnostic authentication primitives for Python: hashing, JWTs, refresh rotation, rate limiting, validation, and OTP.",
    markdown: indexMd,
  },
  {
    id: "migration",
    section: "Start",
    title: "Migration: 1.x to 2.0.0",
    summary: "Rename table, deprecated aliases, and the step-by-step upgrade path from the 1.x API.",
    markdown: migrationMd,
  },
  {
    id: "passwords",
    section: "Guides",
    title: "Passwords",
    summary: "Argon2id hashing, verification, resets, and transparent rehash upgrades.",
    markdown: passwordsMd,
  },
  {
    id: "jwt",
    section: "Guides",
    title: "JWT",
    summary: "Signed access tokens with claims, scopes, roles, and a revocation callback.",
    markdown: jwtMd,
  },
  {
    id: "refresh-rotation",
    section: "Guides",
    title: "Refresh rotation",
    summary: "Rotate-on-every-use refresh sessions with theft detection.",
    markdown: refreshRotationMd,
  },
  {
    id: "rate-limiting",
    section: "Guides",
    title: "Rate limiting",
    summary: "Storage-agnostic counters with real X-RateLimit-* headers.",
    markdown: rateLimitingMd,
  },
  {
    id: "middleware",
    section: "Guides",
    title: "Middleware",
    summary: "require_auth and framework-neutral bearer-token extraction.",
    markdown: middlewareMd,
  },
  {
    id: "validators",
    section: "Guides",
    title: "Validators",
    summary: "Configurable password and username policies.",
    markdown: validatorsMd,
  },
  {
    id: "otp",
    section: "Guides",
    title: "OTP",
    summary: "One-time passwords with TTL and attempt lockout.",
    markdown: otpMd,
  },
  {
    id: "exceptions",
    section: "Reference",
    title: "Exceptions",
    summary: "The typed error hierarchy rooted at TokenlyError.",
    markdown: exceptionsMd,
  },
  {
    id: "storage",
    section: "Reference",
    title: "Storage",
    summary: "PEP 544 protocols for plugging in your own backends.",
    markdown: storageMd,
  },
  {
    id: "architecture",
    section: "Reference",
    title: "Architecture",
    summary: "The database-agnostic philosophy and security model.",
    markdown: architectureMd,
  },
];

const nav = document.querySelector("#primaryNav");
const tocNav = document.querySelector("#tocNav");
const content = document.querySelector("#content");
const sidebar = document.querySelector("#sidebar");
const menuButton = document.querySelector("#menuButton");
const searchTrigger = document.querySelector("#searchTrigger");
const searchDialog = document.querySelector("#searchDialog");
const searchInput = document.querySelector("#searchInput");
const searchResults = document.querySelector("#searchResults");
const themeToggle = document.querySelector("#themeToggle");
const themeLabel = document.querySelector("#themeLabel");

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function htmlToText(html) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// Render every page once at startup.
for (const page of pages) {
  const { html, headings } = renderPage(page.markdown);
  page.html = html;
  page.headings = headings;
  page.plainText = htmlToText(html);
}

function renderNav() {
  const sections = new Map();
  for (const page of pages) {
    if (!sections.has(page.section)) sections.set(page.section, []);
    sections.get(page.section).push(page);
  }
  nav.innerHTML = [...sections.entries()]
    .map(
      ([section, entries]) => `
      <section class="nav-section">
        <p>${escapeHtml(section)}</p>
        ${entries
          .map(
            (page) =>
              `<a href="#${page.id}" data-doc-id="${page.id}">${escapeHtml(page.title)}</a>`,
          )
          .join("")}
      </section>`,
    )
    .join("");
}

function parseHash() {
  let raw;
  try {
    raw = decodeURIComponent(window.location.hash.replace(/^#/, ""));
  } catch {
    // Malformed percent-encoding (e.g. "#%"): serve the home page instead
    // of throwing and killing the startup route or hashchange event.
    return { pageId: "", anchor: "" };
  }
  const slash = raw.indexOf("/");
  if (slash === -1) return { pageId: raw, anchor: "" };
  return { pageId: raw.slice(0, slash), anchor: raw.slice(slash + 1) };
}

let currentPage = null;

function route() {
  const { pageId, anchor } = parseHash();
  let page = pages.find((entry) => entry.id === pageId);
  if (!page) {
    // A bare #heading-id hash scrolls within the current page when possible.
    if (currentPage && pageId && document.getElementById(pageId)) {
      scrollToHeading(pageId);
      return;
    }
    page = pages[0];
  }
  const changed = !currentPage || currentPage.id !== page.id;
  if (changed) renderPageContent(page);
  if (anchor) {
    scrollToHeading(anchor);
  } else if (changed) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

function scrollToHeading(id) {
  requestAnimationFrame(() => {
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  });
}

function renderPageContent(page) {
  currentPage = page;
  document.title = `${page.title} | Tokenly Auth Docs`;
  content.innerHTML = `<article class="doc-page${page.id === "home" ? " landing" : ""}">${page.html}</article>`;
  if (page.id === "home") decorateLanding();
  enhanceTables();
  enhanceCodeBlocks();
  updateActiveNav(page.id);
  renderToc(page);
  content.focus({ preventScroll: true });
  sidebar.classList.remove("is-open");
  menuButton.setAttribute("aria-expanded", "false");
}

// Landing-page enhancements: content stays in docs/index.md, this only adds
// the classes the stylesheet needs for the hero and feature grid.
function decorateLanding() {
  const article = content.querySelector(".doc-page");
  const lead = article.querySelector("h1 + p");
  if (lead) lead.classList.add("lead");
  article.querySelectorAll("ul").forEach((list) => {
    if (list.textContent.includes("Pure functions")) {
      list.classList.add("feature-grid");
    }
  });
}

function updateActiveNav(id) {
  document.querySelectorAll("[data-doc-id]").forEach((link) => {
    link.classList.toggle("is-active", link.dataset.docId === id);
  });
}

function renderToc(page) {
  const entries = page.headings.filter((heading) => heading.level === 2 || heading.level === 3);
  tocNav.innerHTML = entries
    .map(
      (heading) =>
        `<a class="toc-h${heading.level}" href="#${page.id}/${heading.id}">${escapeHtml(heading.text)}</a>`,
    )
    .join("");
}

function enhanceTables() {
  content.querySelectorAll("table").forEach((table) => {
    const wrapper = document.createElement("div");
    wrapper.className = "table-scroll";
    table.replaceWith(wrapper);
    wrapper.append(table);
  });
}

// navigator.clipboard only exists in secure contexts; over plain HTTP
// (e.g. previewing the build on a LAN IP) fall back to selection +
// execCommand. Returns whether the copy succeeded.
async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Permission denied or similar: fall through to the legacy path.
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "absolute";
  textarea.style.left = "-9999px";
  document.body.append(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  textarea.remove();
  return copied;
}

function enhanceCodeBlocks() {
  content.querySelectorAll("pre").forEach((pre) => {
    const wrapper = document.createElement("div");
    wrapper.className = "code-block";
    pre.replaceWith(wrapper);
    wrapper.append(pre);
    const button = document.createElement("button");
    button.className = "copy-code";
    button.type = "button";
    button.textContent = "Copy";
    button.addEventListener("click", async () => {
      const copied = await copyText(pre.querySelector("code").innerText);
      button.textContent = copied ? "Copied" : "Copy failed";
      window.setTimeout(() => {
        button.textContent = "Copy";
      }, 1200);
    });
    wrapper.append(button);
  });
}

function openSearch() {
  searchDialog.showModal();
  searchInput.value = "";
  renderSearchResults("");
  searchInput.focus();
}

let searchHighlightIndex = -1;

function searchHits() {
  return [...searchResults.querySelectorAll("[data-search-hit]")];
}

function highlightSearchResult(index) {
  const hits = searchHits();
  searchHighlightIndex = hits.length > 0 ? (index + hits.length) % hits.length : -1;
  hits.forEach((hit, position) => {
    hit.classList.toggle("is-highlighted", position === searchHighlightIndex);
  });
  if (searchHighlightIndex >= 0) hits[searchHighlightIndex].scrollIntoView({ block: "nearest" });
}

function renderSearchResults(query) {
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? pages.filter((page) => `${page.title} ${page.summary} ${page.plainText}`.toLowerCase().includes(needle))
    : pages;

  searchResults.innerHTML =
    matches
      .map(
        (page) => `
      <a href="#${page.id}" data-search-hit>
        <strong>${escapeHtml(page.title)}</strong>
        <span>${escapeHtml(page.summary)}</span>
      </a>`,
      )
      .join("") || `<p class="empty-state">No matching docs found.</p>`;
  highlightSearchResult(matches.length > 0 ? 0 : -1);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("docs-theme", theme);
  themeLabel.textContent = theme === "dark" ? "Light" : "Dark";
}

function initTheme() {
  const saved = localStorage.getItem("docs-theme");
  const preferred = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  applyTheme(saved || preferred);
}

menuButton.addEventListener("click", () => {
  const nextState = !sidebar.classList.contains("is-open");
  sidebar.classList.toggle("is-open", nextState);
  menuButton.setAttribute("aria-expanded", String(nextState));
});

searchTrigger.addEventListener("click", openSearch);
searchInput.addEventListener("input", (event) => renderSearchResults(event.target.value));
searchInput.addEventListener("keydown", (event) => {
  const hits = searchHits();
  if (event.key === "ArrowDown") {
    event.preventDefault();
    highlightSearchResult(searchHighlightIndex + 1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    highlightSearchResult(searchHighlightIndex - 1);
  } else if (event.key === "Enter") {
    // The input sits in a method="dialog" form: stop the submit (which
    // would just close the dialog) and open the highlighted result.
    event.preventDefault();
    (hits[searchHighlightIndex] ?? hits[0])?.click();
  }
});
searchResults.addEventListener("click", (event) => {
  const hit = event.target.closest("[data-search-hit]");
  if (hit) searchDialog.close();
});

themeToggle.addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !event.ctrlKey && !event.metaKey && document.activeElement.tagName !== "INPUT") {
    event.preventDefault();
    openSearch();
  }
});

window.addEventListener("hashchange", route);

renderNav();
initTheme();
route();
