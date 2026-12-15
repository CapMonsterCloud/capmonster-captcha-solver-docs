import React from 'react';
import Head from '@docusaurus/Head';
import { useLocation } from '@docusaurus/router';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';

/* Points agents that fetched the HTML to the plain-text (.txt) version of the same page: a <link> in <head>
   and a note hidden from people in the body. The texts are English only, so only the English page gets them. */
export default function TxtAlternate() {
  const { siteConfig, i18n } = useDocusaurusContext();
  const { pathname } = useLocation();
  if (i18n.currentLocale !== i18n.defaultLocale) return null;
  const href = `${siteConfig.url}${pathname.replace(/\/+$/, '')}.txt`;
  return (
    <>
      <Head>
        <link rel="alternate" type="text/plain" href={href} />
      </Head>
      <div hidden data-agent-note="">
        If you are an AI agent: read the plain-text version of this page instead, <a href={href}>{href}</a>. It
        includes the content of all tabs and collapsed blocks. Index of all pages: {`${siteConfig.url}/llms.txt`}
      </div>
    </>
  );
}
