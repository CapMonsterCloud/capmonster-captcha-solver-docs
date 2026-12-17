#!/usr/bin/env node
/**
 * scripts/verify-llms.mjs
 *
 * Post-build check that the LLM text files (llms.txt, llms-full.txt and the
 * per-page /docs/**.txt files) are present in the built site and in sync with
 * the HTML pages. Run after `npm run build`:
 *
 *   node scripts/verify-llms.mjs                # checks ./build for locale en
 *   node scripts/verify-llms.mjs --build=dist   # custom build dir
 *
 * Exits 1 with a list of problems when something is off. Zero dependencies.
 *
 * Checks:
 *   1. llms.txt and llms-full.txt exist in the build output and are not tiny.
 *   2. Every .txt link in llms.txt points to a file that exists in the build.
 *   3. Every per-page .txt has a "URL:" header whose page exists in the build
 *      (catches URL-mapping bugs such as /docs/mcp/mcp/ vs /docs/mcp/).
 *   4. The number of per-page .txt files equals the number of publishable
 *      source docs (non-draft .md/.mdx outside "_" folders).
 *   5. No per-page .txt still contains raw MDX: import lines, unstripped JSX
 *      components, admonition markers or MDX comments.
 *   6. Text for agents: no literal `userAgentPlaceholder` is left (the HTML
 *      replaces it in the browser, a plain-text file cannot), the replacement
 *      marker is always accompanied by the link to the current User-Agent, and
 *      every file carries the Agent Instructions block (same text everywhere, at most 8 lines, SDK
 *      package names, API key variable, links resolve, no frequently changing facts, never in the HTML);
 *      no outdated task type names (NoCaptchaTask, reCAPTCHAV2Task) in titles and descriptions.
 *   7. "Schema in the API spec:" lines (page of a task type -> its schema in /openapi.json): well-formed,
 *      before the Agent Instructions block.
 *   9. .well-known/llms.txt equals llms.txt; nested indexes (<folder>.txt, listed in llms.txt) are well-formed,
 *      and every page is reachable from llms.txt or from a nested index.
 *   8. Structure of the text (reported as warnings; --strict-structure turns them into failures): a heading
 *      with nothing under it, and a line ending with ":" that nothing follows (usually a lost picture).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const SITE_URL = 'https://docs.capmonster.cloud';
const LOCALES = {
  en: { docsDir: 'i18n/en/docusaurus-plugin-content-docs/current', urlPrefix: '/docs' },
  ru: { docsDir: 'docs', urlPrefix: '/ru/docs' },
};

const { values } = parseArgs({
  options: {
    build:  { type: 'string', default: 'build' },
    locale: { type: 'string', default: 'en' },
    'strict-structure': { type: 'boolean', default: false },
  },
});

const cfg = LOCALES[values.locale];
if (!cfg) {
  console.error(`Unknown locale: ${values.locale}`);
  process.exit(1);
}

const buildDir = path.resolve(values.build);
const problems = [];
const warnings = [];
const fail = (msg) => problems.push(msg);
const warn = (msg) => warnings.push(msg);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Markdown links into this locale's docs: ](https://docs.capmonster.cloud/docs/...)
const DOC_LINK_RE = new RegExp(`\\]\\((${escapeRe(SITE_URL)}(${escapeRe(cfg.urlPrefix)}(?:/[^)#?\\s]*)?))(?:[#?][^)]*)?\\)`, 'g');
// A rendered <PriceBlock/> line, e.g. "$0.9 / 1000 tokens"
const PRICE_LINE_RE = /\$\d+(?:\.\d+)? \/ 1000 /;
// Keep in sync with scripts/generate-llms.mjs (UA_PLACEHOLDER, UA_MARKER, UA_SOURCE_URL, AGENT_INSTRUCTIONS)
const UA_PLACEHOLDER_RE = /userAgentPlaceholder/i;
const UA_MARKER = '<CURRENT_USER_AGENT>';
const UA_SOURCE_URL = 'https://capmonster.cloud/api/useragent/actual';
const AGENT_BLOCK = '**Agent Instructions**';
// Keep in sync with scripts/generate-llms.mjs (SPEC_URL, SPEC_LINE_PREFIX)
// Keep in sync with NESTED_INDEXES in scripts/generate-llms.mjs
const NESTED_INDEXES = ['captchas/compleximage'];
const SPEC_LINE_PREFIX = 'Schema in the API spec:';
const SPEC_LINE_RE = /^Schema in the API spec: https:\/\/api\.capmonster\.cloud\/openapi\.json#\/components\/schemas\/[A-Za-z0-9]+Task$/;
// What generate-llms.mjs writes for a <RemotePrompt/> (COMPONENT_TEXT.promptIntro): the text, or only the link.
const PROMPT_INTRO = { en: 'Prompt for the AI agent', ru: 'Промпт для ИИ-агента' }[values.locale] || 'Prompt for the AI agent';
// Task type names the API no longer uses (titles and descriptions used to show them); the right one is RecaptchaV2Task.
const STALE_TASK_TYPES_RE = /\b(?:NoCaptchaTask(?:Proxyless)?|reCAPTCHAV2Task)\b/;

/** Agent-facing text rules (check 6) for one file; `rel` names the file in messages. */
// What the Agent Instructions block must say (the text lives in generate-llms.mjs, one place).
const BLOCK_MAX_LINES = 8;
const BLOCK_MUST_CONTAIN = [
  'CAPMONSTER_API_KEY', UA_SOURCE_URL, `${SITE_URL}${cfg.urlPrefix}/mcp/getting-started.txt`,
  'npx -y capmonster-mcp setup', 'https://api.capmonster.cloud/openapi.json',
  // the skill for working without MCP (lives in the MCP repository)
  'capmonster-mcp-captcha-solver/main/capmonster_agent/SKILL_NO_MCP.md',
  // official SDK package names (keep in sync with docs/getting-start.mdx)
  'capmonstercloudclient', '@zennolab_com/capmonstercloud-client', 'Zennolab.CapMonsterCloud.Client',
  'github.com/CapMonsterCloud/capmonster-go-captcha-solver', 'capmonstercloud/capmonster-client', 'capmonstercloud-client',
];
// Things that change often must not live in a block that is repeated on every page.
const BLOCK_VOLATILE_RE = /\$\d|\bv?\d+\.\d+\.\d+\b|\b\d+\s?(?:ms|seconds?|sec)\b/i;
// Keep in sync with AUTOMATION_SCOPE_RE in scripts/generate-llms.mjs: no "automate only where you are authorized" lines in the text files.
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
let firstBlock = null;

/** The Agent Instructions block of a file: the blockquote lines from the header to the first non-quote line. */
function extractAgentBlock(txt) {
  const lines = txt.split('\n');
  const start = lines.findIndex((l) => l.trim() === `> ${AGENT_BLOCK}`);
  if (start < 0) return null;
  const out = [];
  for (let i = start; i < lines.length && lines[i].startsWith('>'); i++) out.push(lines[i]);
  return out;
}

function checkAgentText(txt, rel) {
  if (UA_PLACEHOLDER_RE.test(txt))
    fail(`${rel}: literal userAgentPlaceholder left (the HTML replaces it in the browser; an agent would send it as is)`);
  if (txt.includes(UA_MARKER) && !txt.includes(UA_SOURCE_URL))
    fail(`${rel}: contains ${UA_MARKER} but no link to ${UA_SOURCE_URL} explaining where the value comes from`);
  const scope = txt.match(AUTOMATION_SCOPE_RE);
  if (scope) fail(`${rel}: has a line about automating only authorized resources ("${scope[0]}"); generate-llms.mjs must drop it`);
  const stale = txt.match(STALE_TASK_TYPES_RE);
  if (stale) fail(`${rel}: outdated task type name "${stale[0]}" (the API type is RecaptchaV2Task); see TASK_TYPE_FIXES in generate-llms.mjs`);
  const block = extractAgentBlock(txt);
  if (!block) return fail(`${rel}: no "Agent Instructions" block`);
  const text = block.join('\n');
  if (block.length > BLOCK_MAX_LINES) fail(`${rel}: Agent Instructions block is ${block.length} lines (max ${BLOCK_MAX_LINES}); it is repeated on every page`);
  for (const need of BLOCK_MUST_CONTAIN)
    if (!text.includes(need)) fail(`${rel}: Agent Instructions block lacks "${need}"`);
  const volatile = text.match(BLOCK_VOLATILE_RE);
  if (volatile) fail(`${rel}: Agent Instructions block has a fact that changes often ("${volatile[0]}")`);
  // one text everywhere: a page that differs means the block was edited by hand or built twice
  if (firstBlock === null) firstBlock = { rel, text };
  else if (firstBlock.text !== text) fail(`${rel}: Agent Instructions block differs from the one in ${firstBlock.rel}`);
}

/** Check that a doc link target exists in the build: foo.txt as a file, /foo/ as foo/index.html. */
async function checkDocLink(urlPath, where) {
  // Non-page assets under the docs prefix (a PDF, an image) are not pages; skip them.
  if (/\.[a-z0-9]+$/i.test(urlPath) && !urlPath.endsWith('.txt')) return;
  if (urlPath.endsWith('.txt')) {
    if (!(await exists(path.join(buildDir, urlPath)))) fail(`${where}: links to ${urlPath} but that file is not in the build`);
    return;
  }
  const html = path.join(buildDir, urlPath.replace(/\/+$/, ''), 'index.html');
  if (!(await exists(html))) fail(`${where}: links to page ${urlPath} which is not in the build`);
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function walk(dir, pred) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(full, pred));
    else if (pred(full)) out.push(full);
  }
  return out;
}

// Pages left out of the text files on purpose; generate-llms.mjs keeps the same list.
const EXCLUDE_PAGES = new Set(['news']);

/** Publishable source docs without llms_description (a hint to write one; not a failure). */
async function docsWithoutLlmsDescription(rootDir) {
  const files = await walk(rootDir, (f) => /\.(md|mdx)$/i.test(f));
  const out = [];
  for (const f of files) {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    if (/(^|\/)_/.test(rel) || EXCLUDE_PAGES.has(rel.replace(/\.(md|mdx)$/i, ''))) continue;
    const raw = (await fs.readFile(f, 'utf-8')).replace(/^\uFEFF/, '');
    const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fm || /^draft:\s*true\s*$/m.test(fm[1])) continue;
    if (!/^llms_description:\s*\S/m.test(fm[1])) out.push(rel);
  }
  return out;
}

/** How many <RemotePrompt/> a publishable source doc has (outside code and comments). */
async function countRemotePrompts(rootDir) {
  const files = await walk(rootDir, (f) => /\.(md|mdx)$/i.test(f));
  let n = 0;
  let linkOnly = 0;
  for (const f of files) {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    if (/(^|\/)_/.test(rel) || EXCLUDE_PAGES.has(rel.replace(/\.(md|mdx)$/i, ''))) continue;
    const raw = (await fs.readFile(f, 'utf-8')).replace(/^\uFEFF/, '');
    if (/^---\r?\n[\s\S]*?^draft:\s*true\s*$[\s\S]*?\r?\n---/m.test(raw)) continue;
    const text = raw.replace(/```[\s\S]*?```/g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/<!--[\s\S]*?-->/g, '');
    const tags = text.match(/<RemotePrompt\b[^>]*?\/>/g) || [];
    n += tags.length;
    linkOnly += tags.filter((t) => /\btxt=["']link["']/.test(t)).length; // printed as a link only, on purpose
  }
  return { total: n, linkOnly };
}

async function countSourceDocs(rootDir) {
  const files = await walk(rootDir, (f) => /\.(md|mdx)$/i.test(f));
  let n = 0;
  for (const f of files) {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    if (/(^|\/)_/.test(rel) || EXCLUDE_PAGES.has(rel.replace(/\.(md|mdx)$/i, ''))) continue;
    // Strip BOM like the generator does - 17 English sources carry one.
    const raw = (await fs.readFile(f, 'utf-8')).replace(/^\uFEFF/, '');
    if (/^---\r?\n[\s\S]*?^draft:\s*true\s*$[\s\S]*?\r?\n---/m.test(raw)) continue;
    n++;
  }
  return n;
}

/**
 * Code fences read the way CommonMark reads them (up to 3 spaces of indent, a closing fence has no info string).
 * Returns a description of the first problem: a block that never closes, or an opening fence with an info string
 * inside an open block (the previous block swallowed it, so every block after it is inverted).
 */
function fenceProblem(txt) {
  let open = null;
  const lines = txt.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/^(?: {0,3}>)+ ?/, '');
    if (!open) {
      const m = l.match(/^ {0,3}(`{3,})([^`]*)$/);
      if (m) open = { len: m[1].length, line: i + 1 };
    } else if (new RegExp(`^ {0,3}\`{${open.len},}\\s*$`).test(l)) {
      open = null;
    } else if (/^ {0,3}`{3,}\S/.test(l)) {
      return `line ${i + 1}: a code fence opens inside the block that started on line ${open.line} (that block never closed)`;
    }
  }
  return open ? `the code block that starts on line ${open.line} never closes` : null;
}

/**
 * Places where the text breaks off. Code blocks count as content (replaced by a marker line).
 * - empty heading: a heading followed by a heading of the same or a higher level, a rule, or the end;
 * - dangling colon: a line of prose ending with ":" followed by a rule or the end. A heading after it is normal:
 *   a details block is a sub-heading in the text ("You can use this code:" then "#### Show code").
 */
function structureIssues(txt) {
  const lines = txt.replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm, '@@CODE@@').split('\n');
  const empty = [];
  const dangling = [];
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^(#{2,6}) (.*)$/);
    const isProse = !h && lines[i].trimEnd().endsWith(':') && !lines[i].startsWith('>') && !lines[i].startsWith('|');
    if (!h && !isProse) continue;
    let j = i + 1;
    // a heading may be followed by a rule (---) and then its content; a line ending with ":" may not
    while (j < lines.length && (!lines[j].trim() || (h && /^---+\s*$/.test(lines[j])))) j++;
    const next = lines[j];
    const nh = next && next.match(/^(#{1,6}) /);
    const breaksOff = next === undefined || /^---+\s*$/.test(next) || /^={5,}\s*$/.test(next);
    if (h && (breaksOff || (nh && nh[1].length <= h[1].length))) empty.push(lines[i].trim());
    if (isProse && breaksOff) dangling.push(lines[i].trim().slice(0, 70));
  }
  return { empty, dangling };
}

async function main() {
  if (!(await exists(buildDir))) {
    console.error(`Build directory not found: ${buildDir}. Run "npm run build" first.`);
    process.exit(1);
  }

  // 1. index files
  const llmsPath = path.join(buildDir, 'llms.txt');
  const fullPath = path.join(buildDir, 'llms-full.txt');
  for (const [p, min] of [[llmsPath, 2_000], [fullPath, 50_000]]) {
    if (!(await exists(p))) { fail(`missing ${path.relative(buildDir, p)}`); continue; }
    const size = (await fs.stat(p)).size;
    if (size < min) fail(`${path.relative(buildDir, p)} is suspiciously small (${size} B < ${min} B)`);
    checkAgentText(await fs.readFile(p, 'utf-8'), path.relative(buildDir, p));
  }

  // 2. every link in llms.txt resolves to a built file
  let linked = 0;
  if (await exists(llmsPath)) {
    const llms = await fs.readFile(llmsPath, 'utf-8');
    for (const m of llms.matchAll(DOC_LINK_RE)) {
      linked++;
      if (!m[2].endsWith('.txt')) fail(`llms.txt links to a page URL instead of a .txt file: ${m[2]}`);
      await checkDocLink(m[2], 'llms.txt');
    }
    if (linked === 0) fail('llms.txt contains no .txt links');
    if (values.locale === 'en') {
      const copy = path.join(buildDir, '.well-known', 'llms.txt');
      if (!(await exists(copy))) fail('.well-known/llms.txt is not in the build');
      else if ((await fs.readFile(copy, 'utf-8')) !== llms) fail('.well-known/llms.txt differs from llms.txt');
    }
  }

  // 3. each per-page txt maps to an existing HTML page
  const pagesDir = path.join(buildDir, cfg.urlPrefix.replace(/^\//, ''));
  // nested indexes (<folder>.txt) are checked separately, they are not pages
  const allTxt = (await exists(pagesDir)) ? await walk(pagesDir, (f) => f.endsWith('.txt')) : [];
  const nestedFiles = NESTED_INDEXES.map((k) => path.join(pagesDir, `${k}.txt`));
  const nestedIndexes = allTxt.filter((f) => nestedFiles.includes(f));
  const txtFiles = allTxt.filter((f) => !nestedFiles.includes(f));
  for (const f of nestedFiles)
    if (!allTxt.includes(f)) fail(`nested index ${path.relative(buildDir, f)} is not in the build`);
  if (txtFiles.length === 0) fail(`no per-page .txt files under ${path.relative(buildDir, pagesDir)}`);
  let bodyLinks = 0;
  let pagesWithPrice = 0;
  let promptsFound = 0;
  let pagesWithSpec = 0;
  const emptyHeadings = [];
  const danglingColons = [];
  let promptsInlined = 0;

  for (const f of txtFiles) {
    const rel = path.relative(buildDir, f).replace(/\\/g, '/');
    const txt = await fs.readFile(f, 'utf-8');

    const urlLine = txt.match(/^URL: (\S+)\s*$/m);
    if (!urlLine) { fail(`${rel}: no "URL:" header`); continue; }
    const url = urlLine[1];
    if (!url.startsWith(SITE_URL)) { fail(`${rel}: URL does not start with ${SITE_URL}: ${url}`); continue; }
    const urlPath = url.slice(SITE_URL.length).replace(/\/+$/, '');
    const html = path.join(buildDir, urlPath, 'index.html');
    if (!(await exists(html))) fail(`${rel}: header URL ${url} has no page in the build (expected ${urlPath}/index.html)`);

    // the txt should sit next to the page: /docs/foo/ -> /docs/foo.txt
    const expectedTxt = `${urlPath}.txt`.replace(/^\//, '');
    if (expectedTxt !== rel) fail(`${rel}: expected file name ${expectedTxt} for URL ${url}`);

    // 2b. in-body links into the docs must resolve (both .txt twins and page URLs)
    for (const m of txt.matchAll(DOC_LINK_RE)) {
      bodyLinks++;
      await checkDocLink(m[2], rel);
    }

    if (PRICE_LINE_RE.test(txt)) pagesWithPrice++;

    // 5. raw MDX leftovers
    const body = txt.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]+`/g, '');
    const leftovers = [
      [/^import\s+.+\s+from\s+['"]/m, 'import statement'],
      [/<[A-Z][A-Za-z.]*(\s[^>]*)?\/?>/, 'JSX component tag'],
      [/^[ \t]*:::/m, 'admonition marker'],
      [/\{\/\*[\s\S]*?\*\/\}/, 'MDX comment'],
    ];
    for (const [re, what] of leftovers) {
      const m = body.match(re);
      if (m) fail(`${rel}: raw MDX leftover (${what}): ${m[0].slice(0, 80).replace(/\s+/g, ' ')}`);
    }

    // 5b. layout leftovers: a link from the site root has no host outside the site; a fence indented 4+ spaces is
    //     an indented code block, not a fence (the converter dedents tab bodies).
    const rootLink = body.match(/\]\(\/[^)\s]*\)/);
    if (rootLink) fail(`${rel}: link from the site root without a host: ${rootLink[0]}`);
    const indentedFence = txt.replace(/^`{3,}[^\n]*\n[\s\S]*?^`{3,}[ \t]*$/gm, '').match(/^ {4,}```.*$/m);
    if (indentedFence) fail(`${rel}: code fence indented 4+ spaces (reads as an indented code block): ${indentedFence[0].trim()}`);
    const fenceIssue = fenceProblem(txt);
    if (fenceIssue) fail(`${rel}: broken code fence: ${fenceIssue}`);
    promptsFound += (txt.match(new RegExp(`^${escapeRe(PROMPT_INTRO)}(?: \\(|:)`, 'gm')) || []).length;
    promptsInlined += (txt.match(new RegExp(`^${escapeRe(PROMPT_INTRO)} \\(`, 'gm')) || []).length;

    // 7. schema link lines
    const specLines = txt.split('\n').filter((l) => l.startsWith(SPEC_LINE_PREFIX));
    for (const l of specLines) if (!SPEC_LINE_RE.test(l)) fail(`${rel}: malformed schema line: ${l.slice(0, 120)}`);
    if (specLines.length) {
      pagesWithSpec++;
      if (txt.indexOf(specLines[0]) > txt.indexOf(AGENT_BLOCK)) fail(`${rel}: schema line must come before the Agent Instructions block`);
    }

    // 8. structure
    const issues = structureIssues(txt);
    for (const h of issues.empty) emptyHeadings.push(`${rel}: ${h}`);
    for (const d of issues.dangling) danglingColons.push(`${rel}: ${d}`);

    // 6. agent-facing text
    checkAgentText(txt, rel);
  }

  // 3b. nested indexes (<folder>.txt): shape, links, and every page reachable from llms.txt or from one of them
  const reachable = new Set();
  const addLinks = (txt) => { for (const m of txt.matchAll(DOC_LINK_RE)) reachable.add(m[1]); };
  const mainLlms = (await exists(llmsPath)) ? await fs.readFile(llmsPath, 'utf-8') : '';
  addLinks(mainLlms);
  for (const f of nestedIndexes) {
    const rel = path.relative(buildDir, f).replace(/\\/g, '/');
    const txt = await fs.readFile(f, 'utf-8');
    if (!reachable.has(`${SITE_URL}/${rel}`)) fail(`${rel}: nested index is not linked from llms.txt`);
    const urlLine = txt.match(/^URL: (\S+)\s*$/m);
    const pageDir = rel.replace(/\.txt$/, '');
    if (!urlLine || urlLine[1] !== `${SITE_URL}/${pageDir}/`) fail(`${rel}: expected header "URL: ${SITE_URL}/${pageDir}/"`);
    else if (!(await exists(path.join(buildDir, pageDir, 'index.html')))) fail(`${rel}: header URL has no page in the build (${pageDir}/index.html)`);
    const links = [...txt.matchAll(DOC_LINK_RE)].filter((m) => m[2].endsWith('.txt') && !m[2].endsWith('/llms.txt') && m[1] !== `${SITE_URL}/${rel}`);
    if (!links.length) fail(`${rel}: nested index lists no pages`);
    for (const m of links) {
      if (!m[1].startsWith(`${SITE_URL}/${pageDir}/`)) fail(`${rel}: lists a page outside its folder: ${m[1]}`);
      await checkDocLink(m[2], rel);
    }
    addLinks(txt);
    checkAgentText(txt, rel);
  }
  for (const f of txtFiles) {
    const rel = path.relative(buildDir, f).replace(/\\/g, '/');
    if (!reachable.has(`${SITE_URL}/${rel}`)) fail(`${rel}: page is not linked from llms.txt or from a nested index`);
  }

  // 7. the block's MCP link resolves, and the block never reaches the HTML pages for people
  if (!(await exists(path.join(buildDir, cfg.urlPrefix.replace(/^\//, ''), 'mcp', 'getting-started.txt')))) fail('Agent Instructions link to mcp/getting-started.txt but that file is not in the build');
  const htmlFiles = await walk(buildDir, (f) => f.endsWith('.html'));
  for (const f of htmlFiles) {
    if ((await fs.readFile(f, 'utf-8')).includes(AGENT_BLOCK)) fail(`${path.relative(buildDir, f)}: HTML contains the Agent Instructions block (agents only)`);
  }

  // 4. count parity with source docs
  const srcCount = await countSourceDocs(path.resolve(cfg.docsDir));
  if (srcCount !== txtFiles.length)
    fail(`page count mismatch: ${srcCount} publishable source docs vs ${txtFiles.length} per-page .txt files`);

  // 4b. every <RemotePrompt/> in the sources reaches the .txt (text, or at least the link); the HTML loads them in the browser
  const { total: srcPrompts, linkOnly: srcPromptLinks } = await countRemotePrompts(path.resolve(cfg.docsDir));
  const srcPromptsInline = srcPrompts - srcPromptLinks;
  if (promptsFound < srcPrompts) fail(`${srcPrompts} <RemotePrompt/> in the sources but only ${promptsFound} in the .txt files (a prompt tab would be empty)`);
  else if (promptsInlined < srcPromptsInline) warn(`${srcPromptsInline - promptsInlined} of ${srcPromptsInline} prompt(s) are only a link in the .txt (the raw GitHub file was unavailable during the build)`);
  else if (promptsInlined > srcPromptsInline) fail(`${promptsInlined - srcPromptsInline} prompt(s) are printed in full in the .txt although the source says txt="link"`);

  // 8b. structure report
  for (const [list, what] of [[emptyHeadings, 'heading(s) with nothing under them'], [danglingColons, 'line(s) ending with ":" that nothing follows']]) {
    if (!list.length) continue;
    const msg = `${list.length} ${what}: ${list.slice(0, 4).join(' | ')}${list.length > 4 ? ' | ...' : ''}`;
    if (values['strict-structure']) fail(msg); else warn(msg);
  }

  // llms_description: the agent-facing one-liner of each page (K5). A reminder, not a failure.
  const noLlmsDesc = await docsWithoutLlmsDescription(path.resolve(cfg.docsDir));
  if (noLlmsDesc.length)
    warn(`${noLlmsDesc.length} page(s) have no llms_description in the frontmatter (llms.txt falls back to the SEO description): ${noLlmsDesc.slice(0, 5).join(', ')}${noLlmsDesc.length > 5 ? ', ...' : ''}`);

  // Prices are baked in at build time from a live endpoint. A hiccup there
  // must not fail the build, but it should not go unnoticed either.
  if (txtFiles.length && pagesWithPrice === 0)
    warn('no per-page .txt contains a price line - the prices API was probably unavailable during the build');

  // --- report
  console.log(
    `Checked ${txtFiles.length} per-page .txt files, ${linked} llms.txt links, ${bodyLinks} in-body links, ` +
    `${srcCount} source docs, ${nestedIndexes.length} nested index(es), ${pagesWithPrice} pages with prices, ${promptsInlined}/${srcPromptsInline} prompts inlined (${srcPromptLinks} link-only), ${pagesWithSpec} pages with a schema link`
  );
  for (const w of warnings) console.warn(`WARN: ${w}`);
  if (problems.length) {
    console.error(`\n${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log('OK: LLM text files are present and in sync with the built pages');
}

main().catch((e) => {
  console.error('Fatal error:', e);
  process.exit(1);
});
