import React, { useEffect, useId, useState } from 'react';
import CodeBlock from '@theme/CodeBlock';
import { translate } from '@docusaurus/Translate';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import styles from './styles.module.css';

/* `code` in a string prop becomes <code>: the same string is printed as is in the generated .txt. */
function renderInline(text) {
  return text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
}

function PromptIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path
        d="M4 6.5 9.5 12 4 17.5M12 18h8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Chevron({ open }) {
  return (
    <svg
      className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m3.5 6 4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/*
 * variant="card" (with title, description and an optional note): a compact "start with an agent" block.
 * Without variant the component renders the plain pair of buttons. The same url/txt props apply to both;
 * scripts/generate-llms.mjs turns the element into title + description + prompt link + note in the .txt.
 */
export default function RemotePrompt({
  url,
  id,
  variant,
  title,
  description,
  note,
  aside,
  copyLabel,
  copiedLabel,
  loadingLabel,
  showLabel,
  hideLabel,
  errorLabel,
  copyFailedLabel,
}) {
  const isCard = variant === 'card';
  const titleId = useId();
  // lets `#id` links to the card pass the broken-anchor check
  useBrokenLinks().collectAnchor(id);
  const [prompt, setPrompt] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState(false);

  const labels = {
    copy:
      copyLabel ??
      translate({
        id: 'remotePrompt.copyLabel',
        message: 'Скопировать prompt',
      }),

    copied:
      copiedLabel ??
      translate({
        id: 'remotePrompt.copiedLabel',
        message: 'Скопировано ✓',
      }),

    loading:
      loadingLabel ??
      translate({
        id: 'remotePrompt.loadingLabel',
        message: 'Загрузка...',
      }),

    show:
      showLabel ??
      translate({
        id: 'remotePrompt.showLabel',
        message: 'Показать prompt',
      }),

    hide:
      hideLabel ??
      translate({
        id: 'remotePrompt.hideLabel',
        message: 'Скрыть prompt',
      }),

    copyFailed:
      copyFailedLabel ??
      translate({
        id: 'remotePrompt.copyFailedLabel',
        message: 'Не удалось скопировать. Откройте prompt и скопируйте его вручную.',
      }),

    error:
      errorLabel ??
      translate({
        id: 'remotePrompt.errorLabel',
        message: 'Не удалось загрузить prompt.',
      }),
  };

  useEffect(() => {
    fetch(url)
      .then(response => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        return response.text();
      })
      .then(setPrompt)
      .catch(() => setError(true));
  }, [url]);

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      // no clipboard access (insecure context, permission denied): show the text to copy by hand
      setCopyFailed(true);
      setExpanded(true);
      return;
    }

    setCopyFailed(false);
    setCopied(true);

    setTimeout(() => {
      setCopied(false);
    }, 1500);
  };

  if (isCard) {
    return (
      <section className={styles.card} id={id} aria-labelledby={titleId}>
        <div className={styles.cardHead}>
          <span className={styles.iconBox}>
            <PromptIcon />
          </span>
          <div className={styles.cardText}>
            <h2 className={styles.cardTitle} id={titleId}>
              {title}
            </h2>
            {description && <p className={styles.cardDescription}>{description}</p>}
          </div>
        </div>

        {error ? (
          <p className={styles.cardError} role="alert">
            {labels.error}
          </p>
        ) : (
          <>
            <div className={styles.cardActions}>
              <button type="button" className={styles.copyButton} onClick={copyPrompt} disabled={!prompt}>
                {copied ? labels.copied : prompt ? labels.copy : labels.loading}
              </button>

              <button
                type="button"
                className={styles.cardToggle}
                onClick={() => setExpanded(value => !value)}
                aria-expanded={expanded}
                disabled={!prompt}
              >
                {expanded ? labels.hide : labels.show}
                <Chevron open={expanded} />
              </button>

              {aside && <span className={styles.cardAside}>{aside}</span>}
            </div>

            <span className={styles.srOnly} role="status">
              {copied ? labels.copied : ''}
            </span>
            {copyFailed && <p className={styles.cardError}>{labels.copyFailed}</p>}

            {expanded && prompt && (
              <div className={styles.cardPrompt}>
                <CodeBlock language="text">{prompt}</CodeBlock>
              </div>
            )}
          </>
        )}

        {note && <p className={styles.cardNote}>{renderInline(note)}</p>}
      </section>
    );
  }

  if (error) {
    return <div className="alert alert--danger">{labels.error}</div>;
  }

  return (
    <div className={styles.remotePrompt}>
      <div className={styles.actions}>
        <button
          type="button"
          data-gtm-id="docs-ai-prompt-copy-btn"
          className={styles.copyButton}
          onClick={copyPrompt}
          disabled={!prompt}
        >
          {copied ? labels.copied : prompt ? labels.copy : labels.loading}
        </button>

        {prompt && (
          <button
            type="button"
            data-gtm-id={expanded ? undefined : 'docs-ai-prompt-show-btn'}
            className={styles.toggleButton}
            onClick={() => setExpanded(value => !value)}
            aria-expanded={expanded}
          >
            {expanded ? labels.hide : labels.show}
            <span className={styles.toggleIcon}>{expanded ? '▲' : '▼'}</span>
          </button>
        )}
      </div>

      {expanded && (
        <div className={styles.promptContent}>
          <CodeBlock language="text">{prompt}</CodeBlock>
        </div>
      )}
    </div>
  );
}
