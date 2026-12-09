import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import env from '../config/env.js';
import Resource from '../models/Resource.js';

const SAMPLE_RESOURCES = [
  {
    name: 'Meeting Room A',
    category: 'meeting-room',
    capacity: 6,
    description: 'Compact meeting room equipped with a whiteboard and display screen for small team syncs.',
    isActive: true,
  },
  {
    name: 'Meeting Room B',
    category: 'meeting-room',
    capacity: 10,
    description: 'Mid-sized meeting room suited for sprint planning, design reviews, and client calls.',
    isActive: true,
  },
  {
    name: 'Executive Conference Hall',
    category: 'conference-room',
    capacity: 30,
    description: 'Large formal conference room with presentation audio-visual setup and boardroom seating.',
    isActive: true,
  },
  {
    name: 'Seminar Hall',
    category: 'conference-room',
    capacity: 60,
    description: 'Auditorium-style hall designed for departmental talks, town halls, and guest lectures.',
    isActive: true,
  },
  {
    name: 'Quiet Study Room',
    category: 'study-room',
    capacity: 4,
    description: 'Sound-insulated study space intended for focused individual work or small study pairs.',
    isActive: true,
  },
  {
    name: 'Group Study Room',
    category: 'study-room',
    capacity: 8,
    description: 'Collaborative study room with shared table, power outlets, and wall-mounted monitor.',
    isActive: true,
  },
  {
    name: 'Projector',
    category: 'equipment',
    capacity: 1,
    description: 'Portable high-lumen HD projector with HDMI and USB-C adapters for presentations.',
    isActive: true,
  },
  {
    name: 'Video Conferencing Kit',
    category: 'equipment',
    capacity: 1,
    description: 'Portable wide-angle camera and speakerphone unit for hybrid team meetings.',
    isActive: true,
  },
  {
    name: 'Collaboration Space',
    category: 'other',
    capacity: 15,
    description: 'Flexible open workspace with movable seating and whiteboards for workshops.',
    isActive: true,
  },
  {
    name: 'Training Room',
    category: 'other',
    capacity: 20,
    description: 'Classroom-style room equipped for onboarding sessions and hands-on technical labs.',
    isActive: true,
  },
  {
    name: 'Computer Lab 1',
    category: 'laboratory',
    capacity: 40,
    description: 'College computing laboratory equipped with workstations, high-speed LAN, and projector.',
    isActive: true,
  },
  {
    name: 'Department Seminar Hall',
    category: 'seminar-hall',
    capacity: 80,
    description: 'Dedicated academic seminar hall with podium, sound system, and dual projection screens.',
    isActive: true,
  },
  {
    name: 'Main College Auditorium',
    category: 'auditorium',
    capacity: 300,
    description: 'Large main auditorium with stage lighting, acoustics, and seating for college-wide events.',
    isActive: true,
  },
  {
    name: 'Smart Classroom 201',
    category: 'classroom',
    capacity: 60,
    description: 'Interactive smart classroom with digital board and audio setup for lectures and workshops.',
    isActive: true,
  },
  {
    name: 'Maintenance Room',
    category: 'meeting-room',
    capacity: 5,
    description: 'Temporarily inactive meeting room reserved for facility maintenance and equipment upgrades.',
    isActive: false,
  },
];

const sanitizeErrorMessage = (error) => {
  const raw = error?.message || 'Unexpected seeding error';
  return typeof raw === 'string'
    ? raw.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***@')
    : 'Unexpected seeding error';
};

const seedResources = async () => {
  if (env.nodeEnv.toLowerCase() === 'production') {
    console.error('Refusing to run database seed script when NODE_ENV is production.');
    process.exitCode = 1;
    return;
  }

  let insertedCount = 0;
  let skippedCount = 0;

  try {
    await connectDB();

    for (const resourceData of SAMPLE_RESOURCES) {
      const existing = await Resource.findOne({
        name: resourceData.name,
        category: resourceData.category,
      })
        .select('_id')
        .lean();

      if (existing) {
        skippedCount += 1;
        continue;
      }

      await Resource.create(resourceData);
      insertedCount += 1;
    }

    console.log(
      `Resource seed complete: ${insertedCount} inserted, ${skippedCount} skipped (total sample resources: ${SAMPLE_RESOURCES.length}).`,
    );
  } catch (error) {
    console.error(`Resource seed failed: ${sanitizeErrorMessage(error)}`);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log('MongoDB connection closed.');
    } else {
      console.log('Seed cleanup complete (no active MongoDB connection).');
    }
  }
};

seedResources();
