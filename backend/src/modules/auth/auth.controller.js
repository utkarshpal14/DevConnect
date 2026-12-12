const authService = require('./auth.service');
const { successResponse } = require('../../utils/response.util');

class AuthController {
  /**
   * Handle user registration
   * POST /api/v1/auth/register
   */
  async register(req, res, next) {
    try {
      const { fullName, email, password, role } = req.body;
      const result = await authService.register({ fullName, email, password, role });
      return successResponse(res, 201, 'User registered successfully', result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Handle user login
   * POST /api/v1/auth/login
   */
  async login(req, res, next) {
    try {
      const { email, password } = req.body;
      const result = await authService.login({ email, password });
      return successResponse(res, 200, 'Login successful', result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Handle Step 1 of OTP login (verify credentials and send OTP to email)
   * POST /api/v1/auth/login-otp
   */
  async requestLoginOtp(req, res, next) {
    try {
      const { email, password } = req.body;
      const result = await authService.requestLoginOtp({ email, password });
      return successResponse(res, 200, 'Verification OTP sent to your email', result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Handle Step 2 of OTP login (verify OTP and return JWT)
   * POST /api/v1/auth/verify-otp
   */
  async verifyLoginOtp(req, res, next) {
    try {
      const { email, otp } = req.body;
      const result = await authService.verifyLoginOtp({ email, otp });
      return successResponse(res, 200, 'OTP verified. Login successful', result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Handle Step 1 of Forgot Password (send reset OTP to email)
   * POST /api/v1/auth/forgot-password
   */
  async forgotPassword(req, res, next) {
    try {
      const { email } = req.body;
      const result = await authService.requestPasswordReset({ email });
      return successResponse(res, 200, 'If an account exists with this email, a reset OTP has been sent.', result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Handle Step 2 of Forgot Password (verify OTP and reset password)
   * POST /api/v1/auth/reset-password
   */
  async resetPassword(req, res, next) {
    try {
      const { email, otp, newPassword } = req.body;
      const result = await authService.resetPassword({ email, otp, newPassword });
      return successResponse(res, 200, 'Password reset successfully. You can now sign in.', result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Handle get current user profile
   * GET /api/v1/auth/me
   */
  async getMe(req, res, next) {
    try {
      const result = await authService.getCurrentUser(req.user._id);
      return successResponse(res, 200, 'User profile retrieved successfully', result);
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new AuthController();
