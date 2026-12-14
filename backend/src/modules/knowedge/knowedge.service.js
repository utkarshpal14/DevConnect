const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const KnowEdgeSession = require('../../models/KnowEdgeSession');
const Application = require('../../models/Application');
const Job = require('../../models/Job');
const RecruiterProfile = require('../../models/RecruiterProfile');
const StudentProfile = require('../../models/StudentProfile');
const { analyzePitch } = require('../../services/pitchAnalysis.service');
const { evaluateMockInterviewAnswer } = require('../../services/interviewAnalysis.service');
const { getGlobalMcqBank } = require('../../constants/knowedgeMcqBank');
const { getGlobalInterviewBank } = require('../../constants/knowedgeInterviewBank');

const SECTION_META = {
  video_pitch: { title: '60s Video Pitch & AI Sentiment' },
  technical_quiz: { title: 'Technical MCQ Assessment' },
  coding_challenge: { title: 'Coding Challenge' },
  qa_round: { title: 'Q&A Evaluation Round' },
  mock_interview: { title: 'AI Mock Technical Interviews' }
};
const ALLOWED_SECTIONS = Object.keys(SECTION_META);

const httpError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const drawRandomQuestions = (pool = [], count = 1) => {
  if (!Array.isArray(pool) || pool.length === 0) return [];
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const drawSize = Math.min(Math.max(Number(count) || 1, 1), shuffled.length);
  return shuffled.slice(0, drawSize).map((q) => ({
    questionId: q._id,
    prompt: q.prompt,
    options: Array.isArray(q.options) ? q.options : [],
    correctOptionIndex: typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : null,
    expectedKeywords: Array.isArray(q.expectedKeywords) ? q.expectedKeywords : [],
    referenceAnswer: typeof q.referenceAnswer === 'string' ? q.referenceAnswer : '',
    selectedOptionIndex: null,
    studentAnswerText: ''
  }));
};

const buildAssignedSections = (cfg = {}) => {
  if (Array.isArray(cfg.sections) && cfg.sections.some((s) => s.enabled)) {
    return cfg.sections
      .filter((s) => s.enabled)
      .map((s) => ({
        key: s.key,
        title: s.title || SECTION_META[s.key]?.title || s.key,
        allowRetake: Boolean(s.allowRetake),
        sectionScore: null,
        questions: drawRandomQuestions(s.questionPool, s.questionsToShow)
      }));
  }
  const keys = Array.isArray(cfg.enabledSections) && cfg.enabledSections.length > 0
    ? cfg.enabledSections
    : ['video_pitch'];
  return keys.map((key) => ({
    key,
    title: SECTION_META[key]?.title || key,
    allowRetake: false,
    sectionScore: null,
    questions: []
  }));
};

const isSectionSubmitted = (sec) => (
  typeof sec?.sectionScore === 'number' ||
  (sec?.questions || []).some(
    (q) =>
      (q.selectedOptionIndex !== null && q.selectedOptionIndex !== undefined) ||
      Boolean(q.studentAnswerText && q.studentAnswerText.trim()) ||
      Boolean(q.videoAnswer?.url)
  )
);

class KnowEdgeService {
  getMcqBank({ category = '' } = {}) {
    return getGlobalMcqBank(category);
  }

  getInterviewBank({ category = '' } = {}) {
    return getGlobalInterviewBank(category);
  }
  async getRecruiterProfileId(userId) {
    const profile = await RecruiterProfile.findOne({ userId }).select('_id companyName');
    if (!profile) throw httpError('Recruiter profile not found', 404);
    return profile._id;
  }

  async getStudentProfileId(userId) {
    let profile = await StudentProfile.findOne({ userId }).select('_id');
    if (!profile) {
      profile = await StudentProfile.create({
        userId,
        skills: [],
        projects: [],
        certifications: [],
        achievements: []
      });
    }
    return profile._id;
  }

  computeAverageScore(session) {
    const scores = (session.assignedSections || [])
      .map((s) => s.sectionScore)
      .filter((v) => typeof v === 'number' && !Number.isNaN(v));
    if (scores.length === 0) return session.score ?? null;
    return Math.round(scores.reduce((acc, v) => acc + v, 0) / scores.length);
  }

  assertBeforeDeadline(session) {
    if (session.deadline && new Date(session.deadline).getTime() < Date.now()) {
      throw httpError('The KnowEdge assessment deadline has passed', 400);
    }
  }

  async updateJobExamConfig(userId, jobId, { enabledSections, sections, deadline, title } = {}) {
    if (!mongoose.isValidObjectId(jobId)) throw httpError('Invalid job ID', 400);
    const recruiterId = await this.getRecruiterProfileId(userId);

    let normalizedSections = [];
    if (Array.isArray(sections) && sections.length > 0) {
      normalizedSections = sections
        .filter((s) => s && ALLOWED_SECTIONS.includes(s.key))
        .map((s) => {
          const pool = Array.isArray(s.questionPool)
            ? s.questionPool
                .filter((q) => q && typeof q.prompt === 'string' && q.prompt.trim())
                .map((q) => ({
                  prompt: q.prompt.trim(),
                  options: Array.isArray(q.options) ? q.options.map((o) => String(o || '').trim()).filter(Boolean) : [],
                  correctOptionIndex: Number.isInteger(Number(q.correctOptionIndex)) ? Math.max(0, Number(q.correctOptionIndex)) : 0,
                  expectedKeywords: Array.isArray(q.expectedKeywords)
                    ? q.expectedKeywords.map((k) => String(k || '').trim()).filter(Boolean)
                    : [],
                  referenceAnswer: typeof q.referenceAnswer === 'string' ? q.referenceAnswer.trim() : ''
                }))
            : [];
          return {
            key: s.key,
            title: String(s.title || SECTION_META[s.key].title).trim(),
            enabled: Boolean(s.enabled),
            allowRetake: Boolean(s.allowRetake),
            questionsToShow: Math.max(1, Number(s.questionsToShow) || 1),
            questionPool: pool
          };
        });
    } else if (Array.isArray(enabledSections)) {
      const validKeys = [...new Set(enabledSections.filter((k) => ALLOWED_SECTIONS.includes(k)))];
      normalizedSections = validKeys.map((key) => ({
        key,
        title: SECTION_META[key].title,
        enabled: true,
        questionsToShow: 1,
        questionPool: []
      }));
    }

    const activeKeys = normalizedSections.filter((s) => s.enabled).map((s) => s.key);
    if (activeKeys.length === 0) {
      throw httpError('Select at least one enabled KnowEdge exam section', 400);
    }

    let parsedDeadline = null;
    if (deadline) {
      const d = new Date(deadline);
      if (Number.isNaN(d.getTime())) throw httpError('Invalid deadline date', 400);
      parsedDeadline = d;
    }

    const update = {
      'knowEdgeConfig.enabledSections': activeKeys,
      'knowEdgeConfig.sections': normalizedSections,
      'knowEdgeConfig.deadline': parsedDeadline
    };
    if (typeof title === 'string' && title.trim()) {
      update['knowEdgeConfig.title'] = title.trim();
    }

    const job = await Job.findOneAndUpdate(
      { _id: jobId, recruiterId },
      { $set: update },
      { new: true, runValidators: true }
    );
    if (!job) throw httpError('Job not found', 404);

    // Sync unsubmitted 'Invited' sessions so invited students get updated sections, MCQs, and deadline
    const unsubmitted = await KnowEdgeSession.find({ jobId, recruiterId, status: 'Invited' });
    for (const sess of unsubmitted) {
      const hasAnyVideoAnswer = (sess.assignedSections || []).some((sec) =>
        (sec.questions || []).some((q) => Boolean(q.videoAnswer?.url))
      );
      if (sess.submittedAt || sess.videoPitch?.url || hasAnyVideoAnswer) continue;
      const assigned = buildAssignedSections(job.knowEdgeConfig || {});
      sess.sections = assigned.map((s) => s.key);
      sess.assignedSections = assigned;
      sess.deadline = job.knowEdgeConfig?.deadline || null;
      sess.scheduledAt = job.knowEdgeConfig?.deadline || null;
      await sess.save();
    }

    return job.knowEdgeConfig;
  }

  async inviteCandidate(userId, { applicationId, scheduledAt = null }) {
    if (!mongoose.isValidObjectId(applicationId)) {
      throw httpError('Valid application ID is required', 400);
    }

    const recruiterId = await this.getRecruiterProfileId(userId);
    const application = await Application.findById(applicationId).populate('jobId', 'recruiterId title knowEdgeConfig');
    if (!application || !application.jobId || application.jobId.recruiterId.toString() !== recruiterId.toString()) {
      throw httpError('Application not found', 404);
    }

    const existing = await KnowEdgeSession.findOne({ applicationId });
    if (existing) return existing;

    const cfg = application.jobId.knowEdgeConfig || {};
    const assignedSections = buildAssignedSections(cfg);

    const roomCode = `KE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const session = await KnowEdgeSession.create({
      applicationId: application._id,
      jobId: application.jobId._id,
      studentId: application.studentId,
      recruiterId,
      roomCode,
      sections: assignedSections.map((s) => s.key),
      assignedSections,
      deadline: scheduledAt ? new Date(scheduledAt) : (cfg.deadline || null),
      scheduledAt: scheduledAt ? new Date(scheduledAt) : (cfg.deadline || null)
    });

    // Notify student non-critically about KnowEdge invitation
    try {
      const [studentProfile, recruiterProfile] = await Promise.all([
        StudentProfile.findById(application.studentId).populate('userId', 'fullName email'),
        RecruiterProfile.findById(recruiterId).select('companyName')
      ]);
      const Notification = require('../../models/Notification');
      const emailService = require('../../services/email.service');
      const config = require('../../config/env');
      const companyName = recruiterProfile?.companyName || 'A company';

      if (studentProfile?.userId) {
        await Notification.create({
          userId: studentProfile.userId._id,
          type: 'application_shortlisted',
          title: `KnowEdge Exam Invite: ${application.jobId.title}`,
          message: `${companyName} invited you to KnowEdge (${roomCode}) for ${application.jobId.title}.`,
          metadata: { sessionId: String(session._id), roomCode, jobId: String(application.jobId._id) }
        });
        if (studentProfile.userId.email) {
          await emailService.sendNotificationEmail({
            to: studentProfile.userId.email,
            fullName: studentProfile.userId.fullName,
            title: `KnowEdge Exam Invite — ${application.jobId.title}`,
            message: `${companyName} has invited you to complete your KnowEdge assessment (Room: ${roomCode}) for "${application.jobId.title}".`,
            linkUrl: `${config.frontendUrl}/#knowedge`
          });
        }
      }
    } catch (_) { /* non-critical */ }

    return session;
  }

  async listRecruiterSessions(userId, { jobId } = {}) {
    const recruiterId = await this.getRecruiterProfileId(userId);
    const filter = { recruiterId };
    if (jobId) {
      if (!mongoose.isValidObjectId(jobId)) throw httpError('Invalid job ID', 400);
      filter.jobId = jobId;
    }

    const sessions = await KnowEdgeSession.find(filter)
      .populate('jobId', 'title location employmentType status knowEdgeConfig')
      .populate({
        path: 'studentId',
        select: 'headline skills resumeUrl githubLink linkedinLink userId',
        populate: { path: 'userId', select: 'fullName email' }
      })
      .populate('applicationId', 'status appliedAt')
      .sort({ updatedAt: -1 });

    const evaluatedScores = sessions.filter((s) => typeof s.score === 'number').map((s) => s.score);
    const summary = {
      total: sessions.length,
      evaluated: evaluatedScores.length,
      pendingEvaluation: sessions.length - evaluatedScores.length,
      averageScore: evaluatedScores.length
        ? Math.round(evaluatedScores.reduce((sum, val) => sum + val, 0) / evaluatedScores.length)
        : null
    };

    return { sessions, summary };
  }

  async evaluateSession(userId, sessionId, { technical, problemSolving, communication, sectionScores, score, evaluatorNotes = '', applicationStatus } = {}) {
    if (!mongoose.isValidObjectId(sessionId)) throw httpError('Invalid KnowEdge session ID', 400);

    const recruiterId = await this.getRecruiterProfileId(userId);
    const session = await KnowEdgeSession.findOne({ _id: sessionId, recruiterId });
    if (!session) throw httpError('KnowEdge session not found', 404);

    if (sectionScores && typeof sectionScores === 'object' && Array.isArray(session.assignedSections)) {
      session.assignedSections.forEach((sec) => {
        if (sec.key in sectionScores && sectionScores[sec.key] !== '' && sectionScores[sec.key] !== null) {
          const val = Number(sectionScores[sec.key]);
          if (Number.isNaN(val) || val < 0 || val > 100) {
            throw httpError(`Score for ${sec.title} must be between 0 and 100`, 400);
          }
          sec.sectionScore = Math.round(val);
        }
      });
    }

    const rubricValues = [technical, problemSolving, communication].filter(
      (v) => v !== undefined && v !== null && v !== ''
    ).map(Number);

    let computedScore = score !== undefined && score !== null && score !== '' ? Number(score) : null;
    if (computedScore === null && sectionScores && Object.keys(sectionScores).length > 0) {
      computedScore = this.computeAverageScore(session);
    }
    if (computedScore === null && rubricValues.length > 0) {
      computedScore = Math.round(rubricValues.reduce((acc, v) => acc + v, 0) / rubricValues.length);
    }

    if (computedScore === null || Number.isNaN(computedScore) || computedScore < 0 || computedScore > 100) {
      throw httpError('A valid score between 0 and 100 is required', 400);
    }

    session.rubric = {
      technical: technical !== undefined && technical !== '' ? Number(technical) : session.rubric?.technical ?? null,
      problemSolving: problemSolving !== undefined && problemSolving !== '' ? Number(problemSolving) : session.rubric?.problemSolving ?? null,
      communication: communication !== undefined && communication !== '' ? Number(communication) : session.rubric?.communication ?? null
    };
    session.score = Math.round(computedScore);
    session.evaluatorNotes = String(evaluatorNotes || '').trim();
    session.status = 'Evaluated';
    session.evaluatedAt = new Date();
    await session.save();

    if (applicationStatus && ['Under Review', 'Shortlisted', 'Selected', 'Rejected'].includes(applicationStatus)) {
      const applicationsService = require('../applications/applications.service');
      await applicationsService.updateStatus(userId, session.applicationId, applicationStatus);
    }

    return session;
  }

  sanitizeStudentSession(sessionDoc) {
    const obj = sessionDoc.toObject ? sessionDoc.toObject() : { ...sessionDoc };
    if (obj.status !== 'Evaluated') {
      obj.assignedSections = (obj.assignedSections || []).map((sec) => ({
        ...sec,
        questions: (sec.questions || []).map(({ correctOptionIndex, referenceAnswer, expectedKeywords, ...rest }) => rest)
      }));
    }
    return obj;
  }

  async listStudentSessions(userId) {
    const studentId = await this.getStudentProfileId(userId);
    const sessions = await KnowEdgeSession.find({ studentId })
      .populate('jobId', 'title location employmentType status')
      .populate('recruiterId', 'companyName companyWebsite location')
      .populate('applicationId', 'status appliedAt')
      .sort({ createdAt: -1 });
    return sessions.map((s) => this.sanitizeStudentSession(s));
  }

  async submitStudentSession(userId, sessionId, { notes = '', sectionAnswers = {}, responsePayload = {} } = {}) {
    if (!mongoose.isValidObjectId(sessionId)) throw httpError('Invalid KnowEdge session ID', 400);

    const studentId = await this.getStudentProfileId(userId);
    const session = await KnowEdgeSession.findOne({ _id: sessionId, studentId });
    if (!session) throw httpError('KnowEdge session not found', 404);

    this.assertBeforeDeadline(session);

    if (session.status === 'Evaluated') {
      throw httpError('This KnowEdge exam has already been evaluated by the recruiter.', 403);
    }

    const previouslySubmittedNonVideo = Boolean(session.sessionPayload?.submittedAt);
    const nonVideoSections = (session.assignedSections || []).filter(
      (s) => s.key !== 'video_pitch' && s.key !== 'mock_interview'
    );
    const isSecLocked = (sec) => !sec.allowRetake && (previouslySubmittedNonVideo || isSectionSubmitted(sec));
    const hasEditableNonVideo = nonVideoSections.some((sec) => !isSecLocked(sec));

    if (previouslySubmittedNonVideo && !hasEditableNonVideo) {
      throw httpError('Single attempt only: This KnowEdge exam has already been submitted and retakes are disabled.', 403);
    }

    if (sectionAnswers && typeof sectionAnswers === 'object' && Array.isArray(session.assignedSections)) {
      session.assignedSections.forEach((sec) => {
        if (sec.key === 'video_pitch' || sec.key === 'mock_interview') return;
        const answers = sectionAnswers[sec.key];
        if (!Array.isArray(answers) || sec.questions.length === 0) return;

        if (isSecLocked(sec)) {
          const modified = sec.questions.some((q, idx) => {
            const match = answers.find((a) => (a.questionId && String(a.questionId) === String(q.questionId || q._id)) || a.index === idx) || answers[idx];
            if (!match) return false;
            const incomingOpt = (match.selectedOptionIndex !== undefined && match.selectedOptionIndex !== null && match.selectedOptionIndex !== '')
              ? Number(match.selectedOptionIndex)
              : null;
            const existingOpt = q.selectedOptionIndex ?? null;
            const incomingText = typeof match.studentAnswerText === 'string' ? match.studentAnswerText.trim() : '';
            const existingText = (q.studentAnswerText || '').trim();
            return incomingOpt !== existingOpt || incomingText !== existingText;
          });
          if (modified) {
            throw httpError(`Retake is not allowed for ${sec.title || sec.key}.`, 403);
          }
          return;
        }

        let mcqCorrect = 0;
        let mcqTotal = 0;
        sec.questions.forEach((q, idx) => {
          const match = answers.find((a) => (a.questionId && String(a.questionId) === String(q.questionId || q._id)) || a.index === idx) || answers[idx];
          if (!match) return;
          if (match.selectedOptionIndex !== undefined && match.selectedOptionIndex !== null && match.selectedOptionIndex !== '') {
            q.selectedOptionIndex = Number(match.selectedOptionIndex);
          }
          if (typeof match.studentAnswerText === 'string') {
            q.studentAnswerText = match.studentAnswerText.trim();
          }
          if (sec.key === 'technical_quiz' && Array.isArray(q.options) && q.options.length > 0 && q.correctOptionIndex !== null) {
            mcqTotal += 1;
            if (q.selectedOptionIndex === q.correctOptionIndex) mcqCorrect += 1;
          }
        });

        if (sec.key === 'technical_quiz' && mcqTotal > 0) {
          sec.sectionScore = Math.round((mcqCorrect / mcqTotal) * 100);
        }
      });
    }

    session.sessionPayload = {
      ...(session.sessionPayload || {}),
      ...(responsePayload && typeof responsePayload === 'object' ? responsePayload : {}),
      notes: String(notes || '').trim(),
      submittedAt: session.sessionPayload?.submittedAt || new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString()
    };

    const avg = this.computeAverageScore(session);
    if (avg !== null && session.status !== 'Evaluated') {
      session.score = avg;
    }

    if (session.status !== 'Evaluated') {
      session.status = 'Submitted';
    }
    session.submittedAt = new Date();
    await session.save();

    return this.sanitizeStudentSession(session);
  }

  async uploadSessionVideoPitch(userId, sessionId, file, { transcript = '', durationSeconds = 0, audioMetrics = null } = {}) {
    if (!mongoose.isValidObjectId(sessionId)) throw httpError('Invalid KnowEdge session ID', 400);
    if (!file) throw httpError('Video file is required', 400);

    const studentId = await this.getStudentProfileId(userId);
    const session = await KnowEdgeSession.findOne({ _id: sessionId, studentId }).populate('jobId', 'title requiredSkills');
    if (!session) throw httpError('KnowEdge session not found', 404);

    this.assertBeforeDeadline(session);

    const existingPitchSec = (session.assignedSections || []).find((s) => s.key === 'video_pitch');
    if (session.videoPitch?.url && !existingPitchSec?.allowRetake) {
      throw httpError('Retake is not allowed for this Video Pitch section', 403);
    }

    if (session.videoPitch?.url && session.videoPitch.url.startsWith('/uploads/videos/')) {
      const oldPath = path.resolve(__dirname, '../../..', session.videoPitch.url.replace(/^\//, ''));
      fs.unlink(oldPath, () => {});
    }

    let parsedAudioMetrics = audioMetrics;
    if (typeof audioMetrics === 'string' && audioMetrics.trim()) {
      try { parsedAudioMetrics = JSON.parse(audioMetrics); } catch (_) { parsedAudioMetrics = null; }
    }

    const parsedDuration = Math.min(Math.max(Number(durationSeconds) || 0, 0), 65);
    const sentiment = analyzePitch({
      transcript,
      durationSeconds: parsedDuration,
      jobTitle: session.jobId?.title || '',
      requiredSkills: session.jobId?.requiredSkills || [],
      audioMetrics: parsedAudioMetrics
    });

    session.videoPitch = {
      url: `/uploads/videos/${file.filename}`,
      durationSeconds: parsedDuration,
      transcript: String(transcript || '').trim(),
      sentiment,
      recordedAt: new Date()
    };

    const pitchSec = (session.assignedSections || []).find((s) => s.key === 'video_pitch');
    if (pitchSec) {
      pitchSec.sectionScore = sentiment.communicationScore;
    }

    session.rubric = {
      ...(session.rubric || {}),
      communication: sentiment.communicationScore
    };

    if (session.status !== 'Evaluated') {
      session.score = this.computeAverageScore(session) ?? sentiment.communicationScore;
      session.status = 'Submitted';
    }
    session.submittedAt = new Date();
    await session.save();

    return this.sanitizeStudentSession(session);
  }

  async deleteSessionVideoPitch(userId, sessionId) {
    if (!mongoose.isValidObjectId(sessionId)) throw httpError('Invalid KnowEdge session ID', 400);

    const studentId = await this.getStudentProfileId(userId);
    const session = await KnowEdgeSession.findOne({ _id: sessionId, studentId });
    if (!session) throw httpError('KnowEdge session not found', 404);

    const existingPitchSec = (session.assignedSections || []).find((s) => s.key === 'video_pitch');
    if (session.videoPitch?.url && !existingPitchSec?.allowRetake) {
      throw httpError('Retake or removal is not allowed for this Video Pitch section', 403);
    }

    if (session.videoPitch?.url && session.videoPitch.url.startsWith('/uploads/videos/')) {
      const oldPath = path.resolve(__dirname, '../../..', session.videoPitch.url.replace(/^\//, ''));
      fs.unlink(oldPath, () => {});
    }

    session.videoPitch = null;
    const pitchSec = (session.assignedSections || []).find((s) => s.key === 'video_pitch');
    if (pitchSec) pitchSec.sectionScore = null;

    if (session.status !== 'Evaluated') {
      session.score = this.computeAverageScore(session);
      if (session.score === null) session.status = 'Invited';
    }
    await session.save();

    return this.sanitizeStudentSession(session);
  }
  async uploadMockInterviewVideo(userId, sessionId, questionIndex, file, { transcript = '', durationSeconds = 0, audioMetrics = null } = {}) {
    if (!mongoose.isValidObjectId(sessionId)) throw httpError('Invalid KnowEdge session ID', 400);
    if (!file) throw httpError('Video file is required', 400);

    const qIdx = Number(questionIndex);
    const studentId = await this.getStudentProfileId(userId);
    const session = await KnowEdgeSession.findOne({ _id: sessionId, studentId }).populate('jobId', 'title requiredSkills');
    if (!session) throw httpError('KnowEdge session not found', 404);

    this.assertBeforeDeadline(session);

    const interviewSec = (session.assignedSections || []).find((s) => s.key === 'mock_interview');
    if (!interviewSec) throw httpError('AI Mock Technical Interview section is not assigned to this session', 404);
    if (!Number.isInteger(qIdx) || qIdx < 0 || qIdx >= interviewSec.questions.length) {
      throw httpError('Invalid interview question index', 400);
    }

    const question = interviewSec.questions[qIdx];
    if (question.videoAnswer?.url && !interviewSec.allowRetake) {
      throw httpError('Retake is not allowed for this AI Mock Technical Interview question', 403);
    }

    if (question.videoAnswer?.url && question.videoAnswer.url.startsWith('/uploads/videos/')) {
      const oldPath = path.resolve(__dirname, '../../..', question.videoAnswer.url.replace(/^\//, ''));
      fs.unlink(oldPath, () => {});
    }

    let parsedAudioMetrics = audioMetrics;
    if (typeof audioMetrics === 'string' && audioMetrics.trim()) {
      try { parsedAudioMetrics = JSON.parse(audioMetrics); } catch (_) { parsedAudioMetrics = null; }
    }

    const parsedDuration = Math.min(Math.max(Number(durationSeconds) || 0, 0), 180);
    const aiEvaluation = evaluateMockInterviewAnswer({
      prompt: question.prompt,
      expectedKeywords: question.expectedKeywords || [],
      referenceAnswer: question.referenceAnswer || '',
      transcript,
      durationSeconds: parsedDuration,
      requiredSkills: session.jobId?.requiredSkills || [],
      audioMetrics: parsedAudioMetrics
    });

    question.videoAnswer = {
      url: `/uploads/videos/${file.filename}`,
      durationSeconds: parsedDuration,
      transcript: String(transcript || '').trim(),
      recordedAt: new Date(),
      aiEvaluation
    };

    const answeredScores = interviewSec.questions
      .map((q) => q.videoAnswer?.aiEvaluation?.score)
      .filter((v) => typeof v === 'number' && !Number.isNaN(v));
    interviewSec.sectionScore = answeredScores.length > 0
      ? Math.round(answeredScores.reduce((acc, v) => acc + v, 0) / answeredScores.length)
      : null;

    session.rubric = {
      ...(session.rubric || {}),
      technical: interviewSec.sectionScore ?? session.rubric?.technical ?? null
    };

    if (session.status !== 'Evaluated') {
      session.score = this.computeAverageScore(session) ?? interviewSec.sectionScore;
      session.status = 'Submitted';
    }
    session.submittedAt = new Date();
    await session.save();

    return this.sanitizeStudentSession(session);
  }

  async deleteMockInterviewVideo(userId, sessionId, questionIndex) {
    if (!mongoose.isValidObjectId(sessionId)) throw httpError('Invalid KnowEdge session ID', 400);

    const qIdx = Number(questionIndex);
    const studentId = await this.getStudentProfileId(userId);
    const session = await KnowEdgeSession.findOne({ _id: sessionId, studentId });
    if (!session) throw httpError('KnowEdge session not found', 404);

    const interviewSec = (session.assignedSections || []).find((s) => s.key === 'mock_interview');
    if (!interviewSec) throw httpError('AI Mock Technical Interview section is not assigned to this session', 404);
    if (!Number.isInteger(qIdx) || qIdx < 0 || qIdx >= interviewSec.questions.length) {
      throw httpError('Invalid interview question index', 400);
    }

    const question = interviewSec.questions[qIdx];
    if (question.videoAnswer?.url && !interviewSec.allowRetake) {
      throw httpError('Retake or removal is not allowed for this AI Mock Technical Interview section', 403);
    }

    if (question.videoAnswer?.url && question.videoAnswer.url.startsWith('/uploads/videos/')) {
      const oldPath = path.resolve(__dirname, '../../..', question.videoAnswer.url.replace(/^\//, ''));
      fs.unlink(oldPath, () => {});
    }

    question.videoAnswer = null;

    const answeredScores = interviewSec.questions
      .map((q) => q.videoAnswer?.aiEvaluation?.score)
      .filter((v) => typeof v === 'number' && !Number.isNaN(v));
    interviewSec.sectionScore = answeredScores.length > 0
      ? Math.round(answeredScores.reduce((acc, v) => acc + v, 0) / answeredScores.length)
      : null;

    if (session.status !== 'Evaluated') {
      session.score = this.computeAverageScore(session);
      if (session.score === null) session.status = 'Invited';
    }
    await session.save();

    return this.sanitizeStudentSession(session);
  }
}

module.exports = new KnowEdgeService();
