const express = require('express');
const { body, validationResult } = require('express-validator');
const knowEdgeController = require('./knowedge.controller');
const authenticate = require('../../middlewares/auth.middleware');
const authorizeRoles = require('../../middlewares/role.middleware');
const { uploadVideoResume } = require('../../middlewares/upload.middleware');

const router = express.Router();

const validate = (checks) => [
  ...checks,
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg });
    next();
  }
];

router.use(authenticate);

// Recruiter endpoints
router.get('/mcq-bank', authorizeRoles('recruiter'), (req, res, next) => knowEdgeController.getMcqBank(req, res, next));
router.get('/interview-bank', authorizeRoles('recruiter'), (req, res, next) => knowEdgeController.getInterviewBank(req, res, next));

router.put('/job/:jobId/config', authorizeRoles('recruiter'), validate([
  body().custom((val) => {
    if (!Array.isArray(val.sections) && !Array.isArray(val.enabledSections)) {
      throw new Error('Exam sections configuration is required');
    }
    return true;
  })
]), (req, res, next) => knowEdgeController.updateJobConfig(req, res, next));

router.post('/invite', authorizeRoles('recruiter'), validate([
  body('applicationId').isMongoId().withMessage('Valid application ID is required')
]), (req, res, next) => knowEdgeController.invite(req, res, next));

router.get('/recruiter', authorizeRoles('recruiter'), (req, res, next) => knowEdgeController.recruiterList(req, res, next));

router.patch('/:sessionId/evaluate', authorizeRoles('recruiter'), validate([
  body('technical').optional({ nullable: true }).isFloat({ min: 0, max: 100 }).withMessage('Technical score must be 0-100'),
  body('problemSolving').optional({ nullable: true }).isFloat({ min: 0, max: 100 }).withMessage('Problem solving score must be 0-100'),
  body('communication').optional({ nullable: true }).isFloat({ min: 0, max: 100 }).withMessage('Communication score must be 0-100'),
  body('score').optional({ nullable: true }).isFloat({ min: 0, max: 100 }).withMessage('Overall score must be 0-100')
]), (req, res, next) => knowEdgeController.evaluate(req, res, next));

// Student endpoints
router.get('/my', authorizeRoles('student'), (req, res, next) => knowEdgeController.studentList(req, res, next));
router.post('/:sessionId/submit', authorizeRoles('student'), (req, res, next) => knowEdgeController.submit(req, res, next));
router.post('/:sessionId/video-pitch', authorizeRoles('student'), uploadVideoResume.single('video'), (req, res, next) => knowEdgeController.uploadVideoPitch(req, res, next));
router.delete('/:sessionId/video-pitch', authorizeRoles('student'), (req, res, next) => knowEdgeController.deleteVideoPitch(req, res, next));
router.post('/:sessionId/mock-interview/:questionIndex/video', authorizeRoles('student'), uploadVideoResume.single('video'), (req, res, next) => knowEdgeController.uploadMockInterviewVideo(req, res, next));
router.delete('/:sessionId/mock-interview/:questionIndex/video', authorizeRoles('student'), (req, res, next) => knowEdgeController.deleteMockInterviewVideo(req, res, next));

module.exports = router;
