import { pages, phone, email } from '../../../policies.json';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../../constants/routes.js';
import { STORE, normalizeExternalUrl } from '../../../config/store.js';
import { useLanguage } from '../../../context/useLanguage.js';
import { useStoreProfile } from '../../../context/useStoreProfile.js';
import { InstallApp } from './InstallApp.jsx';
import './index.css';

/**
 * Footer — minimal brand footer.
 */
export function Footer() {
  const { t, language } = useLanguage();
  const { profile } = useStoreProfile();
  const year = new Date().getFullYear();

  return (
    <footer className="footer" role="contentinfo">
      <div className="footer__inner container">
        <div className="footer__brand">
          <span className="footer__logo-icon" aria-hidden="true"><img src="/hariom-logo.png" alt="" loading="lazy" /></span>
          <div>
            <p className="footer__brand-name">{profile.storeName || STORE.name}</p>
            <p className="footer__tagline">{t('storeTagline')}</p>
          </div>
        </div>

        <address className="footer__store-contact">
          <span>{profile.address}</span>
          <a href={profile.directionsUrl || STORE.directionsUrl} target="_blank" rel="noreferrer">{t('directions')}</a>
          {profile.hours && <span>{t('hours')}: {profile.hours}</span>}
          {profile.phone && <a href={`tel:${profile.phone}`}>Call {profile.phone}</a>}
          {profile.whatsapp && <a href={`https://wa.me/${profile.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a>}
          {normalizeExternalUrl(profile.instagram) && <a href={normalizeExternalUrl(profile.instagram)} target="_blank" rel="noreferrer">Instagram</a>}
          {normalizeExternalUrl(profile.linkedIn) && <a href={normalizeExternalUrl(profile.linkedIn)} target="_blank" rel="noreferrer">LinkedIn</a>}
        </address>

        <nav className="footer__nav" aria-label="Footer navigation">
          <Link to={ROUTES.HOME} className="footer__link">{t('footerShop')}</Link>
          <Link to={ROUTES.CART} className="footer__link">{t('cart')}</Link>
          <Link to={ROUTES.ORDERS} className="footer__link">{t('orders')}</Link>
          <Link to={ROUTES.LOGIN} className="footer__link">{t('footerLogin')}</Link>
          <InstallApp language={language} />
        </nav>

        {(profile.deliveryPolicy || profile.returnsPolicy || profile.supportPolicy) && <section className="footer__policies" aria-label="Store policies">
          {profile.deliveryPolicy && <div><h2>{t('deliveryPolicy')}</h2><p>{profile.deliveryPolicy}</p></div>}
          {profile.returnsPolicy && <div><h2>{t('returnsPolicy')}</h2><p>{profile.returnsPolicy}</p></div>}
          {profile.supportPolicy && <div><h2>{t('supportPolicy')}</h2><p>{profile.supportPolicy}</p></div>}
        </section>}

        <nav className="footer__help" aria-label={pages['contact-us'][language][0]}>
          {Object.entries(pages).map(([slug,copy]) => <Link className="footer__link" to={'/'+slug} key={slug}>{copy[language][0]}</Link>)}
          <a className="footer__link" href={'tel:'+phone}>+91 72761 86976</a>
          <a className="footer__link" href={'mailto:'+email}>{email}</a>
        </nav>
        <p className="footer__copy">
          © {year} {profile.storeName || STORE.name}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
