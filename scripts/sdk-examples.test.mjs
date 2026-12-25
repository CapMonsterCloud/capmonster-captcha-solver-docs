// node --test scripts/sdk-examples.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildTabs, expandSdkExamples, parseAttrs, propsFromAttrs } from '../src/components/SdkExamples/model.mjs';

const data = {
  languages: {
    js: { examples: { a: 'node();', 'a@browser': 'browser();', v: 'x', 'v#one': 'one();', 'v#two': 'two();' } },
    python: { examples: { a: 'print(1)\n\n', 'v#one': 'p1', 'v#two': 'p2' } },
    rust: { examples: { a: 'fn main() {}', v: 'rust_single();' } },
    go: { examples: {} },
  },
};
const variants = [{ id: 'one', title: 'First' }, { id: 'two', title: 'Second' }];

test('only languages with an example get a tab, in the fixed order', () => {
  const tabs = buildTabs({ data, slug: 'a', locale: 'en' });
  assert.deepEqual(tabs.map((t) => t.lang.id), ['js', 'python', 'rust']);
});

test('JS: the browser block comes first and the summaries tell them apart', () => {
  const js = buildTabs({ data, slug: 'a', locale: 'en' })[0];
  assert.deepEqual(js.blocks.map((b) => b.summary), ['Show code (for browser)', 'Show code (Node.js)']);
  assert.deepEqual(js.blocks.map((b) => b.code), ['browser();', 'node();']);
});

test('a language without a browser version has a single plain summary', () => {
  const py = buildTabs({ data, slug: 'a', locale: 'ru' })[1];
  assert.deepEqual(py.blocks.map((b) => b.summary), ['Показать код']);
  assert.equal(py.blocks[0].code, 'print(1)', 'trailing blank lines are trimmed');
});

test('variants: titled blocks where the language has them, the plain example where it has one block', () => {
  const tabs = buildTabs({ data, slug: 'v', variants, locale: 'en' });
  const by = Object.fromEntries(tabs.map((t) => [t.lang.id, t.blocks.map((b) => b.summary)]));
  assert.deepEqual(by.python, ['First', 'Second']);
  assert.deepEqual(by.js, ['First', 'Second']);
  assert.deepEqual(by.rust, ['Show code']);
});

test('SDK lines appear for rust, go and php only', () => {
  const rust = buildTabs({ data, slug: 'a', locale: 'ru' }).find((t) => t.lang.id === 'rust');
  assert.match(rust.line, /^Для Rust используйте официальный SDK/);
  assert.equal(buildTabs({ data, slug: 'a', locale: 'en' })[0].line, null);
});

test('an unknown locale falls back to English', () => {
  assert.equal(buildTabs({ data, slug: 'a', locale: 'fr' })[1].blocks[0].summary, 'Show code');
});

test('attributes: both quote styles, JSON variants and blog links', () => {
  const a = parseAttrs(`slug="x" variants='[{"id":"one","title":"First"}]' blogPython="https://b/p"`);
  const p = propsFromAttrs(a);
  assert.equal(p.slug, 'x');
  assert.deepEqual(p.variants, [{ id: 'one', title: 'First' }]);
  assert.equal(p.blog.python, 'https://b/p');
});

test('expandSdkExamples writes the MDX of a hand-written article', () => {
  const mdx = expandSdkExamples('Before\n\n<SdkExamples slug="a" blogPython="https://b/p" />\n\nAfter', { data, locale: 'en' });
  assert.match(mdx, /^Before\n\n<Tabs>/);
  assert.match(mdx, /<TabItem value="js" label="JavaScript \/ TypeScript" default>/);
  assert.match(mdx, /<summary>Show code \(for browser\)<\/summary>\n\n```js\nbrowser\(\);\n```/);
  assert.match(mdx, /<TabItem value="python" label="Python">[\s\S]*<BlogLink url="https:\/\/b\/p"\/>/);
  assert.match(mdx, /<\/Tabs>\n\nAfter$/);
  assert.doesNotMatch(mdx, /SdkExamples/);
});

test('an article without any example: the tag goes away and onMissing hears about it', () => {
  const missing = [];
  const out = expandSdkExamples('x <SdkExamples slug="nope" /> y', { data, locale: 'en', onMissing: (s) => missing.push(s) });
  assert.equal(out, 'x  y');
  assert.deepEqual(missing, ['nope']);
});

// ---- scripts/fetch-sdk-examples.mjs against local "repositories"
async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sdkex-'));
  const repo = async (id, manifest, files) => {
    const dir = path.join(root, id);
    await fs.mkdir(path.join(dir, 'examples'), { recursive: true });
    if (manifest) await fs.writeFile(path.join(dir, 'examples/index.json'), JSON.stringify(manifest));
    for (const [f, text] of Object.entries(files || {})) await fs.writeFile(path.join(dir, f), text);
    return dir;
  };
  return { root, repo };
}
const runFetch = (local, out, extra = []) => spawnSync('node', ['scripts/fetch-sdk-examples.mjs', `--out=${out}`, ...extra], {
  encoding: 'utf-8', env: { ...process.env, SDK_EXAMPLES_LOCAL: JSON.stringify(local) },
});

test('fetch: copies examples, skips a missing manifest, warns about a stray key and a missing file', async () => {
  const { root, repo } = await fixture();
  const py = await repo('python', { 'no-captcha-task': 'examples/a.py', 'no-such-article': 'examples/a.py', 'turnstile-task': 'examples/missing.py' }, { 'examples/a.py': 'print(1)\r\n' });
  const out = path.join(root, 'out.json');
  const r = runFetch({ python: py, js: path.join(root, 'nowhere') }, out);
  assert.equal(r.status, 0, r.stderr);
  const res = JSON.parse(await fs.readFile(out, 'utf-8'));
  assert.deepEqual(Object.keys(res.languages.python.examples), ['no-captcha-task']);
  assert.equal(res.languages.python.examples['no-captcha-task'], 'print(1)\n', 'CRLF is normalised');
  assert.match(r.stderr, /key "no-such-article" points to no article/);
  assert.match(r.stderr, /"turnstile-task" -> examples\/missing\.py does not exist/);
  assert.match(r.stderr, /js: no examples\/index\.json in capmonster-nodejs-captcha-solver yet/);
});

test('fetch: a manifest that is not a JSON object fails the build, --allow-missing lets it through', async () => {
  const { root, repo } = await fixture();
  const py = await repo('python', ['not', 'an', 'object']);
  const out = path.join(root, 'out.json');
  assert.equal(runFetch({ python: py }, out).status, 1);
  assert.equal(runFetch({ python: py }, out, ['--allow-missing']).status, 0);
});
