import React, { useState, useRef, useEffect } from 'react';

const MAX_SECONDS = 120;
const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

export default function MockInterviewStudio({
  questions = [],
  allowRetake = false,
  isExpired = false,
  onUploadQuestionVideo,
  onDeleteQuestionVideo,
  onUpdated,
  onNotify
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [transcript, setTranscript] = useState('');
  const [speechLang, setSpeechLang] = useState('en-IN');
  const [uploading, setUploading] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const liveVideoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const recognitionRef = useRef(null);
  const recordingActiveRef = useRef(false);
  const committedChunksRef = useRef([]);
  const timerRef = useRef(null);
  const audioTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const audioSamplesRef = useRef([]);
  const audioMetricsRef = useRef(null);
  const chunksRef = useRef([]);
  const secondsRef = useRef(0);

  const currentQuestion = questions[activeIdx] || null;
  const savedAnswer = currentQuestion?.videoAnswer?.url ? currentQuestion.videoAnswer : null;
  const isQuestionLocked = isExpired || (Boolean(savedAnswer) && !allowRetake);

  const finalizeAudioMetrics = () => {
    const samples = audioSamplesRef.current || [];
    if (samples.length === 0) return;
    const activeCount = samples.filter((rms) => rms >= 0.015).length;
    const speechActivityRatio = Math.round((activeCount / samples.length) * 100);
    const activeSamples = samples.filter((rms) => rms >= 0.015);
    let volumeStability = 65;
    if (activeSamples.length >= 3) {
      const mean = activeSamples.reduce((a, b) => a + b, 0) / activeSamples.length;
      const variance = activeSamples.reduce((a, b) => a + (b - mean) ** 2, 0) / activeSamples.length;
      const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;
      volumeStability = Math.max(40, Math.min(98, Math.round(100 - cv * 45)));
    } else if (activeSamples.length === 0) {
      volumeStability = 35;
    }
    audioMetricsRef.current = { speechActivityRatio, volumeStability };
  };

  const stopMediaTracks = () => {
    recordingActiveRef.current = false;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    audioTimerRef.current = null;
    finalizeAudioMetrics();
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      try { recognitionRef.current.stop(); } catch (_) {}
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (liveVideoRef.current) liveVideoRef.current.srcObject = null;
  };

  useEffect(() => {
    return () => {
      stopMediaTracks();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetDraft = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setRecordedBlob(null);
    setPreviewUrl('');
    setTranscript('');
    setSeconds(0);
    setCameraError('');
  };

  const switchQuestion = (nextIdx) => {
    if (recording) return;
    resetDraft();
    setActiveIdx(nextIdx);
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
    stopMediaTracks();
  };

  const startRecording = async () => {
    setCameraError('');
    audioSamplesRef.current = [];
    audioMetricsRef.current = null;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setCameraError('In-browser camera recording is not supported here. Upload a short MP4/WebM answer video instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        liveVideoRef.current.play().catch(() => {});
      }

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          const data = new Float32Array(analyser.fftSize);
          audioTimerRef.current = setInterval(() => {
            analyser.getFloatTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) sum += data[i] * data[i];
            audioSamplesRef.current.push(Math.sqrt(sum / data.length));
          }, 150);
        }
      } catch (_) {}

      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setRecordedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
      };

      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        committedChunksRef.current = [];
        recordingActiveRef.current = true;
        const startRecognition = () => {
          if (!recordingActiveRef.current) return;
          try {
            const recognition = new SpeechRecognition();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.lang = speechLang;
            recognition.onresult = (event) => {
              let sessionFinal = '';
              let interim = '';
              for (let i = 0; i < event.results.length; i += 1) {
                const piece = event.results[i][0].transcript;
                if (event.results[i].isFinal) sessionFinal += `${piece} `;
                else interim += piece;
              }
              const prefix = committedChunksRef.current.join(' ');
              const combined = [prefix, sessionFinal.trim(), interim.trim()].filter(Boolean).join(' ');
              setTranscript(combined);
            };
            recognition.onend = () => {
              if (recordingActiveRef.current) {
                setTranscript((latest) => {
                  if (latest && latest.trim()) committedChunksRef.current = [latest.trim()];
                  return latest;
                });
                setTimeout(startRecognition, 250);
              }
            };
            recognition.start();
            recognitionRef.current = recognition;
          } catch (_) {}
        };
        startRecognition();
      }

      recorder.start();
      setRecordedBlob(null);
      setPreviewUrl('');
      setTranscript('');
      setSeconds(0);
      secondsRef.current = 0;
      setRecording(true);

      timerRef.current = setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
        if (secondsRef.current >= MAX_SECONDS) stopRecording();
      }, 1000);
    } catch (err) {
      setCameraError(err.message || 'Could not access camera/microphone.');
      stopMediaTracks();
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setRecordedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
    setSeconds(30);
    setCameraError('');
  };

  const handleUpload = async () => {
    if (!recordedBlob || !currentQuestion) return;
    try {
      setUploading(true);
      const updated = await onUploadQuestionVideo(activeIdx, recordedBlob, {
        transcript,
        durationSeconds: seconds || 30,
        audioMetrics: audioMetricsRef.current
      });
      if (onUpdated) onUpdated(updated);
      resetDraft();
      if (onNotify) onNotify('success', `Question ${activeIdx + 1} video uploaded and evaluated by AI!`);
    } catch (err) {
      if (onNotify) onNotify('error', err.message || 'Failed to upload mock interview video.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    try {
      setUploading(true);
      const updated = await onDeleteQuestionVideo(activeIdx);
      if (onUpdated) onUpdated(updated);
      if (onNotify) onNotify('success', `Question ${activeIdx + 1} video removed. You can re-record now.`);
    } catch (err) {
      if (onNotify) onNotify('error', err.message || 'Failed to delete mock interview video.');
    } finally {
      setUploading(false);
    }
  };

  if (!questions.length) {
    return (
      <p style={{ margin: 0, fontSize: '13px', color: '#64748b' }}>
        No questions added to this AI Mock Technical Interview pool yet.
      </p>
    );
  }

  const answeredCount = questions.filter((q) => Boolean(q.videoAnswer?.url)).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Interview Room Banner */}
      <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e1b4b)', color: '#fff', borderRadius: '12px', padding: '16px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#fb923c', letterSpacing: '0.06em' }}>
              🎙️ AI MOCK TECHNICAL INTERVIEW ROOM • {answeredCount}/{questions.length} ANSWERED
            </div>
            <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '2px' }}>
              Record or upload your video answer for each question. AI evaluates technical accuracy &amp; delivery.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {questions.map((q, idx) => {
              const done = Boolean(q.videoAnswer?.url);
              const isCurrent = idx === activeIdx;
              return (
                <button
                  key={q.questionId || idx}
                  type="button"
                  disabled={recording}
                  onClick={() => switchQuestion(idx)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: '999px',
                    border: isCurrent ? '2px solid #fb923c' : '1px solid rgba(255,255,255,0.2)',
                    background: done ? '#059669' : isCurrent ? '#4f46e5' : 'rgba(255,255,255,0.08)',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: recording ? 'not-allowed' : 'pointer'
                  }}
                >
                  Q{idx + 1} {done ? '✓' : ''}
                </button>
              );
            })}
          </div>
        </div>

        {/* Interviewer Question Card */}
        <div style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.16)', borderRadius: '10px', padding: '14px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#a5b4fc', marginBottom: '4px' }}>
            INTERVIEWER QUESTION {activeIdx + 1} OF {questions.length}
          </div>
          <div style={{ fontSize: '16px', fontWeight: 700, lineHeight: 1.45, color: '#fff' }}>
            {currentQuestion.prompt}
          </div>
        </div>
      </div>

      {/* Saved Video & AI Evaluation */}
      {savedAnswer && (
        <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '14px' }}>
          <video
            controls
            src={`${API_BASE}${savedAnswer.url}`}
            style={{ width: '100%', maxHeight: '300px', borderRadius: '10px', background: '#0f172a', marginBottom: '12px' }}
          />
          {savedAnswer.aiEvaluation && (
            <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                <strong style={{ color: '#9a3412', fontSize: '14px' }}>
                  🤖 AI Evaluation: {savedAnswer.aiEvaluation.verdict || 'Evaluated'}
                </strong>
                <span style={{ background: '#059669', color: '#fff', padding: '3px 10px', borderRadius: '999px', fontSize: '13px', fontWeight: 800 }}>
                  Score: {savedAnswer.aiEvaluation.score}/100
                </span>
              </div>
              <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '12px', color: '#475569', marginBottom: '6px' }}>
                <span>Technical Accuracy: <strong>{savedAnswer.aiEvaluation.technicalAccuracyScore}%</strong></span>
                <span>Completeness: <strong>{savedAnswer.aiEvaluation.completenessScore}%</strong></span>
                <span>Delivery &amp; Clarity: <strong>{savedAnswer.aiEvaluation.communicationScore}%</strong></span>
                {savedAnswer.aiEvaluation.speakingPaceWpm > 0 && (
                  <span>Pace: <strong>{savedAnswer.aiEvaluation.speakingPaceWpm} WPM</strong></span>
                )}
              </div>
              {savedAnswer.aiEvaluation.feedback?.length > 0 && (
                <ul style={{ margin: '4px 0 0', paddingLeft: '18px', fontSize: '12px', color: '#334155' }}>
                  {savedAnswer.aiEvaluation.feedback.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              )}
            </div>
          )}
          {savedAnswer.transcript && (
            <div style={{ marginTop: '8px', fontSize: '12px', color: '#475569' }}>
              <strong>Transcript:</strong> {savedAnswer.transcript}
            </div>
          )}
          {allowRetake && !isExpired && (
            <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={uploading}
                onClick={handleDelete}
                style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', padding: '6px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                {uploading ? 'Removing...' : 'Delete & Re-record Answer'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Recorder / Uploader for Active Question */}
      {!isQuestionLocked && (
        <div style={{ background: '#f8fafc', border: '1px dashed #94a3b8', borderRadius: '12px', padding: '14px' }}>
          {cameraError && (
            <div className="alert-box alert-error" style={{ marginBottom: '10px' }}>{cameraError}</div>
          )}

          {(recording || previewUrl) && (
            <div style={{ marginBottom: '12px' }}>
              {recording ? (
                <div style={{ position: 'relative' }}>
                  <video ref={liveVideoRef} muted playsInline style={{ width: '100%', maxHeight: '280px', borderRadius: '10px', background: '#0f172a' }} />
                  <span style={{ position: 'absolute', top: '10px', left: '10px', background: '#dc2626', color: '#fff', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 800 }}>
                    ● REC {seconds}s / {MAX_SECONDS}s
                  </span>
                </div>
              ) : (
                <video controls src={previewUrl} style={{ width: '100%', maxHeight: '280px', borderRadius: '10px', background: '#0f172a' }} />
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
            {!recording ? (
              <button
                type="button"
                onClick={startRecording}
                style={{ background: '#dc2626', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 800, cursor: 'pointer' }}
              >
                🎥 Start Interview Answer
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                style={{ background: '#0f172a', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 800, cursor: 'pointer' }}
              >
                ⏹ Stop Recording ({seconds}s)
              </button>
            )}

            <label style={{ background: '#fff', border: '1px solid #cbd5e1', padding: '7px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', color: '#334155' }}>
              📁 Upload Video File
              <input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={handleFileChange} style={{ display: 'none' }} />
            </label>

            <select
              value={speechLang}
              onChange={(e) => setSpeechLang(e.target.value)}
              disabled={recording}
              style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 600, background: '#fff' }}
            >
              <option value="en-IN">Speech: English (India)</option>
              <option value="en-US">Speech: English (US)</option>
            </select>
          </div>

          <textarea
            rows={3}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Live speech transcript appears here while recording (you can also type or refine your spoken answer before uploading for AI evaluation)..."
            style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box', marginBottom: '10px', background: '#fff' }}
          />

          {recordedBlob && !recording && (
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={resetDraft}
                className="btn-cancel"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={handleUpload}
                style={{ background: 'linear-gradient(135deg, #ea580c, #dc2626)', color: '#fff', border: 'none', padding: '9px 18px', borderRadius: '8px', fontSize: '13px', fontWeight: 800, cursor: 'pointer' }}
              >
                {uploading ? 'Uploading & AI Evaluating...' : `Submit Q${activeIdx + 1} Video for AI Evaluation`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Prev / Next Navigation */}
      {questions.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            disabled={activeIdx === 0 || recording}
            onClick={() => switchQuestion(activeIdx - 1)}
            className="btn-cancel"
            style={{ opacity: activeIdx === 0 ? 0.5 : 1 }}
          >
            ← Previous Question
          </button>
          <button
            type="button"
            disabled={activeIdx === questions.length - 1 || recording}
            onClick={() => switchQuestion(activeIdx + 1)}
            className="btn-cancel"
            style={{ opacity: activeIdx === questions.length - 1 ? 0.5 : 1 }}
          >
            Next Question →
          </button>
        </div>
      )}
    </div>
  );
}
