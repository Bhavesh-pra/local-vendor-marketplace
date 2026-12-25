import { useEffect, useState } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { InputField } from '../../components/ui/InputField/index.jsx';
import { Button } from '../../components/ui/Button/index.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useLanguage } from '../../context/useLanguage.js';
import { useToast } from '../../hooks/useToast.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Eye, EyeOff } from 'lucide-react';
import { register } from '../../services/authService.js';
import { ROUTES } from '../../constants/routes.js';
import { validateEmail, validatePassword } from '../../utils/validators.js';
import { extractErrorMessage } from '../../utils/extractErrorMessage.js';
import { GoogleSignIn } from '../../components/GoogleSignIn.jsx';
import './index.css';

/**
 * Register Page — collects registration details, validates, creates a customer account,
 * and redirects to the login page upon success.
 */
export default function Register() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { language, t } = useLanguage();
  useDocumentTitle(t('createAccount'));
  const { showToast } = useToast();

  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [backendError, setBackendError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    setErrors({});
    setBackendError(null);
  }, [language]);

  // If already authenticated, redirect to Home
  if (isAuthenticated) {
    return <Navigate to={ROUTES.HOME} replace />;
  }

  const handleInputChange = (e) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
    setErrors((prev) => ({ ...prev, [id]: null }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrors({});
    setBackendError(null);

    // Validate
    const formErrors = {};
    const nameErr = formData.username.trim() ? null : t('nameRequired');
    if (nameErr) formErrors.username = nameErr;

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
      await register({
        username: formData.username.trim(),
        email: formData.email.trim(),
        password: formData.password,
      });

      const confirmation = language === 'mr'
        ? 'खाते तयार झाले. कृपया साइन इन करा.'
        : language === 'hi'
          ? 'खाता बन गया है। कृपया साइन इन करें।'
          : 'Account created successfully! Please sign in.';
      showToast('success', confirmation);
      navigate(ROUTES.LOGIN);
    } catch (err) {
      const errorMsg = extractErrorMessage(err, 'Failed to create account. Please try again.');
      setBackendError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageLayout>
      <div className="register-page">
        <div className="register-page__card">
          <header className="register-page__header">
            <h1 className="register-page__title">{t('createAccount')}</h1>
            <p className="register-page__subtitle">{t('joinStore')}</p>
          </header>
          <GoogleSignIn disabled={submitting} />

          {backendError && (
            <div className="register-page__error-banner" role="alert">
              <p className="register-page__error-message">{backendError}</p>
            </div>
          )}

          <form className="register-page__form" onSubmit={handleSubmit} noValidate>
            {/* Username field */}
            <InputField
              id="username"
              label={t('name')}
              type="text"
              autoComplete="username"
              placeholder="johndoe"
              value={formData.username}
              onChange={handleInputChange}
              error={errors.username}
              required
              disabled={submitting}
            />

            {/* Email field */}
            <InputField
              id="email"
              label={t('email')}
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={formData.email}
              onChange={handleInputChange}
              error={errors.email}
              required
              disabled={submitting}
            />

            {/* Password field */}
            <div className="register-page__password-field">
              <InputField
                id="password"
                className="register-page__password-input"
                label={t('password')}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="••••••••"
                value={formData.password}
                onChange={handleInputChange}
                error={errors.password}
                required
                disabled={submitting}
              />
              <button
                type="button"
                className="register-page__password-toggle"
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
              className="register-page__submit-btn"
              loading={submitting}
            >
              {t('signUpAction')}
            </Button>
          </form>

          <footer className="register-page__footer">
            <p className="register-page__footer-text">
              {t('alreadyHaveAccount')}{' '}
              <Link to={ROUTES.LOGIN} className="register-page__link">
                {t('signInLink')}
              </Link>
            </p>
          </footer>
        </div>
      </div>
    </PageLayout>
  );
}
