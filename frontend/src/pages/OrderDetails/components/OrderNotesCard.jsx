import { FileText } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './OrderNotesCard.css';

export default function OrderNotesCard({ notes }) {
  const { t } = useLanguage();
  if (!notes) return null;

  return (
    <div className="order-notes-card">
      <div className="order-notes-card__title">
        <FileText size={16} />
        <span>{t('deliveryInstructions')}</span>
      </div>
      <p className="order-notes-card__content">{notes}</p>
    </div>
  );
}
