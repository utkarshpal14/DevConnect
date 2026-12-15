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

describe('Team Member 1 - Auth Module (5 Test Cases)', () => {
  it('TC1: registers a new student user successfully', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Alice Student',
      email: 'alice.tc1@example.com',
      password: 'Password123',
      role: 'student'
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
  });

  it('TC2: rejects duplicate email registration with 409', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Bob Student',
      email: 'bob.tc2@example.com',
      password: 'Password123',
      role: 'student'
    });

    const dup = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Bob Duplicate',
      email: 'bob.tc2@example.com',
      password: 'Password123',
      role: 'student'
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.body.success).toBe(false);
  });

  it('TC3: logs in with valid credentials and returns JWT token', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Charlie Recruiter',
      email: 'charlie.tc3@example.com',
      password: 'Password123',
      role: 'recruiter'
    });

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'charlie.tc3@example.com',
      password: 'Password123'
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.role).toBe('recruiter');
  });

  it('TC4: rejects login with incorrect password', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Dana Student',
      email: 'dana.tc4@example.com',
      password: 'Password123',
      role: 'student'
    });

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'dana.tc4@example.com',
      password: 'WrongPassword!'
    });
    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('TC5: protects /auth/me without token and returns user with valid token', async () => {
    const unauth = await request(app).get('/api/v1/auth/me');
    expect(unauth.statusCode).toBe(401);

    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Evan Student',
      email: 'evan.tc5@example.com',
      password: 'Password123',
      role: 'student'
    });
    const login = await request(app).post('/api/v1/auth/login').send({
      email: 'evan.tc5@example.com',
      password: 'Password123'
    });

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.data.token}`);
    expect(me.statusCode).toBe(200);
    expect(me.body.data.user.email).toBe('evan.tc5@example.com');
  });
});
