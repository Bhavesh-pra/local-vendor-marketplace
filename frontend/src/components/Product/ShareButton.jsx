import { useEffect, useRef, useState } from 'react';
import './ShareButton.css';
import { useLanguage } from '../../context/useLanguage.js';

export default function ShareButton() {
  const { t } = useLanguage();
  const [feedback, setFeedback] = useState(null);
  const feedbackTimer = useRef(null);

  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);

  const announce = (message, isError = false) => {
    window.clearTimeout(feedbackTimer.current);
    setFeedback({ message, isError });
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), 2500);
  };

  const copyLink = async (url) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        return true;
      }
    } catch {
      // Try the legacy selection-based copy path when permissions deny Clipboard API access.
    }

    const input = document.createElement('textarea');
    input.value = url;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    return copied;
  };

  const handleShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: document.title, url });
        announce(t('shareLinkShared'));
        return;
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }

    try {
      const copied = await copyLink(url);
      announce(copied ? t('shareLinkCopied') : t('shareLinkFailed'), !copied);
    } catch {
      announce(t('shareLinkFailed'), true);
    }
  };

  return (
    <div className="share-button-wrapper">
      <button type="button" className="share-btn" onClick={handleShare} aria-label={t('shareProduct')}>
        <span className="share-icon">🔗</span>
        <span className="share-text">{t('shareProduct')}</span>
      </button>
      {feedback && <span className={`share-tooltip${feedback.isError ? ' share-tooltip--error' : ''}`} role="status" aria-live="polite">{feedback.message}</span>}
    </div>
  );
}
