import { getToken } from '../pages/auth/storage.js';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');
const API_BASE_URL = `${API_BASE}/api/v1/knowedge`;

const request = async (endpoint, options = {}) => {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };

  const response = await fetch(`${API_BASE_URL}${endpoint}`, { ...options, headers });
  const data = await response.json();

  if (!response.ok) {
    const error = new Error(data.message || `Request failed with status ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return data.data;
};

export const getGlobalMcqBank = (category = '') =>
  request(`/mcq-bank${category ? `?category=${encodeURIComponent(category)}` : ''}`);

export const getGlobalInterviewBank = (category = '') =>
  request(`/interview-bank${category ? `?category=${encodeURIComponent(category)}` : ''}`);

export const updateKnowEdgeJobConfig = (jobId, config) =>
  request(`/job/${jobId}/config`, {
    method: 'PUT',
    body: JSON.stringify(config)
  });

export const inviteToKnowEdge = (applicationId, scheduledAt = null) =>
  request('/invite', {
    method: 'POST',
    body: JSON.stringify({ applicationId, ...(scheduledAt ? { scheduledAt } : {}) })
  });

export const getRecruiterKnowEdgeSessions = (jobId = '') =>
  request(`/recruiter${jobId ? `?jobId=${encodeURIComponent(jobId)}` : ''}`);

export const evaluateKnowEdgeSession = (sessionId, evaluation) =>
  request(`/${sessionId}/evaluate`, {
    method: 'PATCH',
    body: JSON.stringify(evaluation)
  });

export const getStudentKnowEdgeSessions = () => request('/my');

export const submitStudentKnowEdgeSession = (sessionId, payload) =>
  request(`/${sessionId}/submit`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });

export const uploadKnowEdgeVideoPitch = (sessionId, fileOrBlob, { transcript = '', durationSeconds = 0, audioMetrics = null, filename = 'knowedge-pitch.webm' } = {}) => {
  const formData = new FormData();
  formData.append('video', fileOrBlob, fileOrBlob.name || filename);
  formData.append('transcript', transcript);
  formData.append('durationSeconds', String(durationSeconds));
  if (audioMetrics) {
    formData.append('audioMetrics', JSON.stringify(audioMetrics));
  }
  return request(`/${sessionId}/video-pitch`, { method: 'POST', body: formData });
};

export const deleteKnowEdgeVideoPitch = (sessionId) =>
  request(`/${sessionId}/video-pitch`, { method: 'DELETE' });

export const uploadMockInterviewVideo = (sessionId, questionIndex, fileOrBlob, { transcript = '', durationSeconds = 0, audioMetrics = null, filename = 'mock-interview-answer.webm' } = {}) => {
  const formData = new FormData();
  formData.append('video', fileOrBlob, fileOrBlob.name || filename);
  formData.append('transcript', transcript);
  formData.append('durationSeconds', String(durationSeconds));
  if (audioMetrics) {
    formData.append('audioMetrics', JSON.stringify(audioMetrics));
  }
  return request(`/${sessionId}/mock-interview/${questionIndex}/video`, { method: 'POST', body: formData });
};

export const deleteMockInterviewVideo = (sessionId, questionIndex) =>
  request(`/${sessionId}/mock-interview/${questionIndex}/video`, { method: 'DELETE' });
