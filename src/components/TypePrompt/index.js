import React from 'react';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import RemotePrompt from '@site/src/components/RemotePrompt';

// Card at the top of a captcha type page: copy a ready-made prompt for an AI agent.
// The prompt text is generated at build time (scripts/generate-type-prompts.mjs) into /prompts/types/<slug>.md.
// Keep the texts in sync with COMPONENT_TEXT in scripts/generate-llms.mjs (typePromptTitle / typePromptText / mcpAside).
const translations = {
  en: {
    title: (name) => `Solve ${name} with an AI agent`,
    text: 'Paste the prompt into Claude Code, Codex, Cursor or another AI agent: it reads this page, takes the parameters from your site and adds the solving to your code.',
    mcp: 'or use CapMonster Cloud MCP',
  },
  ru: {
    title: (name) => `Решите ${name} с помощью AI-агента`,
    text: 'Вставьте промпт в Claude Code, Codex, Cursor или другого AI-агента: он прочитает эту страницу, возьмёт параметры с вашего сайта и встроит решение в ваш код.',
    mcp: 'или используйте CapMonster Cloud MCP',
    copy: 'Скопировать промпт',
    show: 'Показать промпт',
    hide: 'Скрыть промпт',
  },
  zh: {
    title: (name) => `使用 AI 代理解决 ${name}`,
    text: '将提示词（prompt）粘贴到 Claude Code、Codex、Cursor 或其他 AI 代理中：它会读取本页，从您的网站获取参数，并将验证码解决功能添加到您的代码中。',
    mcp: '或使用 CapMonster Cloud MCP',
  },
  'pt-br': {
    title: (name) => `Resolva ${name} com um agente de IA`,
    text: 'Cole o prompt no Claude Code, Codex, Cursor ou em outro agente de IA: ele lê esta página, pega os parâmetros do seu site e adiciona a resolução ao seu código.',
    mcp: 'ou use o CapMonster Cloud MCP',
  },
};

export default function TypePrompt({ name, slug }) {
  const { i18n } = useDocusaurusContext();
  const t = translations[i18n.currentLocale.toLowerCase()] || translations.en;

  return (
    <RemotePrompt
      variant="card"
      url={`/prompts/types/${slug}.md`}
      txt="link"
      title={t.title(name)}
      description={t.text}
      copyLabel={t.copy}
      showLabel={t.show}
      hideLabel={t.hide}
      aside={<Link to="/docs/mcp/">{t.mcp}</Link>}
    />
  );
}
