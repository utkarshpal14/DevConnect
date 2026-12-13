const express = require('express');
const studentsController = require('./students.controller');
const {
  validateProfile,
  validateSkill,
  validateProject,
  validateCertification,
  validateAchievement
} = require('./students.validator');
const authenticate = require('../../middlewares/auth.middleware');
const authorizeRoles = require('../../middlewares/role.middleware');
const { uploadResume, uploadVideoResume } = require('../../middlewares/upload.middleware');

const router = express.Router();

// All student portfolio endpoints require authentication and student role
router.use(authenticate, authorizeRoles('student'));

const StudentProfile = require('../../models/StudentProfile');
const coding = require('../../services/codingProfiles.service');
router.get('/coding-profiles', async (req, res, next) => {
  try { const p = await StudentProfile.findOne({ userId: req.user._id }); res.json({ success: true, data: p?.codingProfiles || {} }); } catch (e) { next(e); }
});
router.put('/coding-profiles', async (req, res, next) => {
  try {
    const p = await StudentProfile.findOneAndUpdate({ userId: req.user._id }, { $setOnInsert: { userId: req.user._id } }, { upsert: true, new: true });
    const set = {}, unset = {};
    for (const k of coding.platforms) {
      if (!(k in req.body)) continue;
      const u = req.body[k];
      if (typeof u !== 'string' || (u && !/^[a-zA-Z0-9_.-]{1,40}$/.test(u))) return res.status(400).json({ message: 'Invalid username' });
      if (!u) unset[`codingProfiles.${k}`] = 1;
      else if (p.codingProfiles?.[k]?.username !== u) set[`codingProfiles.${k}`] = { username: u, status: 'pending' };
    }
    const update = {}; if (Object.keys(set).length) update.$set = set; if (Object.keys(unset).length) update.$unset = unset;
    if (Object.keys(update).length) await StudentProfile.updateOne({ _id: p._id }, update);
    res.json({ success: true, data: await coding.sync(await StudentProfile.findById(p._id)) });
  } catch (e) { next(e); }
});
router.post('/coding-profiles/sync', async (req, res, next) => {
  try { const p = await StudentProfile.findOne({ userId: req.user._id });
    if (!p) return res.status(404).json({ message: 'Profile not found' });
    if (coding.platforms.some(k => Date.now() - new Date(p.codingProfiles?.[k]?.lastAttemptAt || 0) < 300000)) return res.status(429).json({ message: 'Please wait five minutes between syncs' });
    res.json({ success: true, data: await coding.sync(p, true) });
  } catch (e) { next(e); }
});

router.put('/resume/replace', async (req, res, next) => {
  try {
    const {
      skills,
      projects,
      certifications,
      education,
      headline,
      bio,
      githubUrl,
      linkedinUrl
    } = req.body;

    if (
      !Array.isArray(skills) ||
      !Array.isArray(projects) ||
      !Array.isArray(certifications)
    ) {
      return res.status(400).json({
        message: 'Invalid resume data'
      });
    }

    if (
      !skills.length &&
      !projects.length &&
      !certifications.length &&
      !education?.institution
    ) {
      return res.status(400).json({
        message: 'Resume extraction is incomplete'
      });
    }

    const profile = await StudentProfile.findOneAndUpdate(
      { userId: req.user._id },
      {
        $set: {
          skills,
          projects,
          certifications,
          education: education || {},
          headline: headline || '',
          bio: bio || '',
          githubUrl: githubUrl || '',
          linkedinUrl: linkedinUrl || ''
        }
      },
      {
        new: true,
        upsert: true,
        runValidators: true
      }
    );

    res.status(200).json({
      success: true,
      message: 'Resume details replaced successfully',
      data: profile
    });

  } catch (error) {
    next(error);
  }
});

// Profile management
router.get('/profile', (req, res, next) => studentsController.getProfile(req, res, next));
router.post('/profile', validateProfile, (req, res, next) => studentsController.createOrUpdateProfile(req, res, next));
router.put('/profile', validateProfile, (req, res, next) => studentsController.createOrUpdateProfile(req, res, next));

// Resume upload
router.post('/resume', uploadResume.single('resume'), (req, res, next) => studentsController.uploadResume(req, res, next));

// Video resume upload & removal
router.post('/video-resume', uploadVideoResume.single('video'), (req, res, next) => studentsController.uploadVideoResume(req, res, next));
router.delete('/video-resume', (req, res, next) => studentsController.deleteVideoResume(req, res, next));

// Skills management
router.post('/skills', validateSkill, (req, res, next) => studentsController.addSkill(req, res, next));
router.delete('/skills/:skillName', (req, res, next) => studentsController.deleteSkill(req, res, next));

// Projects management
router.post('/projects', validateProject, (req, res, next) => studentsController.addProject(req, res, next));
router.put('/projects/:projectId', validateProject, (req, res, next) => studentsController.updateProject(req, res, next));
router.delete('/projects/:projectId', (req, res, next) => studentsController.deleteProject(req, res, next));

// Certifications management
router.post('/certifications', validateCertification, (req, res, next) => studentsController.addCertification(req, res, next));
router.delete('/certifications/:certId', (req, res, next) => studentsController.deleteCertification(req, res, next));

// Achievements management
router.post('/achievements', validateAchievement, (req, res, next) => studentsController.addAchievement(req, res, next));
router.delete('/achievements/:achievementId', (req, res, next) => studentsController.deleteAchievement(req, res, next));

module.exports = router;
