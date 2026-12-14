const mongoose = require('mongoose');

const jobSchema = new mongoose.Schema(
  {
    recruiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RecruiterProfile',
      required: [true, 'Recruiter reference ID is required'],
      index: true
    },
    title: {
      type: String,
      required: [true, 'Job title is required'],
      trim: true,
      maxlength: [150, 'Job title cannot exceed 150 characters']
    },
    description: {
      type: String,
      required: [true, 'Job description is required'],
      trim: true,
      maxlength: [5000, 'Job description cannot exceed 5000 characters']
    },
    employmentType: {
      type: String,
      required: [true, 'Employment type is required'],
      enum: ['Internship', 'Full-Time', 'Part-Time', 'Contract']
    },
    location: { type: String, required: true, trim: true, maxlength: 150 },
    requiredSkills: [{ type: String, required: true, trim: true }],
    experienceLevel: { type: String, trim: true },
    salaryRange: { type: String, trim: true },
    applicationDeadline: { type: Date },
    status: { type: String, enum: ['Open', 'Closed', 'Draft'], default: 'Open', index: true },
    knowEdgeConfig: {
      title: { type: String, trim: true, default: 'KnowEdge Evaluation' },
      deadline: { type: Date, default: null },
      enabledSections: {
        type: [String],
        enum: ['video_pitch', 'technical_quiz', 'coding_challenge', 'qa_round', 'mock_interview'],
        default: ['video_pitch']
      },
      sections: [
        {
          key: {
            type: String,
            enum: ['video_pitch', 'technical_quiz', 'coding_challenge', 'qa_round', 'mock_interview'],
            required: true
          },
          title: { type: String, trim: true, required: true },
          enabled: { type: Boolean, default: true },
          allowRetake: { type: Boolean, default: false },
          questionsToShow: { type: Number, min: 1, max: 50, default: 1 },
          questionPool: [
            {
              prompt: { type: String, trim: true, required: true },
              options: [{ type: String, trim: true }],
              correctOptionIndex: { type: Number, min: 0, default: 0 },
              expectedKeywords: [{ type: String, trim: true }],
              referenceAnswer: { type: String, trim: true, default: '' }
            }
          ]
        }
      ]
    }
  },
  { timestamps: true, collection: 'jobs' }
);

jobSchema.index({ requiredSkills: 1 });

module.exports = mongoose.model('Job', jobSchema);
