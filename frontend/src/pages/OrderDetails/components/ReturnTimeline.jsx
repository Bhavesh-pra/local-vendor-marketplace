import { useLanguage } from '../../../context/useLanguage.js';
import './ReturnTimeline.css';

const getTimelineSteps = (requestType) => {
  return requestType === 'return'
    ? ['returnStatusRequested', 'returnStatusApproved', 'returnStatusPickupScheduled', 'returnStatusPickedUp', 'returnStatusReceived', 'returnStatusRefunded', 'returnStatusCompleted']
    : ['returnStatusRequested', 'returnStatusApproved', 'returnStatusPickupScheduled', 'returnStatusPickedUp', 'returnStatusReceived', 'returnStatusReplacementShipped', 'returnStatusCompleted'];
};

const STATUS_KEYS = {
  REQUESTED: 'returnStatusRequested',
  APPROVED: 'returnStatusApproved',
  PICKUP_SCHEDULED: 'returnStatusPickupScheduled',
  PICKED_UP: 'returnStatusPickedUp',
  RECEIVED: 'returnStatusReceived',
  REFUNDED: 'returnStatusRefunded',
  REFUND_COMPLETED: 'returnStatusCompleted',
  REPLACEMENT_SHIPPED: 'returnStatusReplacementShipped',
  REPLACEMENT_COMPLETED: 'returnStatusCompleted',
  REJECTED: 'returnStatusRejected',
};

const getStatusStepIndex = (status, requestType) => {
  if (status === 'REJECTED') return { index: 1, isRejected: true };

  const steps = requestType === 'return'
    ? ['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'RECEIVED', 'REFUNDED', 'REFUND_COMPLETED']
    : ['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'RECEIVED', 'REPLACEMENT_SHIPPED', 'REPLACEMENT_COMPLETED'];

  const idx = steps.indexOf(status);
  return { index: idx !== -1 ? idx : 0, isRejected: false };
};

export default function ReturnTimeline({ status, requestType, adminNotes }) {
  const { t } = useLanguage();
  const { index: currentStepIndex, isRejected } = getStatusStepIndex(status, requestType);
  const steps = getTimelineSteps(requestType);
  const statusKey = STATUS_KEYS[status] || 'returnStatusRequested';

  return (
    <div className="return-timeline">
      <div className="return-timeline__header">
        <span className="return-timeline__status-badge">
          {t(requestType === 'return' ? 'requestReturn' : 'requestReplacement')}:{' '}
          <strong className={isRejected ? 'text-danger' : 'text-primary'}>
            {t(statusKey)}
          </strong>
        </span>
      </div>

      <div className="return-timeline__steps-container">
        <ul className="return-timeline__steps">
          {steps.map((step, idx) => {
            const isCompleted = idx < currentStepIndex;
            const isActive = idx === currentStepIndex && !isRejected;
            const isStepRejected = idx === 1 && isRejected;

            let stepClass = 'return-timeline__step--upcoming';
            if (isCompleted) stepClass = 'return-timeline__step--completed';
            else if (isActive) stepClass = 'return-timeline__step--active';
            else if (isStepRejected) stepClass = 'return-timeline__step--rejected';

            return (
              <li key={step} className={`return-timeline__step ${stepClass}`}>
                <div className="return-timeline__icon-wrapper">
                  <div className="return-timeline__step-indicator" />
                </div>
                <div className="return-timeline__step-content">
                  <span className="return-timeline__step-title">
                    {t(isStepRejected ? 'returnStatusRejected' : step)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {adminNotes && (
        <div className="return-timeline__notes">
          <span className="return-timeline__notes-label">{t('returnRemarks')}:</span>
          <p className="return-timeline__notes-text">{adminNotes}</p>
        </div>
      )}
    </div>
  );
}
