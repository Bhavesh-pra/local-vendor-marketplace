import { Check } from 'lucide-react';
import { useLanguage } from '../../context/useLanguage.js';
import { optionName } from '../../lib/optionName.js';
import { unitPrice } from '../../packs.mjs';
import './VariantSelector.css';

export default function VariantSelector({ variants = [], selectedId, onSelect }) {
  const { language, t } = useLanguage();
  const label = { mr: 'पर्याय निवडा', hi: 'विकल्प चुनें', en: 'Choose pack size' }[language];
  if (variants.length < 2) return null;

  const selectedVariant = variants.find(v => v.variant_id === selectedId);
  const selectedLabel = selectedVariant ? optionName(selectedVariant) : '';

  return (
    <div className="variant-selector-wrapper">
      <div className="variant-group">
        <div className="variant-group-header">
          <span className="variant-group-label">{label}</span>
          {selectedLabel && <span className="variant-selected-val">{selectedLabel}</span>}
        </div>
        <div className="variant-options" role="group" aria-label={label}>
          {variants.map(v => {
            const selected = selectedId === v.variant_id;
            const available = v.status === 'active' && Number(v.available_stock) > 0;
            const name = optionName(v);
            const duplicate = variants.some(other => other.variant_id !== v.variant_id && optionName(other) === name);
            const displayName = duplicate ? `${name} · ${v.sku || v.variant_id}` : name;
            const rate = available ? unitPrice(name, v.selling_price) : '';

            return (
              <button
                key={v.variant_id}
                type="button"
                aria-pressed={selected}
                className={`variant-option-card${selected ? ' active' : ''}${!available ? ' disabled' : ''}`}
                disabled={!available}
                onClick={() => onSelect(v.variant_id)}
              >
                <span className="variant-option-card__top">
                  <span className="variant-option-card__name">{displayName}</span>
                  {selected && (
                    <span className="variant-option-card__check" aria-hidden="true">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className="variant-option-card__meta">
                  {available ? (
                    <>
                      <span className="variant-option-card__price">
                        ₹{Number(v.selling_price).toLocaleString('en-IN')}
                      </span>
                      {rate && <span className="variant-option-card__rate">{rate}</span>}
                    </>
                  ) : (
                    <span className="variant-option-card__oos">{t('outOfStockLabel')}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
