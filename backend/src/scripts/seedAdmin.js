require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

async function seedAdmin() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('Error: MONGO_URI is not set in environment.');
    process.exit(1);
  }

  const email = (process.env.ADMIN_EMAIL || 'admin@devconnect.local').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || 'Admin@123';
  const fullName = process.env.ADMIN_NAME || 'DevConnect Admin';

  try {
    await mongoose.connect(mongoUri);

    const existing = await User.findOne({ email });
    if (existing) {
      if (existing.role === 'admin') {
        console.log(`Admin user already exists: ${email}`);
      } else {
        existing.role = 'admin';
        existing.isActive = true;
        await existing.save();
        console.log(`Updated existing user to admin: ${email}`);
      }
    } else {
      const passwordHash = await bcrypt.hash(password, 10);
      await User.create({
        fullName,
        email,
        passwordHash,
        role: 'admin',
        isActive: true
      });
      console.log(`Created admin user: ${email}`);
    }
  } catch (err) {
    console.error('Failed to seed admin user:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin();
