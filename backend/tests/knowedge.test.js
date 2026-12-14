const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

const registerAndLogin = async (email, role) => {
  await request(app).post('/api/v1/auth/register').send({
    fullName: `${role} user`,
    email,
    password: 'Password123',
    role
  });

  const res = await request(app).post('/api/v1/auth/login').send({
    email,
    password: 'Password123'
  });

  return res.body.data.token;
};

describe('KnowEdge Evaluation Platform (/api/v1/knowedge)', () => {
  it('supports invite, student submission, recruiter scoring, and job filtering', async () => {
    const recruiterToken = await registerAndLogin('recruiter.ke@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'Acme Tech', location: 'Remote' });

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Fullstack Intern',
        description: 'Build KnowEdge modules',
        requiredSkills: ['React', 'Node.js'],
        location: 'Remote',
        employmentType: 'Internship'
      });
    const jobId = jobRes.body.data._id;

    const studentToken = await registerAndLogin('student.ke@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });
    const applicationId = applyRes.body.data._id;

    // Recruiter invites applicant to KnowEdge
    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId });
    expect(inviteRes.statusCode).toBe(201);
    expect(inviteRes.body.data.roomCode).toMatch(/^KE-/);
    expect(inviteRes.body.data.status).toBe('Invited');
    const sessionId = inviteRes.body.data._id;

    // Student sees invite & submits response
    const studentListRes = await request(app)
      .get('/api/v1/knowedge/my')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentListRes.statusCode).toBe(200);
    expect(studentListRes.body.data.sessions).toHaveLength(1);

    const submitRes = await request(app)
      .post(`/api/v1/knowedge/${sessionId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ notes: 'Implemented solution using clean REST architecture.' });
    expect(submitRes.statusCode).toBe(200);
    expect(submitRes.body.data.status).toBe('Submitted');

    // Recruiter evaluates candidate and retrieves scores filtered by jobId
    const evalRes = await request(app)
      .patch(`/api/v1/knowedge/${sessionId}/evaluate`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        technical: 90,
        problemSolving: 80,
        communication: 70,
        evaluatorNotes: 'Strong backend fundamentals'
      });
    expect(evalRes.statusCode).toBe(200);
    expect(evalRes.body.data.status).toBe('Evaluated');
    expect(evalRes.body.data.score).toBe(80);

    const recruiterListRes = await request(app)
      .get(`/api/v1/knowedge/recruiter?jobId=${jobId}`)
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(recruiterListRes.statusCode).toBe(200);
    expect(recruiterListRes.body.data.sessions).toHaveLength(1);
    expect(recruiterListRes.body.data.summary).toMatchObject({
      total: 1,
      evaluated: 1,
      pendingEvaluation: 0,
      averageScore: 80
    });
  });

  it('enforces multi-tenant recruiter ownership and role boundaries', async () => {
    const recruiterAToken = await registerAndLogin('ke.a@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterAToken}`)
      .send({ companyName: 'Company A' });
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterAToken}`)
      .send({
        title: 'Backend Engineer',
        description: 'APIs',
        requiredSkills: ['Node.js'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });

    const studentToken = await registerAndLogin('ke.student@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId: jobRes.body.data._id });

    const recruiterBToken = await registerAndLogin('ke.b@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterBToken}`)
      .send({ companyName: 'Company B' });

    const unauthInvite = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterBToken}`)
      .send({ applicationId: applyRes.body.data._id });
    expect(unauthInvite.statusCode).toBe(404);

    const studentForbidden = await request(app)
      .get('/api/v1/knowedge/recruiter')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentForbidden.statusCode).toBe(403);
  });

  it('configures per-job KnowEdge exam sections, scores candidate video pitch, and updates application status', async () => {
    const recruiterToken = await registerAndLogin('ke.builder@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'BuildCorp' });
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Product Engineer',
        description: 'Build products',
        requiredSkills: ['React', 'Node.js'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });
    const jobId = jobRes.body.data._id;

    // Recruiter selects exam sections for this job
    const cfgRes = await request(app)
      .put(`/api/v1/knowedge/job/${jobId}/config`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ enabledSections: ['video_pitch', 'technical_quiz'] });
    expect(cfgRes.statusCode).toBe(200);
    expect(cfgRes.body.data.knowEdgeConfig.enabledSections).toEqual(['video_pitch', 'technical_quiz']);

    const studentToken = await registerAndLogin('ke.pitch@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });

    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId: applyRes.body.data._id });
    expect(inviteRes.statusCode).toBe(201);
    expect(inviteRes.body.data.sections).toEqual(['video_pitch', 'technical_quiz']);
    const sessionId = inviteRes.body.data._id;

    // Student uploads 60s pitch inside KnowEdge and receives AI communication score
    const pitchRes = await request(app)
      .post(`/api/v1/knowedge/${sessionId}/video-pitch`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('durationSeconds', '15')
      .field(
        'transcript',
        'Hello, I am a full stack developer experienced in React and Node.js. I built scalable dashboards, led hackathon team deployments, solved real API bottlenecks, and delivered strong measurable engineering impact for users.'
      )
      .attach('video', Buffer.from('fake-webm-bytes'), {
        filename: 'knowedge.webm',
        contentType: 'video/webm'
      });
    expect(pitchRes.statusCode).toBe(200);
    expect(pitchRes.body.data.status).toBe('Submitted');
    expect(pitchRes.body.data.videoPitch.sentiment.label).toBe('Enthusiastic & Confident');
    expect(pitchRes.body.data.score).toBeGreaterThanOrEqual(75);

    // Recruiter finalizes score and shortlists candidate directly from KnowEdge
    const evalRes = await request(app)
      .patch(`/api/v1/knowedge/${sessionId}/evaluate`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        technical: 88,
        problemSolving: 84,
        communication: pitchRes.body.data.videoPitch.sentiment.communicationScore,
        evaluatorNotes: 'Great communication pitch',
        applicationStatus: 'Shortlisted'
      });
    expect(evalRes.statusCode).toBe(200);
    expect(evalRes.body.data.status).toBe('Evaluated');

    const myApps = await request(app)
      .get('/api/v1/applications/my')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(myApps.body.data[0].status).toBe('Shortlisted');

    // Single-attempt default (allowRetake: false) blocks deleting or retaking video pitch
    const blockedDel = await request(app)
      .delete(`/api/v1/knowedge/${sessionId}/video-pitch`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(blockedDel.statusCode).toBe(403);

    const blockedRetake = await request(app)
      .post(`/api/v1/knowedge/${sessionId}/video-pitch`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('durationSeconds', '10')
      .field('transcript', 'Second attempt')
      .attach('video', Buffer.from('fake-webm-bytes-2'), {
        filename: 'retake.webm',
        contentType: 'video/webm'
      });
    expect(blockedRetake.statusCode).toBe(403);

    // Clean up test file from disk directly
    const fs = require('fs');
    const path = require('path');
    if (pitchRes.body.data.videoPitch?.url) {
      fs.unlink(path.resolve(__dirname, '..', pitchRes.body.data.videoPitch.url.replace(/^\//, '')), () => {});
    }
  });

  it('draws configured question counts from section pools, enforces deadlines, averages scores, and syncs applicants list', async () => {
    const recruiterToken = await registerAndLogin('ke.pool@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'PoolTech' });
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Systems Engineer',
        description: 'Build distributed systems',
        requiredSkills: ['Node.js', 'Redis'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });
    const jobId = jobRes.body.data._id;

    const futureDeadline = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const cfgRes = await request(app)
      .put(`/api/v1/knowedge/job/${jobId}/config`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Systems Round 1',
        deadline: futureDeadline,
        sections: [
          {
            key: 'video_pitch',
            enabled: true,
            questionsToShow: 1,
            questionPool: [
              { prompt: 'Pitch your best project in 60s.' },
              { prompt: 'Pitch why you want to join PoolTech.' }
            ]
          },
          {
            key: 'technical_quiz',
            enabled: true,
            questionsToShow: 2,
            questionPool: [
              { prompt: 'Which HTTP status is Unauthorized?', options: ['401', '403', '404', '500'], correctOptionIndex: 0 },
              { prompt: 'Which DB is document-oriented?', options: ['Postgres', 'MongoDB', 'SQLite', 'Redis'], correctOptionIndex: 1 },
              { prompt: 'Node.js runtime engine?', options: ['V8', 'JVM', 'SpiderMonkey', 'CLR'], correctOptionIndex: 0 }
            ]
          }
        ]
      });
    expect(cfgRes.statusCode).toBe(200);
    expect(cfgRes.body.data.knowEdgeConfig.deadline).toBeTruthy();

    const studentToken = await registerAndLogin('ke.poolstudent@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });

    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId: applyRes.body.data._id });
    expect(inviteRes.statusCode).toBe(201);
    const session = inviteRes.body.data;

    // Verify draw counts (1 from 2 pitch prompts, 2 from 3 MCQ questions)
    const videoSec = session.assignedSections.find((s) => s.key === 'video_pitch');
    const quizSec = session.assignedSections.find((s) => s.key === 'technical_quiz');
    expect(videoSec.questions).toHaveLength(1);
    expect(quizSec.questions).toHaveLength(2);

    // Ensure student GET hides MCQ correctOptionIndex while in Invited status
    const myRes = await request(app)
      .get('/api/v1/knowedge/my')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(myRes.body.data.sessions[0].assignedSections[1].questions[0].correctOptionIndex).toBeUndefined();

    // Student submits all correct MCQs -> 100% on technical_quiz
    const quizAnswers = quizSec.questions.map((q, idx) => ({
      questionId: q.questionId,
      index: idx,
      selectedOptionIndex: q.correctOptionIndex
    }));
    const submitRes = await request(app)
      .post(`/api/v1/knowedge/${session._id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ sectionAnswers: { technical_quiz: quizAnswers } });
    expect(submitRes.statusCode).toBe(200);
    expect(submitRes.body.data.assignedSections.find((s) => s.key === 'technical_quiz').sectionScore).toBe(100);

    // Recruiter evaluates both sections -> average of 100 and 80 = 90, and selects candidate
    const evalRes = await request(app)
      .patch(`/api/v1/knowedge/${session._id}/evaluate`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        sectionScores: { video_pitch: 80, technical_quiz: 100 },
        evaluatorNotes: 'Strong technical + communication average',
        applicationStatus: 'Selected'
      });
    expect(evalRes.statusCode).toBe(200);
    expect(evalRes.body.data.score).toBe(90);

    // Verify Applicants list of that job reflects 'Selected'
    const applicantsRes = await request(app)
      .get(`/api/v1/applications/job/${jobId}`)
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(applicantsRes.statusCode).toBe(200);
    expect(applicantsRes.body.data[0].status).toBe('Selected');

    // Enforce past deadline rejection
    const KnowEdgeSession = require('../src/models/KnowEdgeSession');
    await KnowEdgeSession.findByIdAndUpdate(session._id, { deadline: new Date(Date.now() - 60000) });
    const expiredRes = await request(app)
      .post(`/api/v1/knowedge/${session._id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ notes: 'Late submission' });
    expect(expiredRes.statusCode).toBe(400);
    expect(expiredRes.body.message).toContain('deadline');
  });

  it('scores structured skill-aligned pitches higher than short intros and detects negations', () => {
    const { analyzePitch } = require('../src/services/pitchAnalysis.service');

    const shortIntro = analyzePitch({
      transcript: 'Good morning my name is Utkarsh and I am pursuing BTech from Chitkara University',
      durationSeconds: 7,
      jobTitle: 'Backend Developer',
      requiredSkills: ['React', 'Node.js'],
      audioMetrics: { speechActivityRatio: 72, volumeStability: 80 }
    });

    const strongPitch = analyzePitch({
      transcript: 'Hello, my name is Utkarsh and I am pursuing BTech. I built REST APIs with Node.js and React, led a team of 4 developers, improved response time by 40%, and am excited to contribute to your role. Thank you.',
      durationSeconds: 20,
      jobTitle: 'Backend Developer',
      requiredSkills: ['React', 'Node.js'],
      audioMetrics: { speechActivityRatio: 82, volumeStability: 90 }
    });

    const negatedPitch = analyzePitch({
      transcript: 'I am not confident and I have never built any project or worked with React.',
      durationSeconds: 10,
      requiredSkills: ['React', 'Node.js']
    });

    expect(strongPitch.communicationScore).toBeGreaterThanOrEqual(85);
    expect(shortIntro.communicationScore).toBeLessThan(strongPitch.communicationScore - 15);
    expect(negatedPitch.confidenceScore).toBeLessThan(shortIntro.confidenceScore);
  });

  it('provides global MCQ bank to recruiters across all companies and mixes with custom MCQs', async () => {
    const recruiterToken = await registerAndLogin('ke.bank@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'GlobalBank Co' });

    const studentToken = await registerAndLogin('ke.bankstudent@example.com', 'student');

    // Students cannot read the recruiter MCQ answer bank
    const studentDenied = await request(app)
      .get('/api/v1/knowedge/mcq-bank')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentDenied.statusCode).toBe(403);

    // Recruiter fetches full bank & category-filtered bank
    const bankRes = await request(app)
      .get('/api/v1/knowedge/mcq-bank')
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(bankRes.statusCode).toBe(200);
    expect(bankRes.body.data.categories.length).toBeGreaterThanOrEqual(5);
    expect(bankRes.body.data.questions.length).toBeGreaterThanOrEqual(25);

    const reactBankRes = await request(app)
      .get('/api/v1/knowedge/mcq-bank?category=React')
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(reactBankRes.statusCode).toBe(200);
    expect(reactBankRes.body.data.questions.every((q) => q.category === 'React')).toBe(true);

    // Mix selected global MCQ + custom company MCQ into a job pool
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Frontend Engineer',
        description: 'React UI',
        requiredSkills: ['React'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });

    const picked = reactBankRes.body.data.questions[0];
    const cfgRes = await request(app)
      .put(`/api/v1/knowedge/job/${jobRes.body.data._id}/config`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        sections: [
          {
            key: 'technical_quiz',
            enabled: true,
            questionsToShow: 2,
            questionPool: [
              { prompt: picked.prompt, options: picked.options, correctOptionIndex: picked.correctOptionIndex },
              { prompt: 'Company custom React question?', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0 }
            ]
          }
        ]
      });
    expect(cfgRes.statusCode).toBe(200);
    expect(cfgRes.body.data.knowEdgeConfig.sections[0].questionPool).toHaveLength(2);
  });

  it('enforces single-attempt lock on MCQs, hides answer keys until evaluated, and syncs unsubmitted invites on config update', async () => {
    const recruiterToken = await registerAndLogin('ke.sync.rec@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'SyncWorks' });

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Fullstack Engineer',
        description: 'Build reliable apps',
        requiredSkills: ['React', 'Node.js'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });
    const jobId = jobRes.body.data._id;

    const studentToken = await registerAndLogin('ke.sync.stu@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });
    const applicationId = applyRes.body.data._id;

    // Invite student BEFORE finalizing MCQs
    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId });
    expect(inviteRes.statusCode).toBe(201);
    const sessionId = inviteRes.body.data._id;

    // Update exam config afterwards with MCQ + Video Pitch + allowRetake: false
    const futureDeadline = new Date(Date.now() + 7200 * 1000).toISOString();
    const updateCfgRes = await request(app)
      .put(`/api/v1/knowedge/job/${jobId}/config`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        deadline: futureDeadline,
        sections: [
          {
            key: 'technical_quiz',
            enabled: true,
            allowRetake: false,
            questionsToShow: 1,
            questionPool: [
              { prompt: '2 + 2 = ?', options: ['3', '4', '5'], correctOptionIndex: 1 }
            ]
          },
          {
            key: 'video_pitch',
            enabled: true,
            allowRetake: false,
            questionsToShow: 1,
            questionPool: [{ prompt: 'Introduce yourself.' }]
          }
        ]
      });
    expect(updateCfgRes.statusCode).toBe(200);

    // Unsubmitted student session should now have the synced MCQ + video_pitch + deadline
    const studentListBefore = await request(app)
      .get('/api/v1/knowedge/my')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentListBefore.statusCode).toBe(200);
    const syncedSession = studentListBefore.body.data.sessions.find((s) => s._id === sessionId);
    expect(syncedSession.assignedSections).toHaveLength(2);
    expect(syncedSession.assignedSections[0].questions[0].prompt).toBe('2 + 2 = ?');
    expect(syncedSession.assignedSections[0].questions[0].correctOptionIndex).toBeUndefined();

    // First submit wrong answer -> should grade 0, stay sanitized, and lock retakes
    const firstSubmit = await request(app)
      .post(`/api/v1/knowedge/${sessionId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        notes: 'Initial submit',
        sectionAnswers: {
          technical_quiz: [{ index: 0, selectedOptionIndex: 0 }]
        }
      });
    expect(firstSubmit.statusCode).toBe(200);
    expect(firstSubmit.body.data.assignedSections[0].sectionScore).toBe(0);
    expect(firstSubmit.body.data.assignedSections[0].questions[0].correctOptionIndex).toBeUndefined();

    // Second submit attempt when allowRetake is false -> must return 403
    const secondSubmit = await request(app)
      .post(`/api/v1/knowedge/${sessionId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        notes: 'Retry submit',
        sectionAnswers: {
          technical_quiz: [{ index: 0, selectedOptionIndex: 1 }]
        }
      });
    expect(secondSubmit.statusCode).toBe(403);
  });

  it('supports AI Mock Technical Interviews bank, custom questions, video upload, AI grading, and retake lock', async () => {
    const recruiterToken = await registerAndLogin('recruiter.mock@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'MockAI Corp', location: 'Remote' });

    // Fetch global interview bank
    const bankRes = await request(app)
      .get('/api/v1/knowedge/interview-bank')
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(bankRes.statusCode).toBe(200);
    expect(bankRes.body.data.questions.length).toBeGreaterThan(5);
    expect(bankRes.body.data.categories).toContain('JavaScript');

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Backend Engineer',
        description: 'Build scalable APIs',
        requiredSkills: ['Node.js', 'Redis'],
        location: 'Remote',
        employmentType: 'Internship'
      });
    expect(jobRes.statusCode).toBe(201);
    const jobId = jobRes.body.data._id;

    // Configure mock_interview section with a pool question + custom question
    const cfgRes = await request(app)
      .put(`/api/v1/knowedge/job/${jobId}/config`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Backend AI Interview',
        sections: [
          {
            key: 'mock_interview',
            enabled: true,
            allowRetake: false,
            questionsToShow: 1,
            questionPool: [
              {
                prompt: 'How does the JavaScript Event Loop handle microtasks vs macrotasks?',
                expectedKeywords: ['call stack', 'microtask', 'macrotask', 'promise', 'queue'],
                referenceAnswer: 'The event loop drains the microtask queue before processing the next macrotask after the call stack clears.'
              }
            ]
          }
        ]
      });
    expect(cfgRes.statusCode).toBe(200);

    const studentToken = await registerAndLogin('student.mock@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });
    const applicationId = applyRes.body.data._id;

    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId });
    expect(inviteRes.statusCode).toBe(201);
    const sessionId = inviteRes.body.data._id;

    // Student list must sanitize referenceAnswer & expectedKeywords before evaluation
    const studentListRes = await request(app)
      .get('/api/v1/knowedge/my')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentListRes.statusCode).toBe(200);
    const studentSess = studentListRes.body.data.sessions.find((s) => s._id === sessionId);
    expect(studentSess.assignedSections[0].key).toBe('mock_interview');
    expect(studentSess.assignedSections[0].questions[0].referenceAnswer).toBeUndefined();
    expect(studentSess.assignedSections[0].questions[0].expectedKeywords).toBeUndefined();

    // Student uploads video answer for Q0
    const uploadRes = await request(app)
      .post(`/api/v1/knowedge/${sessionId}/mock-interview/0/video`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('durationSeconds', '35')
      .field(
        'transcript',
        'JavaScript executes synchronous code on the call stack. Asynchronous callbacks like Promise then go to the microtask queue, while setTimeout goes to the macrotask queue. Because microtasks have higher priority, the event loop drains the microtask queue before running the next macrotask.'
      )
      .field('audioMetrics', JSON.stringify({ speechActivityRatio: 82, volumeStability: 88 }))
      .attach('video', Buffer.from('fake-webm-video-bytes'), { filename: 'answer.webm', contentType: 'video/webm' });

    expect(uploadRes.statusCode).toBe(200);
    const updatedSec = uploadRes.body.data.assignedSections[0];
    expect(updatedSec.sectionScore).toBeGreaterThanOrEqual(75);
    expect(updatedSec.questions[0].videoAnswer.url).toMatch(/^\/uploads\/videos\//);
    expect(updatedSec.questions[0].videoAnswer.aiEvaluation.score).toBeGreaterThanOrEqual(75);
    expect(updatedSec.questions[0].videoAnswer.aiEvaluation.matchedKeywords).toContain('microtask');
    expect(['Excellent', 'Good']).toContain(updatedSec.questions[0].videoAnswer.aiEvaluation.verdict);

    // Retake is disabled -> re-upload and delete must both return 403
    const reuploadRes = await request(app)
      .post(`/api/v1/knowedge/${sessionId}/mock-interview/0/video`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('durationSeconds', '20')
      .field('transcript', 'Retry answer')
      .attach('video', Buffer.from('fake-webm-video-bytes'), { filename: 'retry.webm', contentType: 'video/webm' });
    expect(reuploadRes.statusCode).toBe(403);

    const deleteRes = await request(app)
      .delete(`/api/v1/knowedge/${sessionId}/mock-interview/0/video`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(deleteRes.statusCode).toBe(403);
  });
});
