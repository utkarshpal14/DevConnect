import React, { useState, useEffect } from 'react';
import { getJobApplicants, updateApplicationStatus } from '../../pages/student/applicationService.js';
import { getJobMatchResults, matchCandidate } from '../../pages/recruiter/matchingService.js';
import { getRecruiterKnowEdgeSessions, inviteToKnowEdge } from '../../services/knowedgeService.js';
import ApplicationStatusBadge from './ApplicationStatusBadge.jsx';
import CandidateMatchModal from './CandidateMatchModal.jsx';
import VideoPitchPreview, { resolveMediaUrl } from '../video/VideoPitchPreview.jsx';

export default function JobApplicantsModal({ job, isOpen, onClose }) {
  const [applicants, setApplicants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  // Milestone 6: Candidate Matching states
  const [matchResults, setMatchResults] = useState({});
  const [evaluatingStudentId, setEvaluatingStudentId] = useState(null);
  const [activeBreakdown, setActiveBreakdown] = useState(null);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [selectedPitch, setSelectedPitch] = useState(null);
  const [knowEdgeByApp, setKnowEdgeByApp] = useState({});
  const [invitingAppId, setInvitingAppId] = useState(null);
  const [onlyVideoPitch, setOnlyVideoPitch] = useState(false);
  const [sortBy, setSortBy] = useState('default');

  useEffect(() => {
    if (isOpen && job?._id) {
      fetchApplicantsAndMatches();
    }
  }, [isOpen, job]);

  const fetchApplicantsAndMatches = async () => {
    try {
      setLoading(true);
      setErrorMsg('');

      // Fetch applicants, pre-existing match results, and KnowEdge sessions in parallel
      const [applicantsData, existingMatches, knowEdgeData] = await Promise.all([
        getJobApplicants(job._id),
        getJobMatchResults(job._id).catch(() => []),
        getRecruiterKnowEdgeSessions(job._id).catch(() => ({ sessions: [] }))
      ]);

      setApplicants(applicantsData || []);

      const keMap = {};
      (knowEdgeData?.sessions || []).forEach((s) => {
        const aId = s.applicationId?._id || s.applicationId;
        if (aId) keMap[aId] = s;
      });
      setKnowEdgeByApp(keMap);

      // Build dictionary of studentId -> matchResult
      const matchMap = {};
      if (Array.isArray(existingMatches)) {
        existingMatches.forEach((m) => {
          const sId = m.studentId?._id || m.studentId;
          if (sId) {
            matchMap[sId] = m;
          }
        });
      }
      setMatchResults(matchMap);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load applicants.');
    } finally {
      setLoading(false);
    }
  };

  const handleEvaluateMatch = async (studentId, candidateHeadline) => {
    try {
      setEvaluatingStudentId(studentId);
      setErrorMsg('');
      const data = await matchCandidate(studentId, job._id);
      setMatchResults((prev) => ({
        ...prev,
        [studentId]: data
      }));
      // Automatically show breakdown drawer upon evaluation
      setActiveBreakdown({
        matchData: data,
        headline: candidateHeadline
      });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to evaluate candidate match.');
    } finally {
      setEvaluatingStudentId(null);
    }
  };

  const handleInviteKnowEdge = async (applicationId) => {
    try {
      setInvitingAppId(applicationId);
      setErrorMsg('');
      const session = await inviteToKnowEdge(applicationId);
      setKnowEdgeByApp((prev) => ({ ...prev, [applicationId]: session }));
    } catch (err) {
      setErrorMsg(err.message || 'Failed to invite candidate to KnowEdge.');
    } finally {
      setInvitingAppId(null);
    }
  };

  const handleStatusChange = async (applicationId, newStatus) => {
    try {
      setUpdatingId(applicationId);
      setErrorMsg('');
      const updated = await updateApplicationStatus(applicationId, newStatus);
      setApplicants((prev) =>
        prev.map((app) => (app._id === applicationId ? { ...app, status: updated.status } : app))
      );
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update candidate status.');
    } finally {
      setUpdatingId(null);
    }
  };

  if (!isOpen || !job) return null;

  const allowedStatuses = ['Applied', 'Under Review', 'Shortlisted', 'Selected', 'Rejected'];

  const displayedApplicants = applicants
    .filter((app) => !onlyVideoPitch || Boolean(knowEdgeByApp[app._id]?.videoPitch?.url))
    .slice()
    .sort((a, b) => {
      if (sortBy === 'aiMatch') {
        const sA = matchResults[a.studentId?._id || a.studentId]?.matchScore ?? -1;
        const sB = matchResults[b.studentId?._id || b.studentId]?.matchScore ?? -1;
        return sB - sA;
      }
      if (sortBy === 'communication') {
        const cA = knowEdgeByApp[a._id]?.videoPitch?.sentiment?.communicationScore ?? -1;
        const cB = knowEdgeByApp[b._id]?.videoPitch?.sentiment?.communicationScore ?? -1;
        return cB - cA;
      }
      return 0;
    });

  const getMatchScorePill = (match) => {
    if (!match) return null;
    const score = match.matchScore;
    let bg = '#ecfdf5';
    let text = '#047857';
    let border = '#a7f3d0';

    if (score < 50) {
      bg = '#fef2f2';
      text = '#b91c1c';
      border = '#fecaca';
    } else if (score < 75) {
      bg = '#fffbeb';
      text = '#b45309';
      border = '#fde68a';
    }

    return (
      <span
        style={{
          background: bg,
          color: text,
          border: `1px solid ${border}`,
          padding: '3px 8px',
          borderRadius: '20px',
          fontSize: '11px',
          fontWeight: 800,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          cursor: 'pointer'
        }}
        title="Click to view AI skill breakdown"
      >
        ✨ {score}% Match
      </span>
    );
  };

  return (
    <>
      <div className="modal-overlay" onClick={onClose}>
        <div
          className="modal-card"
          style={{ maxWidth: '880px', width: '94%' }}
          onClick={(e) => e.stopPropagation()}
        >
          <header
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              borderBottom: '1px solid var(--app-line, #d8ded4)',
              paddingBottom: '16px',
              marginBottom: '20px'
            }}
          >
            <div>
              <span className="app-kicker">APPLICANT MANAGEMENT & AI MATCHING</span>
              <h2 style={{ margin: '4px 0 0', fontSize: '22px', fontWeight: 800 }}>
                Applicants for "{job.title}"
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--app-muted, #64706e)' }}>
                Total Applicants: <strong>{applicants.length}</strong> • Required Skills:{' '}
                <strong>{(job.requiredSkills || []).join(', ') || 'None specified'}</strong>
              </p>
            </div>
            <button
              type="button"
              className="btn-cancel"
              style={{ padding: '6px 12px', fontSize: '12px' }}
              onClick={onClose}
            >
              ✕ Close
            </button>
          </header>

          {errorMsg && (
            <div
              className="alert-box alert-error"
              style={{
                marginBottom: '16px',
                padding: '10px 14px',
                borderRadius: '6px',
                background: '#fef2f2',
                color: '#991b1b',
                border: '1px solid #fecaca',
                fontSize: '13px'
              }}
            >
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--app-muted, #64706e)' }}>
              Fetching job applicants and AI evaluations...
            </div>
          ) : applicants.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--app-muted, #64706e)' }}>
              <div style={{ fontSize: '36px', marginBottom: '8px' }}>📬</div>
              <h4>No applications received yet</h4>
              <p style={{ fontSize: '13px' }}>
                Student applications for this role will appear here automatically.
              </p>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', color: '#334155' }}>
                  <input
                    type="checkbox"
                    checked={onlyVideoPitch}
                    onChange={(e) => setOnlyVideoPitch(e.target.checked)}
                  />
                  🎥 Has KnowEdge Video Pitch ({applicants.filter((a) => knowEdgeByApp[a._id]?.videoPitch?.url).length})
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                  <span style={{ fontWeight: 600, color: '#475569' }}>Sort by:</span>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 600, background: '#fff' }}
                  >
                    <option value="default">Applied Date (Newest)</option>
                    <option value="aiMatch">AI Match Score (High → Low)</option>
                    <option value="communication">Video Communication Score (High → Low)</option>
                  </select>
                </div>
              </div>

              <div style={{ overflowX: 'auto', maxHeight: '440px' }}>
              <table className="recruiter-jobs-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Candidate & Skills</th>
                    <th>AI Match</th>
                    <th>KnowEdge</th>
                    <th>Resume &amp; Pitch</th>
                    <th>Applied</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedApplicants.map((app) => {
                    const student = app.studentId || {};
                    const studentId = student._id || student;
                    const match = matchResults[studentId];
                    const isEvaluating = evaluatingStudentId === studentId;
                    const knowEdgeSession = knowEdgeByApp[app._id];
                    const isInviting = invitingAppId === app._id;

                    return (
                      <tr key={app._id}>
                        <td>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStudent(student);
                              setSelectedPitch(knowEdgeSession?.videoPitch || null);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              textAlign: 'left',
                              cursor: 'pointer',
                              color: '#0f172a'
                            }}
                          >
                            <strong style={{ textDecoration: 'underline', textUnderlineOffset: '3px' }}>
                              {student.userId?.fullName || student.headline || 'Student Developer'}
                            </strong>
                          </button>
                          {student.userId?.fullName && student.headline && (
                            <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                              {student.headline}
                            </div>
                          )}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                            {(student.skills || []).slice(0, 4).map((sk) => (
                              <span
                                key={sk}
                                style={{
                                  background: '#fff',
                                  border: '1px solid var(--app-line, #d8ded4)',
                                  padding: '2px 6px',
                                  borderRadius: '4px',
                                  fontSize: '11px'
                                }}
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        </td>

                        {/* AI Match Column */}
                        <td>
                          {match ? (
                            <div
                              onClick={() =>
                                setActiveBreakdown({
                                  matchData: match,
                                  headline: student.headline
                                })
                              }
                            >
                              {getMatchScorePill(match)}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isEvaluating}
                              onClick={() => handleEvaluateMatch(studentId, student.headline)}
                              style={{
                                background: '#f0fdf4',
                                color: '#166534',
                                border: '1px solid #bbf7d0',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              {isEvaluating ? 'Scoring...' : '⚡ Score AI'}
                            </button>
                          )}
                        </td>

                        {/* KnowEdge Column */}
                        <td>
                          {knowEdgeSession ? (
                            <span
                              style={{
                                background: knowEdgeSession.status === 'Evaluated'
                                  ? 'linear-gradient(135deg, #059669, #047857)'
                                  : 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                                color: '#fff',
                                border: 'none',
                                padding: '4px 10px',
                                borderRadius: '20px',
                                fontSize: '11px',
                                fontWeight: 800,
                                display: 'inline-block',
                                boxShadow: '0 2px 8px rgba(79, 70, 229, 0.25)'
                              }}
                              title={`Room: ${knowEdgeSession.roomCode}`}
                            >
                              {typeof knowEdgeSession.score === 'number'
                                ? `🧠 ${knowEdgeSession.score}/100`
                                : `🧠 ${knowEdgeSession.status}`}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isInviting || app.status === 'Withdrawn'}
                              onClick={() => handleInviteKnowEdge(app._id)}
                              style={{
                                background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                                color: '#fff',
                                border: 'none',
                                padding: '4px 10px',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: 800,
                                cursor: 'pointer',
                                boxShadow: '0 2px 8px rgba(79, 70, 229, 0.28)'
                              }}
                            >
                              {isInviting ? 'Inviting...' : '🧠 + KnowEdge'}
                            </button>
                          )}
                        </td>

                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                            {student.resumeUrl ? (
                              <a
                                href={resolveMediaUrl(student.resumeUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  color: 'var(--app-teal, #1e6353)',
                                  fontWeight: 700,
                                  fontSize: '12px'
                                }}
                              >
                                📄 Resume
                              </a>
                            ) : (
                              <span style={{ fontSize: '12px', color: '#94a3b8' }}>No PDF</span>
                            )}
                            {knowEdgeSession?.videoPitch?.url && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedStudent(student);
                                  setSelectedPitch(knowEdgeSession.videoPitch);
                                }}
                                style={{
                                  background: '#eef2ff',
                                  color: '#3730a3',
                                  border: '1px solid #c7d2fe',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: 800,
                                  cursor: 'pointer'
                                }}
                              >
                                🎥 Pitch{typeof knowEdgeSession.videoPitch?.sentiment?.communicationScore === 'number' ? ` (${knowEdgeSession.videoPitch.sentiment.communicationScore}%)` : ''}
                              </button>
                            )}
                          </div>
                        </td>

                        <td style={{ font: '500 12px "DM Mono", monospace' }}>
                          {new Date(app.appliedAt).toLocaleDateString()}
                        </td>

                        <td>
                          <ApplicationStatusBadge status={app.status} />
                        </td>

                        <td style={{ textAlign: 'right' }}>
                          <select
                            value={app.status}
                            disabled={updatingId === app._id || app.status === 'Withdrawn'}
                            style={{
                              padding: '5px 8px',
                              borderRadius: '6px',
                              border: '1px solid var(--app-line, #d8ded4)',
                              font: '600 12px "Manrope", sans-serif',
                              cursor: 'pointer',
                              background: '#fff'
                            }}
                            onChange={(e) => handleStatusChange(app._id, e.target.value)}
                          >
                            {allowedStatuses.map((st) => (
                              <option key={st} value={st}>
                                Set: {st}
                              </option>
                            ))}
                            {app.status === 'Withdrawn' && <option value="Withdrawn">Withdrawn</option>}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Candidate Match Breakdown Modal */}
      {activeBreakdown && (
        <CandidateMatchModal
          isOpen={Boolean(activeBreakdown)}
          onClose={() => setActiveBreakdown(null)}
          matchData={activeBreakdown.matchData}
          candidateHeadline={activeBreakdown.headline}
        />
      )}

      {/* Full Student Profile Modal */}
      {selectedStudent && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
            padding: '16px'
          }}
          onClick={() => setSelectedStudent(null)}
        >
          <div
            style={{
              background: '#ffffff',
              color: '#0f172a',
              borderRadius: '14px',
              boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
              maxWidth: '680px',
              width: '100%',
              maxHeight: '85vh',
              overflowY: 'auto',
              padding: '24px'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '20px' }}>
                  {selectedStudent.userId?.fullName || selectedStudent.headline || 'Student Profile'}
                </h2>
                {selectedStudent.headline && (
                  <p style={{ margin: '4px 0 0', color: '#475569', fontSize: '14px' }}>{selectedStudent.headline}</p>
                )}
                {selectedStudent.userId?.email && (
                  <p style={{ margin: '2px 0 0', color: '#64748b', fontSize: '13px' }}>{selectedStudent.userId.email}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            {selectedPitch?.url && (
              <div style={{ marginBottom: '16px' }}>
                <VideoPitchPreview videoResume={selectedPitch} compact />
              </div>
            )}

            {selectedStudent.bio && (
              <div style={{ marginBottom: '16px' }}>
                <strong style={{ fontSize: '13px', color: '#334155' }}>About</strong>
                <p style={{ margin: '4px 0 0', fontSize: '14px', color: '#1e293b', lineHeight: 1.5 }}>{selectedStudent.bio}</p>
              </div>
            )}

            {/* Links */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
              {[
                { label: 'GitHub', url: selectedStudent.githubUrl || selectedStudent.codingProfiles?.github?.profileUrl },
                { label: 'LeetCode', url: selectedStudent.leetcodeUrl || selectedStudent.codingProfiles?.leetcode?.profileUrl },
                { label: 'Codeforces', url: selectedStudent.codeforcesUrl || selectedStudent.codingProfiles?.codeforces?.profileUrl },
                { label: 'LinkedIn', url: selectedStudent.linkedinUrl },
                { label: 'Portfolio', url: selectedStudent.portfolioUrl },
                { label: 'Resume', url: selectedStudent.resumeUrl }
              ]
                .filter((item) => item.url)
                .map((item) => (
                  <a
                    key={item.label}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: '6px 12px',
                      borderRadius: '6px',
                      background: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      color: '#166534',
                      fontSize: '13px',
                      fontWeight: 600,
                      textDecoration: 'none'
                    }}
                  >
                    {item.label} ↗
                  </a>
                ))}
            </div>

            {/* Skills */}
            {(selectedStudent.skills || []).length > 0 && (
              <div style={{ marginBottom: '16px' }}>
                <strong style={{ fontSize: '13px', color: '#334155' }}>Skills</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                  {selectedStudent.skills.map((sk) => (
                    <span
                      key={sk}
                      style={{
                        background: '#f1f5f9',
                        border: '1px solid #cbd5e1',
                        padding: '3px 8px',
                        borderRadius: '5px',
                        fontSize: '12px'
                      }}
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Education */}
            {(selectedStudent.education || []).length > 0 && (
              <div style={{ marginBottom: '16px' }}>
                <strong style={{ fontSize: '13px', color: '#334155' }}>Education</strong>
                {selectedStudent.education.map((edu, idx) => (
                  <div key={idx} style={{ marginTop: '6px', padding: '8px 10px', background: '#f8fafc', borderRadius: '6px', fontSize: '13px' }}>
                    <strong>{edu.degree || 'Degree'}</strong> {edu.institution ? `— ${edu.institution}` : ''}
                    {(edu.graduationYear || edu.cgpa) && (
                      <div style={{ color: '#64748b', fontSize: '12px', marginTop: '2px' }}>
                        {edu.graduationYear ? `Class of ${edu.graduationYear}` : ''} {edu.cgpa ? `• CGPA: ${edu.cgpa}` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Projects */}
            {(selectedStudent.projects || []).length > 0 && (
              <div style={{ marginBottom: '16px' }}>
                <strong style={{ fontSize: '13px', color: '#334155' }}>Projects</strong>
                {selectedStudent.projects.map((proj, idx) => (
                  <div key={idx} style={{ marginTop: '6px', padding: '8px 10px', background: '#f8fafc', borderRadius: '6px', fontSize: '13px' }}>
                    <strong>{proj.title}</strong>
                    {proj.description && <p style={{ margin: '4px 0', color: '#475569', fontSize: '12px' }}>{proj.description}</p>}
                    <div style={{ display: 'flex', gap: '10px', fontSize: '12px' }}>
                      {proj.repoUrl && <a href={proj.repoUrl} target="_blank" rel="noopener noreferrer">Repo ↗</a>}
                      {proj.liveUrl && <a href={proj.liveUrl} target="_blank" rel="noopener noreferrer">Live ↗</a>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Certifications */}
            {(selectedStudent.certifications || []).length > 0 && (
              <div>
                <strong style={{ fontSize: '13px', color: '#334155' }}>Certifications</strong>
                {selectedStudent.certifications.map((cert, idx) => (
                  <div key={idx} style={{ marginTop: '6px', padding: '8px 10px', background: '#f8fafc', borderRadius: '6px', fontSize: '13px' }}>
                    <strong>{cert.name}</strong> {cert.issuer ? `— ${cert.issuer}` : ''}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
