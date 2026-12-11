/**
 * Phase 5E — Notifications Page
 */
import { useState, useEffect, useCallback } from 'react';
import { getNotifications, markAsRead, markAllAsRead } from '../../services/notificationService.js';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { Bell, Check, CheckCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../context/useLanguage.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import './index.css';

export default function Notifications() {
  const { t, language } = useLanguage();
  useDocumentTitle(t('notifications'));
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getNotifications({ page, limit });
      if (!Array.isArray(data?.notifications)
        || !Number.isFinite(Number(data.total))
        || !Number.isFinite(Number(data.unread_count))
        || typeof data.has_next !== 'boolean'
        || data.notifications.some((notification) => !notification
          || typeof notification !== 'object'
          || notification.notification_id == null
          || typeof notification.title !== 'string'
          || typeof notification.message !== 'string'
          || typeof notification.is_read !== 'boolean'
          || !Number.isFinite(Date.parse(notification.created_at)))) {
        throw new Error(t('notificationsLoadError'));
      }
      setNotifications(data.notifications);
      setTotal(Number.isFinite(Number(data.total)) ? Math.max(0, Number(data.total)) : 0);
      setUnreadCount(Number.isFinite(Number(data.unread_count)) ? Math.max(0, Number(data.unread_count)) : 0);
      setHasNext(data.has_next === true);
    } catch {
      setNotifications([]);
      setTotal(0);
      setUnreadCount(0);
      setHasNext(false);
      setError(t('notificationsLoadError'));
    } finally {
      setLoading(false);
    }
  }, [page, limit, t]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const handleMarkRead = async (id) => {
    setActionError('');
    try {
      await markAsRead(id);
    } catch {
      setActionError(t('notificationUpdateError'));
      return;
    }
    await fetchNotifications();
  };

  const handleMarkAllRead = async () => {
    setActionError('');
    try {
      await markAllAsRead();
    } catch {
      setActionError(t('notificationUpdateError'));
      return;
    }
    await fetchNotifications();
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <PageLayout>
      <div className="notifications-page container">
        <header className="notifications-page__header">
          <div className="notifications-page__title-group">
            <h1 className="notifications-page__title">{t('notifications')}</h1>
            <p className="notifications-page__subtitle">
              {t('notificationsSubtitle').replace('{count}', String(unreadCount))}
            </p>
          </div>

          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllRead}
              className="notifications-page__mark-all-btn"
              type="button"
            >
              <CheckCheck size={16} aria-hidden="true" />
              <span>{t('markAllRead')}</span>
            </button>
          )}
        </header>

          {actionError && (
            <div className="notifications-page__error" role="alert">
              <p>{actionError}</p>
            </div>
          )}

        {error && (
          <div className="notifications-page__error" role="alert">
            <p>{error}</p>
            <button type="button" className="btn btn--outline" onClick={fetchNotifications}>{t('tryAgain')}</button>
          </div>
        )}

        {loading ? (
          <div className="notifications-page__loading" role="status">{t('loadingNotifications')}</div>
        ) : error ? null : notifications.length === 0 ? (
          <div className="notifications-page__empty">
            <div className="notifications-page__empty-icon">
              <Bell size={48} aria-hidden="true" />
            </div>
            <h3>{t('noNotifications')}</h3>
            <p>{t('notificationsEmptyHint')}</p>
          </div>
        ) : (
          <div className="notifications-page__content">
            <div className="notifications-list">
              {notifications.map((notif) => (
                <div
                  key={notif.notification_id}
                  className={`notification-item ${!notif.is_read ? 'notification-item--unread' : ''}`}
                >
                  <div className="notification-item__indicator" />
                  <div className="notification-item__main">
                    <div className="notification-item__header">
                      <h3 className="notification-item__title">{notif.title}</h3>
                      <span className="notification-item__time">
                        {new Date(notif.created_at).toLocaleString(language === 'mr' ? 'mr-IN' : 'en-IN')}
                      </span>
                    </div>
                    <p className="notification-item__message">{notif.message}</p>
                  </div>
                  {!notif.is_read && (
                    <button
                      onClick={() => handleMarkRead(notif.notification_id)}
                      className="notification-item__read-btn"
                      aria-label={t('notificationMarkRead')}
                      type="button"
                    >
                      <Check size={18} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="notifications-page__pagination">
                <button
                  onClick={() => setPage((p) => Math.max(p - 1, 1))}
                  disabled={page === 1}
                  className="notifications-page__pagination-btn"
                  aria-label={t('previousPage')}
                  type="button"
                >
                  <ChevronLeft size={20} aria-hidden="true" />
                </button>
                <span className="notifications-page__pagination-info">
                  {t('pageOf').replace('{page}', String(page)).replace('{total}', String(totalPages))}
                </span>
                <button
                  onClick={() => setPage((p) => (hasNext ? p + 1 : p))}
                  disabled={!hasNext}
                  className="notifications-page__pagination-btn"
                  aria-label={t('nextPage')}
                  type="button"
                >
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </PageLayout>
  );
}
