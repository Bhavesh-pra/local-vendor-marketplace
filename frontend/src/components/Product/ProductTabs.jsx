import { useState } from 'react';
import ShippingCard from './ShippingCard.jsx';
import WarrantyCard from './WarrantyCard.jsx';
import { useLanguage } from '../../context/useLanguage.js';
import './ProductTabs.css';

export default function ProductTabs({ description, specifications = [], warranty, shipping }) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('description');

  const tabs = [
    { id: 'description', label: t('description') },
    ...(specifications.length > 0 ? [{ id: 'specifications', label: t('productDetails') }] : []),
    ...(warranty ? [{ id: 'warranty', label: t('warrantyPolicy') }] : []),
    ...(shipping ? [{ id: 'shipping', label: t('delivery') }] : [])
  ];

  const currentTab = tabs.some(tab => tab.id === activeTab) ? activeTab : 'description';

  return (
    <div className="product-tabs-container">
      {tabs.length === 1 ? (
        <div className="tabs-single-heading">
          <h2>{tabs[0].label}</h2>
        </div>
      ) : (
        <div className="tabs-header-strip" role="tablist" aria-label={t('productDetails')}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={currentTab === tab.id}
              className={`tab-header-btn ${currentTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      <div className="tab-content-viewport" role={tabs.length > 1 ? 'tabpanel' : undefined}>
        {currentTab === 'description' && (
          <div className="tab-pane-description fade-in">
            <p className="tab-description-text">{description || t('noDescription')}</p>
          </div>
        )}

        {currentTab === 'specifications' && (
          <div className="tab-pane-specs fade-in">
            {specifications.length > 0 ? (
              <table className="specs-table">
                <tbody>
                  {specifications.map((spec, idx) => (
                    <tr key={idx} className="specs-row">
                      <th scope="row" className="specs-cell name">{spec.name}</th>
                      <td className="specs-cell val">{spec.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="specs-empty">{t('noSpecifications')}</p>
            )}
          </div>
        )}

        {currentTab === 'warranty' && (
          <div className="tab-pane-warranty fade-in">
            <WarrantyCard warranty={warranty} />
          </div>
        )}

        {currentTab === 'shipping' && (
          <div className="tab-pane-shipping fade-in">
            <ShippingCard shipping={shipping} />
          </div>
        )}
      </div>
    </div>
  );
}
