import MarkdownIt from "markdown-it";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";

hljs.registerLanguage("python", python);
hljs.registerLanguage("bash", bash);
hljs.registerLanguage("json", json);

/**
 * Convert heading text into a stable, URL-safe id.
 * Keeps underscores so API names slug predictably:
 *   "create_jwt" -> "create_jwt", "Refresh tokens" -> "refresh-tokens".
 */
export function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
}

function highlight(code, lang) {
  if (!lang || !hljs.getLanguage(lang)) return "";
  try {
    return hljs.highlight(code, { language: lang }).value;
  } catch {
    return "";
  }
}

const md = new MarkdownIt({
  html: false,
  linkify: true,
  highlight,
});

// Visible text of an inline token (headings may contain `code` spans).
function inlineText(inlineToken) {
  return (inlineToken.children || [])
    .filter((child) => child.type === "text" || child.type === "code_inline")
    .map((child) => child.content)
    .join("");
}

// Give every heading a slugified id and collect {level, id, text} for the TOC.
md.core.ruler.push("heading_ids", (state) => {
  const headings = Array.isArray(state.env?.headings) ? state.env.headings : null;
  const seen = new Map();
  for (let i = 0; i < state.tokens.length; i += 1) {
    const token = state.tokens[i];
    if (token.type !== "heading_open") continue;
    const inline = state.tokens[i + 1];
    if (!inline || inline.type !== "inline") continue;
    const text = inlineText(inline);
    const base = slugify(text) || "section";
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    token.attrSet("id", id);
    if (headings) {
      headings.push({ level: Number(token.tag.slice(1)), id, text });
    }
  }
});

// Rewrite relative markdown links to hash routes:
//   passwords.md -> #passwords
//   jwt.md#refresh-tokens -> #jwt/refresh-tokens
// External links and bare #anchors pass through unchanged.
function transformLink(href) {
  const match = href.match(/^([\w-]+)\.md(?:#([\w-]+))?$/);
  if (!match) return href;
  const [, page, anchor] = match;
  return anchor ? `#${page}/${anchor}` : `#${page}`;
}

const defaultLinkOpen =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const attrIndex = token.attrIndex("href");
  if (attrIndex >= 0) {
    token.attrs[attrIndex][1] = transformLink(token.attrs[attrIndex][1]);
  }
  return defaultLinkOpen(tokens, idx, options, env, self);
};

/**
 * Render one markdown page. Pure and DOM-free so Node scripts can use it.
 * Returns { html, headings } where headings is [{level, id, text}].
 */
export function renderPage(markdown) {
  const headings = [];
  const html = md.render(markdown, { headings });
  return { html, headings };
}
