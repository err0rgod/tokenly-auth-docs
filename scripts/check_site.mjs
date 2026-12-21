#!/usr/bin/env node
/**
 * Content-level verification for the docs site.
 *
 * Renders every docs/*.md page through the production pipeline
 * (src/markdown.js) and asserts:
 *   a) every page renders non-empty HTML with at least one heading;
 *   b) every link to a local page resolves to a page in the registry;
 *   c) every anchor (in-page or cross-page) resolves to a heading id;
 *   d) no legacy 1.x identifiers appear in any rendered page except
 *      migration.md (where the rename table lives).
 *
 * Run with: node scripts/check_site.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderPage, slugify } from "../src/markdown.js";

const docsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "docs");

// Mirrors the page registry in src/main.js: markdown file -> page id.
const REGISTRY = new Map([
  ["index.md", "home"],
  ["migration.md", "migration"],
  ["passwords.md", "passwords"],
  ["jwt.md", "jwt"],
  ["refresh-rotation.md", "refresh-rotation"],
  ["rate-limiting.md", "rate-limiting"],
  ["middleware.md", "middleware"],
  ["validators.md", "validators"],
  ["otp.md", "otp"],
  ["exceptions.md", "exceptions"],
  ["storage.md", "storage"],
  ["architecture.md", "architecture"],
]);

const PAGE_IDS = new Set(REGISTRY.values());
const LEGACY_ALLOWED_FILE = "migration.md";
const LEGACY_IDENTIFIERS = [
  "verifyPassword",
  "resetPassword",
  "jwtHandler",
  "createJwt",
  "verifyJwt",
  "isBlacklisted",
  "maxRequests",
  "Security[",
  "FastAPI-Auth",
];

const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

// Slug sanity checks: the anchors other pages link to must keep this shape.
check(slugify("create_jwt") === "create_jwt", `slugify broke underscores: ${slugify("create_jwt")}`);
check(slugify("Refresh tokens") === "refresh-tokens", `slugify broke spaces: ${slugify("Refresh tokens")}`);

// Render every markdown file in docs/ through the production pipeline.
const pages = new Map();
const files = readdirSync(docsDir)
  .filter((file) => file.endsWith(".md"))
  .sort();

for (const file of files) {
  check(REGISTRY.has(file), `${file}: not present in the page registry (REGISTRY in this script / pages in src/main.js)`);
  const pageId = REGISTRY.get(file) ?? file.replace(/\.md$/, "");
  const markdown = readFileSync(join(docsDir, file), "utf8");
  const { html, headings } = renderPage(markdown);
  pages.set(file, { pageId, html, headings });
}

for (const [file, known] of REGISTRY) {
  check(pages.has(file), `${file}: listed in the registry but missing from docs/ (page id "${known}")`);
}

const pagesById = new Map([...pages.values()].map((page) => [page.pageId, page]));

for (const [file, page] of pages) {
  // (a) non-empty HTML with at least one heading.
  check(page.html.trim().length > 0, `${file}: rendered empty HTML`);
  check(page.headings.length > 0, `${file}: pipeline collected no headings`);

  const headingIds = page.headings.map((heading) => heading.id);
  check(
    new Set(headingIds).size === headingIds.length,
    `${file}: duplicate heading ids (${headingIds.join(", ")})`,
  );

  // (d) legacy identifier sweep on the rendered text (tags stripped so
  // highlighted code spans cannot hide a hit).
  if (file !== LEGACY_ALLOWED_FILE) {
    const text = page.html.replace(/<[^>]+>/g, "");
    for (const identifier of LEGACY_IDENTIFIERS) {
      check(!text.includes(identifier), `${file}: legacy identifier "${identifier}" found in rendered page`);
    }
  }

  // (b) + (c) link and anchor resolution, checked on the transformed hrefs
  // exactly as they ship in the rendered page.
  for (const match of page.html.matchAll(/href="([^"]+)"/g)) {
    const href = match[1];
    if (/^(https?:|mailto:)/.test(href)) continue;
    check(href.startsWith("#"), `${file}: link "${href}" was not rewritten to a hash route`);
    if (!href.startsWith("#")) continue;

    const body = href.slice(1);
    const slash = body.indexOf("/");
    if (slash === -1) {
      if (PAGE_IDS.has(body)) continue; // route to another page
      check(
        headingIds.includes(body),
        `${file}: in-page anchor #${body} does not match any heading id (${headingIds.join(", ")})`,
      );
    } else {
      const targetId = body.slice(0, slash);
      const anchor = body.slice(slash + 1);
      check(PAGE_IDS.has(targetId), `${file}: link ${href} targets unknown page "${targetId}"`);
      const target = pagesById.get(targetId);
      if (target) {
        check(
          target.headings.some((heading) => heading.id === anchor),
          `${file}: link ${href} targets missing anchor "${anchor}" on page "${targetId}"`,
        );
      }
    }
  }
}

if (failures.length > 0) {
  console.error(`check_site: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

const linkCount = [...pages.values()].reduce(
  (total, page) => total + (page.html.match(/href="#/g) || []).length,
  0,
);
console.log(
  `check_site: OK - ${pages.size} pages rendered, ${linkCount} internal links resolved, legacy sweep clean outside ${LEGACY_ALLOWED_FILE}`,
);
