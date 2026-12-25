import { PhoneSignIn } from '../../components/PhoneSignIn.jsx';
import { CustomerAddress } from './CustomerAddress.jsx';
import { UdhariRequest } from './UdhariRequest.jsx';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { Badge } from '../../components/ui/Badge/index.jsx';
import { Button } from '../../components/ui/Button/index.jsx';
import { InputField } from '../../components/ui/InputField/index.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useLanguage } from '../../context/useLanguage.js';
import { changePassword } from '../../services/authService.js';
import { extractErrorMessage } from '../../utils/extractErrorMessage.js';
import { ROUTES } from '../../constants/routes.js';
import { GoogleSignIn } from '../../components/GoogleSignIn.jsx';
import './index.css';

/**
 * Profile Page — displays basic user account details (read-only from token payload).
 * Shows username, role, userId, and session state.
 */
export default function Profile() {
  const { language, t } = useLanguage();
  useDocumentTitle(t('profile'));
  const navigate = useNavigate();
  const { user, clearUser } = useAuth();
  const { showToast } = useToast();
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    setPasswordError('');
  }, [language]);

  const handleLogout = () => {
    clearUser();
    navigate(ROUTES.HOME, { replace: true });
  };

  const handlePasswordChange = async (event) => {
    event.preventDefault();
    setPasswordError('');

    if (!passwords.current) {
      setPasswordError(t('currentPasswordRequired'));
      return;
    }
    if (passwords.next.length < 12) {
      setPasswordError(t('passwordLengthHint'));
      return;
    }
    if (!passwords.confirm) {
      setPasswordError(t('confirmPasswordRequired'));
      return;
    }
    if (passwords.next !== passwords.confirm) {
      setPasswordError(t('passwordMismatch'));
      return;
    }

    setSavingPassword(true);
    try {
      await changePassword({ currentPassword: passwords.current, newPassword: passwords.next });
      showToast('success', t('passwordChanged'));
      clearUser();
      navigate(ROUTES.LOGIN, { replace: true });
    } catch (error) {
      setPasswordError(extractErrorMessage(error, 'Unable to change password. Please try again.'));
    } finally {
      setSavingPassword(false);
    }
  };

  const handlePasswordInput = (event) => {
    const { name, value } = event.target;
    setPasswords((previous) => ({ ...previous, [name]: value }));
    setPasswordError('');
  };

  // Safe fallback if user state is not populated
  const username = user?.username || 'User';
  const say = (en,mr,hi) => ({en,mr,hi})[language];
  const role = user?.role || 'customer';

  // Determine badge variant by role
  let roleVariant = 'default';
  if (role === 'admin') roleVariant = 'error';
  else if (role === 'supplier') roleVariant = 'info';
  else if (role === 'customer') roleVariant = 'success';

  // Extract first letter of name for decorative avatar
  const avatarLetter = username.charAt(0).toUpperCase();

  return (
    <PageLayout>
      <div className="profile-page container">
        <div className="profile-page__card">
          <header className="profile-page__header">
            <div className="profile-page__avatar" aria-hidden="true">
              {avatarLetter}
            </div>
            <h1 className="profile-page__name">{username}</h1>
            <Badge variant={roleVariant}>{t(role === 'admin' ? 'adminRole' : role === 'supplier' ? 'supplierRole' : 'customerRole')}</Badge>
          </header>

          {role === 'customer' && <>
            <nav className="profile-actions" aria-label={t('profile')}>
              <Link to={ROUTES.ORDERS}>{t('orders')}</Link>
              <Link to={ROUTES.NOTIFICATIONS}>{t('notifications')}</Link>
              <Link to={ROUTES.CUSTOMER_WALLET}>{say('Wallet','पाकीट','वॉलेट')}</Link>
              <Link to="/contact-us">{say('Help','मदत','सहायता')}</Link>
            </nav>
            <CustomerAddress />
            <h2 className="profile-page__section-title">{say('Sign-in methods','प्रवेशाचे पर्याय','साइन इन के तरीके')}</h2>
            <GoogleSignIn linking /><PhoneSignIn linking />
          </>}
          <details className="profile-page__details">
          <summary>{t('accountDetails')}</summary>
            <div className="profile-page__row">
              <span className="profile-page__label">{t('accountName')}</span>
              <span className="profile-page__value">{username}</span>
            </div>

            <div className="profile-page__row">
              <span className="profile-page__label">{t('accountType')}</span>
              <span className="profile-page__value">{t(role === 'admin' ? 'adminRole' : role === 'supplier' ? 'supplierRole' : 'customerRole')}</span>
            </div>

            <div className="profile-page__row">
              <span className="profile-page__label">{t('sessionStatus')}</span>
              <span className="profile-page__value profile-page__value--session">
                <span className="profile-page__session-indicator" />
                {t('activeSession')}
              </span>
            </div>
          </details>

          <details><summary>{t('passwordSecurity')}</summary>
          <section className="profile-page__security" aria-labelledby="profile-security-title">
            <div>
              <h2 id="profile-security-title" className="profile-page__section-title">{t('passwordSecurity')}</h2>
              <p className="profile-page__security-copy">{t('passwordChangeNotice')}</p>
            </div>
            {passwordError && <p className="profile-page__password-error" role="alert">{passwordError}</p>}
            <form className="profile-page__password-form" onSubmit={handlePasswordChange} noValidate>
              <InputField
                id="current-password"
                name="current"
                label={t('currentPassword')}
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
                value={passwords.current}
                onChange={handlePasswordInput}
              />
              <InputField
                id="new-password"
                name="next"
                label={t('newPassword')}
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                hint={t('passwordLengthHint')}
                value={passwords.next}
                onChange={handlePasswordInput}
              />
              <InputField
                id="confirm-password"
                name="confirm"
                label={t('confirmNewPassword')}
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                value={passwords.confirm}
                onChange={handlePasswordInput}
              />
              <Button type="submit" loading={savingPassword} disabled={savingPassword}>
                {t('changePassword')}
              </Button>
            </form>
          </section>

          </details>
          {role === 'customer' && <><UdhariRequest /><Link className="profile-delete-link" to="/account-deletion">{say('Request account deletion','खाते हटवण्याची विनंती','खाता हटाने का अनुरोध')}</Link></>}
          <footer className="profile-page__footer">
            <Button
              variant="outline"
              size="md"
              className="profile-page__logout-btn"
              onClick={handleLogout}
            >
              {t('signOut')}
            </Button>
          </footer>
        </div>
      </div>
    </PageLayout>
  );
}
