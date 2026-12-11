import { Check } from 'lucide-react';
import heroImage from '../../../assets/images/hero.jpg';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

/**
 * Hero — premium editorial banner on the Home page.
 * Displays a two-column layout on desktop, stacking on mobile.
 * Wraps in a CSS Grid wrapper to transition natural height collapses smoothly.
 */
export function Hero({ isVisible }) {
  const { t } = useLanguage();
  return (
    <div className={`hero-wrapper ${!isVisible ? 'hero-wrapper--hidden' : ''}`}>
      <div className="hero-wrapper-inner">
        <section className="hero" aria-label={t('homeEyebrow')}>
          <div className="hero__container">
            
            {/* Left Column (Heading + Eyebrow) */}
            <div className="hero__content-left">
              <p className="hero__eyebrow">{t('homeEyebrow')}</p>
              <h1 className="hero__heading">
                <span className="hero__heading-line">{t('homeHeadingOne')}</span>
                <span className="hero__heading-line hero__heading-highlight">{t('homeHeadingTwo')}</span>
              </h1>
            </div>

            {/* Middle Column (Actions, Trust Badges, Description) */}
            <div className="hero__content-middle">
              <div className="hero__actions">
                <a href="#products" className="hero__btn-primary">
                  {t('shopEssentials')}
                </a>
                <a href="#products" className="hero__btn-secondary">
                  {t('browseGroceries')} <span className="hero__btn-arrow">→</span>
                </a>
              </div>
              <div className="hero__trust-strip">
                <span className="hero__trust-item">
                  <Check size={14} className="hero__trust-icon" aria-hidden="true" />
                  <span>{t('secureCheckout')}</span>
                </span>
                <span className="hero__trust-item">
                  <Check size={14} className="hero__trust-icon" aria-hidden="true" />
                  <span>{t('localStore')}</span>
                </span>
                <span className="hero__trust-item">
                  <Check size={14} className="hero__trust-icon" aria-hidden="true" />
                  <span>{t('fastDelivery')}</span>
                </span>
              </div>
              <p className="hero__description">
                {t('homeDescription')}
              </p>
            </div>

            {/* Right Column (Visual) */}
            <div className="hero__visual-container">
              <div className="hero__visual">
                <img
                  src={heroImage}
                  alt="Everyday essentials from HariOm Kirana Store"
                  className="hero__image"
                  width="800"
                  height="600"
                  loading="eager"
                  fetchPriority="high"
                />
              </div>
            </div>

          </div>
        </section>
      </div>
    </div>
  );
}
