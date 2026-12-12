const express = require('express');
const authController = require('./auth.controller');
const { validateRegister, validateLogin, validateVerifyOtp, validateForgotPassword, validateResetPassword } = require('./auth.validator');
const authenticate = require('../../middlewares/auth.middleware');

const router = express.Router();

// Public routes
router.post('/register', validateRegister, (req, res, next) => authController.register(req, res, next));
router.post('/login', validateLogin, (req, res, next) => authController.login(req, res, next));
router.post('/login-otp', validateLogin, (req, res, next) => authController.requestLoginOtp(req, res, next));
router.post('/verify-otp', validateVerifyOtp, (req, res, next) => authController.verifyLoginOtp(req, res, next));
router.post('/forgot-password', validateForgotPassword, (req, res, next) => authController.forgotPassword(req, res, next));
router.post('/reset-password', validateResetPassword, (req, res, next) => authController.resetPassword(req, res, next));

// Protected routes
router.get('/me', authenticate, (req, res, next) => authController.getMe(req, res, next));

module.exports = router;
