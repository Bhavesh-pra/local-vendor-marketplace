import React from 'react';
import { Landmark, Smartphone, CreditCard } from 'lucide-react';
import './CheckoutPaymentSelector.css';

import { Wallet } from 'lucide-react';
import { getPaymentConfig, getWalletBalance } from '../../../services/paymentService.js';

export function CheckoutPaymentSelector({ selectedMethod, onChange }) {
  const [walletBalance, setWalletBalance] = React.useState(null);
  const [onlineEnabled, setOnlineEnabled] = React.useState(false);

  React.useEffect(() => {
    getWalletBalance()
      .then((res) => setWalletBalance(res.balance))
      .catch(() => setWalletBalance(0));
    getPaymentConfig()
      .then((config) => setOnlineEnabled(Boolean(config.enabled && config.key_id)))
      .catch(() => setOnlineEnabled(false));
  }, []);

  const options = [
    {
      id: 'COD',
      label: 'Cash on Delivery (COD)',
      description: 'Pay with cash upon delivery',
      icon: Landmark,
      enabled: true
    },
    {
      id: 'UPI',
      label: 'UPI / Net Banking',
      description: onlineEnabled ? 'Pay online securely via Razorpay' : 'Online payments are not configured yet',
      icon: Smartphone,
      enabled: onlineEnabled
    },
    {
      id: 'CARD',
      label: 'Debit / Credit Card',
      description: onlineEnabled ? 'Pay by card securely via Razorpay' : 'Online payments are not configured yet',
      icon: CreditCard,
      enabled: onlineEnabled
    },
    {
      id: 'WALLET',
      label: 'Internal Wallet',
      description: walletBalance !== null ? `Balance: ₹${Number(walletBalance).toFixed(2)}` : 'Pay instantly from your wallet balance',
      icon: Wallet,
      enabled: false
    }
  ];

  return (
    <div className="checkout-payment-selector">
      <div className="checkout-payment-selector__header">
        <h4 className="checkout-payment-selector__title">Payment Method</h4>
      </div>

      <div className="checkout-payment-selector__grid">
        {options.map((opt) => {
          const Icon = opt.icon;
          const isSelected = opt.id === selectedMethod;
          return (
            <div
              key={opt.id}
              className={`checkout-payment-selector__tile ${isSelected ? 'checkout-payment-selector__tile--selected' : ''} ${!opt.enabled ? 'checkout-payment-selector__tile--disabled' : ''}`}
              onClick={() => opt.enabled && onChange(opt.id)}
              role="radio"
              aria-checked={isSelected}
              aria-disabled={!opt.enabled}
              tabIndex={opt.enabled ? 0 : -1}
              onKeyDown={(e) => {
                if (opt.enabled && (e.key === ' ' || e.key === 'Enter')) {
                  e.preventDefault();
                  onChange(opt.id);
                }
              }}
            >
              <div className="checkout-payment-selector__icon-wrap">
                <Icon size={20} className="checkout-payment-selector__icon" />
              </div>
              <div className="checkout-payment-selector__info">
                <div className="checkout-payment-selector__row">
                  <span className="checkout-payment-selector__label">{opt.label}</span>
                  {opt.badge && (
                    <span className="checkout-payment-selector__badge">{opt.badge}</span>
                  )}
                </div>
                <span className="checkout-payment-selector__desc">{opt.description}</span>
              </div>
              {opt.enabled && (
                <div className="checkout-payment-selector__radio">
                  <div className={`checkout-payment-selector__radio-inner ${isSelected ? 'checkout-payment-selector__radio-inner--active' : ''}`} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
export default CheckoutPaymentSelector;
