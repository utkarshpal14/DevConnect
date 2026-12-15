const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../../src/app');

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

describe('Team Member 4 - KnowEdge & AI Mock Interviews Module (5 Test Cases)', () => {
  it('TC1: recruiter fetches the global Mock Interview question bank including Soft Skills', async () => {
    const recruiterToken = await registerAndLogin('rec.ke1@example.com', 'recruiter');
    const res = await request(app)
      .get('/api/v1/knowedge/interview-bank')
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.categories).toContain('Soft Skills');
    expect(res.body.data.questions.length).toBeGreaterThan(5);
  });

  it('TC2: recruiter configures AI Mock Interviews section on a job', async () => {
    const recruiterToken = await registerAndLogin('rec.ke2@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'EvalAI', location: 'Remote' });

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Software Engineer',
        description: 'Fullstack',
        requiredSkills: ['JavaScript'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });

    const cfgRes = await request(app)
      .put(`/api/v1/knowedge/job/${jobRes.body.data._id}/config`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        sections: [
          {
            key: 'mock_interview',
            enabled: true,
            questionsToShow: 1,
            questionPool: [{ prompt: 'Tell me about yourself.' }]
          }
        ]
      });

    expect(cfgRes.statusCode).toBe(200);
    expect(cfgRes.body.data.knowEdgeConfig.enabledSections).toContain('mock_interview');
  });

  it('TC3: recruiter invites an applicant to KnowEdge and generates a KE- room code', async () => {
    const recruiterToken = await registerAndLogin('rec.ke3@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'RoomCo', location: 'Remote' });

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Backend Intern',
        description: 'APIs',
        requiredSkills: ['Node.js'],
        location: 'Remote',
        employmentType: 'Internship'
      });

    const studentToken = await registerAndLogin('stu.ke3@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId: jobRes.body.data._id });

    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId: applyRes.body.data._id });

    expect(inviteRes.statusCode).toBe(201);
    expect(inviteRes.body.data.roomCode).toMatch(/^KE-/);
  });

  it('TC4: student uploads a Mock Interview video answer and receives AI evaluation', async () => {
    const recruiterToken = await registerAndLogin('rec.ke4@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'VideoAI', location: 'Remote' });

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'JS Developer',
        description: 'Frontend',
        requiredSkills: ['JavaScript'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });

    await request(app)
      .put(`/api/v1/knowedge/job/${jobRes.body.data._id}/config`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        sections: [
          {
            key: 'mock_interview',
            enabled: true,
            allowRetake: false,
            questionsToShow: 1,
            questionPool: [
              {
                prompt: 'What is a closure in JavaScript?',
                expectedKeywords: ['closure', 'lexical', 'scope', 'outer function']
              }
            ]
          }
        ]
      });

    const studentToken = await registerAndLogin('stu.ke4@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId: jobRes.body.data._id });

    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId: applyRes.body.data._id });

    const uploadRes = await request(app)
      .post(`/api/v1/knowedge/${inviteRes.body.data._id}/mock-interview/0/video`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('durationSeconds', '30')
      .field('transcript', 'A closure is when an inner function remembers its lexical scope from the outer function.')
      .attach('video', Buffer.from('fake-video'), { filename: 'closure.webm', contentType: 'video/webm' });

    expect(uploadRes.statusCode).toBe(200);
    expect(uploadRes.body.data.assignedSections[0].questions[0].videoAnswer.aiEvaluation.score).toBeGreaterThan(0);
  });

  it('TC5: blocks re-upload when allowRetake is false', async () => {
    const recruiterToken = await registerAndLogin('rec.ke5@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'LockCo', location: 'Remote' });

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'API Dev',
        description: 'Node',
        requiredSkills: ['Node.js'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });

    await request(app)
      .put(`/api/v1/knowedge/job/${jobRes.body.data._id}/config`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        sections: [
          {
            key: 'mock_interview',
            enabled: true,
            allowRetake: false,
            questionsToShow: 1,
            questionPool: [{ prompt: 'Tell me about yourself.' }]
          }
        ]
      });

    const studentToken = await registerAndLogin('stu.ke5@example.com', 'student');
    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId: jobRes.body.data._id });

    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId: applyRes.body.data._id });

    const sessionId = inviteRes.body.data._id;
    await request(app)
      .post(`/api/v1/knowedge/${sessionId}/mock-interview/0/video`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('durationSeconds', '20')
      .field('transcript', 'I am a fullstack developer.')
      .attach('video', Buffer.from('fake-video'), { filename: 'first.webm', contentType: 'video/webm' });

    const retryRes = await request(app)
      .post(`/api/v1/knowedge/${sessionId}/mock-interview/0/video`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('durationSeconds', '20')
      .field('transcript', 'Retry answer')
      .attach('video', Buffer.from('fake-video'), { filename: 'retry.webm', contentType: 'video/webm' });

    expect(retryRes.statusCode).toBe(403);
  });

  it('TC6: provides global MCQ bank to recruiters across companies and mixes with custom MCQs', async () => {
    const recruiterToken = await registerAndLogin('ke.bank@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ companyName: 'GlobalBank Co' });

    const studentToken = await registerAndLogin('ke.bankstudent@example.com', 'student');

    const studentDenied = await request(app)
      .get('/api/v1/knowedge/mcq-bank')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentDenied.statusCode).toBe(403);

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

  it('TC7: enforces single-attempt lock on MCQs, hides answer keys until evaluated, and syncs unsubmitted invites on config update', async () => {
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

    const inviteRes = await request(app)
      .post('/api/v1/knowedge/invite')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationId });
    expect(inviteRes.statusCode).toBe(201);
    const sessionId = inviteRes.body.data._id;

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

    const studentListBefore = await request(app)
      .get('/api/v1/knowedge/my')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentListBefore.statusCode).toBe(200);
    const syncedSession = studentListBefore.body.data.sessions.find((s) => s._id === sessionId);
    expect(syncedSession.assignedSections).toHaveLength(2);
    expect(syncedSession.assignedSections[0].questions[0].prompt).toBe('2 + 2 = ?');
    expect(syncedSession.assignedSections[0].questions[0].correctOptionIndex).toBeUndefined();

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
});
