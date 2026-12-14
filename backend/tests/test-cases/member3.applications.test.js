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

const setupJob = async (recruiterEmail) => {
  const recruiterToken = await registerAndLogin(recruiterEmail, 'recruiter');
  await request(app)
    .post('/api/v1/recruiters/profile')
    .set('Authorization', `Bearer ${recruiterToken}`)
    .send({ companyName: 'HireHub', location: 'Remote' });

  const jobRes = await request(app)
    .post('/api/v1/jobs')
    .set('Authorization', `Bearer ${recruiterToken}`)
    .send({
      title: 'Fullstack Developer',
      description: 'MERN stack role',
      requiredSkills: ['React', 'Node.js'],
      location: 'Remote',
      employmentType: 'Internship'
    });
  return { recruiterToken, jobId: jobRes.body.data._id };
};

describe('Team Member 3 - Applications Module (5 Test Cases)', () => {
  it('TC1: student applies to an open job', async () => {
    const { jobId } = await setupJob('rec.app1@example.com');
    const studentToken = await registerAndLogin('stu.app1@example.com', 'student');

    const res = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('Applied');
  });

  it('TC2: prevents duplicate application to the same job', async () => {
    const { jobId } = await setupJob('rec.app2@example.com');
    const studentToken = await registerAndLogin('stu.app2@example.com', 'student');

    await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });

    const dup = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });

    expect(dup.statusCode).toBe(409);
  });

  it('TC3: student retrieves their own applications', async () => {
    const { jobId } = await setupJob('rec.app3@example.com');
    const studentToken = await registerAndLogin('stu.app3@example.com', 'student');

    await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });

    const res = await request(app)
      .get('/api/v1/applications/my')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.length).toBe(1);
  });

  it('TC4: recruiter views applicants for their job', async () => {
    const { recruiterToken, jobId } = await setupJob('rec.app4@example.com');
    const studentToken = await registerAndLogin('stu.app4@example.com', 'student');

    await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });

    const res = await request(app)
      .get(`/api/v1/applications/job/${jobId}`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.length).toBe(1);
  });

  it('TC5: recruiter updates an applicant status to Shortlisted', async () => {
    const { recruiterToken, jobId } = await setupJob('rec.app5@example.com');
    const studentToken = await registerAndLogin('stu.app5@example.com', 'student');

    const applyRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ jobId });

    const res = await request(app)
      .patch(`/api/v1/applications/${applyRes.body.data._id}/status`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ status: 'Shortlisted' });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('Shortlisted');
  });
});
