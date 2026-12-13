const mongoose = require('mongoose');

const knowEdgeSessionSchema = new mongoose.Schema(
  {
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      required: [true, 'Application reference is required'],
      unique: true
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: [true, 'Job reference is required'],
      index: true
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: [true, 'Student profile reference is required'],
      index: true
    },
    recruiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RecruiterProfile',
      required: [true, 'Recruiter profile reference is required'],
      index: true
    },
    roomCode: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    status: {
      type: String,
      enum: ['Invited', 'In Progress', 'Submitted', 'Evaluated'],
      default: 'Invited'
    },
    sections: {
      type: [String],
      default: ['video_pitch']
    },
    deadline: {
      type: Date,
      default: null
    },
    assignedSections: [
      {
        key: {
          type: String,
          enum: ['video_pitch', 'technical_quiz', 'coding_challenge', 'qa_round'],
          required: true
        },
        title: { type: String, trim: true, required: true },
        allowRetake: { type: Boolean, default: false },
        sectionScore: { type: Number, min: 0, max: 100, default: null },
        questions: [
          {
            questionId: { type: mongoose.Schema.Types.ObjectId },
            prompt: { type: String, trim: true, required: true },
            options: [{ type: String, trim: true }],
            correctOptionIndex: { type: Number, min: 0, default: null },
            selectedOptionIndex: { type: Number, min: 0, default: null },
            studentAnswerText: { type: String, trim: true, default: '' }
          }
        ]
      }
    ],
    videoPitch: {
      url: { type: String, trim: true },
      durationSeconds: { type: Number, min: 0, max: 65, default: 0 },
      transcript: { type: String, trim: true, default: '' },
      sentiment: {
        label: { type: String, trim: true, default: '' },
        confidenceScore: { type: Number, min: 0, max: 100, default: null },
        communicationScore: { type: Number, min: 0, max: 100, default: null },
        speakingPaceWpm: { type: Number, min: 0, default: 0 },
        fillerCount: { type: Number, min: 0, default: 0 },
        highlights: [{ type: String, trim: true }]
      },
      recordedAt: { type: Date }
    },
    scheduledAt: {
      type: Date,
      default: null
    },
    score: {
      type: Number,
      min: 0,
      max: 100,
      default: null
    },
    rubric: {
      technical: { type: Number, min: 0, max: 100, default: null },
      problemSolving: { type: Number, min: 0, max: 100, default: null },
      communication: { type: Number, min: 0, max: 100, default: null }
    },
    evaluatorNotes: {
      type: String,
      trim: true,
      default: ''
    },
    sessionPayload: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    submittedAt: {
      type: Date,
      default: null
    },
    evaluatedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true, collection: 'knowedge_sessions' }
);

module.exports = mongoose.model('KnowEdgeSession', knowEdgeSessionSchema);
