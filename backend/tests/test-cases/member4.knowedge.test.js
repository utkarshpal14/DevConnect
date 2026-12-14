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
});
