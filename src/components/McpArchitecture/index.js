import React from 'react';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import styles from './styles.module.css';

const translations = {
  en: {
    agent: 'AI agent',
    server: 'MCP server',
    api: 'CapMonster Cloud API',
    apiNote: 'tasks and solutions',
    browser: 'Browser',
    browserNote: 'page and CAPTCHA parameters',
    label: 'AI agent with two MCP servers: capmonster connects it to the CapMonster Cloud API, patchright connects it to the browser',
  },
  ru: {
    agent: 'ИИ-агент',
    server: 'MCP-сервер',
    api: 'CapMonster Cloud API',
    apiNote: 'задачи и решения',
    browser: 'Браузер',
    browserNote: 'страница и параметры CAPTCHA',
    label: 'ИИ-агент с двумя MCP-серверами: capmonster связывает его с CapMonster Cloud API, patchright с браузером',
  },
  zh: {
    agent: 'AI 代理',
    server: 'MCP 服务器',
    api: 'CapMonster Cloud API',
    apiNote: '任务和解决结果',
    browser: '浏览器',
    browserNote: '页面和 CAPTCHA 参数',
    label: 'AI 代理使用两个 MCP 服务器：capmonster 连接 CapMonster Cloud API，patchright 连接浏览器',
  },
  'pt-br': {
    agent: 'Agente de IA',
    server: 'servidor MCP',
    api: 'API do CapMonster Cloud',
    apiNote: 'tarefas e soluções',
    browser: 'Navegador',
    browserNote: 'página e parâmetros do CAPTCHA',
    label: 'Agente de IA com dois servidores MCP: o capmonster o conecta à API do CapMonster Cloud, o patchright ao navegador',
  },
};

export default function McpArchitecture() {
  const { i18n } = useDocusaurusContext();
  const t = translations[i18n.currentLocale.toLowerCase()] || translations.en;

  const row = (name, target, note) => (
    <div className={styles.row}>
      <div className={`${styles.node} ${styles.server}`}>
        <span className={styles.name}>{name}</span>
        <small>{t.server}</small>
      </div>
      <span className={styles.arrow} />
      <div className={`${styles.node} ${styles.target}`}>
        <span className={styles.title}>{target}</span>
        <small>{note}</small>
      </div>
    </div>
  );

  return (
    <div className={styles.root} role="img" aria-label={t.label}>
      <div className={`${styles.node} ${styles.agent}`}>{t.agent}</div>
      <div className={styles.trunk} />
      <div className={styles.branches}>
        {row('capmonster', t.api, t.apiNote)}
        {row('patchright', t.browser, t.browserNote)}
      </div>
    </div>
  );
}
