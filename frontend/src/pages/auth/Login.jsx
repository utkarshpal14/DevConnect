import React, { useState, useEffect, useRef } from 'react';
import './auth.css';
import { requestLoginOtp, verifyLoginOtp, requestPasswordReset, resetPassword, getErrorMessage } from './authService.js';
import { validateLoginForm, validateEmail, validatePassword, validateConfirmPassword } from './validator.js';
import { saveToken, saveUser, getAuthData, saveFormDraft, getFormDraft, clearFormDraft } from './storage.js';

export default function Login({ onNavigate, onLoginSuccess, onSuccess, onSwitchToRegister }) {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    remember: true
  });
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState(null); // { type: 'error' | 'success', message: '' }
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'login-otp' | 'forgot-email' | 'forgot-reset'
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resending, setResending] = useState(false);
  const otpRefs = useRef([]);

  // Restore draft on mount
  useEffect(() => {
    const draft = getFormDraft('login');
    if (draft) {
      setFormData((prev) => ({
        ...prev,
        email: draft.email || '',
        remember: typeof draft.remember === 'boolean' ? draft.remember : true
      }));
    }
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const val = type === 'checkbox' ? checked : value;

    setFormData((prev) => {
      const updated = { ...prev, [name]: val };
      saveFormDraft('login', { email: updated.email, remember: updated.remember });
      return updated;
    });

    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
    setAlert(null);
  };

  const handleBlur = (e) => {
    if (e.target.name === 'email' && formData.email.trim()) {
      const result = validateEmail(formData.email);
      if (!result.valid) {
        setErrors((prev) => ({ ...prev, email: result.error }));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAlert(null);

    const validation = validateLoginForm({
      email: formData.email.trim(),
      password: formData.password
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      setAlert({ type: 'error', message: 'Please fix the errors below.' });
      return;
    }

    setLoading(true);

    try {
      const res = await requestLoginOtp({
        email: formData.email.trim(),
        password: formData.password
      });

      if (res?.data?.token && res?.data?.user) {
        const { token, user } = res.data;
        saveToken(token, formData.remember);
        saveUser(user);
        clearFormDraft('login');
        const callback = onLoginSuccess || onSuccess;
        if (callback) {
          callback(user);
        }
        return;
      }

      setOtpDigits(['', '', '', '', '', '']);
      setAuthMode('login-otp');
      setAlert({ type: 'success', message: `A 6-digit verification OTP was sent to ${formData.email.trim()}.` });

    } catch (err) {
      const msg = getErrorMessage(err);
      setAlert({ type: 'error', message: msg });
      if (err.status === 401) {
        setErrors((prev) => ({ ...prev, password: 'Invalid credentials' }));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setAlert(null);

    const trimmedOtp = otpDigits.join('');
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setErrors({ otp: 'Please enter the 6-digit numeric OTP from your email.' });
      return;
    }

    setLoading(true);
    try {
      const response = await verifyLoginOtp({
        email: formData.email.trim(),
        otp: trimmedOtp
      });

      const { token, user } = response.data;
      saveToken(token, formData.remember);
      saveUser(user);
      clearFormDraft('login');

      setAlert({ type: 'success', message: `Welcome back, ${user.fullName}! Redirecting...` });

      const callback = onLoginSuccess || onSuccess;
      setTimeout(() => {
        if (callback) {
          callback(user);
        } else if (onNavigate) {
          onNavigate('home');
        }
      }, 800);
    } catch (err) {
      setAlert({ type: 'error', message: getErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  const handleOtpDigitChange = (index, rawValue) => {
    const digits = rawValue.replace(/\D/g, '');
    if (errors.otp) setErrors({});
    setAlert(null);

    if (digits.length > 1) {
      const next = Array.from({ length: 6 }, (_, i) => digits[i] || '');
      setOtpDigits(next);
      otpRefs.current[Math.min(digits.length, 6) - 1]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = digits;
      return next;
    });
    if (digits && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    setOtpDigits(Array.from({ length: 6 }, (_, i) => pasted[i] || ''));
    if (errors.otp) setErrors({});
    setAlert(null);
    otpRefs.current[Math.min(pasted.length, 6) - 1]?.focus();
  };

  const handleResendOtp = async () => {
    setAlert(null);
    setResending(true);
    try {
      if (authMode === 'forgot-reset') {
        await requestPasswordReset({ email: formData.email.trim() });
      } else {
        await requestLoginOtp({
          email: formData.email.trim(),
          password: formData.password
        });
      }
      setOtpDigits(['', '', '', '', '', '']);
      setErrors({});
      setAlert({ type: 'success', message: `A fresh 6-digit OTP has been sent to ${formData.email.trim()}.` });
    } catch (err) {
      setAlert({ type: 'error', message: getErrorMessage(err) });
    } finally {
      setResending(false);
    }
  };

  const handleRequestResetOtp = async (e) => {
    e.preventDefault();
    setAlert(null);

    const emailCheck = validateEmail(formData.email);
    if (!emailCheck.valid) {
      setErrors({ email: emailCheck.error });
      return;
    }

    setLoading(true);
    try {
      await requestPasswordReset({ email: formData.email.trim() });
      setOtpDigits(['', '', '', '', '', '']);
      setNewPassword('');
      setConfirmPassword('');
      setErrors({});
      setAuthMode('forgot-reset');
      setAlert({
        type: 'success',
        message: `If an account exists for ${formData.email.trim()}, a 6-digit reset OTP has been sent.`
      });
    } catch (err) {
      setAlert({ type: 'error', message: getErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setAlert(null);

    const trimmedOtp = otpDigits.join('');
    const nextErrors = {};
    if (!/^\d{6}$/.test(trimmedOtp)) {
      nextErrors.otp = 'Please enter the 6-digit numeric OTP from your email.';
    }
    const pwCheck = validatePassword(newPassword, true);
    if (!pwCheck.valid) nextErrors.newPassword = pwCheck.error;
    const confirmCheck = validateConfirmPassword(newPassword, confirmPassword);
    if (!confirmCheck.valid) nextErrors.confirmPassword = confirmCheck.error;

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setLoading(true);
    try {
      await resetPassword({
        email: formData.email.trim(),
        otp: trimmedOtp,
        newPassword
      });
      setOtpDigits(['', '', '', '', '', '']);
      setNewPassword('');
      setConfirmPassword('');
      setFormData((prev) => ({ ...prev, password: '' }));
      setErrors({});
      setAuthMode('login');
      setAlert({ type: 'success', message: 'Password reset successfully! Sign in with your new password.' });
    } catch (err) {
      setAlert({ type: 'error', message: getErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  const backToLogin = () => {
    setAuthMode('login');
    setOtpDigits(['', '', '', '', '', '']);
    setNewPassword('');
    setConfirmPassword('');
    setErrors({});
    setAlert(null);
  };

  const renderOtpBoxes = () => (
    <div className="field-group">
      <label htmlFor="otp-0" className="field-label">6-Digit Email OTP</label>
      <div className="otp-box-row" onPaste={handleOtpPaste}>
        {Array.from({ length: 6 }, (_, idx) => (
          <input
            key={idx}
            ref={(el) => { otpRefs.current[idx] = el; }}
            id={`otp-${idx}`}
            type="text"
            inputMode="numeric"
            maxLength={1}
            aria-label={`OTP digit ${idx + 1}`}
            className={`otp-digit-input ${errors.otp ? 'is-error' : ''}`}
            value={otpDigits[idx]}
            onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
            onKeyDown={(e) => handleOtpKeyDown(idx, e)}
            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
            autoFocus={idx === 0}
          />
        ))}
      </div>
      {errors.otp && <span className="field-error">⚠ {errors.otp}</span>}
    </div>
  );

  const headerText = {
    'login': {
      title: 'Welcome back',
      subtitle: 'Sign in to your developer portfolio & recruitment portal'
    },
    'login-otp': {
      title: 'Verify your email',
      subtitle: `Enter the 6-digit OTP sent to ${formData.email.trim()}`
    },
    'forgot-email': {
      title: 'Reset password',
      subtitle: 'Enter your registered email to receive a 6-digit verification OTP'
    },
    'forgot-reset': {
      title: 'Set new password',
      subtitle: `Enter the 6-digit OTP sent to ${formData.email.trim()} and your new password`
    }
  }[authMode];

  return (
    <div className="auth-page auth-3d-scene">
      {/* 3D Ambient Perspective Background */}
      <div className="scene-ambient-layer" aria-hidden="true">
        <div className="mesh-grid-3d"></div>
        <div className="floating-ring-3d ring-1"></div>
        <div className="floating-ring-3d ring-2"></div>
        <div className="ambient-glow glow-cyan"></div>
        <div className="ambient-glow glow-emerald"></div>
      </div>

      {/* Floating 3D Holograms Describing DevConnect */}
      <div className="hologram-stage" aria-hidden="true">
        {/* Hologram 1: AI Resume Parser */}
        <aside className="holo-float holo-float-left">
          <div className="holo-glass-card">
            <div className="holo-status">
              <span className="live-pulse-dot"></span>
              <span>AI ENGINE • ACTIVE</span>
            </div>
            <div className="holo-title-row">
              <span className="holo-icon-badge">⚡</span>
              <h4>AI Resume Parser</h4>
            </div>
            <p>One-click PDF extraction directly synchronizing verified technical skills, GitHub projects, and certifications.</p>
            <div className="holo-scan-bar">
              <div className="holo-scan-fill"></div>
            </div>
          </div>
        </aside>

        {/* Hologram 2: Smart Candidate Matching */}
        <aside className="holo-float holo-float-right">
          <div className="holo-glass-card">
            <div className="holo-status">
              <span className="live-pulse-dot emerald"></span>
              <span>AI MATCH ENGINE</span>
            </div>
            <div className="holo-title-row">
              <span className="holo-icon-badge">🎯</span>
              <h4>Smart Candidate Match</h4>
            </div>
            <p>Real-time skill-gap analysis aligns student competencies with recruiter requirements with 94%+ fit accuracy.</p>
            <div className="holo-tags-row">
              <span className="holo-tag">PostgreSQL</span>
              <span className="holo-tag">FastAPI</span>
              <span className="holo-tag">React</span>
            </div>
          </div>
        </aside>

        {/* Hologram 3: Bottom Signal Bar */}
        <aside className="holo-float holo-float-bottom">
          <div className="holo-glass-pill">
            <span className="pill-dot">🚀</span>
            <span>DevConnect • Verified Developer Portfolios & Campus Recruitment</span>
            <span className="pill-badge">v2.0 LIVE</span>
          </div>
        </aside>
      </div>

      {/* Central 3D Glassmorphic Auth Card */}
      <main className="auth-card auth-3d-card" role="main">
        {/* Brand Header */}
        <header className="auth-brand">
          <div className="auth-brand-icon" style={{ background: '#22634d', color: '#ffffff', fontWeight: 800 }}>D</div>
          <span className="auth-brand-name">DevConnect</span>
        </header>

        <h1 className="auth-title">{headerText.title}</h1>
        <p className="auth-subtitle">{headerText.subtitle}</p>

        {/* Form-level Alert */}
        {alert && (
          <div className={`alert-box alert-${alert.type}`} role="alert">
            <span>{alert.type === 'error' ? '✕' : '✓'}</span>
            <span>{alert.message}</span>
          </div>
        )}

        {authMode === 'login-otp' ? (
          <form className="auth-form" onSubmit={handleVerifyOtp} noValidate>
            {renderOtpBoxes()}

            <button type="submit" className="btn-submit" disabled={loading}>
              {loading ? (
                <>
                  <span className="btn-spinner"></span>
                  Verifying OTP...
                </>
              ) : (
                'Verify & Sign In'
              )}
            </button>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', fontSize: '13px' }}>
              <button
                type="button"
                className="forgot-link"
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                disabled={resending || loading}
                onClick={handleResendOtp}
              >
                {resending ? 'Sending...' : 'Resend OTP'}
              </button>
              <button
                type="button"
                className="forgot-link"
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                disabled={loading}
                onClick={backToLogin}
              >
                &larr; Back to login
              </button>
            </div>
          </form>
        ) : authMode === 'forgot-email' ? (
          <form className="auth-form" onSubmit={handleRequestResetOtp} noValidate>
            <div className="field-group">
              <label htmlFor="reset-email" className="field-label">Registered Email Address</label>
              <div className="input-wrapper">
                <span className="input-icon">✉</span>
                <input
                  type="email"
                  id="reset-email"
                  name="email"
                  className={`field-input ${errors.email ? 'is-error' : ''}`}
                  placeholder="name@example.com"
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="email"
                  autoFocus
                  required
                />
              </div>
              {errors.email && <span className="field-error">⚠ {errors.email}</span>}
            </div>

            <button type="submit" className="btn-submit" disabled={loading}>
              {loading ? (
                <>
                  <span className="btn-spinner"></span>
                  Sending OTP...
                </>
              ) : (
                'Send Reset OTP'
              )}
            </button>

            <div style={{ textAlign: 'right', marginTop: '12px', fontSize: '13px' }}>
              <button
                type="button"
                className="forgot-link"
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                disabled={loading}
                onClick={backToLogin}
              >
                &larr; Back to login
              </button>
            </div>
          </form>
        ) : authMode === 'forgot-reset' ? (
          <form className="auth-form" onSubmit={handleResetPassword} noValidate>
            {renderOtpBoxes()}

            <div className="field-group">
              <label htmlFor="newPassword" className="field-label">New Password</label>
              <div className="input-wrapper">
                <span className="input-icon">🔒</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="newPassword"
                  className={`field-input ${errors.newPassword ? 'is-error' : ''}`}
                  placeholder="Min 8 chars, upper, lower & number"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (errors.newPassword) setErrors((prev) => ({ ...prev, newPassword: '' }));
                    setAlert(null);
                  }}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="toggle-password"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? '🙈' : '👁'}
                </button>
              </div>
              {errors.newPassword && <span className="field-error">⚠ {errors.newPassword}</span>}
            </div>

            <div className="field-group">
              <label htmlFor="confirmPassword" className="field-label">Confirm New Password</label>
              <div className="input-wrapper">
                <span className="input-icon">🔒</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="confirmPassword"
                  className={`field-input ${errors.confirmPassword ? 'is-error' : ''}`}
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: '' }));
                    setAlert(null);
                  }}
                  autoComplete="new-password"
                  required
                />
              </div>
              {errors.confirmPassword && <span className="field-error">⚠ {errors.confirmPassword}</span>}
            </div>

            <button type="submit" className="btn-submit" disabled={loading}>
              {loading ? (
                <>
                  <span className="btn-spinner"></span>
                  Resetting Password...
                </>
              ) : (
                'Reset Password'
              )}
            </button>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', fontSize: '13px' }}>
              <button
                type="button"
                className="forgot-link"
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                disabled={resending || loading}
                onClick={handleResendOtp}
              >
                {resending ? 'Sending...' : 'Resend OTP'}
              </button>
              <button
                type="button"
                className="forgot-link"
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                disabled={loading}
                onClick={backToLogin}
              >
                &larr; Back to login
              </button>
            </div>
          </form>
        ) : (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {/* Email Field */}
          <div className="field-group">
            <label htmlFor="email" className="field-label">Email Address</label>
            <div className="input-wrapper">
              <span className="input-icon">✉</span>
              <input
                type="email"
                id="email"
                name="email"
                className={`field-input ${errors.email ? 'is-error' : ''}`}
                placeholder="name@example.com"
                value={formData.email}
                onChange={handleChange}
                onBlur={handleBlur}
                autoComplete="email"
                required
              />
            </div>
            {errors.email && <span className="field-error">⚠ {errors.email}</span>}
          </div>

          {/* Password Field */}
          <div className="field-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="password" className="field-label">Password</label>
              <a
                href="#forgot-password"
                className="forgot-link"
                onClick={(e) => {
                  e.preventDefault();
                  setErrors({});
                  setAlert(null);
                  setAuthMode('forgot-email');
                }}
              >
                Forgot password?
              </a>
            </div>
            <div className="input-wrapper">
              <span className="input-icon">🔒</span>
              <input
                type={showPassword ? 'text' : 'password'}
                id="password"
                name="password"
                className={`field-input ${errors.password ? 'is-error' : ''}`}
                placeholder="Enter your password"
                value={formData.password}
                onChange={handleChange}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="toggle-password"
                aria-label="Toggle password visibility"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? '🙈' : '👁'}
              </button>
            </div>
            {errors.password && <span className="field-error">⚠ {errors.password}</span>}
          </div>

          {/* Remember Me */}
          <div className="checkbox-group">
            <input
              type="checkbox"
              id="remember"
              name="remember"
              checked={formData.remember}
              onChange={handleChange}
            />
            <label htmlFor="remember">Remember me on this device</label>
          </div>

          {/* Submit Button */}
          <button type="submit" className="btn-submit" disabled={loading}>
            {loading ? (
              <>
                <span className="btn-spinner"></span>
                Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </button>
        </form>
        )}

        <footer className="auth-footer">
          Don't have an account?{' '}
          <a
            href="#register"
            onClick={(e) => {
              e.preventDefault();
              if (onSwitchToRegister) {
                onSwitchToRegister();
              } else if (onNavigate) {
                onNavigate('register');
              }
            }}
          >
            Create one here
          </a>
        </footer>
      </main>
    </div>
  );
}
