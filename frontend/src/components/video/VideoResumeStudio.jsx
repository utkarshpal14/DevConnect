import React, { useState, useRef, useEffect } from 'react';
import VideoPitchPreview from './VideoPitchPreview.jsx';

const MAX_SECONDS = 60;

export default function VideoResumeStudio({ videoResume, allowRetake = true, onUpload, onDelete, onUpdated, onNotify }) {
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
      setCameraError('In-browser camera recording is not supported here. Upload a short MP4/WebM pitch instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        liveVideoRef.current.play().catch(() => {});
      }

      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setRecordedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
      };

      // Optional browser speech-to-text (finalized segments only + interim preview)
      committedChunksRef.current = [];
      recordingActiveRef.current = true;
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      const startSpeechSession = () => {
        if (!SpeechRec || !recordingActiveRef.current) return;
        try {
          const rec = new SpeechRec();
          const seenFinal = new Set();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = speechLang;
          rec.onresult = (event) => {
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; i += 1) {
              const res = event.results[i];
              const text = (res[0]?.transcript || '').trim();
              if (!text) continue;
              if (res.isFinal) {
                if (!seenFinal.has(i)) {
                  seenFinal.add(i);
                  const last = committedChunksRef.current[committedChunksRef.current.length - 1];
                  if (last !== text) committedChunksRef.current.push(text);
                }
              } else {
                interim = `${interim ? `${interim} ` : ''}${text}`;
              }
            }
            const combined = [...committedChunksRef.current, interim].filter(Boolean).join(' ');
            setTranscript(combined);
          };
          rec.onend = () => {
            if (recordingActiveRef.current) {
              startSpeechSession();
            } else {
              setTranscript(committedChunksRef.current.join(' '));
            }
          };
          rec.start();
          recognitionRef.current = rec;
        } catch (_) {}
      };
      startSpeechSession();

      // Real-time Web Audio mic energy & voice stability sampling (zero external APIs)
      audioSamplesRef.current = [];
      audioMetricsRef.current = null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && stream.getAudioTracks().length > 0) {
        try {
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          const buf = new Float32Array(analyser.fftSize);
          audioCtxRef.current = ctx;
          audioTimerRef.current = setInterval(() => {
            if (!recordingActiveRef.current) return;
            analyser.getFloatTimeDomainData(buf);
            let sumSq = 0;
            for (let i = 0; i < buf.length; i += 1) sumSq += buf[i] * buf[i];
            audioSamplesRef.current.push(Math.sqrt(sumSq / buf.length));
          }, 200);
        } catch (_) {}
      }

      setRecordedBlob(null);
      setSeconds(0);
      secondsRef.current = 0;
      setTranscript('');
      setRecording(true);
      recorder.start(250);

      timerRef.current = setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
        if (secondsRef.current >= MAX_SECONDS) {
          stopRecording();
        }
      }, 1000);
    } catch (err) {
      stopMediaTracks();
      setCameraError(err.message || 'Camera or microphone permission denied. You can still upload a video file below.');
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    audioSamplesRef.current = [];
    audioMetricsRef.current = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setRecordedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
    if (!seconds) {
      setSeconds(30);
      secondsRef.current = 30;
    }
  };

  const handleUpload = async () => {
    if (!recordedBlob || !onUpload) return;
    try {
      setUploading(true);
      const updated = await onUpload(recordedBlob, {
        transcript,
        durationSeconds: secondsRef.current || seconds || 30,
        audioMetrics: audioMetricsRef.current
      });
      setRecordedBlob(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
      if (onNotify) onNotify('success', 'Video pitch uploaded and scored by AI!');
      if (onUpdated) onUpdated(updated);
    } catch (err) {
      if (onNotify) onNotify('error', err.message || 'Failed to upload video pitch.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    try {
      setUploading(true);
      const updated = await onDelete();
      if (onNotify) onNotify('success', 'Video pitch removed.');
      if (onUpdated) onUpdated(updated);
    } catch (err) {
      if (onNotify) onNotify('error', err.message || 'Failed to remove video pitch.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <section style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#4f46e5', letterSpacing: '0.05em' }}>
            SECTION: VIDEO PITCH &amp; AI SCORING
          </span>
          <h4 style={{ margin: '2px 0 0', fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>
            🎥 60-Second Elevator Pitch
          </h4>
        </div>
        {videoResume?.sentiment?.communicationScore !== undefined && videoResume?.sentiment?.communicationScore !== null && (
          <span style={{ background: '#4f46e5', color: '#fff', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 800 }}>
            AI Score: {videoResume.sentiment.communicationScore}/100
          </span>
        )}
      </div>

      <p style={{ marginTop: 0, fontSize: '13px', color: '#475569' }}>
        Record or upload a 60-second pitch for this role. AI automatically scores your communication, confidence, and sentiment for the recruiter.
      </p>

      {cameraError && (
        <div className="student-message error" style={{ marginBottom: '12px' }}>{cameraError}</div>
      )}

      {/* Live recording or draft preview */}
      {(recording || previewUrl) && (
        <div style={{ marginBottom: '14px' }}>
          {recording ? (
            <div style={{ position: 'relative' }}>
              <video
                ref={liveVideoRef}
                muted
                playsInline
                style={{ width: '100%', maxHeight: '280px', borderRadius: '10px', background: '#0f172a' }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: '12px',
                  right: '12px',
                  background: '#dc2626',
                  color: '#fff',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 800
                }}
              >
                ● REC {String(seconds).padStart(2, '0')}s / {MAX_SECONDS}s
              </span>
            </div>
          ) : (
            <video
              controls
              src={previewUrl}
              style={{ width: '100%', maxHeight: '280px', borderRadius: '10px', background: '#0f172a' }}
            />
          )}

          <label style={{ display: 'block', marginTop: '10px', fontSize: '12px', fontWeight: 700, color: '#334155' }}>
            Pitch Transcript (auto-captured if supported, editable for AI sentiment analysis)
            <textarea
              rows={3}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Hi, I am a full-stack developer who built..."
              style={{ width: '100%', marginTop: '6px', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
            />
          </label>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: videoResume?.url ? '14px' : 0 }}>
        {videoResume?.url && !allowRetake ? (
          <div style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', fontSize: '13px', fontWeight: 700 }}>
            🔒 Video pitch submitted (Single attempt — retake disabled by recruiter)
          </div>
        ) : (
          <>
            {!recording ? (
              <button
                type="button"
                className="primary-button"
                style={{ background: 'linear-gradient(135deg, #4f46e5, #7c3aed)', border: 'none' }}
                disabled={uploading}
                onClick={startRecording}
              >
                🎥 {videoResume?.url ? 'Re-record 60s Pitch' : 'Record 60s Pitch'}
              </button>
            ) : (
              <button
                type="button"
                className="primary-button"
                style={{ background: '#dc2626', border: 'none' }}
                onClick={stopRecording}
              >
                ⏹ Stop Recording ({MAX_SECONDS - seconds}s left)
              </button>
            )}

            {!recording && (
              <>
                <select
                  aria-label="Speech recognition accent"
                  value={speechLang}
                  onChange={(e) => setSpeechLang(e.target.value)}
                  disabled={uploading}
                  style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 600, background: '#fff' }}
                >
                  <option value="en-IN">Accent: English (India)</option>
                  <option value="en-US">Accent: English (US)</option>
                  <option value="en-GB">Accent: English (UK)</option>
                </select>
                <label className="upload-button" style={{ margin: 0 }}>
                  Upload Video (.webm/.mp4)
                  <input type="file" accept="video/webm,video/mp4,video/quicktime" onChange={handleFileSelect} />
                </label>
              </>
            )}

            {recordedBlob && !recording && (
              <button
                type="button"
                className="primary-button"
                style={{ background: '#059669', border: 'none' }}
                disabled={uploading}
                onClick={handleUpload}
              >
                {uploading ? 'Analyzing & Uploading...' : '⚡ Upload & Analyze Pitch'}
              </button>
            )}

            {videoResume?.url && allowRetake && !recording && !recordedBlob && (
              <button
                type="button"
                className="secondary-button"
                style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                disabled={uploading}
                onClick={handleDelete}
              >
                Remove Pitch
              </button>
            )}
          </>
        )}
      </div>

      {videoResume?.url && !recording && !recordedBlob && (
        <VideoPitchPreview videoResume={videoResume} />
      )}
    </section>
  );
}
