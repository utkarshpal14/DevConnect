const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadDir = path.resolve(__dirname, '../../uploads/resumes');
const videoUploadDir = path.resolve(__dirname, '../../uploads/videos');

// Ensure upload directories exist
for (const dir of [uploadDir, videoUploadDir]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const userId = req.user ? req.user._id : 'anonymous';
    const timestamp = Date.now();
    const cleanExt = path.extname(file.originalname).toLowerCase() || '.pdf';
    cb(null, `resume-${userId}-${timestamp}${cleanExt}`);
  }
});

const fileFilter = (req, file, cb) => {
  const isPdf = file.mimetype === 'application/pdf' || path.extname(file.originalname).toLowerCase() === '.pdf';
  if (isPdf) {
    cb(null, true);
  } else {
    const error = new Error('Invalid file format. Only PDF resumes are accepted');
    error.statusCode = 400;
    cb(error, false);
  }
};

const uploadResume = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  }
});

const videoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, videoUploadDir);
  },
  filename: (req, file, cb) => {
    const userId = req.user ? req.user._id : 'anonymous';
    const timestamp = Date.now();
    const cleanExt = path.extname(file.originalname).toLowerCase() || '.webm';
    cb(null, `pitch-${userId}-${timestamp}${cleanExt}`);
  }
});

const allowedVideoExts = new Set(['.webm', '.mp4', '.mov', '.ogg']);
const videoFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const isVideo = (file.mimetype && file.mimetype.startsWith('video/')) || allowedVideoExts.has(ext);
  if (isVideo) {
    cb(null, true);
  } else {
    const error = new Error('Invalid video format. Accepted formats: WebM, MP4, MOV');
    error.statusCode = 400;
    cb(error, false);
  }
};

const uploadVideoResume = multer({
  storage: videoStorage,
  fileFilter: videoFilter,
  limits: {
    fileSize: 25 * 1024 * 1024 // 25MB limit for 60s pitch
  }
});

module.exports = {
  uploadResume,
  uploadVideoResume
};
