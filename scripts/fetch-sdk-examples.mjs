#!/usr/bin/env node
/**
 * scripts/fetch-sdk-examples.mjs
 *
 * Copies the SDK examples from the SDK repositories into src/data/sdk-examples.generated.json (git-ignored). The
 * <SdkExamples/> component and scripts/generate-llms.mjs both read that file, so an example is in the HTML and in the .txt.
 * Runs before every build (`npm run build`, `npm start`).
 *
 * Every SDK repository has examples/index.json: { "<article>": "<path of the example>", ... } (see src/components/SdkExamples/model.mjs
 * for the keys). The files come from https://raw.githubusercontent.com/CapMonsterCloud/<repo>/main/<path>: a stable address
 * that does not depend on the package version.
 *
 * What is an error and what is a warning:
 *   - the manifest or a file cannot be fetched (network, 5xx) after 6 attempts (~30 s) -> the build fails: a silent gap would drop
 *     the examples from the .txt files, which agents read;
 *   - the manifest does not exist yet (404) -> warning, the SDK has no tab (an SDK that has not adopted the manifest yet);
 *   - a file named in the manifest does not exist (404), or a key points to no article -> warning, that tab is skipped.
 *   --allow-missing turns the errors into warnings (offline `npm start`).
 *
 * Environment (for testing):
 *   SDK_EXAMPLES_BASE_URL  default https://raw.githubusercontent.com/CapMonsterCloud
 *   SDK_EXAMPLES_BRANCH    default main
 *   SDK_EXAMPLES_LOCAL     JSON { "<language id>": "<path of a local checkout>" }: read from disk instead of GitHub
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { LANGUAGES, MANIFEST_PATH } from '../src/components/SdkExamples/model.mjs';

const { values } = parseArgs({
  options: {
    'allow-missing': { type: 'boolean', default: false },
    out: { type: 'string', default: 'src/data/sdk-examples.generated.json' },
    verbose: { type: 'boolean', default: false },
  },
});

const BASE = (process.env.SDK_EXAMPLES_BASE_URL || 'https://raw.githubusercontent.com/CapMonsterCloud').replace(/\/$/, '');
const BRANCH = process.env.SDK_EXAMPLES_BRANCH || 'main';
const LOCAL = process.env.SDK_EXAMPLES_LOCAL ? JSON.parse(process.env.SDK_EXAMPLES_LOCAL) : {};
const ATTEMPTS = 6;      // GitHub raw sometimes answers 503 for a while: 6 attempts, 2+4+6+8+10 = 30 s of waiting in total
const warnings = [];
const warn = (msg) => { warnings.push(msg); console.warn(`  warning: ${msg}`); };

class Missing extends Error {}   // 404 / no such file: not an outage

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The text of a file of an SDK repository, or throws Missing (does not exist) / Error (could not be fetched). */
async function readRemote(lang, rel) {
  if (LOCAL[lang.id]) {
    try {
      return await fs.readFile(path.join(LOCAL[lang.id], rel), 'utf-8');
    } catch (e) {
      if (e.code === 'ENOENT') throw new Missing(rel);
      throw e;
    }
  }
  const url = `${BASE}/${lang.repo}/${BRANCH}/${rel}`;
  let last;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) throw new Missing(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (e) {
      if (e instanceof Missing) throw e;
      last = e;
      if (attempt < ATTEMPTS) await sleep(2000 * attempt);
    }
  }
  throw new Error(`${last.message} (after ${ATTEMPTS} attempts)`);
}

/** Article slugs that exist in the docs (docs/captchas/<slug>.mdx|md), to catch a manifest key that points nowhere. */
async function articleSlugs() {
  const root = 'docs/captchas';
  const slugs = new Set();
  async function walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.mdx?$/.test(entry.name)) slugs.add(path.relative(root, full).replace(/\\/g, '/').replace(/\.mdx?$/, ''));
    }
  }
  await walk(root);
  return slugs;
}

const slugOfKey = (key) => key.split(/[#@]/)[0];
const failures = [];

async function loadLanguage(lang, slugs) {
  let manifest;
  try {
    manifest = JSON.parse(await readRemote(lang, MANIFEST_PATH));
  } catch (e) {
    if (e instanceof Missing) { warn(`${lang.id}: no ${MANIFEST_PATH} in ${lang.repo} yet, the tab is skipped`); return {}; }
    failures.push(`${lang.id}: cannot read ${MANIFEST_PATH} of ${lang.repo}: ${e.message}`);
    return {};
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    failures.push(`${lang.id}: ${MANIFEST_PATH} of ${lang.repo} is not a JSON object`);
    return {};
  }
  const examples = {};
  for (const key of Object.keys(manifest).sort()) {
    if (!slugs.has(slugOfKey(key))) { warn(`${lang.id}: key "${key}" points to no article in docs/captchas`); continue; }
    try {
      examples[key] = (await readRemote(lang, manifest[key])).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
    } catch (e) {
      if (e instanceof Missing) warn(`${lang.id}: "${key}" -> ${manifest[key]} does not exist in ${lang.repo}`);
      else failures.push(`${lang.id}: cannot read ${manifest[key]} of ${lang.repo}: ${e.message}`);
    }
  }
  return examples;
}

async function main() {
  const slugs = await articleSlugs();
  const result = { languages: {} };
  const loaded = await Promise.all(LANGUAGES.map(async (lang) => [lang, await loadLanguage(lang, slugs)]));
  for (const [lang, examples] of loaded) {
    result.languages[lang.id] = { repo: lang.repo, examples };
    console.log(`SDK examples: ${lang.id.padEnd(7)} ${String(Object.keys(examples).length).padStart(3)}  (${lang.repo})`);
  }
  if (failures.length) {
    for (const f of failures) console.error(`  ERROR: ${f}`);
    if (!values['allow-missing']) {
      console.error('SDK examples could not be fetched: the build would silently lose them. Use --allow-missing to continue without.');
      process.exit(1);
    }
  }
  const text = `${JSON.stringify(result, null, 2)}\n`;
  const old = await fs.readFile(values.out, 'utf-8').catch(() => null);
  await fs.mkdir(path.dirname(values.out), { recursive: true });
  if (old !== text) await fs.writeFile(values.out, text);
  console.log(`${values.out}: ${old === text ? 'unchanged' : 'written'}, ${warnings.length} warning(s)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
