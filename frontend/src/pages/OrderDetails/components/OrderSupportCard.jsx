import { Phone } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import { useStoreProfile } from '../../../context/useStoreProfile.js';
import './OrderSupportCard.css';

export default function OrderSupportCard() {
  const { t } = useLanguage();
  const { profile } = useStoreProfile();
  const phone = String(profile?.phone || '').trim();
  const dialablePhone = phone.replace(/[^\d+]/g, '');
  const phoneIsValid = dialablePhone.replace(/\D/g, '').length >= 10 && dialablePhone.replace(/\D/g, '').length <= 15;

  return (
    <section className="order-support-card" aria-labelledby="order-support-title">
      <h3 id="order-support-title" className="order-support-card__title">{t('orderSupportTitle')}</h3>
      <p className="order-support-card__subtitle">{t('orderSupportSubtitle')}</p>

      {phoneIsValid ? (
        <>
          <a href={`tel:${dialablePhone}`} className="order-support-card__phone">
            <Phone size={18} aria-hidden="true" />
            <span>{phone}</span>
          </a>
          <a href={`tel:${dialablePhone}`} className="btn btn--primary order-support-card__btn-contact">
            {t('contactStore')}
          </a>
        </>
      ) : (
        <p className="order-support-card__unavailable">{t('supportUnavailable')}</p>
      )}
    </section>
  );
}
