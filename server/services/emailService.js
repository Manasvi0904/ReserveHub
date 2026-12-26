import nodemailer from 'nodemailer';
import env from '../config/env.js';
import AppError from '../utils/AppError.js';

let testTransportOverride = null;
let cachedSmtpTransporter = null;
let cachedSmtpSignature = '';

const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const getSmtpSignature = (smtp) =>
  `${smtp.host}|${smtp.port}|${smtp.secure}|${smtp.user}|${smtp.pass}`;

/**
 * Sets a mock or custom nodemailer transport during automated tests.
 * Restricted strictly to NODE_ENV=test.
 */
export const setEmailTransportForTests = (transport) => {
  if (env.nodeEnv !== 'test') {
    throw new Error('Test email transport override is only permitted in test mode.');
  }
  testTransportOverride = transport;
};

/**
 * Clears any test email transport override.
 */
export const resetEmailTransportForTests = () => {
  testTransportOverride = null;
};

const resolveTransporter = () => {
  if (env.nodeEnv === 'test' && testTransportOverride) {
    return testTransportOverride;
  }

  if (env.smtp.isConfigured) {
    const signature = getSmtpSignature(env.smtp);
    if (!cachedSmtpTransporter || cachedSmtpSignature !== signature) {
      cachedSmtpTransporter = nodemailer.createTransport({
        host: env.smtp.host,
        port: env.smtp.port,
        secure: env.smtp.secure,
        ...(env.smtp.user ? { auth: { user: env.smtp.user, pass: env.smtp.pass } } : {}),
      });
      cachedSmtpSignature = signature;
    }
    return cachedSmtpTransporter;
  }

  if (env.nodeEnv === 'test') {
    return nodemailer.createTransport({ jsonTransport: true });
  }

  throw new AppError('Password reset email service is not configured.', 503);
};

/**
 * Sends a password reset email containing a single-use 15-minute link.
 */
export const sendPasswordResetEmail = async ({ to, name, resetUrl }) => {
  const transporter = resolveTransporter();
  const safeName = escapeHtml(name || 'ReserveHub User');
  const safeUrl = escapeHtml(resetUrl);
  const from = env.smtp.from || 'ReserveHub <no-reply@reservehub.local>';

  const text = [
    `Hello ${name || 'ReserveHub User'},`,
    '',
    'We received a request to reset your ReserveHub password.',
    'Use the link below within 15 minutes to set a new password (this link can be used only once):',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #17152B; line-height: 1.5; max-width: 560px;">
      <h2 style="color: #201A3D;">Reset Your ReserveHub Password</h2>
      <p>Hello ${safeName},</p>
      <p>We received a request to reset your ReserveHub password. Click the button below within <strong>15 minutes</strong> to choose a new password (valid for single use only):</p>
      <p style="margin: 24px 0;">
        <a href="${safeUrl}" style="background-color: #5738A8; color: #FFFFFF; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #6B7280;">If you did not request a password reset, no action is needed and you can safely ignore this email.</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from,
      to,
      subject: 'Reset your ReserveHub password',
      text,
      html,
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      'Unable to send password reset email at this time. Please try again later.',
      503,
    );
  }
};
