// Shared by the <SdkExamples/> component (webpack) and the scripts (node: fetch-sdk-examples, generate-llms).
// Plain ESM without JSX or JSON imports so that both can load it. The examples themselves are not here: they live in the SDK
// repositories and are copied into src/data/sdk-examples.generated.json at build time (scripts/fetch-sdk-examples.mjs).
//
// Manifest keys (examples/index.json in every SDK repo): `<article>`, `<article>#<variant>`, and for JS a browser version
// with the suffix `@browser`. `<article>` is the path of the article under docs/captchas without extension.

export const MANIFEST_PATH = 'examples/index.json';

// Order of the tabs on the page. `repo` is the GitHub repository of the SDK in the CapMonsterCloud organisation.
export const LANGUAGES = [
  { id: 'js', label: 'JavaScript / TypeScript', fence: 'js', repo: 'capmonster-nodejs-captcha-solver' },
  { id: 'python', label: 'Python', fence: 'python', repo: 'capmonster-python-captcha-solver' },
  { id: 'csharp', label: 'C#', fence: 'csharp', repo: 'capmonster-dotnet-captcha-solver' },
  { id: 'rust', label: 'Rust', fence: 'rust', repo: 'capmonster-rust-captcha-solver' },
  { id: 'go', label: 'Go', fence: 'go', repo: 'capmonster-go-captcha-solver' },
  { id: 'php', label: 'PHP', fence: 'php', repo: 'capmonster-php-captcha-solver' },
];

// Per locale: the summary of the code block and the line above the tabs of the SDKs that are not covered by a blog article.
// `lines` are Markdown (links and `code` only): the component renders them with renderInline(), the .txt takes them as is.
export const TEXTS = {
  en: {
    showCode: 'Show code',
    browserSuffix: ' (for browser)',
    nodeSuffix: ' (Node.js)',
    lines: {
      rust: 'For Rust, use the official SDK: [crates.io](https://crates.io/crates/capmonstercloud-client) and [Github](https://github.com/CapMonsterCloud/capmonster-rust-captcha-solver).',
      go: 'For Go, use the official SDK: [Github](https://github.com/CapMonsterCloud/capmonster-go-captcha-solver).',
      php: 'For PHP, use the official SDK: [Github](https://github.com/CapMonsterCloud/capmonster-php-captcha-solver). It requires PHP 8.1+ with the `curl` and `json` extensions. Install it with Composer: `composer require capmonstercloud/capmonster-client`.',
    },
  },
  ru: {
    showCode: 'Показать код',
    browserSuffix: ' (для браузера)',
    nodeSuffix: ' (Node.js)',
    lines: {
      rust: 'Для Rust используйте официальный SDK: [crates.io](https://crates.io/crates/capmonstercloud-client) и [Github](https://github.com/CapMonsterCloud/capmonster-rust-captcha-solver).',
      go: 'Для Go используйте официальный SDK: [Github](https://github.com/CapMonsterCloud/capmonster-go-captcha-solver).',
      php: 'Для PHP используйте официальный SDK: [Github](https://github.com/CapMonsterCloud/capmonster-php-captcha-solver). Нужен PHP 8.1+ с расширениями `curl` и `json`. Установите SDK через Composer: `composer require capmonstercloud/capmonster-client`.',
    },
  },
  'pt-br': {
    showCode: 'Mostrar código',
    browserSuffix: ' (para navegador)',
    nodeSuffix: ' (Node.js)',
    lines: {
      rust: 'Em Rust, use o SDK oficial: [crates.io](https://crates.io/crates/capmonstercloud-client) e [Github](https://github.com/CapMonsterCloud/capmonster-rust-captcha-solver).',
      go: 'Em Go, use o SDK oficial: [Github](https://github.com/CapMonsterCloud/capmonster-go-captcha-solver).',
      php: 'Em PHP, use o SDK oficial: [Github](https://github.com/CapMonsterCloud/capmonster-php-captcha-solver). Ele exige PHP 8.1+ com as extensões `curl` e `json`. Instale com o Composer: `composer require capmonstercloud/capmonster-client`.',
    },
  },
  zh: {
    showCode: '显示代码',
    browserSuffix: '（浏览器端）',
    nodeSuffix: '（Node.js）',
    lines: {
      rust: 'Rust 请使用官方 SDK：[crates.io](https://crates.io/crates/capmonstercloud-client) 和 [Github](https://github.com/CapMonsterCloud/capmonster-rust-captcha-solver)。',
      go: 'Go 请使用官方 SDK：[Github](https://github.com/CapMonsterCloud/capmonster-go-captcha-solver)。',
      php: 'PHP 请使用官方 SDK：[Github](https://github.com/CapMonsterCloud/capmonster-php-captcha-solver)。需要 PHP 8.1+，并启用 `curl` 和 `json` 扩展。使用 Composer 安装：`composer require capmonstercloud/capmonster-client`。',
    },
  },
};

export const textsFor = (locale) => TEXTS[String(locale || '').toLowerCase()] || TEXTS.en;

/** Props of <SdkExamples/> from the attribute string of the tag (the .txt generator) or from React props (the component). */
export function parseVariants(value) {
  if (!value) return [];
  const list = typeof value === 'string' ? JSON.parse(value) : value;
  return list.map((v) => ({ id: String(v.id), title: String(v.title) }));
}

const clean = (code) => String(code).replace(/\r\n?/g, '\n').replace(/\s+$/, '');

/**
 * What to show for one article: a list of tabs (only the languages that have an example), each with the line above it
 * and its code blocks. `data` is the generated file: { languages: { <id>: { examples: { <key>: <code> } } } }.
 *
 * Variants: if the language has at least one `<slug>#<variant>` example, every variant that exists becomes a block titled
 * with the variant title from the article; otherwise the plain `<slug>` example is used (a language may have one block
 * where another has two). Every block may have a browser version (`@browser`): the browser block comes first, the
 * summaries get the "(for browser)" / "(Node.js)" suffix.
 */
export function buildTabs({ data, slug, variants = [], locale, blog = {} }) {
  const t = textsFor(locale);
  const tabs = [];
  for (const lang of LANGUAGES) {
    const ex = (data && data.languages && data.languages[lang.id] && data.languages[lang.id].examples) || {};
    const variantKeys = variants.filter((v) => ex[`${slug}#${v.id}`] !== undefined || ex[`${slug}#${v.id}@browser`] !== undefined);
    const items = variantKeys.length
      ? variantKeys.map((v) => ({ key: `${slug}#${v.id}`, base: v.title }))
      : [{ key: slug, base: t.showCode }];
    const blocks = [];
    for (const item of items) {
      const browser = ex[`${item.key}@browser`];
      const node = ex[item.key];
      if (browser !== undefined) blocks.push({ summary: item.base + t.browserSuffix, code: clean(browser) });
      if (node !== undefined) blocks.push({ summary: item.base + (browser !== undefined ? t.nodeSuffix : ''), code: clean(node) });
    }
    if (!blocks.length) continue;
    tabs.push({ lang, line: t.lines[lang.id] || null, blogUrl: blog[lang.id] || null, blocks });
  }
  return tabs;
}

/** Attributes of a JSX tag as a plain object (string attributes only, both quote styles). */
export function parseAttrs(attrs) {
  const out = {};
  for (const m of String(attrs).matchAll(/([A-Za-z][\w-]*)=(?:"([^"]*)"|'([^']*)')/g)) out[m[1]] = m[2] !== undefined ? m[2] : m[3];
  return out;
}

/** Props from the attributes of <SdkExamples .../> (blogJs / blogPython / blogCsharp are the links to the blog articles). */
export function propsFromAttrs(a) {
  return {
    slug: a.slug,
    variants: parseVariants(a.variants),
    blog: { js: a.blogJs, python: a.blogPython, csharp: a.blogCsharp },
  };
}

/**
 * The .txt generator: replace every <SdkExamples .../> in an MDX source with the MDX that the hand-written articles had
 * (Tabs > TabItem > details > fence), so that the rest of the converter treats it like any other page.
 * `onMissing(slug)` is called for an article without any example (the tag then disappears).
 */
export function expandSdkExamples(content, { data, locale, onMissing }) {
  return content.replace(/<SdkExamples\b([^>]*?)\/>/g, (whole, attrs) => {
    const props = propsFromAttrs(parseAttrs(attrs));
    if (!props.slug) return whole;
    const tabs = buildTabs({ data, locale, ...props });
    if (!tabs.length) {
      if (onMissing) onMissing(props.slug);
      return '';
    }
    const parts = tabs.map((tab, i) => {
      const blocks = tab.blocks.map((b) => `<details>\n<summary>${b.summary}</summary>\n\n\`\`\`${tab.lang.fence}\n${b.code}\n\`\`\`\n\n</details>`).join('\n\n');
      const blog = tab.blogUrl ? `\n\n<BlogLink url="${tab.blogUrl}"/>` : '';
      const line = tab.line ? `${tab.line}\n\n` : '';
      return `<TabItem value="${tab.lang.id}" label="${tab.lang.label}"${i === 0 ? ' default' : ''}>\n\n${line}${blocks}${blog}\n\n</TabItem>`;
    });
    return `<Tabs>\n\n${parts.join('\n\n')}\n\n</Tabs>`;
  });
}
