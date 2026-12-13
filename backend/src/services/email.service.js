/**
 * Email Service
 * Handles transactional emails (Welcome email with credentials, notifications)
 * Powered by Nodemailer with SMTP (Gmail / Brevo).
 */

const nodemailer = require('nodemailer');
const config = require('../config/env');

class EmailService {
  constructor() {
    this.transporter = null;
  }

  /**
   * Lazily initialize or retrieve the SMTP transporter
   */
  getTransporter() {
    if (!this.transporter) {
      // In automated test environment, bypass real SMTP network calls
      if (config.nodeEnv === 'test') {
        return null;
      }

      if (!config.smtpUser || !config.smtpPass) {
        console.warn('[EmailService] SMTP credentials not fully configured. Email delivery will be simulated.');
        return null;
      }

      this.transporter = nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpPort === 465, // true for 465, false for 587
        auth: {
          user: config.smtpUser,
          pass: config.smtpPass
        },
        connectionTimeout: 10000 // 10s connection timeout
      });
    }
    return this.transporter;
  }

  /**
   * Dispatch an email via Google Apps Script HTTPS webhook (preferred for Render)
   * or fall back to Nodemailer SMTP (used locally).
   */
  async sendViaWebhook({ to, subject, text, html }) {
    const response = await fetch(config.emailWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, subject, text, html, name: 'DevConnect' }),
      signal: AbortSignal.timeout(10000)
    });

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || contentType.includes('text/html')) {
      throw new Error('Apps Script webhook returned HTML/error — verify deployment access is set to "Anyone"');
    }

    const result = await response.json();
    if (result && result.success === false) {
      throw new Error(result.error || 'Apps Script webhook failed');
    }
    return { success: true, messageId: result?.messageId || 'apps-script-webhook' };
  }

  /**
   * Unified email transport helper (HTTPS webhook first, then SMTP fallback)
   */
  async dispatchMail({ to, subject, text, html, logContext }) {
    if (config.nodeEnv === 'test') {
      return { success: true, simulated: true };
    }

    if (config.emailWebhookUrl) {
      const result = await this.sendViaWebhook({ to, subject, text, html });
      console.log(`[EmailService] ${logContext} sent via HTTPS webhook to ${to}.`);
      return result;
    }

    const transporter = this.getTransporter();
    if (!transporter) {
      console.log(`[EmailService] Simulated ${logContext} to ${to} (credentials not configured)`);
      return { success: true, simulated: true };
    }

    const info = await transporter.sendMail({ from: config.emailFrom, to, subject, text, html });
    console.log(`[EmailService] ${logContext} successfully sent to ${to}. MessageId: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  }

  /**
   * Send a welcome email with credentials upon successful user registration
   * @param {Object} params
   * @param {string} params.to - Recipient email address
   * @param {string} params.fullName - Recipient's full name
   * @param {string} params.role - User role ('student' | 'recruiter')
   * @param {string} params.password - The registered account password
   * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
   */
  async sendWelcomeEmail({ to, fullName, role, password }) {
    try {
      const loginUrl = `${config.frontendUrl}/#login`;
      const roleLabel = role === 'recruiter' ? 'Recruiter' : 'Student Developer';

      const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Welcome to DevConnect</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
    .header { background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 32px 28px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.5px; }
    .header p { margin: 8px 0 0; color: #94a3b8; font-size: 14px; }
    .content { padding: 32px 28px; }
    .welcome-title { font-size: 18px; font-weight: 700; color: #0f172a; margin-top: 0; }
    .welcome-text { font-size: 14px; line-height: 1.6; color: #475569; margin: 12px 0 24px; }
    .creds-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin-bottom: 24px; }
    .creds-card h3 { margin: 0 0 12px; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #0d9488; }
    .cred-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 14px; }
    .cred-row:last-child { border-bottom: none; }
    .cred-label { color: #64748b; font-weight: 500; }
    .cred-val { color: #0f172a; font-weight: 600; font-family: monospace, monospace; }
    .cta-wrap { text-align: center; margin: 32px 0 20px; }
    .cta-btn { background: #0d9488; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 700; font-size: 14px; display: inline-block; }
    .footer { padding: 20px 28px; background: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center; font-size: 12px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>DevConnect</h1>
      <p>Developer Portfolio & AI Recruitment Platform</p>
    </div>
    <div class="content">
      <h2 class="welcome-title">Welcome aboard, ${fullName}! 🎉</h2>
      <p class="welcome-text">
        Your new DevConnect account has been created successfully. You are registered as a <strong>${roleLabel}</strong>.
      </p>

      <div class="creds-card">
        <h3>Your Account Credentials</h3>
        <div class="cred-row">
          <span class="cred-label">Registered Email:</span>
          <span class="cred-val">${to}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Password:</span>
          <span class="cred-val">${password}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Account Role:</span>
          <span class="cred-val">${roleLabel}</span>
        </div>
      </div>

      <div class="cta-wrap">
        <a href="${loginUrl}" class="cta-btn" target="_blank">Login to DevConnect &rarr;</a>
      </div>

      <p style="font-size: 12px; color: #94a3b8; line-height: 1.5; margin-top: 24px;">
        🔒 <strong>Security Tip:</strong> Keep these credentials safe. For security reasons, we recommend changing your password after your initial login.
      </p>
    </div>
    <div class="footer">
      &copy; 2026 DevConnect. All rights reserved.
    </div>
  </div>
</body>
</html>
      `;

      return await this.dispatchMail({
        to,
        subject: `Welcome to DevConnect — Your Account Credentials (${roleLabel})`,
        text: `Hello ${fullName},\n\nWelcome to DevConnect! Your account has been created successfully.\n\nYour Credentials:\nEmail: ${to}\nPassword: ${password}\nRole: ${roleLabel}\n\nLogin at: ${loginUrl}\n\nBest regards,\nThe DevConnect Team`,
        html: htmlContent,
        logContext: 'Welcome email'
      });
    } catch (error) {
      console.warn(`[EmailService] Failed to send welcome email to ${to}: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * Send a job-related notification email (Application status, new applicant, shortlist, etc.)
   * @param {Object} params
   * @param {string} params.to - Recipient email address
   * @param {string} [params.fullName] - Recipient's full name
   * @param {string} params.title - Notification title
   * @param {string} params.message - Notification message content
   * @param {string} [params.linkUrl] - Action link URL
   * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
   */
  async sendNotificationEmail({ to, fullName, title, message, linkUrl }) {
    try {
      const actionUrl = linkUrl || config.frontendUrl;

      const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
    .header { background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 28px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.5px; }
    .header p { margin: 6px 0 0; color: #94a3b8; font-size: 13px; }
    .content { padding: 32px 28px; }
    .notif-card { background: #f8fafc; border-left: 4px solid #0d9488; border-radius: 4px 8px 8px 4px; padding: 18px 20px; margin: 20px 0 28px; }
    .notif-title { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0 0 8px; }
    .notif-desc { font-size: 14px; line-height: 1.6; color: #475569; margin: 0; }
    .cta-wrap { text-align: center; margin: 28px 0 16px; }
    .cta-btn { background: #0d9488; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 700; font-size: 14px; display: inline-block; }
    .footer { padding: 20px 28px; background: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center; font-size: 12px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>DevConnect</h1>
      <p>Job & Application Notification</p>
    </div>
    <div class="content">
      <p style="font-size: 15px; color: #334155; margin-top: 0;">
        Hello <strong>${fullName || 'there'}</strong>,
      </p>

      <div class="notif-card">
        <div class="notif-title">${title}</div>
        <p class="notif-desc">${message}</p>
      </div>

      <div class="cta-wrap">
        <a href="${actionUrl}" class="cta-btn" target="_blank">Open in DevConnect &rarr;</a>
      </div>
    </div>
    <div class="footer">
      You received this update because of activity on your DevConnect account.<br>&copy; 2026 DevConnect. All rights reserved.
    </div>
  </div>
</body>
</html>
      `;

      return await this.dispatchMail({
        to,
        subject: `[DevConnect] ${title}`,
        text: `Hello ${fullName || 'there'},\n\n${title}\n\n${message}\n\nView update in DevConnect: ${actionUrl}\n\nBest regards,\nThe DevConnect Team`,
        html: htmlContent,
        logContext: `Notification email (${title})`
      });
    } catch (error) {
      console.warn(`[EmailService] Failed to send notification email to ${to}: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * Send a 6-digit OTP email for login or password reset
   * @param {Object} params
   * @param {string} params.to - Recipient email address
   * @param {string} [params.fullName] - Recipient's full name
   * @param {string} params.otp - 6-digit one-time passcode
   * @param {'login'|'reset'} [params.purpose='login'] - OTP purpose
   * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
   */
  async sendOtpEmail({ to, fullName, otp, purpose = 'login' }) {
    const meta = purpose === 'reset'
      ? {
          title: 'DevConnect Password Reset Code',
          subtitle: 'Password Reset Verification',
          intro: 'use this one-time passcode to reset your account password',
          subject: `DevConnect Password Reset OTP: ${otp}`,
          ignoreNote: 'If you did not request a password reset, please ignore this email.',
          logContext: 'Password reset OTP email'
        }
      : {
          title: 'DevConnect Login Verification Code',
          subtitle: 'Login Verification Code',
          intro: 'use this one-time passcode to complete your sign-in',
          subject: `DevConnect Login OTP: ${otp}`,
          ignoreNote: 'If you did not attempt to log in, please ignore this email.',
          logContext: 'Login OTP email'
        };

    try {
      const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${meta.title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
    .header { background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 28px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 22px; font-weight: 800; }
    .header p { margin: 6px 0 0; color: #94a3b8; font-size: 13px; }
    .content { padding: 32px 28px; text-align: center; }
    .otp-box { display: inline-block; margin: 20px 0; padding: 16px 32px; background: #f8fafc; border: 2px dashed #0d9488; border-radius: 10px; font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0f172a; }
    .footer { padding: 18px 24px; background: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center; font-size: 12px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>DevConnect</h1>
      <p>${meta.subtitle}</p>
    </div>
    <div class="content">
      <p style="font-size: 15px; color: #334155; margin-top: 0;">
        Hello <strong>${fullName || 'there'}</strong>, ${meta.intro}:
      </p>
      <div class="otp-box">${otp}</div>
      <p style="font-size: 13px; color: #64748b; line-height: 1.5; margin-bottom: 0;">
        This code expires in <strong>10 minutes</strong>. ${meta.ignoreNote}
      </p>
    </div>
    <div class="footer">&copy; 2026 DevConnect. All rights reserved.</div>
  </div>
</body>
</html>
      `;

      return await this.dispatchMail({
        to,
        subject: meta.subject,
        text: `Hello ${fullName || 'there'},\n\n${meta.intro}: ${otp}\n\nThis code expires in 10 minutes. ${meta.ignoreNote}\n\nBest regards,\nThe DevConnect Team`,
        html: htmlContent,
        logContext: meta.logContext
      });
    } catch (error) {
      console.warn(`[EmailService] Failed to send ${meta.logContext} to ${to}: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  async sendLoginOtpEmail(params) {
    return this.sendOtpEmail({ ...params, purpose: 'login' });
  }

  async sendPasswordResetOtpEmail(params) {
    return this.sendOtpEmail({ ...params, purpose: 'reset' });
  }
}

module.exports = new EmailService();
