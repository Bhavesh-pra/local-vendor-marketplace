import './VariantSelector.css';
import { useLanguage } from '../../context/useLanguage.js';

import { optionName } from '../../lib/optionName.js';

export default function VariantSelector({ variants = [], selectedId, onSelect }) {
  const { language, t } = useLanguage();
  const label = { mr: 'पर्याय निवडा', hi: 'विकल्प चुनें', en: 'Choose an option' }[language];
  if (variants.length < 2) return null;
  return <div className="variant-selector-wrapper">
    <div className="variant-group">
      <span className="variant-group-label">{label}</span>
      <div className="variant-options" role="group" aria-label={label}>
        {variants.map(v => {
          const selected = selectedId === v.variant_id;
          const available = v.status === 'active' && Number(v.available_stock) > 0;
          const name = optionName(v);
          const duplicate = variants.some(other => other.variant_id !== v.variant_id && optionName(other) === name);
          return <button key={v.variant_id} type="button" aria-pressed={selected}
            className={'variant-pill size-pill' + (selected ? ' active' : '')}
            disabled={!available} onClick={() => onSelect(v.variant_id)}>
            {name}{duplicate ? ' · ' + (v.sku || v.variant_id) : ''} · {available ? '₹' + Number(v.selling_price).toLocaleString('en-IN') : t('outOfStockLabel')}
          </button>;
        })}
      </div>
    </div>
  </div>;
}
