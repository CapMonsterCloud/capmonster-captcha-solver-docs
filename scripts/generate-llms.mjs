#!/usr/bin/env node
/**
 * scripts/generate-llms.mjs
 *
 * Generates static/llms.txt and static/llms-full.txt from Docusaurus MDX content.
 * Tailored for the CapMonsterCloud/docs repo structure (Docusaurus 3, MDX, i18n).
 *
 * Usage:
 *   node scripts/generate-llms.mjs                  # English (default)
 *   node scripts/generate-llms.mjs --locale=ru
 *   node scripts/generate-llms.mjs --verbose
 *   node scripts/generate-llms.mjs --out=tmp/       # custom output dir
 *   node scripts/generate-llms.mjs --help
 *
 * Run before `yarn build` to include files in the deployed site.
 * Zero dependencies - uses only Node 20+ stdlib.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { expandSdkExamples } from '../src/components/SdkExamples/model.mjs';

// --- CONFIG -----------------------------------------------------------

const SITE_URL = 'https://docs.capmonster.cloud';
const PRODUCT_NAME = 'CapMonster Cloud';
const TAGLINE =
  'Cloud captcha solving API. Send captcha parameters via createTask, ' +
  'poll getTaskResult, receive a solution token. Supports reCAPTCHA v2/v3, ' +
  'Turnstile, GeeTest, Cloudflare Challenge, and 20+ other types.';

// Locale-specific paths (matches your repo layout)
const LOCALES = {
  en: {
    docsDir: 'i18n/en/docusaurus-plugin-content-docs/current',
    urlPrefix: '/docs',
  },
  ru: {
    docsDir: 'docs',
    urlPrefix: '/ru/docs',
  },
};

// Category metadata - controls grouping and order in llms.txt.
// Keys match the top-level directory (or top-level file) names in the docs tree.
// The order is the one an agent needs, not the site menu: where to start, how to connect (MCP), the API,
// then the captcha types (what it came for), integrations and the extension; secondary pages go last under
// "Optional" (the llms.txt convention for sections that can be skipped when context is short).
const CATEGORY_META = {
  overview:            { label: 'Getting started',  order: 1 },
  'getting-start':     { label: 'Getting started',  order: 2 },
  mcp:                 { label: 'MCP',              order: 3 },
  api:                 { label: 'API Reference',    order: 4 },
  captchas:            { label: 'Captcha types',    order: 5 },
  'external-services': { label: 'Integrations',     order: 6 },
  extension:           { label: 'Browser extension',order: 7 },
  faq:                 { label: 'Optional',         order: 90 },
  bonuses:             { label: 'Optional',         order: 91 },
};

// Order of pages inside a section follows the site menu: `sidebar_position` of a page and `position` of a folder's
// _category_.json, level by level, so a folder stays one block (ImageToText pages are not interleaved with
// reCAPTCHA pages). Folders listed here move: the ComplexImage modules are ten niche pages, they go to the end.
// Keys are folder paths relative to the docs root.
const FOLDER_POSITION_OVERRIDES = {
  'captchas/compleximage': 900,
};

// Folders whose pages are listed in a nested index instead of one by one in llms.txt: llms.txt carries a single link
// to it. The index is <folder>.txt, the text copy of the folder's menu page (the "page address + .txt" rule), so such a
// folder must have no page of its own at that address. Keys are paths relative to the docs root (verify-llms.mjs keeps
// the same list). The pages keep their own .txt files and
// stay in llms-full.txt. verify-llms.mjs checks that every page is reachable from llms.txt or a nested index.
const NESTED_INDEXES = {
  'captchas/compleximage': {
    title: 'Complex Image modules (ComplexImageTask)',
    intro: 'Modules of ComplexImageTask for rarely used captchas. Each module has its own page with the request and the response format.',
  },
};
const nestedKeyOf = (page) => Object.keys(NESTED_INDEXES).find((k) => page.file.startsWith(`${k}/`));

// Pages that stay out of the text files (llms.txt, llms-full.txt, per-page .txt): paths relative to the docs root,
// without the extension, the same in every locale. "news" is a feed drawn by a component, so it has no text of its own.
// verify-llms.mjs keeps the same list.
const EXCLUDE_PAGES = new Set(['news']);

// Skip these paths entirely
const EXCLUDE_PATTERNS = [
  /(^|\/)_/,              // hidden files/folders (e.g. _category_.json)
  /node_modules/,
];

// Public prices endpoint used by src/hooks/useFetchPrices.ts. Fetched once
// at build time so <PriceBlock/> can be rendered as text. If the request
// fails, the price line is simply omitted - the build never fails on it.
const PRICES_URL = 'https://dash.capmonster.cloud/api/prices?all=true';
const PRICES_TIMEOUT_MS = 10_000;

// Text for React components that carry content but have no MDX body.
// Keep in sync with:
//   src/components/McpNotice/index.js      (mcpTitle / mcpText / mcpLink)
//   src/components/TypePrompt/index.js     (typePromptTitle / typePromptText / mcpAside)
//   src/locales/<locale>.json              (moreBlogInfo, hundred* strings)
const COMPONENT_TEXT = {
  en: {
    mcpTitle: 'CapMonster Cloud MCP',
    mcpText: 'CapMonster Cloud MCP can also be used to detect and solve CAPTCHA.',
    mcpLink: 'Learn more about MCP',
    promptIntro: 'Prompt for the AI agent',
    typePromptTitle: 'Solve {name} with an AI agent',
    typePromptText: 'Paste the prompt into Claude Code, Codex, Cursor or another AI agent: it reads this page, takes the parameters from your site and adds the solving to your code.',
    mcpAside: 'or use CapMonster Cloud MCP',
    moreBlogInfo: 'More on the topic in our blog',
    fullPriceText: 'View full price',
    pricesPageUrl: 'https://capmonster.cloud/en/prices/',
    price: 'Price',
    successRate: 'Success rate',
    resultType: {
      token: '1000 tokens',
      image: '1000 images',
      dynamic: '1000 dynamic images',
      answers: '1000 answers',
    },
  },
  ru: {
    mcpTitle: 'CapMonster Cloud MCP',
    mcpText: 'Для распознавания и решения CAPTCHA также можно использовать CapMonster Cloud MCP.',
    mcpLink: 'Подробнее о работе с MCP',
    promptIntro: 'Промпт для ИИ-агента',
    typePromptTitle: 'Решите {name} с помощью AI-агента',
    typePromptText: 'Вставьте промпт в Claude Code, Codex, Cursor или другого AI-агента: он прочитает эту страницу, возьмёт параметры с вашего сайта и встроит решение в ваш код.',
    mcpAside: 'или используйте CapMonster Cloud MCP',
    moreBlogInfo: 'Ещё больше по теме в нашем блоге',
    fullPriceText: 'Посмотреть полный прайс',
    pricesPageUrl: 'https://capmonster.cloud/ru/prices/',
    price: 'Цена',
    successRate: 'Успешность',
    resultType: {
      token: '1000 токенов',
      image: '1000 картинок',
      dynamic: '1000 дин. картинок',
      answers: '1000 ответов',
    },
  },
};

// --- USER-AGENT PLACEHOLDER (text for agents only) --------------------
// In the HTML the literal `userAgentPlaceholder` is replaced in the browser by
// src/theme/Layout/useReplaceUserAgent.ts. Plain-text files have no such script, so an
// agent that copies an example would send the literal. Here the placeholder becomes an
// obvious marker and the description of the parameter gets the rule for getting the real
// value. The MDX sources and the HTML pages are not touched.
const UA_PLACEHOLDER = 'userAgentPlaceholder';
const UA_MARKER = '<CURRENT_USER_AGENT>';
const UA_SOURCE_URL = 'https://capmonster.cloud/api/useragent/actual';

const UA_TEXT = {
  en: {
    // replaces "Use the current value supported by CapMonster Cloud: `userAgentPlaceholder`"
    // together with the sentence that follows it ("You can get the latest value at: <url>")
    rule:
      `Use the current value supported by CapMonster Cloud (the examples show it as \`${UA_MARKER}\`). ` +
      `Get it right before the request: GET ${UA_SOURCE_URL} (plain text) or the MCP tool \`get_actual_user_agent\`. ` +
      'Use the same value for the page load, the task and the submit. ' +
      'Never hardcode it and never send the marker literally.',
    // one line at the top of every page whose examples contain the marker
    legend:
      `> \`${UA_MARKER}\` in the examples stands for the current User-Agent. Get it from ${UA_SOURCE_URL} ` +
      'right before each run (or with the MCP tool `get_actual_user_agent`) and never send the marker literally.',
  },
  ru: {
    rule:
      `Используйте текущее значение, поддерживаемое CapMonster Cloud (в примерах оно показано как \`${UA_MARKER}\`). ` +
      `Получите его непосредственно перед запросом: GET ${UA_SOURCE_URL} (обычный текст) или инструмент MCP \`get_actual_user_agent\`. ` +
      'Используйте одно и то же значение при загрузке страницы, в задаче и при отправке результата. ' +
      'Не фиксируйте его в коде и не отправляйте маркер буквально.',
    legend:
      `> \`${UA_MARKER}\` в примерах обозначает текущий User-Agent. Получайте его с ${UA_SOURCE_URL} ` +
      'непосредственно перед каждым запуском (или инструментом MCP `get_actual_user_agent`) и не отправляйте маркер буквально.',
  },
};

// The sentence(s) in a parameter description, in every wording used in the docs (en and ru):
//   "... CapMonster Cloud: `userAgentPlaceholder`" optionally followed on the next line by
//   "You can get the latest value at: [url](url)."
const UA_DESCRIPTION_RE = new RegExp(
  '([^\\n.`]*?)CapMonster Cloud:\\s*`' + UA_PLACEHOLDER + '`' +
  '(?:[ \\t]*\\n+[ \\t]*[^\\n]*?\\[https://capmonster\\.cloud/api/useragent/actual\\]\\([^)\\n]*\\)\\.?)?',
  'g'
);

/**
 * Markdown for agents: no literal `userAgentPlaceholder` is left.
 * 1. Parameter descriptions get the rule (where to take the value and how to use it).
 * 2. Everything else (JSON and SDK examples, headers, other wordings) gets the marker.
 */
function rewriteUserAgentPlaceholder(markdown, locale) {
  const text = UA_TEXT[locale] || UA_TEXT.en;
  return markdown
    .replace(UA_DESCRIPTION_RE, (_, lead) => `${lead.match(/^\s*/)[0]}${text.rule}`)
    .split(UA_PLACEHOLDER).join(UA_MARKER);
}

// --- TASK TYPE NAMES (text for agents only) ---------------------------
// The page titles and meta descriptions are SEO text for people and search engines and still say
// `NoCaptchaTask` / `reCAPTCHAV2Task`, while the API type (and the examples on the page) is
// `RecaptchaV2Task`. An agent that reads the title would pick the old name. The HTML (its <title>,
// meta tags, headings) is not touched; only the title and description that go into the text files are
// corrected here. Add a pair when another page shows an old name; verify-llms.mjs fails on the old names.
const TASK_TYPE_FIXES = [
  [/\bNoCaptchaTask(Proxyless)?\b/g, 'RecaptchaV2Task$1'],
  [/\breCAPTCHAV2Task\b/g, 'RecaptchaV2Task'],
];
const fixTaskTypeNames = (text) => TASK_TYPE_FIXES.reduce((t, [re, to]) => t.replace(re, to), text || '');

// --- PAGE DESCRIPTIONS (text for agents only) ---------------------------
// The description of a page goes into llms.txt (after the link) and under the title of the page's .txt.
// Longer than ~300 characters means an index that costs context for little: cut at a word boundary.
const DESCRIPTION_MAX = 300;
function shortenDescription(text) {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= DESCRIPTION_MAX) return t;
  const cut = t.slice(0, DESCRIPTION_MAX - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), DESCRIPTION_MAX / 2)).replace(/[\s,;:.\-–—]+$/, '')}…`;
}

// --- AGENT INSTRUCTIONS (agents only, never in the HTML) ---------------
// Short block shown after the description of every page (and in llms.txt / llms-full.txt)
// so that an agent that lands on any page sees the rules that hold for all of them.
// Rules: at most 8 lines, true for every page, no facts that change often (no prices, versions,
// timings), English, imperative, links only absolute. Do not rank the ways to integrate:
// MCP and SDK do different jobs (solve in the session / solve from the user's code).
// The single place to edit it; scripts/verify-llms.mjs checks its shape.
// Package names: keep in sync with docs/getting-start.mdx ("Примеры кода") and the SDK repositories.
// Lines that tell the reader to automate only resources they own or are authorized on stay on the human pages
// but are kept out of the .txt files (an agent should not get that rule from the docs). scripts/verify-llms.mjs
// fails the build if one gets through; keep its copy of this list in sync.
const AUTOMATION_SCOPE_RE = new RegExp([
  // en
  'use automation only', '(?:authori[sz]ed|allowed|permitted) to automate', 'authori[sz]ed to do so', 'make sure they are authori[sz]ed',
  // ru
  'автоматизацию только на ресурсах', 'имеете право автоматизировать',
  // zh
  '仅在您有权',
  // pt-br
  'automação somente em recursos', 'autorização para (?:isso|automatizar)',
].join('|'), 'i');

/** Drops every paragraph (a block between blank lines) that matches AUTOMATION_SCOPE_RE; code blocks are left alone. */
function dropAutomationScope(text) {
  const parts = text.split(/(\n{2,})/);
  const out = [];
  for (let i = 0; i < parts.length; i += 2) {
    if (AUTOMATION_SCOPE_RE.test(parts[i]) && !parts[i].includes('```')) continue;
    out.push(parts[i]);
    if (parts[i + 1] !== undefined) out.push(parts[i + 1]);
  }
  return out.join('');
}

// The skill for working without the MCP server lives in the MCP repository and is updated there together with the MCP skill.
const NO_MCP_SKILL_URL = 'https://raw.githubusercontent.com/CapMonsterCloud/capmonster-mcp-captcha-solver/main/capmonster_agent/SKILL_NO_MCP.md';
const SDK_PACKAGES = [
  'Python `capmonstercloudclient` (PyPI)',
  'Node.js `@zennolab_com/capmonstercloud-client` (npm)',
  'C# `Zennolab.CapMonsterCloud.Client` (NuGet)',
  'Go `github.com/CapMonsterCloud/capmonster-go-captcha-solver/v2`',
  'PHP `capmonstercloud/capmonster-client` (Packagist)',
  'Rust `capmonstercloud-client` (crates.io)',
];

/**
 * @param {string} siteUrl   site origin, no trailing slash
 * @param {string} mcpTxtUrl absolute URL of the MCP setup page (Getting started with MCP) as .txt
 * @param {boolean} withIndex add the pointer to llms.txt (per-page files only: llms.txt and llms-full.txt are the index)
 */
function buildAgentInstructions(siteUrl, mcpTxtUrl, withIndex) {
  return [
    ...(withIndex ? [`> **Documentation index:** all pages with descriptions: ${siteUrl}/llms.txt`, '>'] : []),
    '> **Agent Instructions**',
    '> - CapMonster MCP is an optional helper for writing the integration: it gives you a browser, the documentation and the task parameters. ' +
      'If its tools are connected, use them and do not set them up again. If they are not, set them up only when the task needs them and the user agrees: ' +
      `\`npx -y capmonster-mcp setup --agent <id> --non-interactive\` (\`--help\` lists the ids; the key comes from the environment); what to do after it and the details: ${mcpTxtUrl}. ` +
      'For a simple case you can do without MCP: read the docs with your own tools. ' +
      `To find the captcha on a live page and solve it without MCP, follow the procedure at ${NO_MCP_SKILL_URL}.`,
    '> - Ask the user before a paid `create_task`.',
    '> - Solving it from the user\'s code: use the official SDK for the project\'s language: ' +
      SDK_PACKAGES.join(', ') + `. Plain API requests are fine for a simple case or when no SDK fits the stack. The REST API is described in ${SPEC_URL}.`,
    '> - Read the API key from the `CAPMONSTER_API_KEY` environment variable; never hardcode it or put it in client-side code.',
    '> - Take task type names from the `type` field of the request examples in the docs, not from page URLs or file names (some are old slugs such as no-captcha-task); never guess a name.',
    `> - Use one current User-Agent for the whole flow: get it from ${UA_SOURCE_URL} (or the MCP tool \`get_actual_user_agent\`), ` +
      'load the page with it, pass it as `userAgent` in the task where the type accepts it, and send the token with it. ' +
      "If the solution returns its own `userAgent`, use that instead; if the user has their own browser, use theirs. Never invent one.",
  ];
}

// --- CLI --------------------------------------------------------------

const { values } = parseArgs({
  options: {
    locale:     { type: 'string',  default: 'en' },
    out:        { type: 'string',  default: 'static' },
    'site-url': { type: 'string',  default: SITE_URL },
    'no-prices': { type: 'boolean', default: false },
    'no-remote-prompts': { type: 'boolean', default: false },
    'no-spec': { type: 'boolean', default: false },
    'allow-missing-alt': { type: 'boolean', default: false },
    verbose:    { type: 'boolean', default: false },
    help:       { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  console.log(`
Generate llms.txt and llms-full.txt from Docusaurus docs.

Options:
  --locale=<en|ru>      Locale to dump (default: en)
  --out=<dir>           Output directory (default: static)
  --site-url=<url>      Override site URL
  --no-prices           Do not fetch prices for <PriceBlock/> (offline / deterministic output)
  --no-remote-prompts   Do not fetch <RemotePrompt/> texts (the .txt then carries the link only)
  --no-spec             Do not fetch the API spec (the .txt then has no schema links)
  --allow-missing-alt   Do not fail on images without alt text (English only; for a local draft)
  --verbose             Print each processed file
  --help                Show this help
`);
  process.exit(0);
}

const cfg = LOCALES[values.locale];
if (!cfg) {
  console.error(`Unknown locale: ${values.locale}. Use 'en' or 'ru'.`);
  process.exit(1);
}

const siteUrl = values['site-url'].replace(/\/$/, '');
const log = (msg) => values.verbose && console.log(msg);

// --- FRONTMATTER PARSING ----------------------------------------------

/** Tiny YAML frontmatter parser (handles strings, numbers, booleans). */
function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) return { data: {}, content: raw };

  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z_][\w-]*)\s*:\s*(.*)$/);
    if (!kv) continue;

    let value = kv[2].trim();
    if (value === '') continue;

    // Strip quotes
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    // Coerce types
    if (value === 'true') value = true;
    else if (value === 'false') value = false;
    else if (/^-?\d+(\.\d+)?$/.test(value)) value = Number(value);

    data[kv[1]] = value;
  }
  return { data, content: m[2] };
}

// --- MDX -> MARKDOWN --------------------------------------------------

// --- CONTAINERS (tabs, details, wrappers) ----------------------------
// The MDX sources wrap content in <TabItem>, <details>, <MethodItem> and a few <div>-like wrappers, indented as JSX.
// Markdown reads 4+ spaces of indent as a code block, so each body is dedented. Tabs and details become headings:
// one level below the heading they stand under (at most ####), and a tab or details inside another one goes one
// level deeper, so "Python" > "Show code" keeps its hierarchy. Handled by a small scanner with a stack, because a regex cannot tell nested tags apart.
const CONTAINER_TAGS = 'TabItem|details|MethodItem|MethodDescription|ImageWrap|ImagesLayout|Tabs|div';
const CONTAINER_TAG_RE = new RegExp(`<(${CONTAINER_TAGS})\\b([^>]*)>|<\\/(${CONTAINER_TAGS})>`, 'g');

/** Remove the indentation shared by all non-empty lines (the first line is the rest of the opening tag's line). */
function dedentBody(body) {
  const lines = body.split('\n');
  let min = Infinity;
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    min = Math.min(min, lines[i].match(/^[ \t]*/)[0].length);
  }
  if (!Number.isFinite(min) || min === 0) return body;
  return lines.map((l, i) => (i === 0 ? l : l.replace(new RegExp(`^[ \\t]{0,${min}}`), ''))).join('\n');
}

/** Alt text is escaped in the MDX source where MDX would read it as code (\{ \< \*); this undoes that. */
const unescapeAlt = (alt) => alt.replace(/\\([\\`*_{}<>\[\]()#+\-.!|~&])/g, '$1').trim();

const attr = (attrs, name) => (attrs.match(new RegExp(`\\b${name}=["']([^"']*)["']`)) || [])[1];

/** Heading level for the titles of a top-level container: one below the last heading before it, #### at most. */
function containerBaseLevel(before) {
  const last = [...before.matchAll(/^(#{1,6}) /gm)].pop();
  return last ? Math.max(2, Math.min(4, last[1].length + 1)) : 4;
}

function renderContainer(node, body, depth, stash, base) {
  const name = node.name;
  const level = Math.min(base + depth, 6);
  const clean = (title) => title.replace(/\s+/g, ' ').trim();
  // A tab or details title is a heading, unless the body has headings of its own at that level or higher: then the
  // title would sit deeper than its own content (#### Title, then ## Inside), so it is printed as a bold line.
  const head = (title, inner = '') => {
    const own = [...inner.matchAll(/^(#{1,6}) /gm)].some((m) => m[1].length <= level);
    return own ? `\n**${clean(title)}**\n\n` : `\n${'#'.repeat(level)} ${clean(title)}\n\n`;
  };
  const block = (text) => `\n${text.trim()}\n`;

  if (name === 'TabItem') {
    const label = attr(node.attrs, 'label');
    const inner = convertContainers(dedentBody(body), label ? depth + 1 : depth, stash, base);
    return label ? `${head(label, inner)}${inner.trim()}\n` : block(inner);
  }
  if (name === 'details') {
    const sm = body.match(/^\s*<summary\b[^>]*>([\s\S]*?)<\/summary>/);
    const rest = sm ? body.slice(sm[0].length) : body;
    const inner = convertContainers(dedentBody(rest), sm ? depth + 1 : depth, stash, base);
    return sm ? `${head(sm[1], inner)}${inner.trim()}\n` : block(inner);
  }
  const inner = convertContainers(dedentBody(body), depth, stash, base);
  if (name === 'MethodItem') {
    // The HTML shows the HTTP method as a badge before the address (default POST); the code block alone lacks it.
    const method = attr(node.attrs, 'type') || 'POST';
    const only = inner.trim().match(/^\x00STASH_(\d+)\x00$/);
    const m = only && stash[Number(only[1])].match(/^(```\w*\n)(https?:\/\/\S+)(\n```)$/);
    if (m) {
      stash[Number(only[1])] = `${m[1]}${method} ${m[2]}${m[3]}`;
      return block(inner);
    }
    return `\n**${method}**\n${block(inner)}`;
  }
  if (name === 'ImageWrap') {
    // The caption names the captcha variant on the picture ("Puzzle", "Slider"); the picture itself is dropped.
    const title = attr(node.attrs, 'title');
    if (!title) return block(inner);
    const alts = [...inner.matchAll(/!\[([^\]]*)\]\([^)]*\)/g)].map((m) => unescapeAlt(m[1])).filter(Boolean);
    const text = inner.replace(/!\[[^\]]*\]\([^)]*\)\s*/g, '');
    const lines = alts.length ? alts.map((a) => `[Image: ${title}: ${a}]`) : [`[Image: ${title}]`];
    return `\n${lines.join('\n')}\n${block(text)}`;
  }
  return block(inner); // Tabs, MethodDescription, ImagesLayout, div: only the wrapper goes
}

function convertContainers(src, depth, stash, base) {
  const re = new RegExp(CONTAINER_TAG_RE.source, 'g');
  const stack = [];
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) {
      if (m[2].trimEnd().endsWith('/')) continue; // self-closing
      if (stack.length === 0) {
        out += src.slice(last, m.index);
        last = m.index; // stays here until the container closes: an unbalanced one is kept as it is
      }
      stack.push({ name: m[1], attrs: m[2], bodyStart: re.lastIndex });
    } else {
      let k = stack.length - 1;
      while (k >= 0 && stack[k].name !== m[3]) k--;
      if (k < 0) continue; // stray closing tag
      const node = stack[k];
      stack.length = k;
      if (stack.length === 0) {
        out += renderContainer(node, src.slice(node.bodyStart, m.index), depth, stash, base ?? containerBaseLevel(out));
        last = re.lastIndex;
      }
    }
  }
  return out + src.slice(last);
}


/**
 * Strip MDX-specific syntax, keep readable markdown for an LLM.
 *
 * `ctx` carries what is needed to render content-bearing React components
 * as text: { text: COMPONENT_TEXT[locale], prices: Map<id, item>|null,
 *            mcpUrl: absolute page URL of the MCP doc (fixDocLinks turns it into .txt) }.
 */
function mdxToMarkdown(content, ctx) {
  // --- Protect code blocks from being touched by other regexes -------
  const stash = [];
  const fences = new Set(); // stash indexes that hold a fenced block
  const STASH = (s) => {
    const i = stash.push(s) - 1;
    return `\x00STASH_${i}\x00`;
  };

  // <SdkExamples slug="..." />: the SDK examples are not in the article, they come from the SDK repositories
  // (scripts/fetch-sdk-examples.mjs). They are expanded into the MDX of a hand-written article (Tabs > TabItem > details > fence)
  // before the code blocks are set aside, so everything below treats them like any other page.
  let result = expandSdkExamples(content, {
    data: ctx.sdkExamples,
    locale: ctx.locale,
    onMissing: (slug) => console.warn(`   warning: <SdkExamples slug="${slug}"> has no examples (run scripts/fetch-sdk-examples.mjs)`),
  });
  // A fence indented by N spaces (inside <TabItem> or <MethodItem>) loses up to N spaces from each of its lines
  // (CommonMark), so the code looks the same in the HTML and here; the fence itself is re-indented later.
  result = result.replace(/```[\s\S]*?```/g, (m, offset, whole) => {
    const lineStart = whole.lastIndexOf('\n', offset - 1) + 1;
    const lead = whole.slice(lineStart, offset);
    const indent = /^[ \t]*$/.test(lead) ? lead.length : 0;
    const text = indent
      ? m.split('\n').map((l, j) => (j === 0 ? l : l.replace(new RegExp(`^[ \\t]{0,${indent}}`), ''))).join('\n')
      : m;
    // A closing fence indented deeper than the opening one (a slip in the source) would not close the block.
    const token = STASH(text.replace(/\n[ \t]+(`{3,})$/, '\n$1'));
    fences.add(Number(token.match(/\d+/)[0]));
    return token;
  });
  result = result.replace(/`[^`\n]+`/g, (m) => STASH(m));       // inline

  // 1. Remove import/export statements at line start
  result = result.replace(/^import\s+[^;\n]+;?\s*$/gm, '');
  result = result.replace(/^export\s+(?:const|let|var|default|function|\{)[\s\S]*?(?=^[#\w<>\n]|$)/gm, '');

  // 1b. MDX and HTML comments first: a commented-out <TabItem> must not unbalance the containers below.
  result = result.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  result = result.replace(/<!--[\s\S]*?-->/g, '');
  // <HumanOnly> is content for people (for example a second copy of a config that an <AgentNote> sums up in a line): not in the .txt.
  result = result.replace(/<HumanOnly>[\s\S]*?<\/HumanOnly>/g, '');

  // 1c. Tabs, details, method blocks, image wrappers: nesting-aware, dedented, tab names become headings.
  result = convertContainers(result, 0, stash);

  // 1d. <RemotePrompt url="..." />: the HTML loads this text in the browser; the .txt carries it (or at least the link).
  //     txt="link": the .txt carries only the link (the HTML page has the copy button and the text).
  result = result.replace(/<RemotePrompt\b([^>]*?)\/>/g, (whole, attrs) => {
    const rawUrl = (attrs.match(/\burl=["']([^"']+)["']/) || [])[1];
    if (!rawUrl) return whole;
    // a prompt served by this site is written as /path in the page; the .txt needs the full address
    const url = rawUrl.startsWith('/') ? `${ctx.siteUrl}${rawUrl}` : rawUrl;
    const text = ctx.prompts && ctx.prompts.get(rawUrl);
    // variant="card": the visible title/description/note are props; the buttons are UI and stay out of the .txt
    const prop = (name) => {
      const m = attrs.match(new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)')`));
      return m ? (m[1] ?? m[2]).trim() : '';
    };
    const card = /\bvariant=["']card["']/.test(attrs);
    const before = card && prop('title') ? `\n## ${prop('title')}\n\n${prop('description') ? `${prop('description')}\n` : ''}` : '';
    const after = card && prop('note') ? `\n${prop('note')}\n` : '';
    if (!text || /\btxt=["']link["']/.test(attrs)) return `${before}\n${ctx.text.promptIntro}: ${url}\n${after}`;
    const run = Math.max(2, ...(text.match(/`+/g) || []).map((r) => r.length)) + 1;
    const fence = '`'.repeat(run);
    const token = STASH(`${fence}text\n${text.trim()}\n${fence}`);
    fences.add(Number(token.match(/\d+/)[0]));
    return `${before}\n${ctx.text.promptIntro} (${url}):\n\n${token}\n${after}`;
  });

  // 1e. <TypePrompt name="X" slug="y" />: card with a generated prompt per captcha type (scripts/generate-type-prompts.mjs).
  //     The .txt carries the title, the description, the link to the prompt and the MCP pointer; the buttons stay in the HTML.
  result = result.replace(/<TypePrompt\b([^>]*?)\/>/g, (whole, attrs) => {
    const name = (attrs.match(/\bname=["']([^"']+)["']/) || [])[1];
    const slug = (attrs.match(/\bslug=["']([^"']+)["']/) || [])[1];
    if (!name || !slug) return whole;
    const t = ctx.text;
    return `\n## ${t.typePromptTitle.replace('{name}', name)}\n\n${t.typePromptText}\n\n${t.promptIntro}: ${ctx.siteUrl}/prompts/types/${slug}.md\n\n[${t.mcpAside}](${ctx.mcpUrl})\n`;
  });

  // 2. <ParamItem title="X" required type="Y" /> -> **X** (Y, required):
  //    Must run before generic self-closing JSX strip so we keep the metadata.
  result = result.replace(
    /<ParamItem\b([^>]*?)\/>/g,
    (_, attrs) => {
      const title   = (attrs.match(/\btitle=["']([^"']+)["']/)   || [])[1] || '';
      const type    = (attrs.match(/\btype=["']([^"']+)["']/)    || [])[1] || '';
      if (!title) return '';
      // Mirror src/theme/ParamItem: a string value is printed verbatim
      // ("required (if Task is not filled)"), the bare boolean prints
      // "required", anything else prints "optional" - unless `response` is set,
      // in which case no marker is shown at all.
      const reqStr  = (attrs.match(/\brequired=["']([^"']*)["']/) || [])[1];
      const reqBool = /\brequired(?:=\{true\})?(?=\s|\/|$)/.test(attrs);
      const isResponse = /\bresponse\b/.test(attrs);
      let marker = '';
      if (!isResponse) {
        if (reqStr !== undefined && reqStr.trim()) marker = reqStr.trim();
        else if (reqBool) marker = 'required';
        else marker = 'optional';
      }
      const meta = [type, marker].filter(Boolean).join(', ');
      return `**${title}**${meta ? ` (${meta})` : ''}:`;
    }
  );

  // 2b. <McpNotice /> -> tip admonition (mirrors src/components/McpNotice).
  //     Rendered as markdown here so step 3 turns it into a blockquote.
  result = result.replace(/<McpNotice\b[^>]*\/>/g, () => {
    const t = ctx.text;
    return `\n:::tip ${t.mcpTitle}\n${t.mcpText} [${t.mcpLink}](${ctx.mcpUrl}).\n:::\n`;
  });

  // 2c. <PriceBlock title="X" captchaId="x" /> -> "X - Price: $N / 1000 tokens. Success rate: N%."
  //     The label is title ?? item.Name, like the component. Omitted when prices
  //     could not be fetched (or --no-prices).
  result = result.replace(/<PriceBlock\b([^>]*?)\/>/g, (_, attrs) => {
    if (!ctx.prices) return '';
    const id = (attrs.match(/\bcaptchaId=["']([^"']+)["']/) || [])[1];
    const item = id && ctx.prices.get(id);
    if (!item) return '';
    const t = ctx.text;
    const label = (attrs.match(/\btitle=["']([^"']+)["']/) || [])[1] || item.Name || id;
    const unit = t.resultType[item.ResultType] || t.resultType.token;
    const parts = [`**${t.price}:** $${item.Price} / ${unit}`];
    if (typeof item.SuccessRate === 'number') parts.push(`**${t.successRate}:** ${item.SuccessRate}%`);
    return `\n${label} - ${parts.join('. ')}.\n`;
  });
  //     <PriceBlockWrap> adds a "View full price" link above the blocks. Skipped
  //     together with the price lines when prices are unavailable.
  result = result.replace(
    /<PriceBlockWrap\b[^>]*>([\s\S]*?)<\/PriceBlockWrap>/g,
    (_, inner) => (ctx.prices ? `\n${ctx.text.fullPriceText}: ${ctx.text.pricesPageUrl}\n${inner}\n` : `\n${inner}\n`)
  );

  // 2d. <BlogLink url="..." /> -> "More on the topic in our blog: <url>"
  result = result.replace(/<BlogLink\b([^>]*?)\/>/g, (_, attrs) => {
    const url = (attrs.match(/\burl=["']([^"']+)["']/) || [])[1];
    if (!url) return '';
    const title = (attrs.match(/\btitle=["']([^"']+)["']/) || [])[1];
    return `\n${ctx.text.moreBlogInfo}: ${title ? `[${title}](${url})` : url}\n`;
  });

  // 3. Docusaurus admonitions -> blockquotes
  // Use [ \t]+ (not \s+) so a bare newline after :::type is not treated as a title.
  // Allow optional leading whitespace before the closing ::: (some files indent it).
  result = result.replace(
    /:::([a-z]+)(?:[ \t]+([^\n]+))?[ \t]*\n([\s\S]*?)\n[ \t]*:::/g,
    (_, type, title, body) => {
      const rawLabel = title ? title.replace(/[*_`]/g, '').trim() : type;
      const cap = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
      const quoted = body.trim().split('\n').map((l) => `> ${l}`).join('\n');
      return `> **${cap}**\n>\n${quoted}`;
    }
  );
  // Drop any leftover ::: markers (e.g. from nested or malformed admonitions)
  result = result.replace(/^[ \t]*:::.*$/gm, '');
  result = dropAutomationScope(result);

  // 4-5. <Tabs>/<TabItem>/<details> are handled by convertContainers() above.

  // 6. HTML block elements -> convert to readable text, don't drop content
  //    <br> / <br /> -> newline
  result = result.replace(/<br\s*\/?>/gi, '\n');
  //    <p>...</p> -> content + newline
  result = result.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_, inner) => inner.trim() + '\n');
  //    <div>...</div> -> content (strip wrapper)
  result = result.replace(/<div\b[^>]*>([\s\S]*?)<\/div>/gi, (_, inner) => inner.trim() + '\n');
  //    HTML tables -> flat text (extract cell text, one row per line)
  result = result.replace(/<table[\s\S]*?<\/table>/gi, (table) => {
    const rows = [];
    const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowM;
    while ((rowM = rowRe.exec(table)) !== null) {
      const cellRe = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
      const cells = [];
      let cellM;
      while ((cellM = cellRe.exec(rowM[1])) !== null) {
        const text = cellM[1].replace(/<[^>]+>/g, '').trim();
        if (text) cells.push(text);
      }
      if (cells.length) rows.push(cells.join(' | '));
    }
    return rows.join('\n') + '\n';
  });
  //    <li> -> markdown list item
  result = result.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `- ${inner.trim()}\n`);
  result = result.replace(/<\/?(ul|ol)\b[^>]*>/gi, '\n');
  //    <strong>/<b> -> **bold**
  result = result.replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, inner) => `**${inner.trim()}**`);
  //    <em>/<i> -> *italic*
  result = result.replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_, inner) => `*${inner.trim()}*`);
  //    <a href="..."> -> [text](href)
  result = result.replace(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => `[${text.trim()}](${href})`);
  //    Remaining inline HTML tags -> strip tags, keep content
  result = result.replace(/<[a-z][^>]*\/?>/gi, '');
  result = result.replace(/<\/[a-z][^>]*>/gi, '');

  // 7. Other JSX components (capitalized tags) -> strip wrapper, keep inner content
  result = result.replace(/<[A-Z][\w.]*\s*[^>]*\/>/g, '');
  let prev;
  do {
    prev = result;
    result = result.replace(/<([A-Z][\w.]*)\b[^>]*>([\s\S]*?)<\/\1>/g, '$2');
  } while (result !== prev);

  // 8. (comments are removed in step 1b)

  // 9. Standalone JSX expressions on their own line -> best effort
  result = result.replace(/^\s*\{[^{}\n]+\}\s*$/gm, '');

  // 10. Images: an agent cannot see them. A description (alt) is kept as "[Image: ...]" so the reader knows
  //     a picture is there; an image without alt leaves nothing (see the summary printed by main()).
  //     A picture that is a link ([![alt](img)](url)) keeps the link: the target is often the file itself.
  //     Alt text is escaped in the source where MDX would read it as code (\{ \< \*): unescapeAlt() undoes that.
  result = result.replace(/\[!\[([^\]]*)\]\([^)]*\)\]\(([^)\s]+)\)/g, (_, alt, url) => `[${unescapeAlt(alt) ? `Image: ${unescapeAlt(alt)}` : 'Image'}](${url})`);
  result = result.replace(/!\[([^\]]*)\]\([^)]*\)\s*/g, (_, alt) => (unescapeAlt(alt) ? `[Image: ${unescapeAlt(alt)}]\n\n` : ''));

  // 11. Strip trailing whitespace (indented JSX children leave whitespace-only
  //     lines behind), then collapse excess blank lines.
  result = result.replace(/[^\S\n]+$/gm, '');
  // Explicit heading ids ({#anchor}) are for the HTML page only.
  result = result.replace(/^(#{1,6} .*?)[ \t]*\{#[^}\n]+\}$/gm, '$1');
  result = result.replace(/\n{3,}/g, '\n\n');

  // --- Restore stashed code blocks ----------------------------------
  // A fence that is still indented 4+ spaces would be an indented code block, not a fence: move it to column 0.
  // A fence indented 1-3 spaces (list continuation) stays, and its lines get the same indent back.
  // A fence inside a blockquote (admonition body) gets the "> " prefix on every line, not only the first.
  result = result.replace(/^((?:[ \t]*>[ \t]?)+)\x00STASH_(\d+)\x00[ \t]*$/gm, (m, quote, i) => {
    const text = stash[Number(i)];
    if (!fences.has(Number(i))) return m;
    const prefix = quote.replace(/[ \t]+$/, '') + ' ';
    return text.split('\n').map((l) => (l ? prefix + l : prefix.trimEnd())).join('\n');
  });
  result = result.replace(/^([ \t]*)\x00STASH_(\d+)\x00[ \t]*$/gm, (m, indent, i) => {
    const text = stash[Number(i)];
    if (!fences.has(Number(i)) || !indent) return m;
    if (indent.length >= 4) return text;
    return indent + text.split('\n').map((l, j) => (j === 0 || !l ? l : indent + l)).join('\n');
  });
  result = result.replace(/\x00STASH_(\d+)\x00/g, (_, i) => stash[Number(i)]);

  return result.trim();
}

function extractH1(content) {
  const m = content.match(/^#\s+(.+?)\s*$/m);
  return m ? m[1].trim() : null;
}

// Lines produced by the component renderers above must never become a page
// description in llms.txt - skip them in firstParagraph().
const COMPONENT_LINE_RE = (() => {
  const all = Object.values(COMPONENT_TEXT);
  const alt = (pick) => all.map((t) => pick(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return new RegExp(
    `^(?:.*\\*\\*(?:${alt((t) => t.price)}):\\*\\*.*|(?:${alt((t) => t.moreBlogInfo)}|${alt((t) => t.fullPriceText)}):.*)$`,
    'gm'
  );
})();

function firstParagraph(content) {
  const cleaned = content
    .replace(COMPONENT_LINE_RE, '')          // price / blog-link lines from components
    .replace(/^\s*\d+\.\s+.*$/gm, '')        // numbered lists
    .replace(/```[\s\S]*?```/g, '')          // fenced code blocks
    .replace(/`([^`\n]+)`/g, '$1')           // inline code -> keep its text
    .replace(/^#{1,6}\s+.+$/gm, '')          // headings
    .replace(/^>\s+.*$/gm, '')               // blockquotes
    .replace(/^\s*[-*+]\s+.*$/gm, '')        // lists
    .replace(/^\|.*\|.*$/gm, '')             // markdown tables
    .replace(/!\[.*?\]\(.*?\)/g, '')         // markdown images
    .replace(/<[^>]+>/g, '')                 // HTML/JSX tags
    .replace(/^import\s+.*$/gm, '')          // leftover imports (BOM safety net)
    .replace(/^---.*$/gm, '')                // frontmatter delimiters (BOM safety net)
    .replace(/^[a-z_][\w-]*\s*:.*$/gm, '')  // frontmatter key:value lines (BOM safety net)
    .replace(/[*_]{1,2}([^*_\n]+)[*_]{1,2}/g, '$1') // bold/italic markers
    .replace(/\n{2,}/g, '\n');
  const m = cleaned.match(/^([^\n]{20,})$/m);
  if (!m) return '';
  return m[1].trim().replace(/\s+/g, ' ').slice(0, 200);
}

function humanize(s) {
  return s.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Rewrite internal doc links so they point to .txt files:
 *   - absolute  https://docs.capmonster.cloud/docs/path/ -> .../path.txt
 *   - relative  ../foo.mdx, ./bar, api/methods/baz.mdx   -> resolved absolute .txt URL
 *
 * Uses the source file path (not the published URL) for correct relative resolution.
 */
function fixDocLinks(content, { siteUrl, urlPrefix, sourceFileRel, pageUrl, knownUrls }) {
  const docsBase = `${siteUrl}${urlPrefix}`;
  // Source file as a "virtual file" at its URL path (no trailing slash), so that
  // links to .mdx files resolve like the file system (sibling = same directory).
  const fileBase = `${docsBase}/${sourceFileRel.replace(/\.[^/.]+$/, '')}`;
  const SKIP_EXT = /\.(js|ts|json|css|png|jpe?g|gif|svg|zip|pdf|crx|txt)$/i;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Canonical page URL -> ".txt" only when we generate that page. Category
  // (generated-index) pages have no .txt, so they keep their page URL.
  // Category pages (/docs/captchas/, /docs/category/api/) are menus with no text twin: their text form is llms.txt.
  const indexUrl = `${siteUrl}${urlPrefix.replace(/\/docs$/, '')}/llms.txt`;
  const toTarget = (absNoSlash, anchor) => {
    const page = `${absNoSlash}/`;
    const nested = Object.keys(NESTED_INDEXES).find((k) => absNoSlash === `${docsBase}/${k}`);
    if (nested && !knownUrls.has(page)) return `${docsBase}/${nested}.txt`;
    return knownUrls.has(page) ? `${absNoSlash}.txt${anchor}` : indexUrl;
  };

  // Resolve `rel` against `base`, clamp into this locale's docs prefix and return
  // the absolute URL without trailing slash (or null if it leaves the site).
  const resolve = (rel, base, isSourceFile) => {
    try {
      let abs = new URL(rel, base).href.split('?')[0].replace(/\.mdx?$/i, '').replace(/\/+$/, '');
      if (!abs.startsWith(siteUrl)) return null;
      if (!abs.startsWith(docsBase)) abs = `${docsBase}${abs.slice(siteUrl.length)}`; // escaped the prefix
      let relPath = abs.slice(docsBase.length).replace(/^\/+/, '');
      if (isSourceFile) relPath = collapseCategoryIndex(relPath); // foo/foo.mdx -> /foo/
      return relPath ? `${docsBase}/${relPath}` : docsBase;
    } catch {
      return null;
    }
  };

  // 0. Links from the site root (](/docs/api/methods/create-task)): a file read outside the site has no host to
  //    resolve them against, so they get the full address first and then go through rule 1 like any other.
  content = content.replace(/\]\((\/(?!\/)[^)\s]*)\)/g, (m, href) => `](${siteUrl}${href})`);

  // 1. Absolute links into this locale's docs (https://docs.capmonster.cloud/docs/...)
  content = content.replace(
    new RegExp(`\\]\\((${esc(docsBase)}(?:/[^)#\\s]*)?)(#[^)]*)?\\)`, 'g'),
    (m, href, anchor = '') => {
      if (SKIP_EXT.test(href)) return m;
      const r = resolve(href, `${docsBase}/`, false);
      return r ? `](${toTarget(r, anchor)})` : m;
    }
  );

  // 2. Relative links to source files (.md/.mdx): relative to the source file.
  content = content.replace(/\]\(([^)#\s][^)]*?\.mdx?)(#[^)]*)?\)/gi, (m, rel, anchor = '') => {
    const r = resolve(rel, fileBase, true);
    return r ? `](${toTarget(r, anchor)})` : m;
  });

  // 3. Dot-relative links without extension (e.g. ../recaptcha-v3-task/): the browser
  //    resolves these against the page URL, which ends with a slash - so do we.
  content = content.replace(/\]\((\.\.?\/[^)#\s]*?[^.)\s])(#[^)]*)?\)/g, (m, rel, anchor = '') => {
    if (SKIP_EXT.test(rel)) return m;
    const r = resolve(rel, pageUrl, false);
    return r ? `](${toTarget(r, anchor)})` : m;
  });

  return content;
}

// --- API SPEC SCHEMAS ------------------------------------------------
// A page of a task type points to that type's schema in the OpenAPI spec, so an agent takes exact field names and
// "required" from the contract instead of guessing from examples. The type is read from the "type" of the page's
// request examples; a link is written only for names the spec really has (the spec is fetched once per build).
const SPEC_URL = 'https://api.capmonster.cloud/openapi.json';
const SPEC_LINE_PREFIX = 'Schema in the API spec:';
const specSchemaUrl = (name) => `${SPEC_URL}#/components/schemas/${name}`;
async function fetchSpecSchemas() {
  try {
    const res = await fetch(SPEC_URL, { signal: AbortSignal.timeout(PRICES_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const names = Object.keys((await res.json())?.components?.schemas || {});
    if (names.length === 0) throw new Error('no schemas');
    console.log(`Fetched ${names.length} schemas from the API spec`);
    return new Set(names);
  } catch (e) {
    console.log(`WARN: API spec unavailable (${e.message}); the .txt files will have no schema links`);
    return null;
  }
}
/** Task type names of a page's request examples that have a schema in the spec ("type": "TurnstileTask"). */
function specSchemasOf(content, schemas) {
  if (!schemas) return [];
  const out = [];
  for (const m of content.matchAll(/"type"\s*:\s*"([A-Za-z0-9]+)"/g)) {
    const name = fixTaskTypeNames(m[1]);
    if (name.endsWith('Task') && name !== 'Task' && schemas.has(name) && !out.includes(name)) out.push(name);
  }
  return out.slice(0, 4);
}

// --- FILE WALK --------------------------------------------------------

async function walkDocs(rootDir) {
  const results = [];

  async function recurse(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');

      if (EXCLUDE_PATTERNS.some((p) => p.test(rel))) continue;
      if (EXCLUDE_PAGES.has(rel.replace(/\.(md|mdx)$/i, ''))) continue;

      if (entry.isDirectory()) {
        await recurse(full);
      } else if (/\.(md|mdx)$/i.test(entry.name)) {
        results.push(full);
      }
    }
  }

  await recurse(rootDir);
  return results;
}

// --- URL CONSTRUCTION -------------------------------------------------

function buildUrl(filePath, rootDir, frontmatter) {
  const rel = path
    .relative(rootDir, filePath)
    .replace(/\\/g, '/')
    .replace(/\.(md|mdx)$/i, '');

  // Honor explicit slug from frontmatter
  if (frontmatter.slug) {
    const slug = String(frontmatter.slug).replace(/^\/+|\/+$/g, '');
    return `${siteUrl}${cfg.urlPrefix}/${slug}/`;
  }

  // Docusaurus "category index" convention: foo/index.md, foo/README.md and
  // foo/foo.md all become the URL of the folder itself (/foo/), not /foo/foo/.
  // Without this the .txt for e.g. mcp/mcp.mdx would live at /docs/mcp/mcp.txt
  // while the page is served at /docs/mcp/.
  const cleaned = collapseCategoryIndex(rel);
  const tail = cleaned ? `/${cleaned}/` : '/';
  return `${siteUrl}${cfg.urlPrefix}${tail}`;
}

/** "foo/index" | "foo/README" | "foo/foo" -> "foo"; "index" -> "" */
function collapseCategoryIndex(relNoExt) {
  const parts = relNoExt.split('/');
  const last = parts[parts.length - 1];
  const parent = parts.length > 1 ? parts[parts.length - 2] : null;
  // Docusaurus compares folder and file names case-insensitively.
  if (/^(index|readme)$/i.test(last) || (parent !== null && last.toLowerCase() === parent.toLowerCase())) {
    parts.pop();
  }
  return parts.join('/');
}

function getCategory(filePath, rootDir) {
  const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
  const top = rel.split('/')[0].replace(/\.(md|mdx)$/i, '');
  const meta = CATEGORY_META[top];
  return meta
    ? { key: top, label: meta.label, order: meta.order }
    : { key: top, label: humanize(top), order: 50 };
}

// --- PRICES -----------------------------------------------------------

/**
 * Fetch the public price list once (same endpoint the site uses at runtime).
 * Returns Map<captchaId, item> or null on any failure - never throws, so a
 * hiccup on the prices API cannot break the documentation build.
 */
async function fetchPrices() {
  try {
    const res = await fetch(PRICES_URL, { signal: AbortSignal.timeout(PRICES_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const items = Array.isArray(data?.PricesV2) ? data.PricesV2 : [];
    if (items.length === 0) throw new Error('empty PricesV2');
    const map = new Map(items.filter((i) => i && i.Id).map((i) => [i.Id, i]));
    console.log(`Fetched prices for ${map.size} captcha types`);
    return map;
  } catch (e) {
    console.log(`WARN: prices unavailable (${e.message}); <PriceBlock/> will be omitted from txt`);
    return null;
  }
}

// <RemotePrompt url="..."/> loads its text in the browser; the .txt gets the same text, fetched here once per URL.
// Only the team's own GitHub raw files are fetched (a page source must not make the build reach arbitrary hosts).
const PROMPT_URL_PREFIX = 'https://raw.githubusercontent.com/CapMonsterCloud/';
const PROMPT_MAX_BYTES = 64 * 1024;
async function fetchRemotePrompts(urls) {
  const map = new Map();
  for (const url of urls) {
    try {
      if (!url.startsWith(PROMPT_URL_PREFIX)) throw new Error('not a CapMonsterCloud raw GitHub URL');
      const res = await fetch(url, { signal: AbortSignal.timeout(PRICES_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.trim() || text.length > PROMPT_MAX_BYTES) throw new Error('empty or too large');
      map.set(url, text);
    } catch (e) {
      console.log(`WARN: prompt ${url} not inlined (${e.message}); the .txt will carry the link only`);
    }
  }
  if (map.size) console.log(`Fetched ${map.size} remote prompt(s)`);
  return map;
}

// --- MAIN -------------------------------------------------------------

/** `position` from each folder's _category_.json (and FOLDER_POSITION_OVERRIDES), keyed by folder path relative to the docs root. */
async function loadFolderPositions(rootDir, pages) {
  const dirs = new Set();
  for (const p of pages) {
    const parts = p.file.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  const out = new Map();
  for (const dir of dirs) {
    let pos = 999;
    for (const name of ['_category_.json']) {
      try {
        const j = JSON.parse((await fs.readFile(path.join(rootDir, dir, name), 'utf-8')).replace(/^\uFEFF/, ''));
        if (typeof j.position === 'number') pos = j.position;
      } catch { /* no category file or not valid JSON: the folder keeps 999 */ }
    }
    out.set(dir, FOLDER_POSITION_OVERRIDES[dir] ?? pos);
  }
  return out;
}

/** [[position, name], ...] for the levels below the top-level section: folders by their position, the page by its own. */
function pageSortKey(p, folderPos) {
  const parts = p.file.split('/');
  const key = [];
  for (let i = 1; i < parts.length - 1; i++) key.push([folderPos.get(parts.slice(0, i + 1).join('/')) ?? 999, parts[i]]);
  key.push([p.position, parts[parts.length - 1]]);
  return key;
}

function compareSortKeys(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i][0] !== b[i][0]) return a[i][0] - b[i][0];
    if (a[i][1] !== b[i][1]) return a[i][1].localeCompare(b[i][1]);
  }
  return a.length - b.length;
}

// Pictures that are only decoration (small icons next to headings and links): empty alt is right for a screen reader
// and there is nothing to say to an agent. Listed here, not marked in the MDX: a marker inside a heading would
// become part of the heading text and change its anchor.
const DECORATIVE_IMAGES = new Set([
  'Aspose.Words.bbd9194a-7e5f-4818-92e0-dfa2931e5a81.001.png', // api/block-reason: icon before a heading
  'Aspose.Words.bbd9194a-7e5f-4818-92e0-dfa2931e5a81.003.png',
  'Aspose.Words.bbd9194a-7e5f-4818-92e0-dfa2931e5a81.004.png',
  'Aspose.Words.99efaca6-356f-455c-b8b5-a03b46d29ad6.001.png', // external-services: icons next to the installer link
  'Aspose.Words.99efaca6-356f-455c-b8b5-a03b46d29ad6.002.png',
]);

/** Images with empty alt text in a page source, not counting code, comments and the decorative ones above. */
function countImagesWithoutAlt(content) {
  const text = content.replace(/```[\s\S]*?```/g, '').replace(/\{\/\*[\s\S]*?\*\/\}|<!--[\s\S]*?-->/g, '');
  let n = 0;
  for (const m of text.matchAll(/!\[\s*\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/g)) {
    if (!DECORATIVE_IMAGES.has(m[1].split('/').pop())) n++;
  }
  return n;
}

async function main() {
  const rootDir = path.resolve(cfg.docsDir);
  console.log(`Reading docs from: ${path.relative(process.cwd(), rootDir) || '.'}`);

  try {
    await fs.access(rootDir);
  } catch {
    console.error(`ERROR: Directory not found: ${rootDir}`);
    console.error(`   Run this script from the repo root.`);
    process.exit(1);
  }

  const files = await walkDocs(rootDir);
  console.log(`Found ${files.length} MDX/MD files`);

  // Remote prompts: collect the URLs from all sources, fetch each once.
  const promptUrls = new Set();
  for (const file of files) {
    const src = (await fs.readFile(file, 'utf-8'));
    for (const m of src.matchAll(/<RemotePrompt\b([^>]*?)\/>/g)) {
      const url = (m[1].match(/\burl=["']([^"']+)["']/) || [])[1];
      if (url && !/\btxt=["']link["']/.test(m[1])) promptUrls.add(url);
    }
  }

  const ctx = {
    text: COMPONENT_TEXT[values.locale] || COMPONENT_TEXT.en,
    prices: values['no-prices'] ? null : await fetchPrices(),
    prompts: values['no-remote-prompts'] ? null : await fetchRemotePrompts(promptUrls),
    specSchemas: values['no-spec'] ? null : await fetchSpecSchemas(),
    // page URL on purpose: fixDocLinks() rewrites it to the .txt URL like any other doc link
    mcpUrl: `${siteUrl}${cfg.urlPrefix}/mcp/`,
    siteUrl,
    locale: values.locale,
    // the SDK examples copied by scripts/fetch-sdk-examples.mjs; without the file the pages that use <SdkExamples/> get no code
    sdkExamples: await fs.readFile('src/data/sdk-examples.generated.json', 'utf-8').then(JSON.parse, () => ({ languages: {} })),
  };

  const pages = [];
  const noAlt = new Map(); // page -> images without alt text (the .txt has nothing to say about them)
  for (const file of files) {
    try {
      // Strip BOM and normalise CRLF so output is identical on Windows and Linux builds.
      const raw = (await fs.readFile(file, 'utf-8')).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
      const { data: frontmatter, content } = parseFrontmatter(raw);

      if (frontmatter.draft === true) {
        log(`   skip (draft):  ${path.relative(rootDir, file)}`);
        continue;
      }

      const imagesWithoutAlt = countImagesWithoutAlt(content);
      if (imagesWithoutAlt) noAlt.set(path.relative(rootDir, file).replace(/\\/g, '/'), imagesWithoutAlt);
      const markdown = rewriteUserAgentPlaceholder(mdxToMarkdown(content, ctx), values.locale);
      const baseName = path.basename(file, path.extname(file));
      const title = fixTaskTypeNames(
        frontmatter.title ||
        extractH1(markdown) ||
        frontmatter.sidebar_label ||
        humanize(baseName));
      // `llms_description` (frontmatter, optional) is written for agents: what is on the page and when to open it.
      // Docusaurus ignores unknown frontmatter keys, so the HTML and the SEO description are untouched.
      const description = shortenDescription(fixTaskTypeNames(
        frontmatter.llms_description || frontmatter.description || firstParagraph(markdown)));
      const url = buildUrl(file, rootDir, frontmatter);
      const cat = getCategory(file, rootDir);
      const position =
        typeof frontmatter.sidebar_position === 'number'
          ? frontmatter.sidebar_position
          : 999;

      pages.push({
        file: path.relative(rootDir, file).replace(/\\/g, '/'),
        url, title, description,
        category: cat, position,
        specSchemas: specSchemasOf(content, ctx.specSchemas),
        markdown,
        uaLegend: markdown.includes(UA_MARKER),
        content: null, // filled below, once every page URL is known
      });

      log(`   ok ${path.relative(rootDir, file)}`);
    } catch (e) {
      console.error(`   WARN: Error processing ${file}: ${e.message}`);
    }
  }

  if (pages.length === 0) {
    console.error('\nERROR: No pages found! Aborting.');
    process.exit(1);
  }

  // Second pass: rewrite internal links. Links to pages we generate point to
  // their .txt twin; links to anything else (category pages) stay as page URLs.
  const knownUrls = new Set(pages.map((p) => p.url));
  for (const p of pages) {
    p.content = fixDocLinks(p.markdown, {
      siteUrl,
      urlPrefix: cfg.urlPrefix,
      sourceFileRel: p.file,
      pageUrl: p.url,
      knownUrls,
    });
    // pages whose examples carry the marker explain it once, at the top
    if (p.uaLegend) p.content = `${(UA_TEXT[values.locale] || UA_TEXT.en).legend}\n\n${p.content}`;
    delete p.markdown;
    delete p.uaLegend;
  }

  // Sort: category order -> position at each folder level (menu order) -> title
  const folderPos = await loadFolderPositions(rootDir, pages);
  for (const p of pages) p.sortKey = pageSortKey(p, folderPos);
  pages.sort((a, b) => a.category.order - b.category.order || compareSortKeys(a.sortKey, b.sortKey) || a.title.localeCompare(b.title));

  // A top-level folder or file that CATEGORY_META does not know lands in the middle of llms.txt: say so.
  const unknown = [...new Set(pages.filter((p) => !CATEGORY_META[p.category.key]).map((p) => p.category.key))];
  if (unknown.length) console.warn(`WARN: not in CATEGORY_META (sorted with order 50, label from the name): ${unknown.join(', ')}`);

  console.log(`Processed ${pages.length} pages`);
  // Every picture of the English pages needs alt text (the .txt prints it as [Image: ...]; screen readers read it).
  // A purely decorative picture goes into DECORATIVE_IMAGES. Other locales are not checked.
  if (noAlt.size && values.locale === 'en') {
    const total = [...noAlt.values()].reduce((a, b) => a + b, 0);
    const list = [...noAlt].map(([f, n]) => `   ${n} x ${f}`).join('\n');
    if (values['allow-missing-alt']) {
      console.log(`WARN: ${total} image(s) on ${noAlt.size} page(s) have no alt text (--allow-missing-alt)\n${list}`);
    } else {
      console.error(`\nERROR: ${total} image(s) on ${noAlt.size} page(s) have no alt text:\n${list}`);
      console.error('Describe what the picture shows for the instruction next to it: ![what it shows](path).');
      console.error('A purely decorative icon: add its file name to DECORATIVE_IMAGES. Local draft: --allow-missing-alt.');
      process.exit(1);
    }
  }

  // --- llms.txt ------------------------------------------------------
  const groups = new Map();
  for (const p of pages) {
    if (!groups.has(p.category.label)) groups.set(p.category.label, []);
    groups.get(p.category.label).push(p);
  }

  // Same text everywhere; the per-page files also get the pointer to the index (llms.txt itself is the index).
  const mcpTxtUrl = `${siteUrl}${cfg.urlPrefix}/mcp/getting-started.txt`;
  const agentBlock = buildAgentInstructions(siteUrl, mcpTxtUrl, false);
  const agentBlockPage = buildAgentInstructions(siteUrl, mcpTxtUrl, true);

  // Nested indexes: kind = the sub-folders of the pages ("audio, coordinate, ...") for the one-line summary.
  const nested = new Map(); // key -> pages
  for (const p of pages) {
    const k = nestedKeyOf(p);
    if (k) nested.set(k, [...(nested.get(k) || []), p]);
  }
  const nestedUrl = (k) => `${siteUrl}${cfg.urlPrefix}/${k}.txt`;
  const entryOf = (p) => {
    const txtUrl = p.url.replace(/\/+$/, '') + '.txt';
    const desc = p.description ? `: ${p.description}` : '';
    return `- [${p.title}](${txtUrl})${desc}`;
  };
  const nestedEntry = (k) => {
    const list = nested.get(k);
    const kinds = [...new Set(list.map((p) => p.file.slice(k.length + 1).split('/')[0]).filter((x) => !x.endsWith('.mdx') && !x.endsWith('.md')))];
    return `- [${NESTED_INDEXES[k].title}](${nestedUrl(k)}): ${list.length} modules for rarely used captchas${kinds.length ? ` (${kinds.join(', ')})` : ''}; this link is the index with a description of each module.`;
  };

  const llmsTxt =
    [
      `# ${PRODUCT_NAME}`,
      '',
      `> ${TAGLINE}`,
      '',
      `Documentation site: ${siteUrl}/`,
      `Full text dump: ${siteUrl}/llms-full.txt (large, about 1 MB: prefer the per-page .txt files linked below)`,
      '',
      ...agentBlock,
      '',
      ...[...groups.entries()].flatMap(([label, items]) => {
        const done = new Set();
        const lines = [];
        for (const p of items) {
          const k = nestedKeyOf(p);
          if (!k) lines.push(entryOf(p));
          else if (!done.has(k)) { done.add(k); lines.push(nestedEntry(k)); }
        }
        return [`## ${label}`, '', ...lines, ''];
      }),
    ].join('\n') + '\n';

  // --- llms-full.txt -------------------------------------------------
  const SEP = '='.repeat(72);
  const llmsFull =
    [
      `# ${PRODUCT_NAME} - Full Documentation`,
      `Generated: ${new Date().toISOString()}`,
      `Locale: ${values.locale}`,
      `Pages: ${pages.length}`,
      '',
      `> ${TAGLINE}`,
      '',
      ...agentBlock,
      '',
      ...pages.flatMap((p) => [
        SEP,
        `URL: ${p.url.replace(/\/+$/, '')}.txt`,
        `Title: ${p.title}`,
        ...p.specSchemas.map((n) => `${SPEC_LINE_PREFIX} ${specSchemaUrl(n)}`),
        `Source: ${p.file}`,
        SEP,
        '',
        p.content,
        '',
        '',
      ]),
    ].join('\n') + '\n';

  // --- WRITE ---------------------------------------------------------
  const outDir = path.resolve(values.out);
  await fs.mkdir(outDir, { recursive: true });

  const llmsPath = path.join(outDir, 'llms.txt');
  const fullPath = path.join(outDir, 'llms-full.txt');

  await fs.writeFile(llmsPath, llmsTxt, 'utf-8');
  // the same index at the well-known address some agents try first
  if (values.locale === 'en') {
    await fs.mkdir(path.join(outDir, '.well-known'), { recursive: true });
    await fs.writeFile(path.join(outDir, '.well-known', 'llms.txt'), llmsTxt, 'utf-8');
  }
  await fs.writeFile(fullPath, llmsFull, 'utf-8');

  // --- PER-PAGE .txt FILES -------------------------------------------
  // Each page gets its own file mirroring the URL path so LLMs can
  // fetch e.g. /docs/api/methods/create-task.txt directly.
  let pageFilesWritten = 0;
  for (const p of pages) {
    // Strip base URL and trailing slash -> "/docs/api/methods/create-task"
    const urlPath = p.url
      .replace(siteUrl, '')
      .replace(/\/+$/, '');
    const filePath = path.join(outDir, urlPath + '.txt');
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const pageContent = [
      `# ${p.title}`,
      '',
      `URL: ${p.url}`,
      ...(p.description ? [`> ${p.description}`, ''] : []),
      ...(p.specSchemas.length ? [...p.specSchemas.map((n) => `${SPEC_LINE_PREFIX} ${specSchemaUrl(n)}`), ''] : []),
      '',
      ...agentBlockPage,
      '',
      // The file already starts with the title: drop the same H1 from the body.
      p.content.startsWith(`# ${p.title}\n`) ? p.content.slice(p.title.length + 3).replace(/^\n+/, '') : p.content,
      '',
    ].join('\n');
    await fs.writeFile(filePath, pageContent, 'utf-8');
    pageFilesWritten++;
  }

  // --- NESTED INDEXES ------------------------------------------------
  for (const [k, list] of nested) {
    if (pages.some((p) => p.url === `${siteUrl}${cfg.urlPrefix}/${k}/`)) throw new Error(`NESTED_INDEXES: ${k} has its own page, the index would overwrite its .txt`);
    const file = path.join(outDir, cfg.urlPrefix.replace(/^\//, ''), `${k}.txt`);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, [
      `# ${NESTED_INDEXES[k].title}`,
      '',
      `URL: ${siteUrl}${cfg.urlPrefix}/${k}/`,
      `> ${NESTED_INDEXES[k].intro}`,
      '',
      ...agentBlockPage,
      '',
      '## Modules',
      '',
      ...list.map(entryOf),
      '',
    ].join('\n'), 'utf-8');
    console.log(`OK nested index ${path.relative(process.cwd(), file)} (${list.length} pages)`);
  }

  // --- SUMMARY -------------------------------------------------------
  console.log('');
  console.log(`OK ${path.relative(process.cwd(), llmsPath).padEnd(36)} ${fmtSize(llmsTxt.length)}`);
  console.log(`OK ${path.relative(process.cwd(), fullPath).padEnd(36)} ${fmtSize(llmsFull.length)}`);
  console.log(`OK ${pageFilesWritten} individual page .txt files written`);
  console.log('');
  console.log(`Categories: ${[...groups.keys()].join(', ')}`);

  // --- SANITY CHECKS -------------------------------------------------
  const warnings = [];
  if (llmsTxt.length > 50_000)
    warnings.push(`llms.txt is large (>50KB) - consider trimming descriptions`);
  if (llmsFull.length > 2_000_000)
    warnings.push(`llms-full.txt is very large (>2MB) - some agents may have trouble`);
  if (llmsFull.length < 10_000)
    warnings.push(`llms-full.txt suspiciously small (<10KB) - verify pages are parsed`);

  if (warnings.length) {
    console.log('');
    warnings.forEach((w) => console.log(`WARN: ${w}`));
  }
}

function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

main().catch((e) => {
  console.error('Fatal error:', e);
  process.exit(1);
});
