import React, { useState, useEffect } from 'react';
import {
  getGlobalMcqBank,
  getGlobalInterviewBank,
  getRecruiterKnowEdgeSessions,
  evaluateKnowEdgeSession,
  updateKnowEdgeJobConfig
} from '../../services/knowedgeService.js';
import VideoPitchPreview from '../../components/video/VideoPitchPreview.jsx';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

const STATUS_STYLE = {
  Invited: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  'In Progress': { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  Submitted: { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
  Evaluated: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' }
};

const DEFAULT_SECTIONS = [
  {
    key: 'video_pitch',
    title: '🎥 60s Video Pitch & AI Sentiment',
    enabled: true,
    allowRetake: false,
    questionsToShow: 1,
    questionPool: [
      { prompt: 'Introduce yourself, your core tech stack, and one project you are proud of in 60 seconds.', options: [], correctOptionIndex: 0 }
    ]
  },
  {
    key: 'technical_quiz',
    title: '⚡ Technical MCQ Assessment',
    enabled: false,
    allowRetake: false,
    questionsToShow: 3,
    questionPool: []
  },
  {
    key: 'coding_challenge',
    title: '💻 Coding Challenge',
    enabled: false,
    allowRetake: false,
    questionsToShow: 1,
    questionPool: []
  },
  {
    key: 'qa_round',
    title: '💬 Q&A Evaluation Round',
    enabled: false,
    allowRetake: false,
    questionsToShow: 2,
    questionPool: []
  },
  {
    key: 'mock_interview',
    title: '🎙️ AI Mock Technical Interviews',
    enabled: false,
    allowRetake: false,
    questionsToShow: 2,
    questionPool: []
  }
];

const toLocalDatetimeInput = (isoValue) => {
  if (!isoValue) return '';
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function KnowEdgeTab({ jobs = [], onJobConfigUpdated, onSessionUpdated }) {
  const [mode, setMode] = useState('create'); // 'create' | 'evaluate'
  const [selectedJobId, setSelectedJobId] = useState('');

  // Create / Configure Exam state
  const [examTitle, setExamTitle] = useState('KnowEdge Evaluation');
  const [deadline, setDeadline] = useState('');
  const [sections, setSections] = useState(DEFAULT_SECTIONS);
  const [draftQ, setDraftQ] = useState({}); // { [sectionKey]: { prompt, options: ['','','',''], correctOptionIndex: 0 } }
  const [bankCategories, setBankCategories] = useState([]);
  const [bankQuestions, setBankQuestions] = useState([]);
  const [bankCategory, setBankCategory] = useState('All');
  const [showMcqBank, setShowMcqBank] = useState(true);
  const [interviewCategories, setInterviewCategories] = useState([]);
  const [interviewQuestions, setInterviewQuestions] = useState([]);
  const [interviewCategory, setInterviewCategory] = useState('All');
  const [showInterviewBank, setShowInterviewBank] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState('');

  // Evaluate Exam state
  const [sessions, setSessions] = useState([]);
  const [summary, setSummary] = useState({ total: 0, evaluated: 0, pendingEvaluation: 0, averageScore: null });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeSession, setActiveSession] = useState(null);
  const [sectionScores, setSectionScores] = useState({});
  const [evaluatorNotes, setEvaluatorNotes] = useState('');
  const [applicationStatus, setApplicationStatus] = useState('');
  const [savingEval, setSavingEval] = useState(false);

  const selectedJob = jobs.find((j) => j._id === selectedJobId);

  // Populate Exam Builder from selected job's knowEdgeConfig
  useEffect(() => {
    setConfigMsg('');
    setErrorMsg('');
    if (!selectedJob) return;

    const cfg = selectedJob.knowEdgeConfig || {};
    setExamTitle(cfg.title || `${selectedJob.title} KnowEdge Exam`);
    setDeadline(toLocalDatetimeInput(cfg.deadline));

    if (Array.isArray(cfg.sections) && cfg.sections.length > 0) {
      const merged = DEFAULT_SECTIONS.map((def) => {
        const existing = cfg.sections.find((s) => s.key === def.key);
        return existing
          ? {
              key: def.key,
              title: existing.title || def.title,
              enabled: Boolean(existing.enabled),
              allowRetake: Boolean(existing.allowRetake),
              questionsToShow: existing.questionsToShow || 1,
              questionPool: Array.isArray(existing.questionPool) ? existing.questionPool : []
            }
          : { ...def, enabled: cfg.enabledSections?.includes(def.key) ?? false };
      });
      setSections(merged);
    } else {
      const enabledKeys = cfg.enabledSections?.length ? cfg.enabledSections : ['video_pitch'];
      setSections(DEFAULT_SECTIONS.map((d) => ({ ...d, enabled: enabledKeys.includes(d.key) })));
    }
  }, [selectedJobId, selectedJob]);

  const loadJobSessions = async (jobId) => {
    if (!jobId) {
      setSessions([]);
      setSummary({ total: 0, evaluated: 0, pendingEvaluation: 0, averageScore: null });
      return;
    }
    try {
      setLoading(true);
      setErrorMsg('');
      const data = await getRecruiterKnowEdgeSessions(jobId);
      setSessions(data.sessions || []);
      setSummary(data.summary || { total: 0, evaluated: 0, pendingEvaluation: 0, averageScore: null });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load candidates for this job.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getGlobalMcqBank()
      .then((data) => {
        setBankCategories(data?.categories || []);
        setBankQuestions(data?.questions || []);
      })
      .catch(() => {});
    getGlobalInterviewBank()
      .then((data) => {
        setInterviewCategories(data?.categories || []);
        setInterviewQuestions(data?.questions || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (mode === 'evaluate' && selectedJobId) {
      loadJobSessions(selectedJobId);
    }
  }, [mode, selectedJobId]);

  const updateSectionField = (key, patch) => {
    setConfigMsg('');
    setSections((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  };

  const getDraft = (key) => draftQ[key] || { prompt: '', options: ['', '', '', ''], correctOptionIndex: 0, keywordsText: '', referenceAnswer: '' };

  const handleAddQuestion = (sectionKey) => {
    const draft = getDraft(sectionKey);
    if (!draft.prompt.trim()) {
      setErrorMsg('Please enter a question prompt before adding to the pool.');
      return;
    }
    const cleanOptions = sectionKey === 'technical_quiz'
      ? draft.options.map((o) => o.trim()).filter(Boolean)
      : [];
    if (sectionKey === 'technical_quiz' && cleanOptions.length < 2) {
      setErrorMsg('MCQ questions need at least 2 answer options.');
      return;
    }

    const parsedKeywords = sectionKey === 'mock_interview'
      ? String(draft.keywordsText || '').split(',').map((k) => k.trim()).filter(Boolean)
      : [];

    setErrorMsg('');
    const newQuestion = {
      prompt: draft.prompt.trim(),
      options: cleanOptions,
      correctOptionIndex: sectionKey === 'technical_quiz' ? Math.min(draft.correctOptionIndex, cleanOptions.length - 1) : 0,
      expectedKeywords: parsedKeywords,
      referenceAnswer: sectionKey === 'mock_interview' ? String(draft.referenceAnswer || '').trim() : ''
    };
    setSections((prev) =>
      prev.map((s) =>
        s.key === sectionKey ? { ...s, questionPool: [...(s.questionPool || []), newQuestion] } : s
      )
    );
    setDraftQ((prev) => ({
      ...prev,
      [sectionKey]: { prompt: '', options: ['', '', '', ''], correctOptionIndex: 0, keywordsText: '', referenceAnswer: '' }
    }));
  };

  const handleRemoveQuestion = (sectionKey, index) => {
    setSections((prev) =>
      prev.map((s) =>
        s.key === sectionKey
          ? { ...s, questionPool: s.questionPool.filter((_, i) => i !== index) }
          : s
      )
    );
  };

  const handleAddBankQuestions = (questionsToAdd, targetSectionKey = 'technical_quiz') => {
    setSections((prev) =>
      prev.map((s) => {
        if (s.key !== targetSectionKey) return s;
        const existingPrompts = new Set((s.questionPool || []).map((q) => q.prompt.trim().toLowerCase()));
        const fresh = questionsToAdd
          .filter((q) => !existingPrompts.has(q.prompt.trim().toLowerCase()))
          .map((q) => ({
            prompt: q.prompt,
            options: Array.isArray(q.options) ? [...q.options] : [],
            correctOptionIndex: typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : 0,
            expectedKeywords: Array.isArray(q.expectedKeywords) ? [...q.expectedKeywords] : [],
            referenceAnswer: q.referenceAnswer || ''
          }));
        return fresh.length > 0 ? { ...s, questionPool: [...(s.questionPool || []), ...fresh] } : s;
      })
    );
  };

  const handleSaveExamConfig = async (e) => {
    e.preventDefault();
    if (!selectedJobId) return;
    if (!sections.some((s) => s.enabled)) {
      setErrorMsg('Enable at least one section for this KnowEdge exam.');
      return;
    }
    try {
      setSavingConfig(true);
      setErrorMsg('');
      setConfigMsg('');
      const res = await updateKnowEdgeJobConfig(selectedJobId, {
        title: examTitle,
        deadline: deadline ? new Date(deadline).toISOString() : null,
        sections
      });
      if (onJobConfigUpdated) onJobConfigUpdated(selectedJobId, res.knowEdgeConfig);
      setConfigMsg(`Saved KnowEdge exam for "${selectedJob?.title}"! You can now invite applicants from the Applicants modal.`);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save KnowEdge exam configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const openEvaluateModal = (session) => {
    setActiveSession(session);
    const initialScores = {};
    const assigned = session.assignedSections?.length
      ? session.assignedSections
      : (session.sections || ['video_pitch']).map((k) => ({ key: k, title: k, sectionScore: null }));

    assigned.forEach((sec) => {
      if (typeof sec.sectionScore === 'number') {
        initialScores[sec.key] = sec.sectionScore;
      } else if (sec.key === 'video_pitch' && typeof session.videoPitch?.sentiment?.communicationScore === 'number') {
        initialScores[sec.key] = session.videoPitch.sentiment.communicationScore;
      } else {
        initialScores[sec.key] = 0;
      }
    });
    setSectionScores(initialScores);
    setEvaluatorNotes(session.evaluatorNotes || '');
    setApplicationStatus('');
  };

  const computedAverageScore = (() => {
    const vals = Object.values(sectionScores).map(Number).filter((v) => !Number.isNaN(v));
    if (vals.length === 0) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  })();

  const handleSaveEvaluation = async (e) => {
    e.preventDefault();
    if (!activeSession) return;
    try {
      setSavingEval(true);
      setErrorMsg('');
      const updated = await evaluateKnowEdgeSession(activeSession._id, {
        sectionScores,
        score: computedAverageScore,
        evaluatorNotes,
        ...(applicationStatus ? { applicationStatus } : {})
      });
      setActiveSession(null);
      await loadJobSessions(selectedJobId);
      if (onSessionUpdated) onSessionUpdated(updated);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save evaluation.');
    } finally {
      setSavingEval(false);
    }
  };

  return (
    <section className="panel">
      {/* Header & Two Main Mode Options */}
      <div className="recruiter-action-bar" style={{ flexWrap: 'wrap', gap: '14px', marginBottom: '18px' }}>
        <div>
          <span className="recruiter-kicker">KNOWEDGE ASSESSMENT PLATFORM</span>
          <h2 style={{ margin: '4px 0 0', fontSize: '20px', fontWeight: 800 }}>
            Build Role Exams &amp; Evaluate Candidates
          </h2>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-primary"
            style={{
              background: mode === 'create' ? 'linear-gradient(135deg, #4f46e5, #7c3aed)' : '#eef2ff',
              color: mode === 'create' ? '#fff' : '#3730a3',
              border: '1px solid #c7d2fe',
              fontWeight: 800
            }}
            onClick={() => { setMode('create'); setErrorMsg(''); }}
          >
            📝 Create / Configure Exam
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{
              background: mode === 'evaluate' ? 'linear-gradient(135deg, #059669, #1e6353)' : '#ecfdf5',
              color: mode === 'evaluate' ? '#fff' : '#065f46',
              border: '1px solid #a7f3d0',
              fontWeight: 800
            }}
            onClick={() => { setMode('evaluate'); setErrorMsg(''); }}
          >
            📊 Evaluate Exam
          </button>
        </div>
      </div>

      {/* Mandatory Company Job Selector */}
      <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '14px 16px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <strong style={{ fontSize: '14px', color: '#0f172a', display: 'block' }}>
            Step 1: Select Available Job of Your Company
          </strong>
          <span style={{ fontSize: '12px', color: '#64748b' }}>
            {mode === 'create'
              ? 'Choose which job posting you want to create/configure this KnowEdge exam for.'
              : 'Choose a job posting to evaluate its KnowEdge candidates and sync scores to its Applicants list.'}
          </span>
        </div>

        <select
          id="knowedge-job-select"
          value={selectedJobId}
          onChange={(e) => setSelectedJobId(e.target.value)}
          style={{
            minWidth: '260px',
            padding: '9px 12px',
            borderRadius: '8px',
            border: '1.5px solid #4f46e5',
            background: '#fff',
            fontSize: '13px',
            fontWeight: 700,
            color: '#0f172a'
          }}
        >
          <option value="">-- Select a Company Job --</option>
          {jobs.map((j) => (
            <option key={j._id} value={j._id}>
              {j.title} ({j.status})
            </option>
          ))}
        </select>
      </div>

      {errorMsg && <div className="alert-box alert-error">{errorMsg}</div>}
      {configMsg && <div className="alert-box alert-success">{configMsg}</div>}

      {!selectedJob ? (
        <div className="empty-state">
          <div className="empty-state-icon">{mode === 'create' ? '📝' : '📊'}</div>
          <h4>Select a Job to {mode === 'create' ? 'Create / Configure Exam' : 'Evaluate Candidates'}</h4>
          <p>
            Pick one of your company&apos;s jobs above to {mode === 'create' ? 'set the deadline, sections, and question pool' : 'review submissions, average scores, and update applicant status'}.
          </p>
        </div>
      ) : mode === 'create' ? (
        /* ── OPTION 1: CREATE / CONFIGURE EXAM ── */
        <form onSubmit={handleSaveExamConfig}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', marginBottom: '20px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '16px' }}>
            <div>
              <label htmlFor="exam-title" style={{ display: 'block', fontSize: '12px', fontWeight: 800, color: '#334155', marginBottom: '6px' }}>
                Exam Title
              </label>
              <input
                id="exam-title"
                type="text"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                placeholder="e.g., Backend Engineer KnowEdge Round 1"
                style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label htmlFor="exam-deadline" style={{ display: 'block', fontSize: '12px', fontWeight: 800, color: '#334155', marginBottom: '6px' }}>
                Student Submission Deadline
              </label>
              <input
                id="exam-deadline"
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <h3 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '12px' }}>
            Configure Exam Sections &amp; Question Pools
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '20px' }}>
            {sections.map((sec) => {
              const draft = getDraft(sec.key);
              const poolCount = sec.questionPool?.length || 0;
              return (
                <div
                  key={sec.key}
                  style={{
                    background: sec.enabled ? '#f8fafc' : '#fff',
                    border: sec.enabled ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '16px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>
                      <input
                        type="checkbox"
                        checked={sec.enabled}
                        onChange={(e) => updateSectionField(sec.key, { enabled: e.target.checked })}
                      />
                      {sec.title}
                    </label>

                    {sec.enabled && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px' }}>
                        <span style={{ color: '#475569', fontWeight: 700 }}>
                          Pool: <strong>{poolCount}</strong> question{poolCount === 1 ? '' : 's'}
                        </span>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#3730a3' }}>
                          Appear per student:
                          <input
                            type="number"
                            min="1"
                            max="50"
                            value={sec.questionsToShow}
                            onChange={(e) => updateSectionField(sec.key, { questionsToShow: Math.max(1, Number(e.target.value) || 1) })}
                            style={{ width: '60px', padding: '4px 8px', borderRadius: '6px', border: '1px solid #c7d2fe', fontWeight: 800 }}
                          />
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(sec.allowRetake)}
                            onChange={(e) => updateSectionField(sec.key, { allowRetake: e.target.checked })}
                          />
                          Allow retake
                        </label>
                      </div>
                    )}
                  </div>

                  {sec.enabled && (
                    <div style={{ marginTop: '14px', borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
                      {/* Existing Question Pool */}
                      {poolCount > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                          {sec.questionPool.map((q, idx) => (
                            <div
                              key={q._id || idx}
                              style={{
                                background: '#fff',
                                border: '1px solid #cbd5e1',
                                borderRadius: '8px',
                                padding: '8px 12px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'flex-start',
                                gap: '10px',
                                fontSize: '13px'
                              }}
                            >
                              <div>
                                <strong>Q{idx + 1}:</strong> {q.prompt}
                                {sec.key === 'technical_quiz' && q.options?.length > 0 && (
                                  <div style={{ fontSize: '11px', color: '#475569', marginTop: '4px' }}>
                                    Options: {q.options.map((o, oi) => (
                                      <span key={oi} style={{ marginRight: '8px', fontWeight: oi === q.correctOptionIndex ? 800 : 400, color: oi === q.correctOptionIndex ? '#047857' : '#475569' }}>
                                        {oi + 1}) {o}{oi === q.correctOptionIndex ? ' ✓' : ''}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {sec.key === 'mock_interview' && (q.expectedKeywords?.length > 0 || q.referenceAnswer) && (
                                  <div style={{ fontSize: '11px', color: '#475569', marginTop: '4px' }}>
                                    {q.expectedKeywords?.length > 0 && (
                                      <span>Key concepts: <strong style={{ color: '#4338ca' }}>{q.expectedKeywords.join(', ')}</strong></span>
                                    )}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveQuestion(sec.key, idx)}
                                style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: 800, cursor: 'pointer' }}
                                title="Remove from pool"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Add Question to Pool */}
                      <div style={{ background: '#fff', border: '1px dashed #cbd5e1', borderRadius: '8px', padding: '10px 12px' }}>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            value={draft.prompt}
                            onChange={(e) => setDraftQ((prev) => ({ ...prev, [sec.key]: { ...draft, prompt: e.target.value } }))}
                            placeholder={`Add question prompt to ${sec.title} pool...`}
                            style={{ flex: 1, minWidth: '220px', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                          />
                          <button
                            type="button"
                            className="btn-action-sm"
                            style={{ background: '#4f46e5', color: '#fff', border: 'none', fontWeight: 700 }}
                            onClick={() => handleAddQuestion(sec.key)}
                          >
                            + Add to Pool
                          </button>
                        </div>

                        {sec.key === 'technical_quiz' && (
                          <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '6px' }}>
                            {[0, 1, 2, 3].map((optIdx) => (
                              <div key={optIdx} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <input
                                  type="radio"
                                  name={`correct-${sec.key}`}
                                  checked={draft.correctOptionIndex === optIdx}
                                  onChange={() => setDraftQ((prev) => ({ ...prev, [sec.key]: { ...draft, correctOptionIndex: optIdx } }))}
                                  title="Mark correct option"
                                />
                                <input
                                  type="text"
                                  value={draft.options[optIdx] || ''}
                                  onChange={(e) => {
                                    const nextOpts = [...draft.options];
                                    nextOpts[optIdx] = e.target.value;
                                    setDraftQ((prev) => ({ ...prev, [sec.key]: { ...draft, options: nextOpts } }));
                                  }}
                                  placeholder={`Option ${optIdx + 1}`}
                                  style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                                />
                              </div>
                            ))}
                          </div>
                        )}

                        {sec.key === 'mock_interview' && (
                          <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                            <input
                              type="text"
                              value={draft.keywordsText || ''}
                              onChange={(e) => setDraftQ((prev) => ({ ...prev, [sec.key]: { ...draft, keywordsText: e.target.value } }))}
                              placeholder="Expected key concepts (comma-separated, e.g. closure, lexical scope)"
                              style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', boxSizing: 'border-box' }}
                            />
                            <input
                              type="text"
                              value={draft.referenceAnswer || ''}
                              onChange={(e) => setDraftQ((prev) => ({ ...prev, [sec.key]: { ...draft, referenceAnswer: e.target.value } }))}
                              placeholder="Optional reference answer for AI evaluation..."
                              style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', boxSizing: 'border-box' }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Shared Global MCQ Bank available across all companies & jobs */}
                      {sec.key === 'technical_quiz' && bankQuestions.length > 0 && (() => {
                        const existingSet = new Set((sec.questionPool || []).map((q) => q.prompt.trim().toLowerCase()));
                        const visibleBank = bankCategory === 'All'
                          ? bankQuestions
                          : bankQuestions.filter((q) => q.category === bankCategory);
                        return (
                          <div style={{ marginTop: '12px', background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: '10px', padding: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: showMcqBank ? '10px' : 0 }}>
                              <strong style={{ fontSize: '13px', color: '#312e81' }}>
                                📚 Global MCQ Bank ({bankQuestions.length} shared questions for any company/job)
                              </strong>
                              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                                <select
                                  value={bankCategory}
                                  onChange={(e) => setBankCategory(e.target.value)}
                                  style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #a5b4fc', fontSize: '12px', fontWeight: 600, background: '#fff' }}
                                >
                                  <option value="All">All Topics ({bankQuestions.length})</option>
                                  {bankCategories.map((cat) => (
                                    <option key={cat} value={cat}>{cat}</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className="btn-action-sm"
                                  style={{ background: '#4f46e5', color: '#fff', border: 'none', fontWeight: 700 }}
                                  onClick={() => handleAddBankQuestions(visibleBank)}
                                >
                                  + Add All Visible
                                </button>
                                <button
                                  type="button"
                                  className="btn-action-sm"
                                  onClick={() => setShowMcqBank((v) => !v)}
                                >
                                  {showMcqBank ? 'Hide Bank' : 'Browse Bank'}
                                </button>
                              </div>
                            </div>

                            {showMcqBank && (
                              <div style={{ maxHeight: '230px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                {visibleBank.map((bq) => {
                                  const alreadyAdded = existingSet.has(bq.prompt.trim().toLowerCase());
                                  return (
                                    <div
                                      key={bq.id}
                                      style={{
                                        background: '#fff',
                                        border: '1px solid #c7d2fe',
                                        borderRadius: '8px',
                                        padding: '8px 10px',
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '10px',
                                        fontSize: '12px'
                                      }}
                                    >
                                      <div>
                                        <span style={{ background: '#e0e7ff', color: '#3730a3', padding: '1px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 800, marginRight: '6px' }}>
                                          {bq.category}
                                        </span>
                                        <strong style={{ color: '#0f172a' }}>{bq.prompt}</strong>
                                        <div style={{ color: '#64748b', fontSize: '11px', marginTop: '2px' }}>
                                          Answer: <strong style={{ color: '#047857' }}>{bq.options[bq.correctOptionIndex]}</strong>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={alreadyAdded}
                                        onClick={() => handleAddBankQuestions([bq])}
                                        style={{
                                          flexShrink: 0,
                                          padding: '4px 10px',
                                          borderRadius: '6px',
                                          border: 'none',
                                          fontSize: '11px',
                                          fontWeight: 800,
                                          cursor: alreadyAdded ? 'default' : 'pointer',
                                          background: alreadyAdded ? '#ecfdf5' : '#4f46e5',
                                          color: alreadyAdded ? '#047857' : '#fff'
                                        }}
                                      >
                                        {alreadyAdded ? '✓ Added' : '+ Select'}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Shared Global Mock Technical Interview Bank */}
                      {sec.key === 'mock_interview' && interviewQuestions.length > 0 && (() => {
                        const existingSet = new Set((sec.questionPool || []).map((q) => q.prompt.trim().toLowerCase()));
                        const visibleBank = interviewCategory === 'All'
                          ? interviewQuestions
                          : interviewQuestions.filter((q) => q.category === interviewCategory);
                        return (
                          <div style={{ marginTop: '12px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: showInterviewBank ? '10px' : 0 }}>
                              <strong style={{ fontSize: '13px', color: '#9a3412' }}>
                                🎙️ Global Mock Technical Interview Pool ({interviewQuestions.length} curated questions)
                              </strong>
                              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                                <select
                                  value={interviewCategory}
                                  onChange={(e) => setInterviewCategory(e.target.value)}
                                  style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #fdba74', fontSize: '12px', fontWeight: 600, background: '#fff' }}
                                >
                                  <option value="All">All Topics ({interviewQuestions.length})</option>
                                  {interviewCategories.map((cat) => (
                                    <option key={cat} value={cat}>{cat}</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className="btn-action-sm"
                                  style={{ background: '#ea580c', color: '#fff', border: 'none', fontWeight: 700 }}
                                  onClick={() => handleAddBankQuestions(visibleBank, 'mock_interview')}
                                >
                                  + Add All Visible
                                </button>
                                <button
                                  type="button"
                                  className="btn-action-sm"
                                  onClick={() => setShowInterviewBank((v) => !v)}
                                >
                                  {showInterviewBank ? 'Hide Pool' : 'Browse Pool'}
                                </button>
                              </div>
                            </div>

                            {showInterviewBank && (
                              <div style={{ maxHeight: '230px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                {visibleBank.map((bq) => {
                                  const alreadyAdded = existingSet.has(bq.prompt.trim().toLowerCase());
                                  return (
                                    <div
                                      key={bq.id}
                                      style={{
                                        background: '#fff',
                                        border: '1px solid #fed7aa',
                                        borderRadius: '8px',
                                        padding: '8px 10px',
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '10px',
                                        fontSize: '12px'
                                      }}
                                    >
                                      <div>
                                        <span style={{ background: '#ffedd5', color: '#9a3412', padding: '1px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 800, marginRight: '6px' }}>
                                          {bq.category}
                                        </span>
                                        <strong style={{ color: '#0f172a' }}>{bq.prompt}</strong>
                                        {bq.expectedKeywords?.length > 0 && (
                                          <div style={{ color: '#64748b', fontSize: '11px', marginTop: '2px' }}>
                                            AI Evaluates: <strong style={{ color: '#9a3412' }}>{bq.expectedKeywords.slice(0, 5).join(', ')}</strong>
                                          </div>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        disabled={alreadyAdded}
                                        onClick={() => handleAddBankQuestions([bq], 'mock_interview')}
                                        style={{
                                          flexShrink: 0,
                                          padding: '4px 10px',
                                          borderRadius: '6px',
                                          border: 'none',
                                          fontSize: '11px',
                                          fontWeight: 800,
                                          cursor: alreadyAdded ? 'default' : 'pointer',
                                          background: alreadyAdded ? '#ecfdf5' : '#ea580c',
                                          color: alreadyAdded ? '#047857' : '#fff'
                                        }}
                                      >
                                        {alreadyAdded ? '✓ Added' : '+ Select'}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="submit"
            className="btn-primary"
            style={{ background: 'linear-gradient(135deg, #4f46e5, #7c3aed)', border: 'none', padding: '12px 24px', fontWeight: 800 }}
            disabled={savingConfig}
          >
            {savingConfig ? 'Saving Exam...' : `Save KnowEdge Exam for "${selectedJob.title}"`}
          </button>
        </form>
      ) : (
        /* ── OPTION 2: EVALUATE EXAM (SCOPED TO SELECTED JOB) ── */
        <>
          <div className="overview-metrics" style={{ marginBottom: '20px' }}>
            <div className="metric-card">
              <span className="metric-label">Invited for {selectedJob.title}</span>
              <span className="metric-value">{summary.total}</span>
              <span className="metric-desc">Candidates assigned this exam</span>
            </div>
            <div className="metric-card">
              <span className="metric-label">Evaluated</span>
              <span className="metric-value">{summary.evaluated}</span>
              <span className="metric-desc">{summary.pendingEvaluation} awaiting review</span>
            </div>
            <div className="metric-card">
              <span className="metric-label">Job Average Score</span>
              <span className="metric-value">
                {summary.averageScore !== null ? `${summary.averageScore}/100` : '—'}
              </span>
              <span className="metric-desc">Average across evaluated candidates</span>
            </div>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--recruiter-muted)' }}>
              <span className="recruiter-kicker">Loading candidates for {selectedJob.title}...</span>
            </div>
          ) : sessions.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">🧠</div>
              <h4>No candidates invited for &quot;{selectedJob.title}&quot; yet</h4>
              <p>Open <strong>Applicants</strong> on this job in My Job Postings and click <strong>🧠 + KnowEdge</strong> to invite applicants.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="recruiter-jobs-table">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Sections &amp; Pitch</th>
                    <th>Deadline</th>
                    <th>Exam Status</th>
                    <th>Average Score</th>
                    <th style={{ textAlign: 'right' }}>Evaluate &amp; Update</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => {
                    const candidateName = s.studentId?.userId?.fullName || s.studentId?.headline || 'Candidate';
                    const pill = STATUS_STYLE[s.status] || STATUS_STYLE.Invited;
                    const pitchScore = s.videoPitch?.sentiment?.communicationScore;

                    return (
                      <tr key={s._id}>
                        <td className="job-title-cell">
                          <strong>{candidateName}</strong>
                          <span>App Status: <strong>{s.applicationId?.status || 'Applied'}</strong> • Room: {s.roomCode}</span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {(s.assignedSections || []).map((sec) => (
                              <span key={sec.key} style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 600 }}>
                                {sec.key === 'video_pitch' ? '🎥 Video' : sec.key === 'mock_interview' ? '🎙️ Mock Interview' : sec.key}: {typeof sec.sectionScore === 'number' ? `${sec.sectionScore}%` : '—'}
                              </span>
                            ))}
                            {s.videoPitch?.url && typeof pitchScore === 'number' && (
                              <span style={{ background: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 800 }}>
                                AI: {pitchScore}/100
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ fontSize: '12px', color: '#475569' }}>
                          {s.deadline ? new Date(s.deadline).toLocaleString() : 'No deadline'}
                        </td>
                        <td>
                          <span style={{ background: pill.bg, color: pill.color, border: `1px solid ${pill.border}`, padding: '3px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 700 }}>
                            {s.status}
                          </span>
                        </td>
                        <td>
                          {typeof s.score === 'number' ? (
                            <strong style={{ fontSize: '15px', color: s.score >= 70 ? '#047857' : '#b45309' }}>
                              {s.score} / 100
                            </strong>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '13px' }}>Pending</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn-action-sm"
                            style={{ background: '#1e6353', color: '#fff', border: 'none' }}
                            onClick={() => openEvaluateModal(s)}
                          >
                            Evaluate &amp; Decide
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Evaluation Modal (Per-Section Scoring -> Auto Average Score + Applicants Status Sync) */}
      {activeSession && (
        <div className="modal-overlay" onClick={() => setActiveSession(null)}>
          <div
            className="modal-card"
            style={{ maxWidth: '660px', width: '94%', maxHeight: '88vh', overflowY: 'auto', background: '#fff', color: '#0f172a' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <span className="recruiter-kicker">EVALUATE EXAM • {activeSession.roomCode}</span>
                <h3 style={{ margin: '4px 0 0', fontSize: '19px' }}>
                  {activeSession.studentId?.userId?.fullName || 'Candidate'} — {activeSession.jobId?.title}
                </h3>
              </div>
              <button type="button" className="btn-cancel" style={{ padding: '4px 10px' }} onClick={() => setActiveSession(null)}>✕</button>
            </div>

            {activeSession.videoPitch?.url && (
              <div style={{ marginBottom: '16px' }}>
                <VideoPitchPreview videoResume={activeSession.videoPitch} compact />
              </div>
            )}

            <form onSubmit={handleSaveEvaluation}>
              {(activeSession.assignedSections?.length
                ? activeSession.assignedSections
                : (activeSession.sections || ['video_pitch']).map((k) => ({ key: k, title: k, questions: [] }))
              ).map((sec) => (
                <div key={sec.key} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <strong style={{ fontSize: '14px' }}>{sec.title}</strong>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700 }}>
                      Section Score:
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={sectionScores[sec.key] ?? 0}
                        onChange={(e) => setSectionScores((prev) => ({ ...prev, [sec.key]: Number(e.target.value) }))}
                        style={{ width: '68px', padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 800 }}
                      />
                      / 100
                    </label>
                  </div>

                  {Array.isArray(sec.questions) && sec.questions.length > 0 && (
                    <div style={{ fontSize: '12px', color: '#334155', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {sec.questions.map((q, qi) => (
                        <div key={q._id || qi} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px' }}>
                          <div><strong>Q{qi + 1}:</strong> {q.prompt}</div>
                          {q.options?.length > 0 ? (
                            <div style={{ marginTop: '4px', color: q.selectedOptionIndex === q.correctOptionIndex ? '#047857' : '#b91c1c' }}>
                              Selected: <strong>{typeof q.selectedOptionIndex === 'number' ? q.options[q.selectedOptionIndex] || '—' : 'Not answered'}</strong>
                              {typeof q.correctOptionIndex === 'number' && ` (Correct: ${q.options[q.correctOptionIndex]})`}
                            </div>
                          ) : sec.key === 'mock_interview' ? (
                            <div style={{ marginTop: '6px' }}>
                              {q.videoAnswer?.url ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  <video
                                    controls
                                    src={`${API_BASE}${q.videoAnswer.url}`}
                                    style={{ width: '100%', maxHeight: '220px', borderRadius: '8px', background: '#0f172a' }}
                                  />
                                  {q.videoAnswer.aiEvaluation && (
                                    <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '6px', padding: '8px', fontSize: '12px' }}>
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                        <strong style={{ color: '#9a3412' }}>AI Verdict: {q.videoAnswer.aiEvaluation.verdict || 'Evaluated'}</strong>
                                        <strong style={{ color: '#047857' }}>AI Score: {q.videoAnswer.aiEvaluation.score}/100</strong>
                                      </div>
                                      <div>
                                        Tech Accuracy: <strong>{q.videoAnswer.aiEvaluation.technicalAccuracyScore}%</strong> • Clarity: <strong>{q.videoAnswer.aiEvaluation.communicationScore}%</strong>
                                      </div>
                                      {q.videoAnswer.aiEvaluation.matchedKeywords?.length > 0 && (
                                        <div style={{ color: '#047857', marginTop: '3px' }}>
                                          Matched: {q.videoAnswer.aiEvaluation.matchedKeywords.join(', ')}
                                        </div>
                                      )}
                                      {q.videoAnswer.aiEvaluation.missingKeywords?.length > 0 && (
                                        <div style={{ color: '#b45309', marginTop: '2px' }}>
                                          Missed: {q.videoAnswer.aiEvaluation.missingKeywords.join(', ')}
                                        </div>
                                      )}
                                      {q.videoAnswer.aiEvaluation.feedback?.length > 0 && (
                                        <ul style={{ margin: '4px 0 0', paddingLeft: '16px', color: '#334155' }}>
                                          {q.videoAnswer.aiEvaluation.feedback.map((f, fi) => <li key={fi}>{f}</li>)}
                                        </ul>
                                      )}
                                    </div>
                                  )}
                                  {q.videoAnswer.transcript && (
                                    <div style={{ color: '#475569', fontSize: '11px' }}>
                                      <strong>Transcript:</strong> {q.videoAnswer.transcript}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div style={{ color: '#94a3b8', fontStyle: 'italic' }}>No video answer uploaded yet.</div>
                              )}
                            </div>
                          ) : q.studentAnswerText ? (
                            <div style={{ marginTop: '4px', color: '#0f172a', whiteSpace: 'pre-wrap' }}>
                              <strong>Answer:</strong> {q.studentAnswerText}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {activeSession.sessionPayload?.notes && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 12px', marginBottom: '12px', fontSize: '13px' }}>
                  <strong>Candidate Notes:</strong> {activeSession.sessionPayload.notes}
                </div>
              )}

              <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px 14px', marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#065f46' }}>Overall Average Score (Across Sections)</span>
                <strong style={{ fontSize: '20px', color: '#047857' }}>{computedAverageScore} / 100</strong>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label htmlFor="evaluator-notes" style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  Evaluator Feedback
                </label>
                <textarea
                  id="evaluator-notes"
                  rows={2}
                  value={evaluatorNotes}
                  onChange={(e) => setEvaluatorNotes(e.target.value)}
                  placeholder="Strengths, skill evaluation, and recommendation..."
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label htmlFor="application-decision" style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                  Update Applicant Status in Job&apos;s Applicants List (Current: {activeSession.applicationId?.status || 'Applied'})
                </label>
                <select
                  id="application-decision"
                  value={applicationStatus}
                  onChange={(e) => setApplicationStatus(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', background: '#fff' }}
                >
                  <option value="">Keep current status</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Shortlisted">Shortlisted</option>
                  <option value="Selected">Selected</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn-cancel" onClick={() => setActiveSession(null)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={savingEval}>
                  {savingEval ? 'Saving...' : 'Save Average Score & Update Applicant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
