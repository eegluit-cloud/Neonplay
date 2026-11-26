import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
// import phibetLogo from '../assets/phibet-logo.png';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await login(email, password);
      localStorage.setItem("admin_token", response.token);
      navigate('/dashboard');
    } catch (err) {
      setError(t('login.invalidCredentials'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      {/* Left Side - Features */}
      <div className="auth-left">
        <div className="auth-logo">
          {/* Logo removed - replaced with text below */}
          {/* <img src={phibetLogo} alt="Neon Play" className="auth-logo-img" /> */}
          <span className="auth-logo-text" style={{fontSize: '24px', fontWeight: 'bold', color: '#f59e0b', paddingTop: '10px'}}>{t('login.neonPlay')}</span>
          <span className="auth-logo-text">{t('login.adminBackoffice')}</span>
        </div>

        <h1 className="auth-headline">
          {t('login.headline')}
        </h1>

        <p className="auth-subtext">
          {t('login.subtext')}
        </p>

        <div className="auth-features">
          <div className="auth-feature">
            <div className="auth-feature-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
            </div>
            <div className="auth-feature-title">{t('login.enterpriseSecurity')}</div>
            <div className="auth-feature-desc">{t('login.enterpriseSecurityDesc')}</div>
          </div>

          <div className="auth-feature">
            <div className="auth-feature-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
              </svg>
            </div>
            <div className="auth-feature-title">{t('login.realTimeAnalytics')}</div>
            <div className="auth-feature-desc">{t('login.realTimeAnalyticsDesc')}</div>
          </div>

          <div className="auth-feature">
            <div className="auth-feature-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
            </div>
            <div className="auth-feature-title">{t('login.playerManagement')}</div>
            <div className="auth-feature-desc">{t('login.playerManagementDesc')}</div>
          </div>

          <div className="auth-feature">
            <div className="auth-feature-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="20" x2="18" y2="10"/>
                <line x1="12" y1="20" x2="12" y2="4"/>
                <line x1="6" y1="20" x2="6" y2="14"/>
              </svg>
            </div>
            <div className="auth-feature-title">{t('reports.title')}</div>
            <div className="auth-feature-desc">{t('reports.totalDeposits')}</div>
          </div>
        </div>

        <div className="auth-stats">
          <div className="auth-stat">
            <div className="auth-stat-value">99.9%</div>
            <div className="auth-stat-label">{t('login.uptimeSla')}</div>
          </div>
          <div className="auth-stat">
            <div className="auth-stat-value">24/7</div>
            <div className="auth-stat-label">{t('login.support')}</div>
          </div>
          <div className="auth-stat">
            <div className="auth-stat-value">100+</div>
            <div className="auth-stat-label">{t('login.integrations')}</div>
          </div>
        </div>
      </div>

      {/* Right Side - Login Form */}
      <div className="auth-right">
        <div className="auth-card">
          <div className="auth-card-header">
            <div className="auth-card-badge">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z"/>
              </svg>
              {t('login.welcomeBack')}
            </div>
            <h2 className="auth-card-title">{t('login.signInToYourAccount')}</h2>
            <p className="auth-card-subtitle">{t('login.enterYourCredentialsToAccess')}</p>
          </div>

          {error && (
            <div className="login-error">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">{t('login.emailAddress')}</label>
              <div className="input-with-icon">
                <svg className="input-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                  <polyline points="22,6 12,13 2,6"/>
                </svg>
                <input
                  type="email"
                  className="form-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t('login.password')}</label>
              <div className="input-with-icon">
                <svg className="input-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('login.enterYourPassword')}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                      <line x1="1" y1="1" x2="23" y2="23"/>
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                      <circle cx="12" cy="12" r="3"/>
                    </svg>
                  )}
                </button>
              </div>
              <div className="forgot-password">
                <a href="#forgot">{t('login.forgotPassword')}</a>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-login" disabled={loading}>
              {loading ? t('login.signingIn') : t('login.signIn')}
              {!loading && (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="5" y1="12" x2="19" y2="12"/>
                  <polyline points="12 5 19 12 12 19"/>
                </svg>
              )}
            </button>

            <div className="login-security">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
              {t('login.protectedBy2faAndIp')}
            </div>
          </form>

          <div className="auth-form-footer">
            {t('login.bySigningInYouAgree')}{' '}<a href="#terms">{t('login.termsOfService')}</a> {t('login.and')} <a href="#privacy">{t('login.privacyPolicy')}</a>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
