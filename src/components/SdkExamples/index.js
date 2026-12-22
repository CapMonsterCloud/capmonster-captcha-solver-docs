import React from 'react';
import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import CodeBlock from '@theme/CodeBlock';
// The themed <details> that MDX uses for <details> in the articles (styled arrow, separator, animation); a plain <details> looks different.
import Details from '@theme/MDXComponents/Details';
import BlogLink from '@theme/BlogLink';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import data from '@site/src/data/sdk-examples.generated.json';
import { buildTabs, parseVariants } from './model.mjs';

// The SDK examples of a captcha type page. The code is not written in the article: it lives in the SDK repositories
// (examples/index.json) and is copied into src/data/sdk-examples.generated.json by scripts/fetch-sdk-examples.mjs
// before every build, so the examples are in the HTML and in the .txt files alike.
//
//   <SdkExamples slug="no-captcha-task" />
//   <SdkExamples slug="hunt-task" variants='[{"id":"xhd","title":"..."},{"id":"solve","title":"..."}]' blogPython="https://..." />
//
// slug     path of the article under docs/captchas without extension (the key of the manifest)
// variants JSON: the examples of one article that are shown as separate blocks; the titles are in the language of the article
// blogJs / blogPython / blogCsharp   link to the blog article for that language (optional)

/** [text](url) and `code` only: the single line above a tab. */
function renderInline(text) {
  return text.split(/(\[[^\]]+\]\([^)]+\)|`[^`]+`)/g).map((part, i) => {
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>;
    const code = part.match(/^`([^`]+)`$/);
    return code ? <code key={i}>{code[1]}</code> : part;
  });
}

export default function SdkExamples({ slug, variants, blogJs, blogPython, blogCsharp }) {
  const { i18n } = useDocusaurusContext();
  const tabs = buildTabs({
    data,
    slug,
    variants: parseVariants(variants),
    locale: i18n.currentLocale,
    blog: { js: blogJs, python: blogPython, csharp: blogCsharp },
  });
  if (!tabs.length) return null;

  return (
    <Tabs className="full-width-tabs filled-tabs request-tabs" groupId="captcha-type">
      {tabs.map((tab, i) => (
        <TabItem key={tab.lang.id} value={tab.lang.id} label={tab.lang.label} default={i === 0} className="method-panel">
          {tab.blocks.map((b, bi) => (
            <Details key={b.summary}>
              <summary>{b.summary}</summary>
              {/* as in the original articles: the line about the SDK is inside the block, above the code */}
              {bi === 0 && tab.line && <p>{renderInline(tab.line)}</p>}
              <CodeBlock language={tab.lang.fence}>{b.code}</CodeBlock>
            </Details>
          ))}
          {tab.blogUrl && <BlogLink url={tab.blogUrl} />}
        </TabItem>
      ))}
    </Tabs>
  );
}
