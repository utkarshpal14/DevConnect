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

describe('Team Member 2 - Jobs Module (5 Test Cases)', () => {
  it('TC1: recruiter creates a new job posting', async () => {
    const token = await registerAndLogin('rec.jobs1@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ companyName: 'TechNova', location: 'Remote' });

    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Backend Developer',
        description: 'Build REST APIs',
        requiredSkills: ['Node.js', 'MongoDB'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.title).toBe('Backend Developer');
  });

  it('TC2: forbids students from creating job postings', async () => {
    const token = await registerAndLogin('stu.jobs2@example.com', 'student');
    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Unauthorized Job',
        description: 'Should fail',
        requiredSkills: ['React'],
        location: 'Remote',
        employmentType: 'Internship'
      });
    expect(res.statusCode).toBe(403);
  });

  it('TC3: lists open jobs publicly', async () => {
    const token = await registerAndLogin('rec.jobs3@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ companyName: 'CloudScale', location: 'Remote' });

    await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Frontend Engineer',
        description: 'React UI',
        requiredSkills: ['React'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });

    const listRes = await request(app).get('/api/v1/jobs');
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.data.jobs.length).toBeGreaterThanOrEqual(1);
  });

  it('TC4: retrieves a single job by ID', async () => {
    const token = await registerAndLogin('rec.jobs4@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ companyName: 'DataFlow', location: 'Remote' });

    const created = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Data Engineer',
        description: 'ETL pipelines',
        requiredSkills: ['Python', 'SQL'],
        location: 'Remote',
        employmentType: 'Internship'
      });

    const res = await request(app).get(`/api/v1/jobs/${created.body.data._id}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.title).toBe('Data Engineer');
  });

  it('TC5: recruiter updates their own job posting', async () => {
    const token = await registerAndLogin('rec.jobs5@example.com', 'recruiter');
    await request(app)
      .post('/api/v1/recruiters/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ companyName: 'AppWorks', location: 'Remote' });

    const created = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'QA Engineer',
        description: 'Automated testing',
        requiredSkills: ['Jest'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });

    const updated = await request(app)
      .put(`/api/v1/jobs/${created.body.data._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Senior QA Engineer',
        description: 'Automated testing',
        requiredSkills: ['Jest'],
        location: 'Remote',
        employmentType: 'Full-Time'
      });

    expect(updated.statusCode).toBe(200);
    expect(updated.body.data.title).toBe('Senior QA Engineer');
  });
});
