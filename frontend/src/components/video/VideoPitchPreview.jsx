import React from 'react';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

export const resolveMediaUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) return url;
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
};

export default function VideoPitchPreview({ videoResume, compact = false }) {
  if (!videoResume?.url) return null;

  const s = videoResume.sentiment || {};
  const commScore = typeof s.communicationScore === 'number' ? s.communicationScore : null;
  const confScore = typeof s.confidenceScore === 'number' ? s.confidenceScore : null;

  return (
    <div
      style={{
        background: '#f8fafc',
        border: '1px solid #cbd5e1',
        borderRadius: '12px',
        padding: compact ? '12px' : '16px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontWeight: 800, fontSize: '13px', color: '#0f172a' }}>🎥 60s Video Resume</span>
          {videoResume.durationSeconds > 0 && (
            <span style={{ fontSize: '12px', color: '#64748b' }}>({videoResume.durationSeconds}s)</span>
          )}
        </div>
        {s.label && (
          <span
            style={{
              background: '#ecfdf5',
              color: '#047857',
              border: '1px solid #a7f3d0',
              padding: '3px 10px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: 800
            }}
          >
            ✨ {s.label}
          </span>
        )}
      </div>

      <video
        controls
        preload="metadata"
        src={resolveMediaUrl(videoResume.url)}
        style={{
          width: '100%',
          maxHeight: compact ? '210px' : '280px',
          borderRadius: '8px',
          background: '#0f172a',
          marginBottom: '10px'
        }}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: s.highlights?.length ? '8px' : 0 }}>
        {commScore !== null && (
          <span style={{ background: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', padding: '4px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: 800 }}>
            Communication: {commScore}/100
          </span>
        )}
        {confScore !== null && (
          <span style={{ background: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0', padding: '4px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: 700 }}>
            Confidence: {confScore}/100
          </span>
        )}
        {s.speakingPaceWpm > 0 && (
          <span style={{ background: '#fff', color: '#334155', border: '1px solid #e2e8f0', padding: '4px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: 600 }}>
            {s.speakingPaceWpm} WPM
          </span>
        )}
      </div>

      {Array.isArray(s.highlights) && s.highlights.length > 0 && (
        <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
          {s.highlights.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}

      {videoResume.transcript && (
        <details style={{ marginTop: '8px', fontSize: '12px', color: '#475569' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700, color: '#334155' }}>View Pitch Transcript</summary>
          <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{videoResume.transcript}</p>
        </details>
      )}
    </div>
  );
}
