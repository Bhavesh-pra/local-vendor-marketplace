import { useEffect, useRef } from 'react';
import { X, Check } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

const SORT_OPTIONS = [
  { value: 'relevance', labelKey: 'relevance' },
  { value: 'popularity', labelKey: 'popularity' },
  { value: 'newest', labelKey: 'newest' },
  { value: 'price_asc', labelKey: 'priceLowHigh' },
  { value: 'price_desc', labelKey: 'priceHighLow' },
  { value: 'rating_desc', labelKey: 'topRated' },
];

export function MobileSortSheet({ isOpen, onClose, currentSort = 'relevance', onSortChange }) {
  const { t } = useLanguage();
  const dialogRef = useRef(null);
  const wasOpenRef = useRef(false);
  const returnFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) window.setTimeout(() => returnFocusRef.current?.focus(), 0);
      wasOpenRef.current = false;
      return undefined;
    }

    if (!wasOpenRef.current) {
      returnFocusRef.current = document.querySelector('[aria-controls="mobile-sort-sheet"]') || document.activeElement;
    }
    wasOpenRef.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll('button:not([disabled])') || [])
        .filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dialogRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSelect = (val) => {
    onSortChange?.(val);
    onClose();
  };

  return (
    <div
      id="mobile-sort-sheet"
      ref={dialogRef}
      className="mobile-sort-sheet-container"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-sort-sheet-title"
    >
      {/* Backdrop */}
      <div className="mobile-sort-sheet__backdrop" onClick={onClose} aria-hidden="true" />
      
      {/* Bottom Sheet Wrapper */}
      <div className="mobile-sort-sheet__content">
        <div className="mobile-sort-sheet__header">
          <span id="mobile-sort-sheet-title" className="mobile-sort-sheet__title">{t('sortBy')}</span>
          <button
            type="button"
            className="mobile-sort-sheet__close-btn"
            onClick={onClose}
            aria-label={t('closeSort')}
            autoFocus
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <ul className="mobile-sort-sheet__options-list">
          {SORT_OPTIONS.map(opt => {
            const isSelected = currentSort === opt.value;
            return (
              <li key={opt.value}>
                <button
                  type="button"
                  className={`mobile-sort-sheet__option-btn ${isSelected ? 'mobile-sort-sheet__option-btn--selected' : ''}`}
                  onClick={() => handleSelect(opt.value)}
                >
                  <span className="mobile-sort-sheet__option-label">{t(opt.labelKey)}</span>
                  {isSelected && <Check size={18} className="mobile-sort-sheet__check-icon" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
