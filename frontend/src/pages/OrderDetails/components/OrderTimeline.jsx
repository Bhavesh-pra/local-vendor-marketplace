import React from 'react';
import { ShoppingBag, Box, Truck, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './OrderTimeline.css';

const ACTIVE_STEPS_MAP = {
  pending: 1,
  confirmed: 2,
  processing: 2,
  packed: 3,
  ready_for_pickup: 4,
  out_for_delivery: 4,
  shipped: 4,
  completed: 5,
  delivered: 5,
  cancelled: -1,
  returned: -2
};

export default function OrderTimeline({ status, fulfillmentMethod }) {
  const { t } = useLanguage();
  const isPickup = fulfillmentMethod === 'pickup';
  const currentStatus = status?.toLowerCase() || 'pending';
  const activeStep = ACTIVE_STEPS_MAP[currentStatus] || 1;

  if (currentStatus === 'cancelled') {
    return (
      <div className="order-timeline-widget">
        <h4 className="order-timeline-widget__title">{t('orderStatusTitle')}</h4>
        <div className="order-timeline-widget__steps-container">
          <div className="order-timeline-widget__steps order-timeline-widget__steps--cancelled">
            <div className="order-timeline-widget__step order-timeline-widget__step--completed">
              <div className="order-timeline-widget__icon-wrap">
                <CheckCircle2 size={16} />
              </div>
              <span className="order-timeline-widget__label">{t('orderStatusPlaced')}</span>
            </div>
            <div className="order-timeline-widget__connector order-timeline-widget__connector--cancelled"></div>
            <div className="order-timeline-widget__step order-timeline-widget__step--cancelled">
              <div className="order-timeline-widget__icon-wrap">
                <XCircle size={16} />
              </div>
              <span className="order-timeline-widget__label">{t('orderStatusCancelled')}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (currentStatus === 'returned') {
    return (
      <div className="order-timeline-widget">
        <h4 className="order-timeline-widget__title">{t('orderStatusTitle')}</h4>
        <div className="order-timeline-widget__steps-container">
          <div className="order-timeline-widget__steps order-timeline-widget__steps--returned">
            <div className="order-timeline-widget__step order-timeline-widget__step--completed">
              <div className="order-timeline-widget__icon-wrap">
                <CheckCircle2 size={16} />
              </div>
              <span className="order-timeline-widget__label">{t('orderStatusPlaced')}</span>
            </div>
            <div className="order-timeline-widget__connector order-timeline-widget__connector--returned"></div>
            <div className="order-timeline-widget__step order-timeline-widget__step--returned">
              <div className="order-timeline-widget__icon-wrap">
                <RotateCcw size={16} />
              </div>
              <span className="order-timeline-widget__label">{t('orderStatusReturned')}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const steps = [
    { label: t('orderStatusPlaced'), icon: ShoppingBag, level: 1 },
    { label: t('orderStatusConfirmed'), icon: Box, level: 2 },
    { label: t('orderStatusPacked'), icon: Box, level: 3 },
    { label: isPickup ? t('orderStatusReadyPickup') : t('orderStatusOutDelivery'), icon: Truck, level: 4 },
    { label: isPickup ? t('pickupCompleted') : t('orderStatusCompleted'), icon: CheckCircle2, level: 5 }
  ];

  return (
    <div className="order-timeline-widget">
      <h4 className="order-timeline-widget__title">{t('orderStatusTitle')}</h4>
      <div className="order-timeline-widget__steps-container">
        <div className="order-timeline-widget__steps">
          {steps.map((step, idx) => {
            const isCompleted = activeStep > step.level;
            const isActive = activeStep === step.level;
            const Icon = step.icon;

            let stepClass = 'order-timeline-widget__step--upcoming';
            if (isCompleted) stepClass = 'order-timeline-widget__step--completed';
            if (isActive) stepClass = 'order-timeline-widget__step--active';

            return (
              <React.Fragment key={idx}>
                <div className={`order-timeline-widget__step ${stepClass}`}>
                  <div className="order-timeline-widget__icon-wrap">
                    <Icon size={16} />
                  </div>
                  <span className="order-timeline-widget__label">{step.label}</span>
                </div>
                {idx < steps.length - 1 && (
                  <div className={`order-timeline-widget__connector 
                    ${isCompleted ? 'order-timeline-widget__connector--completed' : ''}`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
