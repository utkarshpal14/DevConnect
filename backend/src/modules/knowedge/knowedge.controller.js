const knowEdgeService = require('./knowedge.service');
const { successResponse } = require('../../utils/response.util');

class KnowEdgeController {
  getMcqBank(req, res, next) {
    try {
      const bank = knowEdgeService.getMcqBank({ category: req.query.category });
      return successResponse(res, 200, 'Global KnowEdge MCQ bank retrieved', bank);
    } catch (error) { next(error); }
  }

  getInterviewBank(req, res, next) {
    try {
      const bank = knowEdgeService.getInterviewBank({ category: req.query.category });
      return successResponse(res, 200, 'Global KnowEdge Mock Interview bank retrieved', bank);
    } catch (error) { next(error); }
  }

  async updateJobConfig(req, res, next) {
    try {
      const config = await knowEdgeService.updateJobExamConfig(req.user._id, req.params.jobId, req.body);
      return successResponse(res, 200, 'KnowEdge exam configuration saved', { knowEdgeConfig: config });
    } catch (error) { next(error); }
  }

  async invite(req, res, next) {
    try {
      const session = await knowEdgeService.inviteCandidate(req.user._id, req.body);
      return successResponse(res, 201, 'KnowEdge session created successfully', session);
    } catch (error) { next(error); }
  }

  async recruiterList(req, res, next) {
    try {
      const result = await knowEdgeService.listRecruiterSessions(req.user._id, { jobId: req.query.jobId });
      return successResponse(res, 200, 'Recruiter KnowEdge sessions retrieved', result);
    } catch (error) { next(error); }
  }

  async evaluate(req, res, next) {
    try {
      const session = await knowEdgeService.evaluateSession(req.user._id, req.params.sessionId, req.body);
      return successResponse(res, 200, 'Candidate KnowEdge evaluation saved', session);
    } catch (error) { next(error); }
  }

  async studentList(req, res, next) {
    try {
      const sessions = await knowEdgeService.listStudentSessions(req.user._id);
      return successResponse(res, 200, 'Student KnowEdge sessions retrieved', { sessions });
    } catch (error) { next(error); }
  }

  async submit(req, res, next) {
    try {
      const session = await knowEdgeService.submitStudentSession(req.user._id, req.params.sessionId, req.body);
      return successResponse(res, 200, 'KnowEdge response submitted successfully', session);
    } catch (error) { next(error); }
  }

  async uploadVideoPitch(req, res, next) {
    try {
      const session = await knowEdgeService.uploadSessionVideoPitch(req.user._id, req.params.sessionId, req.file, {
        transcript: req.body?.transcript,
        durationSeconds: req.body?.durationSeconds,
        audioMetrics: req.body?.audioMetrics
      });
      return successResponse(res, 200, 'KnowEdge video pitch uploaded and scored by AI', session);
    } catch (error) { next(error); }
  }

  async deleteVideoPitch(req, res, next) {
    try {
      const session = await knowEdgeService.deleteSessionVideoPitch(req.user._id, req.params.sessionId);
      return successResponse(res, 200, 'KnowEdge video pitch removed', session);
    } catch (error) { next(error); }
  }

  async uploadMockInterviewVideo(req, res, next) {
    try {
      const session = await knowEdgeService.uploadMockInterviewVideo(
        req.user._id,
        req.params.sessionId,
        req.params.questionIndex,
        req.file,
        {
          transcript: req.body?.transcript,
          durationSeconds: req.body?.durationSeconds,
          audioMetrics: req.body?.audioMetrics
        }
      );
      return successResponse(res, 200, 'Mock interview video uploaded and evaluated by AI', session);
    } catch (error) { next(error); }
  }

  async deleteMockInterviewVideo(req, res, next) {
    try {
      const session = await knowEdgeService.deleteMockInterviewVideo(
        req.user._id,
        req.params.sessionId,
        req.params.questionIndex
      );
      return successResponse(res, 200, 'Mock interview video removed', session);
    } catch (error) { next(error); }
  }
}

module.exports = new KnowEdgeController();
