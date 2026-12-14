import React, { useState, useEffect } from 'react';
import './applications.css';
import NotificationBell from '../../components/notifications/NotificationBell.jsx';
import VideoResumeStudio from '../../components/video/VideoResumeStudio.jsx';
import VideoPitchPreview from '../../components/video/VideoPitchPreview.jsx';
import MockInterviewStudio from '../../components/video/MockInterviewStudio.jsx';
import {
  getStudentKnowEdgeSessions,
  submitStudentKnowEdgeSession,
  uploadKnowEdgeVideoPitch,
  deleteKnowEdgeVideoPitch,
  uploadMockInterviewVideo,
  deleteMockInterviewVideo
} from '../../services/knowedgeService.js';

const STATUS_BADGE = {
  Invited: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  'In Progress': { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  Submitted: { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
  Evaluated: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' }
};

export default function StudentKnowEdge({ user, onBack, onViewApplications, onBrowseJobs, onLogout }) {
  const [sessions, setSessions] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [notes, setNotes] = useState('');
  const [sectionAnswers, setSectionAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const hydrateRoomState = (session) => {
    setActiveRoom(session);
    setNotes(session?.sessionPayload?.notes || '');
    const initialAnswers = {};
    (session?.assignedSections || []).forEach((sec) => {
      initialAnswers[sec.key] = (sec.questions || []).map((q, idx) => ({
        questionId: q.questionId || q._id,
        index: idx,
        selectedOptionIndex: q.selectedOptionIndex ?? null,
        studentAnswerText: q.studentAnswerText || ''
      }));
    });
    setSectionAnswers(initialAnswers);
  };

  const loadSessions = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const data = await getStudentKnowEdgeSessions();
      setSessions(data?.sessions || []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load KnowEdge exams.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSessions();
    return () => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  const syncUpdatedSession = (updated) => {
    if (!updated?._id) return;
    setSessions((prev) =>
      prev.map((s) => (s._id === updated._id ? { ...s, ...updated, jobId: s.jobId, recruiterId: s.recruiterId } : s))
    );
    setActiveRoom((prev) => (prev && prev._id === updated._id ? { ...prev, ...updated } : prev));
  };

  const openFullScreenExam = (session) => {
    hydrateRoomState(session);
    setSuccessMsg('');
    setErrorMsg('');
    if (document.documentElement?.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  const exitFullScreenExam = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setActiveRoom(null);
    setSuccessMsg('');
    setErrorMsg('');
  };

  const updateQuestionAnswer = (secKey, qIndex, patch) => {
    setSectionAnswers((prev) => {
      const arr = [...(prev[secKey] || [])];
      arr[qIndex] = { ...(arr[qIndex] || { index: qIndex }), ...patch };
      return { ...prev, [secKey]: arr };
    });
  };

  const isDeadlineExpired = Boolean(
    activeRoom?.deadline && new Date(activeRoom.deadline).getTime() < Date.now()
  );

  const nonVideoPreviouslySubmitted = Boolean(activeRoom?.sessionPayload?.submittedAt);
  const isSectionLocked = (sec) => {
    if (isDeadlineExpired || activeRoom?.status === 'Evaluated') return true;
    if (!sec || sec.allowRetake) return false;
    const hasStoredAnswer = typeof sec.sectionScore === 'number' || (sec.questions || []).some(
      (q) =>
        (q.selectedOptionIndex !== null && q.selectedOptionIndex !== undefined) ||
        Boolean(q.studentAnswerText && q.studentAnswerText.trim()) ||
        Boolean(q.videoAnswer?.url)
    );
    return nonVideoPreviouslySubmitted || hasStoredAnswer;
  };
  const nonVideoSections = (activeRoom?.assignedSections || []).filter(
    (s) => s.key !== 'video_pitch' && s.key !== 'mock_interview'
  );
  const allNonVideoLocked = Boolean(
    isDeadlineExpired ||
    activeRoom?.status === 'Evaluated' ||
    (nonVideoPreviouslySubmitted && nonVideoSections.every((sec) => isSectionLocked(sec)))
  );

  const handleSubmitResponse = async (e) => {
    e.preventDefault();
    if (!activeRoom || allNonVideoLocked) return;
    try {
      setSubmitting(true);
      setErrorMsg('');
      setSuccessMsg('');
      const updated = await submitStudentKnowEdgeSession(activeRoom._id, {
        notes,
        sectionAnswers
      });
      syncUpdatedSession(updated);
      setSuccessMsg('KnowEdge exam submitted! Your score has been updated for the recruiter.');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit KnowEdge exam.');
    } finally {
      setSubmitting(false);
    }
  };

  const assignedSections = activeRoom?.assignedSections?.length
    ? activeRoom.assignedSections
    : (activeRoom?.sections || ['video_pitch']).map((key) => ({ key, title: key, questions: [] }));

  return (
    <div className="applications-portal">
      <div className="applications-container">
        <header className="applications-nav-header">
          <div className="applications-brand-group">
            {onBack && (
              <button type="button" className="app-back-btn" onClick={onBack}>
                &larr; Dashboard
              </button>
            )}
            <span className="app-kicker">KNOWEDGE ASSESSMENT PORTAL</span>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <NotificationBell user={user} />
            {onViewApplications && (
              <button type="button" className="app-back-btn" onClick={onViewApplications}>
                My Applications
              </button>
            )}
            {onBrowseJobs && (
              <button
                type="button"
                className="app-back-btn"
                style={{ background: 'var(--app-teal, #1e6353)', color: '#fff', border: 'none' }}
                onClick={onBrowseJobs}
              >
                Browse Jobs &rarr;
              </button>
            )}
            {onLogout && (
              <button
                type="button"
                className="app-back-btn"
                style={{ borderColor: 'rgba(219, 111, 56, 0.4)', color: 'var(--app-coral)' }}
                onClick={onLogout}
              >
                Sign out
              </button>
            )}
          </div>
        </header>

        <section className="applications-hero">
          <h1>KnowEdge — Talent &amp; Knowledge Studio</h1>
          <p>
            Select any invited assessment below to launch your full-screen exam room.
          </p>
        </section>

        {!activeRoom && errorMsg && (
          <div className="alert-box alert-error" style={{ marginBottom: '16px' }}>{errorMsg}</div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: '50px 0', color: 'var(--app-muted)' }}>
            Loading your KnowEdge exams...
          </div>
        ) : sessions.length === 0 ? (
          <div className="app-empty-state">
            <div className="app-empty-icon">🧠</div>
            <h3>No KnowEdge Invites Yet</h3>
            <p>
              Apply to open roles first. When a recruiter invites you to KnowEdge, your exam cards will appear here.
            </p>
            {onBrowseJobs && (
              <button type="button" className="btn-browse-cta" onClick={onBrowseJobs}>
                Browse Open Positions &rarr;
              </button>
            )}
          </div>
        ) : (
          /* Lobby Grid of Invited KnowEdge Exams */
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '16px' }}>
            {sessions.map((s) => {
              const badge = STATUS_BADGE[s.status] || STATUS_BADGE.Invited;
              const secCount = s.assignedSections?.length || s.sections?.length || 1;
              const expired = Boolean(s.deadline && new Date(s.deadline).getTime() < Date.now());
              return (
                <button
                  key={s._id}
                  type="button"
                  onClick={() => openFullScreenExam(s)}
                  style={{
                    textAlign: 'left',
                    background: '#fff',
                    border: '1.5px solid var(--app-line, #d8ded4)',
                    borderRadius: '14px',
                    padding: '20px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <span className="app-kicker">{s.recruiterId?.companyName || 'Company'}</span>
                    <span style={{ background: badge.bg, color: badge.color, border: `1px solid ${badge.border}`, padding: '3px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                      {s.status}
                    </span>
                  </div>

                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                    {s.jobId?.title || 'Role Evaluation'}
                  </h3>

                  <div style={{ fontSize: '12px', color: '#475569', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span>Room Code: <strong>{s.roomCode}</strong> • <strong>{secCount}</strong> Section{secCount > 1 ? 's' : ''}</span>
                    {s.deadline && (
                      <span style={{ color: expired ? '#b91c1c' : '#b45309', fontWeight: 700 }}>
                        {expired ? '⏰ Deadline Passed' : `⏳ Due: ${new Date(s.deadline).toLocaleString()}`}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', paddingTop: '10px', borderTop: '1px solid #f1f5f9', marginTop: 'auto' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                      Score: {typeof s.score === 'number' ? `${s.score}/100` : 'Pending'}
                    </span>
                    <span style={{
                      background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                      color: '#fff',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 800
                    }}>
                      {s.status === 'Evaluated' ? 'View Result →' : 'Open Test (Full Screen) →'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Full-Screen Exam Mode Overlay */}
      {activeRoom && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`KnowEdge Exam: ${activeRoom.jobId?.title || 'Assessment'}`}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: '#f8fafc',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          {/* Sticky Full-Screen Exam Top Bar */}
          <header
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 20,
              background: '#0f172a',
              color: '#fff',
              padding: '14px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              boxShadow: '0 4px 16px rgba(15, 23, 42, 0.2)'
            }}
          >
            <div>
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#a5b4fc', letterSpacing: '0.06em' }}>
                🧠 KNOWEDGE FULL-SCREEN EXAM • {activeRoom.recruiterId?.companyName || 'VERIFIED COMPANY'} • {activeRoom.roomCode}
              </div>
              <h2 style={{ margin: '2px 0 0', fontSize: '20px', fontWeight: 800, color: '#fff' }}>
                {activeRoom.jobId?.title || 'Role Evaluation'}
              </h2>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {activeRoom.deadline && (
                <span style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: isDeadlineExpired ? '#991b1b' : '#1e293b',
                  color: isDeadlineExpired ? '#fecaca' : '#fde68a',
                  border: '1px solid rgba(255,255,255,0.18)'
                }}>
                  {isDeadlineExpired ? '⏰ Deadline Passed' : `⏳ Due: ${new Date(activeRoom.deadline).toLocaleString()}`}
                </span>
              )}

              {typeof activeRoom.score === 'number' && (
                <span style={{
                  fontSize: '13px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: '#059669',
                  color: '#fff'
                }}>
                  Avg Score: {activeRoom.score}/100
                </span>
              )}

              <button
                type="button"
                onClick={exitFullScreenExam}
                style={{
                  background: '#fff',
                  color: '#0f172a',
                  border: 'none',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                &larr; Exit Full Screen
              </button>
            </div>
          </header>

          {/* Full-Screen Exam Body */}
          <main style={{ width: '100%', maxWidth: '960px', margin: '0 auto', padding: '28px 20px 60px', boxSizing: 'border-box' }}>
            {errorMsg && <div className="alert-box alert-error" style={{ marginBottom: '16px' }}>{errorMsg}</div>}
            {successMsg && <div className="alert-box alert-success" style={{ marginBottom: '16px' }}>{successMsg}</div>}

            {isDeadlineExpired && (
              <div className="alert-box alert-error" style={{ marginBottom: '16px' }}>
                The deadline for this KnowEdge assessment has passed. Submissions are locked.
              </div>
            )}

            {typeof activeRoom.score === 'number' && (
              <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '12px', padding: '16px', marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <strong style={{ color: '#065f46', fontSize: '15px' }}>KnowEdge Average Score</strong>
                  <strong style={{ fontSize: '22px', color: '#047857' }}>{activeRoom.score} / 100</strong>
                </div>
                <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '13px', color: '#065f46' }}>
                  {assignedSections.map((sec) => (
                    <span key={sec.key}>
                      {sec.title}: <strong>{typeof sec.sectionScore === 'number' ? `${sec.sectionScore}%` : 'Pending'}</strong>
                    </span>
                  ))}
                </div>
                {activeRoom.evaluatorNotes && (
                  <p style={{ margin: '8px 0 0', fontSize: '13px', color: '#064e3b' }}>
                    <strong>Recruiter Feedback:</strong> {activeRoom.evaluatorNotes}
                  </p>
                )}
              </div>
            )}

            {/* All Sections & Drawn Questions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {assignedSections.map((sec, secIndex) => {
                if (sec.key === 'video_pitch') {
                  return (
                    <div key={sec.key} style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: '14px', padding: '20px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 800, color: '#4f46e5', marginBottom: '6px' }}>
                        SECTION {secIndex + 1} OF {assignedSections.length}
                      </div>
                      {sec.questions?.length > 0 && (
                        <div style={{ background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: '8px', padding: '12px 14px', marginBottom: '12px', fontSize: '13px', color: '#1e1b4b' }}>
                          <strong>Assigned Pitch Prompt{sec.questions.length > 1 ? 's' : ''}:</strong>
                          <ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>
                            {sec.questions.map((q, idx) => <li key={idx}>{q.prompt}</li>)}
                          </ul>
                        </div>
                      )}
                      {isDeadlineExpired ? (
                        activeRoom.videoPitch?.url ? (
                          <VideoPitchPreview videoResume={activeRoom.videoPitch} />
                        ) : (
                          <p style={{ margin: 0, fontSize: '13px', color: '#b91c1c', fontWeight: 600 }}>
                            Deadline expired — no video pitch was submitted for this section.
                          </p>
                        )
                      ) : (
                        <VideoResumeStudio
                          videoResume={activeRoom.videoPitch}
                          allowRetake={Boolean(sec.allowRetake)}
                          onUpload={(fileOrBlob, meta) => uploadKnowEdgeVideoPitch(activeRoom._id, fileOrBlob, meta)}
                          onDelete={() => deleteKnowEdgeVideoPitch(activeRoom._id)}
                          onUpdated={syncUpdatedSession}
                          onNotify={(type, msg) => {
                            if (type === 'error') { setErrorMsg(msg); setSuccessMsg(''); }
                            else { setSuccessMsg(msg); setErrorMsg(''); }
                          }}
                        />
                      )}
                    </div>
                  );
                }

                if (sec.key === 'mock_interview') {
                  return (
                    <div key={sec.key} style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: '14px', padding: '20px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 800, color: '#ea580c' }}>
                            SECTION {secIndex + 1} OF {assignedSections.length}
                          </div>
                          <h3 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>{sec.title}</h3>
                        </div>
                        {typeof sec.sectionScore === 'number' && (
                          <span style={{ background: '#ecfdf5', color: '#047857', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 800 }}>
                            AI Score: {sec.sectionScore}/100
                          </span>
                        )}
                      </div>
                      <MockInterviewStudio
                        questions={sec.questions || []}
                        allowRetake={Boolean(sec.allowRetake)}
                        isExpired={isDeadlineExpired || activeRoom?.status === 'Evaluated'}
                        onUploadQuestionVideo={(qIdx, fileOrBlob, meta) =>
                          uploadMockInterviewVideo(activeRoom._id, qIdx, fileOrBlob, meta)
                        }
                        onDeleteQuestionVideo={(qIdx) => deleteMockInterviewVideo(activeRoom._id, qIdx)}
                        onUpdated={syncUpdatedSession}
                        onNotify={(type, msg) => {
                          if (type === 'error') { setErrorMsg(msg); setSuccessMsg(''); }
                          else { setSuccessMsg(msg); setErrorMsg(''); }
                        }}
                      />
                    </div>
                  );
                }

                const secLocked = isSectionLocked(sec);

                return (
                  <div key={sec.key} style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: '14px', padding: '20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: 800, color: '#4f46e5' }}>
                          SECTION {secIndex + 1} OF {assignedSections.length}
                        </div>
                        <h3 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>{sec.title}</h3>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {secLocked && !isDeadlineExpired && (
                          <span style={{ background: '#f1f5f9', color: '#475569', padding: '4px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                            Locked (Single Attempt)
                          </span>
                        )}
                        {typeof sec.sectionScore === 'number' && (
                          <span style={{ background: '#ecfdf5', color: '#047857', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 800 }}>
                            Score: {sec.sectionScore}/100
                          </span>
                        )}
                      </div>
                    </div>

                    {(!sec.questions || sec.questions.length === 0) ? (
                      <p style={{ margin: 0, fontSize: '13px', color: '#64748b' }}>
                        No questions added to this section&apos;s pool yet.
                      </p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {sec.questions.map((q, qi) => {
                          const ans = sectionAnswers[sec.key]?.[qi] || {};
                          return (
                            <div key={q.questionId || qi} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px', fontSize: '14px' }}>
                              <div style={{ fontWeight: 700, marginBottom: '10px', color: '#0f172a' }}>Q{qi + 1}. {q.prompt}</div>
                              {sec.key === 'technical_quiz' && q.options?.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                  {q.options.map((opt, oi) => (
                                    <label key={oi} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: secLocked ? 'not-allowed' : 'pointer', opacity: secLocked && ans.selectedOptionIndex !== oi ? 0.7 : 1 }}>
                                      <input
                                        type="radio"
                                        name={`q-${sec.key}-${qi}`}
                                        disabled={secLocked}
                                        checked={ans.selectedOptionIndex === oi}
                                        onChange={() => updateQuestionAnswer(sec.key, qi, { selectedOptionIndex: oi })}
                                      />
                                      <span>{opt}</span>
                                    </label>
                                  ))}
                                </div>
                              ) : (
                                <textarea
                                  rows={4}
                                  disabled={secLocked}
                                  value={ans.studentAnswerText || ''}
                                  onChange={(e) => updateQuestionAnswer(sec.key, qi, { studentAnswerText: e.target.value })}
                                  placeholder="Write your answer / code solution here..."
                                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box', background: secLocked ? '#f1f5f9' : '#fff' }}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Additional Notes & Final Submit */}
              <form onSubmit={handleSubmitResponse} style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: '14px', padding: '20px' }}>
                <label htmlFor="knowedge-notes" style={{ display: 'block', fontWeight: 800, fontSize: '14px', marginBottom: '8px', color: '#0f172a' }}>
                  Additional Exam Notes / Project Links
                </label>
                <textarea
                  id="knowedge-notes"
                  rows={3}
                  disabled={allNonVideoLocked}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional summary, GitHub repository, or demo links..."
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box', marginBottom: '14px', background: allNonVideoLocked ? '#f1f5f9' : '#fff' }}
                />
                <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-cancel"
                    onClick={exitFullScreenExam}
                  >
                    Exit Full Screen
                  </button>
                  <button
                    type="submit"
                    className="btn-browse-cta"
                    disabled={submitting || allNonVideoLocked}
                    style={{ opacity: allNonVideoLocked ? 0.55 : 1, cursor: allNonVideoLocked ? 'not-allowed' : 'pointer' }}
                  >
                    {submitting
                      ? 'Submitting...'
                      : activeRoom?.status === 'Evaluated'
                        ? 'Exam Evaluated'
                        : allNonVideoLocked
                          ? 'Submission Locked (Single Attempt)'
                          : nonVideoPreviouslySubmitted
                            ? 'Update Exam Submission'
                            : 'Submit KnowEdge Exam'}
                  </button>
                </div>
              </form>
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
