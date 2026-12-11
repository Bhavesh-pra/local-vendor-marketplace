import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLanguage } from '../../../context/useLanguage.js';
import './CancelOrderModal.css';

export default function CancelOrderModal({ isOpen, onClose, onConfirm, isCancelling }) {
  const { t } = useLanguage();
  const closeButtonRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    previousFocusRef.current = document.activeElement;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isCancelling) onCloseRef.current();
      if (event.key === 'Tab') {
        const controls = [...document.querySelectorAll('.cancel-order-modal-card button:not(:disabled)')];
        if (controls.length < 2) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus();
    };
  }, [isOpen, isCancelling]);

  if (!isOpen) return null;

  return (
    <div className="cancel-order-modal-overlay" onClick={(event) => { if (event.target === event.currentTarget && !isCancelling) onClose(); }}>
      <div className="cancel-order-modal-card" role="dialog" aria-modal="true" aria-labelledby="cancel-order-dialog-title">
        <button 
          className="cancel-order-modal-card__close-btn" 
          onClick={onClose} 
          aria-label={t('closeDialog')}
          ref={closeButtonRef}
          disabled={isCancelling}
          type="button"
        >
          <X size={18} />
        </button>

        <div className="cancel-order-modal-card__icon-wrap">
          <AlertTriangle size={32} />
        </div>

        <h3 id="cancel-order-dialog-title" className="cancel-order-modal-card__title">
          {t('cancelOrderConfirm')}
        </h3>
        <p className="cancel-order-modal-card__desc">
          {t('cancelOrderIrreversible')}
        </p>

        <div className="cancel-order-modal-card__actions">
          <button 
            type="button" 
            className="btn btn--outline cancel-order-modal-card__btn-keep" 
            onClick={onClose}
            disabled={isCancelling}
          >
            {t('keepOrder')}
          </button>
          <button 
            type="button" 
            className="btn btn--danger cancel-order-modal-card__btn-cancel" 
            onClick={onConfirm}
            disabled={isCancelling}
          >
            {isCancelling ? t('cancellingOrder') : t('cancelOrder')}
          </button>
        </div>
      </div>
    </div>
  );
}
