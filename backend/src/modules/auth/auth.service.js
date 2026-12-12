const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const authRepository = require('./auth.repository');
const config = require('../../config/env');
const emailService = require('../../services/email.service');

class AuthService {
  /**
   * Register a new user
   * @param {Object} registerData
   * @returns {Promise<{userId: string}>}
   */
  async register({ fullName, email, password, role }) {
    const existingUser = await authRepository.findByEmail(email);
    if (existingUser) {
      const error = new Error('User with this email already exists');
      error.statusCode = 409;
      throw error;
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const newUser = await authRepository.createUser({
      fullName,
      email,
      passwordHash,
      role
    });

    // Send welcome email with credentials (non-blocking)
    emailService.sendWelcomeEmail({
      to: email,
      fullName,
      role,
      password
    }).catch((err) => {
      console.warn('[AuthService] Welcome email dispatch error:', err.message);
    });

    return {
      userId: newUser._id.toString()
    };
  }

  /**
   * Hash an OTP bound to a specific user ID for timing-safe verification
   */
  hashOtp(userId, otp) {
    return crypto.createHash('sha256').update(`${userId}:${otp}`).digest('hex');
  }

  /**
   * Verify user credentials and active status
   */
  async verifyCredentials({ email, password }) {
    const user = await authRepository.findByEmail(email);
    if (!user) {
      const error = new Error('Invalid email or password');
      error.statusCode = 401;
      throw error;
    }

    if (!user.isActive) {
      const error = new Error('User account is disabled');
      error.statusCode = 403;
      throw error;
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      const error = new Error('Invalid email or password');
      error.statusCode = 401;
      throw error;
    }

    return user;
  }

  /**
   * Issue signed JWT and safe user payload
   */
  buildAuthResponse(user) {
    const token = jwt.sign(
      {
        userId: user._id,
        role: user.role
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );

    return {
      token,
      user: {
        _id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      }
    };
  }

  /**
   * Login user and issue JWT token
   * @param {Object} loginData
   * @returns {Promise<{token: string, user: Object}>}
   */
  async login({ email, password }) {
    const user = await this.verifyCredentials({ email, password });
    return this.buildAuthResponse(user);
  }

  /**
   * Step 1 of OTP login: verify credentials and email a 6-digit OTP
   * @param {Object} loginData
   * @returns {Promise<{otpRequired: boolean, email: string, expiresInMinutes: number}>}
   */
  async requestLoginOtp({ email, password }) {
    const user = await this.verifyCredentials({ email, password });

    const otp = String(crypto.randomInt(100000, 1000000));
    const loginOtpHash = this.hashOtp(user._id, otp);
    const loginOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await authRepository.updateUser(user._id, {
      loginOtpHash,
      loginOtpExpiresAt,
      loginOtpAttempts: 0
    });

    const mailResult = await emailService.sendLoginOtpEmail({
      to: user.email,
      fullName: user.fullName,
      otp
    });

    if (!mailResult.success) {
      await authRepository.updateUser(user._id, {
        loginOtpHash: null,
        loginOtpExpiresAt: null,
        loginOtpAttempts: 0
      });
      const error = new Error('Unable to send OTP verification email. Please try again.');
      error.statusCode = 502;
      throw error;
    }

    return {
      otpRequired: true,
      email: user.email,
      expiresInMinutes: 10
    };
  }

  /**
   * Step 2 of OTP login: verify 6-digit OTP and issue JWT token
   * @param {Object} params
   * @returns {Promise<{token: string, user: Object}>}
   */
  async verifyLoginOtp({ email, otp }) {
    const user = await authRepository.findByEmail(email);
    if (!user) {
      const error = new Error('Invalid or expired OTP');
      error.statusCode = 401;
      throw error;
    }

    if (!user.isActive) {
      const error = new Error('User account is disabled');
      error.statusCode = 403;
      throw error;
    }

    if (!user.loginOtpHash || !user.loginOtpExpiresAt || user.loginOtpExpiresAt.getTime() < Date.now()) {
      await authRepository.updateUser(user._id, {
        loginOtpHash: null,
        loginOtpExpiresAt: null,
        loginOtpAttempts: 0
      });
      const error = new Error('OTP has expired or was not requested. Please sign in again.');
      error.statusCode = 401;
      throw error;
    }

    if ((user.loginOtpAttempts || 0) >= 5) {
      await authRepository.updateUser(user._id, {
        loginOtpHash: null,
        loginOtpExpiresAt: null,
        loginOtpAttempts: 0
      });
      const error = new Error('Too many failed OTP attempts. Please sign in again for a new code.');
      error.statusCode = 429;
      throw error;
    }

    const candidateHash = this.hashOtp(user._id, String(otp).trim());
    const isMatch = crypto.timingSafeEqual(
      Buffer.from(candidateHash, 'hex'),
      Buffer.from(user.loginOtpHash, 'hex')
    );

    if (!isMatch) {
      await authRepository.updateUser(user._id, {
        loginOtpAttempts: (user.loginOtpAttempts || 0) + 1
      });
      const error = new Error('Invalid OTP code');
      error.statusCode = 401;
      throw error;
    }

    await authRepository.updateUser(user._id, {
      loginOtpHash: null,
      loginOtpExpiresAt: null,
      loginOtpAttempts: 0
    });

    return this.buildAuthResponse(user);
  }

  /**
   * Get current authenticated user details
   * @param {string} userId
   * @returns {Promise<{user: Object}>}
   */
  async getCurrentUser(userId) {
    const user = await authRepository.findById(userId);
    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }

    return {
      user: {
        _id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      }
    };
  }
}

module.exports = new AuthService();
