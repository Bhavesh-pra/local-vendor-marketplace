import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { submitReturnRequest } from '../../../services/orderService.js';
import { useToast } from '../../../hooks/useToast.js';
import { useLanguage } from '../../../context/useLanguage.js';
import { Spinner } from '../../../components/ui/Spinner/index.jsx';
import './ReturnRequestModal.css';

const REASONS = [
  { code: 'DAMAGED_ITEM', key: 'returnReasonDamaged' },
  { code: 'WRONG_ITEM_RECEIVED', key: 'returnReasonWrong' },
  { code: 'MISSING_PARTS', key: 'returnReasonMissing' },
  { code: 'NOT_AS_DESCRIBED', key: 'returnReasonNotAsDescribed' },
  { code: 'QUALITY_ISSUE', key: 'returnReasonQuality' },
  { code: 'SIZE_ISSUE', key: 'returnReasonSize' },
  { code: 'CHANGED_MIND', key: 'returnReasonChangedMind' },
  { code: 'OTHER', key: 'returnReasonOther' },
];

export default function ReturnRequestModal({ isOpen, onClose, orderId, variantId, requestType, productName, onSubmitted }) {
  const { showToast } = useToast();
  const { t } = useLanguage();
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const submittingRef = useRef(false);
  const [reasonCode, setReasonCode] = useState('');
  const [description, setDescription] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !submittingRef.current) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const controls = [...dialogRef.current.querySelectorAll(
        'button:not(:disabled), select:not(:disabled), textarea:not(:disabled), input:not(:disabled), a[href]'
      )].filter((control) => control.getAttribute('aria-hidden') !== 'true');
      if (controls.length === 0) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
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
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!reasonCode) {
      setReasonError(true);
      dialogRef.current?.querySelector('#return-reason-code')?.focus();
      return;
    }

    setReasonError(false);
    setSubmitting(true);
    try {
      await submitReturnRequest(orderId, variantId, {
        request_type: requestType,
        reason_code: reasonCode,
        reason_description: description.trim(),
      });
      showToast('success', t(requestType === 'return' ? 'returnSubmitted' : 'replacementSubmitted'));
      onSubmitted();
      onCloseRef.current();
    } catch {
      showToast('error', t('returnSubmitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const titleKey = requestType === 'return' ? 'requestReturn' : 'requestReplacement';

  return (
    <div
      className="return-modal-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onCloseRef.current();
      }}
    >
      <div
        ref={dialogRef}
        className="return-modal-container"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="return-modal-header">
          <h2 id={titleId} className="return-modal-title">{t(titleKey)}</h2>
          <button
            ref={closeButtonRef}
            type="button"
            className="return-modal-close-btn"
            onClick={() => onCloseRef.current()}
            aria-label={t('closeDialog')}
            disabled={submitting}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="return-modal-form" noValidate>
          <p className="return-modal-product-name">
            {t('itemLabel')}: <strong>{productName}</strong>
          </p>

          <div className="return-modal-field">
            <label htmlFor="return-reason-code" className="return-modal-label">
              {t('returnReasonLabel')} <span aria-hidden="true">*</span>
            </label>
            <select
              id="return-reason-code"
              className="return-modal-select"
              value={reasonCode}
              onChange={(event) => {
                setReasonCode(event.target.value);
                setReasonError(false);
              }}
              aria-invalid={reasonError}
              aria-describedby={reasonError ? 'return-reason-error' : undefined}
              disabled={submitting}
            >
              <option value="">{t('returnSelectReason')}</option>
              {REASONS.map((reason) => (
                <option key={reason.code} value={reason.code}>{t(reason.key)}</option>
              ))}
            </select>
            {reasonError && <span id="return-reason-error" className="return-modal-error" role="alert">{t('returnReasonRequired')}</span>}
          </div>

          <div className="return-modal-field">
            <label htmlFor="return-reason-description" className="return-modal-label">
              {t('returnAdditionalComments')}
            </label>
            <textarea
              id="return-reason-description"
              className="return-modal-textarea"
              placeholder={t('returnCommentsHint')}
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={submitting}
            />
          </div>

          <footer className="return-modal-footer">
            <button
              type="button"
              className="return-modal-btn return-modal-btn--secondary"
              onClick={() => onCloseRef.current()}
              disabled={submitting}
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              className="return-modal-btn return-modal-btn--primary"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting && <Spinner size="sm" />}
              <span>{submitting ? t('returnSubmitting') : t('returnSubmit')}</span>
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
