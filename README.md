<img src="./public/favicon.svg" alt="Tokenly Auth" width="48" height="48" />

# Tokenly Auth Docs

Documentation website for [Tokenly Auth](https://github.com/err0rgod/tokenly), a database-agnostic authentication and session management utility library for Python. The docs cover version 2.0.0.

## Architecture

The site is a Vite-built static SPA, hash-routed, deployed to Cloudflare Workers Static Assets (Workers Builds).

- `docs/*.md` is the single source of truth for content: twelve plain Markdown pages.
- `src/markdown.js` is the rendering pipeline: markdown-it (`html: false`, `linkify: true`) with highlight.js (python, bash, and json grammars only). It slugifies heading ids for the on-page TOC and rewrites relative `.md` links (`passwords.md`, `jwt.md#refresh-tokens`) to hash routes (`#passwords`, `#jwt/refresh-tokens`). It has no DOM access, so Node scripts can exercise it directly.
- `src/main.js` imports every page via Vite `?raw` imports, keeps the page registry (id, title, section, summary), and drives the shell: hash routing, sidebar navigation, per-page TOC, client-side search, code copy buttons, theme toggle, and the mobile drawer.
- `src/styles.css` holds the full design (light/dark via CSS custom properties).
- `scripts/check_site.mjs` renders every page through the production pipeline and verifies non-empty output, internal link and anchor resolution, and the absence of legacy 1.x identifiers outside `docs/migration.md`.

## Deployment

Live site: [https://tokenly.nirbhay.me/](https://tokenly.nirbhay.me/)

Hosted on Cloudflare Workers Static Assets (`tokenly-auth-docs`) with automatic builds via Workers Builds when changes are pushed or merged to `main`.

## Commands

```bash
npm install                 # install dependencies
npm run dev                 # local dev server
npm run build               # build to dist/
npm run preview             # serve the production build
node scripts/check_site.mjs # verify pages, links, and the legacy sweep
```

## Adding a page

1. Create `docs/<page>.md`. Internal links use relative Markdown paths (`[JWT](jwt.md)` or `[create_jwt](jwt.md#create_jwt)`); the pipeline rewrites them to hash routes.
2. Import it in `src/main.js` with `?raw` and add an entry to the `pages` registry (`id`, `title`, `section`, `summary`). The `id` must be the filename minus `.md` (`index.md` is the special case: its id is `home`).
3. Mirror the new file in the `REGISTRY` map in `scripts/check_site.mjs`.
4. Run `node scripts/check_site.mjs` and `npm run build` to verify.
