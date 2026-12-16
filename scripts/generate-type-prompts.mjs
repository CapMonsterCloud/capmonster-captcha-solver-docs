#!/usr/bin/env node
/**
 * Generates a prompt for an AI agent for every captcha type page that has a <TypePrompt name="..." slug="..." /> card.
 *
 *   static/prompts/types/<slug>.md   (generated, git-ignored; the card fetches it in the browser)
 *
 * The prompt is assembled from
 *   - the common parts of static/prompts/integrate-capmonster.md (readiness check, steps, SDKs, documentation links),
 *     so both prompts stay in sync;
 *   - the data of the page (English source): title, task types from the "type" fields of the request examples,
 *     the recommended timeout line;
 *   - optional notes per page: scripts/type-prompt-notes.json  { "<slug>": ["line", ...] }.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_URL = (process.env.SITE_URL || 'https://docs.capmonster.cloud').replace(/\/$/, '');
const EN_CAPTCHAS = path.join(ROOT, 'i18n/en/docusaurus-plugin-content-docs/current/captchas');
const COMMON = path.join(ROOT, 'static/prompts/integrate-capmonster.md');
const NOTES = path.join(ROOT, 'scripts/type-prompt-notes.json');
const OUT = path.join(ROOT, 'static/prompts/types');

// the same renames the .txt generator applies to the task type names
const TASK_TYPE_FIXES = [
  [/\bNoCaptchaTask(Proxyless)?\b/g, 'RecaptchaV2Task$1'],
  [/\breCAPTCHAV2Task\b/g, 'RecaptchaV2Task'],
];
const fixTypes = (s) => TASK_TYPE_FIXES.reduce((t, [re, to]) => t.replace(re, to), s);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith('.mdx') ? [p] : [];
  });
}

/** Sections of the common prompt by their heading line. */
function readCommon() {
  const text = fs.readFileSync(COMMON, 'utf8').replace(/\r\n/g, '\n');
  const blocks = text.split(/\n\n(?=(?:ABOUT |FIRST, CHECK|WHAT TO DO AFTER THAT|SDKs\n|DOCUMENTATION))/);
  const find = (prefix) => {
    const b = blocks.find((x) => x.startsWith(prefix));
    if (!b) throw new Error(`generate-type-prompts: section "${prefix}" not found in ${path.relative(ROOT, COMMON)}`);
    return b.trim();
  };
  const steps = find('WHAT TO DO AFTER THAT')
    .split('\n')
    .filter((l) => /^\d+\. /.test(l))
    .map((l) => l.replace(/^\d+\. /, ''));
  if (steps.length < 6) throw new Error('generate-type-prompts: expected 6 steps in the common prompt');
  return {
    ready: find('FIRST, CHECK'),
    sdks: find('SDKs\n'),
    docs: find('DOCUMENTATION'),
    // steps 3-6 of the common prompt: SDK, integration, one User-Agent, no paid run without asking
    shared: steps.slice(2),
  };
}

function buildPrompt({ name, slug, types, timeout, notes }, common) {
  const url = `${SITE_URL}/docs/captchas/${slug}.txt`;
  const typeLine = types.length
    ? `API task type: ${types.map((t) => `\`${t}\``).join(', ')} (take the name from the \`type\` field of the request examples on the page below, never from memory or the URL).`
    : 'Take the API task type name from the `type` field of the request examples on the page below, never from memory or the URL.';
  const lines = [
    `Help me solve a ${name} captcha with CapMonster Cloud in my project. I may be new to the service, so say in plain words what you are about to do and why, and ask me before anything that changes files, costs money or touches a website. Answer in the language I write in.`,
    '',
    'THIS CAPTCHA',
    `Type: ${name}. ${typeLine}`,
    `Read this page first: it holds the parameters, the request and response examples and how to find the parameters: ${url}`,
  ];
  if (timeout) lines.push(`Recommended wait timeout for the result: ${timeout} s.`);
  for (const n of notes) lines.push(n);
  lines.push('', common.ready, '', 'HOW TO WORK');
  const own = [
    'Look at my project (read only): language, framework, where the captcha appears and what should happen after it is solved. If something is unclear, ask me.',
    'Take the parameters from the live page that shows the captcha right before creating the task: some values change on every page load.',
  ];
  [...own, ...common.shared].forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  lines.push('', common.sdks, '', common.docs, '');
  return lines.join('\n');
}

const common = readCommon();
const notes = fs.existsSync(NOTES) ? JSON.parse(fs.readFileSync(NOTES, 'utf8')) : {};
fs.rmSync(OUT, { recursive: true, force: true });

let count = 0;
const problems = [];
for (const file of walk(EN_CAPTCHAS).sort()) {
  const src = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const card = src.match(/<TypePrompt\b([^>]*?)\/>/);
  if (!card) continue;
  const name = (card[1].match(/\bname=["']([^"']+)["']/) || [])[1];
  const slug = (card[1].match(/\bslug=["']([^"']+)["']/) || [])[1];
  if (!name || !slug) {
    problems.push(`${path.relative(ROOT, file)}: <TypePrompt> needs name and slug`);
    continue;
  }
  if (slug !== path.relative(EN_CAPTCHAS, file).replace(/\.mdx$/, '').split(path.sep).join('/')) {
    problems.push(`${path.relative(ROOT, file)}: slug "${slug}" does not match the file path`);
  }
  const types = [...new Set([...fixTypes(src).matchAll(/"type"\s*:\s*"([A-Z][A-Za-z0-9]+)"/g)].map((m) => m[1]))];
  const timeout = (src.match(/<p className="doc-timeout">Recommended timeout: (\d+) s\.<\/p>/) || [])[1];
  const own = [...(notes[slug] || [])];
  if (slug.startsWith('compleximage/')) {
    own.unshift('This page describes one variant of ComplexImageTask: its parameters, metadata and examples are on this page.');
  }
  const out = path.join(OUT, `${slug}.md`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buildPrompt({ name, slug, types, timeout, notes: own }, common));
  count++;
}

console.log(`Generated ${count} captcha type prompts in ${path.relative(ROOT, OUT)}`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
