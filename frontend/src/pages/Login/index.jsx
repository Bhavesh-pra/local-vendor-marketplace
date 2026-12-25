import { useEffect, useState } from 'react';
import { useNavigate, useLocation, Navigate, Link } from 'react-router-dom';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { InputField } from '../../components/ui/InputField/index.jsx';
import { Button } from '../../components/ui/Button/index.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useLanguage } from '../../context/useLanguage.js';
import { useToast } from '../../hooks/useToast.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Eye, EyeOff } from 'lucide-react';
import { PhoneSignIn } from '../../components/PhoneSignIn.jsx';
import { login } from '../../services/authService.js';
import { ROUTES } from '../../constants/routes.js';
import { validateEmail, validatePassword } from '../../utils/validators.js';
import { extractErrorMessage } from '../../utils/extractErrorMessage.js';
import { GoogleSignIn } from '../../components/GoogleSignIn.jsx';
import './index.css';

/**
 * Login Page — collects email and password, validates, authenticates,
 * and redirects to the page the user tried to access or the Home page.
 */
export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, setUser } = useAuth();
  const { language, t } = useLanguage();
  useDocumentTitle(t('signInTitle'));
  const { showToast } = useToast();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [verification, setVerification] = useState(null);
  function changeVerification(step) {
    setVerification(step);
    setPhoneMode(false);
    setShowPassword(false);
    setErrors({});
    setBackendError(null);
    setFormData({ email: step?.email || '', password: '' });
  }
  const [phoneMode, setPhoneMode] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [backendError, setBackendError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    setErrors({});
    setBackendError(null);
  }, [language]);

  // Redirect destination after successful login
  const from = /^\/(?![/\\])/.test(verification?.from) ? verification.from : location.state?.from?.pathname || ROUTES.HOME;

  // If already authenticated, redirect
  if (isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  const handleInputChange = (e) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
    setErrors((prev) => ({ ...prev, [id]: null }));
  };

  function acceptSession(data) {
    setUser({
      userId: data.userId,
      username: data.username,
      role: data.role,
      token: data.jwtToken,
      refreshToken: data.refreshToken,
    });

    const greeting = language === 'mr'
      ? `पुन्हा स्वागत आहे, ${data.username}!`
      : language === 'hi'
        ? `वापसी पर स्वागत है, ${data.username}!`
        : `Welcome back, ${data.username}!`;
    showToast('success', greeting);
    const target = data.role === 'admin' ? ROUTES.ADMIN : (from === ROUTES.HOME ? ROUTES.HOME : from);
    navigate(target, { replace: true });
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrors({});
    setBackendError(null);

    // Validate
    const formErrors = {};
    const emailErr = validateEmail(formData.email);
    if (emailErr) formErrors.email = emailErr.includes('required') ? t('emailRequired') : t('invalidEmail');

    const passErr = validatePassword(formData.password);
    if (passErr) formErrors.password = passErr.includes('required') ? t('passwordRequired') : t('passwordTooShort');

    if (Object.keys(formErrors).length > 0) {
      setErrors(formErrors);
      return;
    }

    setSubmitting(true);
    try {
      const data = await login({
        email: formData.email.trim(),
        password: formData.password,
        googleLink: verification?.googleLink,
      });

      acceptSession(data);
    } catch (err) {
      const errorMsg = extractErrorMessage(err, 'Failed to sign in. Please try again.');
      setBackendError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageLayout>
      <div className="login-page">
        <div className="login-page__card">
          <header className="login-page__header">
            <h1 className="login-page__title">{t('signInTitle')}</h1>
            <p className="login-page__subtitle">{t('welcomeBack')}</p>
          </header>
          {verification ? <section className="login-page__verification" aria-live="polite">
            <strong>{t('googleConfirm')}</strong>
            <p>{t('googleExplain')}</p>
            <button type="button" className="login-page__link" disabled={submitting}
              onClick={() => changeVerification(null)}>{t('googleCancel')}</button>
          </section> : <GoogleSignIn from={from} disabled={submitting} onVerify={changeVerification} />}

          {backendError && (
            <div className="login-page__error-banner" role="alert">
              <p className="login-page__error-message">{backendError}</p>
            </div>
          )}

          {(!verification || verification.phoneAvailable) && <button className="login-page__link" type="button" disabled={submitting} onClick={() => {setPhoneMode(!phoneMode); setBackendError(null);}}>
            {phoneMode ? t('otpPassword') : t('otpLogin')}
          </button>}
          {phoneMode ? <PhoneSignIn googleLink={verification?.googleLink} onSession={acceptSession} /> : <form className="login-page__form" onSubmit={handleSubmit} noValidate>
            {/* Email field */}
            <InputField
              id="email"
              label={t('email')}
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={formData.email}
              readOnly={Boolean(verification)}
              onChange={handleInputChange}
              error={errors.email}
              required
              disabled={submitting}
            />

            {/* Password field */}
            <div className="login-page__password-field">
              <InputField
                id="password"
                className="login-page__password-input"
                label={t('password')}
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="••••••••"
                value={formData.password}
                onChange={handleInputChange}
                error={errors.password}
                required
                disabled={submitting}
              />
              <button
                type="button"
                className="login-page__password-toggle"
                aria-label={showPassword
                  ? (language === 'mr' ? 'पासवर्ड लपवा' : language === 'hi' ? 'पासवर्ड छिपाएँ' : 'Hide password')
                  : (language === 'mr' ? 'पासवर्ड दाखवा' : language === 'hi' ? 'पासवर्ड दिखाएँ' : 'Show password')}
                aria-pressed={showPassword}
                aria-controls="password"
                onClick={() => setShowPassword((visible) => !visible)}
                disabled={submitting}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="login-page__submit-btn"
              loading={submitting}
            >
              {t(verification ? 'googleConfirm' : 'signInTitle')}
            </Button>
          </form>}

          {!verification && <footer className="login-page__footer">
            <p className="login-page__footer-text">
              {t('noAccount')}{' '}
              <Link to={ROUTES.REGISTER} className="login-page__link">
                {t('signUp')}
              </Link>
            </p>
          </footer>}
        </div>
      </div>
    </PageLayout>
  );
}
