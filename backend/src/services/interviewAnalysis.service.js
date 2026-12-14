/**
 * Offline Multi-Dimensional AI Mock Technical Interview Evaluator (Zero External APIs)
 * Evaluates a candidate's recorded video answer (transcript + audio metrics) against:
 *   1. Technical Accuracy & Concept Coverage (55%) - expectedKeywords & referenceAnswer key terms
 *   2. Answer Completeness & Explanation Depth (20%) - word substance + reasoning/example cues
 *   3. Delivery, Confidence & Clarity (25%) - WPM pace, filler density, mic stability/activity
 */

const { SKILL_ALIASES, normalizeSkill } = require('../constants/skillTaxonomy');

const STOPWORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'do', 'does', 'did', 'will', 'would', 'could', 'should', 'can', 'may', 'might',
  'a', 'an', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'where', 'why', 'how',
  'what', 'which', 'who', 'whom', 'this', 'that', 'these', 'those', 'it', 'its',
  'in', 'on', 'at', 'by', 'for', 'with', 'about', 'against', 'between', 'into',
  'through', 'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down',
  'of', 'off', 'over', 'under', 'again', 'further', 'once', 'here', 'there', 'all',
  'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor',
  'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'also', 'use',
  'used', 'using', 'explain', 'compare', 'would', 'you', 'your', 'they', 'their', 'we'
]);

const FILLER_REGEX = /\b(um+|uh+|er+|ah+|like|basically|actually|literally|you know|sort of|kind of)\b/gi;
const REASONING_CUES = /\b(because|therefore|since|for example|such as|tradeoff|advantage|disadvantage|works by|means that|in contrast|however|whereas|complexity|o\(|latency|throughput|security)\b/gi;
const POSITIVE_TECH_CUES = /\b(because|specifically|typically|ensures|prevents|improves|reduces|allows|handles|scales|efficient|optimal)\b/gi;

const clamp = (val, min = 0, max = 100) => Math.max(min, Math.min(max, Math.round(val)));

function extractTermsFromText(text = '') {
  const tokens = String(text || '')
    .toLowerCase()
    .match(/[a-z0-9#+.]+(?:-[a-z0-9]+)*/g) || [];
  const terms = [];
  const seen = new Set();
  for (const t of tokens) {
    const clean = t.replace(/^\.+|\.+$/g, '');
    if (clean.length < 3 || STOPWORDS.has(clean) || seen.has(clean)) continue;
    seen.add(clean);
    terms.push(clean);
  }
  return terms;
}

function buildTargetConcepts({ prompt = '', expectedKeywords = [], referenceAnswer = '', requiredSkills = [] }) {
  const concepts = [];
  const seen = new Set();

  const addConcept = (raw) => {
    const val = String(raw || '').trim();
    if (!val) return;
    const key = val.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    concepts.push(val);
  };

  if (Array.isArray(expectedKeywords) && expectedKeywords.length > 0) {
    expectedKeywords.forEach(addConcept);
  }

  if (concepts.length < 4 && referenceAnswer) {
    extractTermsFromText(referenceAnswer).slice(0, 10).forEach(addConcept);
  }

  // Fallback for custom recruiter questions without expectedKeywords or referenceAnswer
  if (concepts.length === 0) {
    extractTermsFromText(prompt).slice(0, 8).forEach(addConcept);
    (Array.isArray(requiredSkills) ? requiredSkills : []).slice(0, 4).forEach(addConcept);
  }

  return concepts;
}

function evaluateConcepts(transcript, targetConcepts) {
  const lowerText = String(transcript || '').toLowerCase();
  const words = lowerText.match(/[a-z0-9'#+.]+/g) || [];
  const normalizedSpoken = new Set(words);

  words.forEach((w) => {
    if (SKILL_ALIASES[w]) normalizedSpoken.add(SKILL_ALIASES[w].toLowerCase());
  });
  for (let i = 0; i < words.length - 1; i += 1) {
    const bigram = `${words[i]} ${words[i + 1]}`;
    if (SKILL_ALIASES[bigram]) normalizedSpoken.add(SKILL_ALIASES[bigram].toLowerCase());
  }

  if (targetConcepts.length === 0) {
    return { matchedKeywords: [], missingKeywords: [], technicalAccuracyScore: 65 };
  }

  const matchedKeywords = [];
  const missingKeywords = [];

  for (const concept of targetConcepts) {
    const rawLower = concept.toLowerCase();
    const canonical = normalizeSkill(concept).toLowerCase();
    const stem = rawLower.length > 5 ? rawLower.slice(0, -1) : rawLower;

    const isMatched =
      lowerText.includes(rawLower) ||
      lowerText.includes(canonical) ||
      normalizedSpoken.has(rawLower) ||
      normalizedSpoken.has(canonical) ||
      (stem.length >= 4 && lowerText.includes(stem));

    if (isMatched) matchedKeywords.push(concept);
    else missingKeywords.push(concept);
  }

  const ratio = matchedKeywords.length / targetConcepts.length;
  // Curve slightly so hitting 70%+ of key concepts yields a strong technical score (88-98)
  const technicalAccuracyScore = ratio === 0
    ? 25
    : clamp(28 + Math.min(1, ratio / 0.75) * 70, 25, 98);

  return { matchedKeywords, missingKeywords, technicalAccuracyScore };
}

function evaluateMockInterviewAnswer({
  prompt = '',
  expectedKeywords = [],
  referenceAnswer = '',
  transcript = '',
  durationSeconds = 0,
  requiredSkills = [],
  audioMetrics = null
} = {}) {
  const cleanText = String(transcript || '').trim();
  const words = cleanText ? cleanText.toLowerCase().match(/[a-z0-9'.]+/g) || [] : [];
  const wordCount = words.length;
  const duration = Math.min(Math.max(Number(durationSeconds) || 0, 1), 180);
  const speakingPaceWpm = wordCount > 0 ? Math.round((wordCount / duration) * 60) : 0;
  const fillerCount = (cleanText.match(FILLER_REGEX) || []).length;

  const speechActivityRatio = typeof audioMetrics?.speechActivityRatio === 'number'
    ? Math.max(0, Math.min(100, Math.round(audioMetrics.speechActivityRatio)))
    : null;
  const volumeStability = typeof audioMetrics?.volumeStability === 'number'
    ? Math.max(0, Math.min(100, Math.round(audioMetrics.volumeStability)))
    : null;

  const targetConcepts = buildTargetConcepts({ prompt, expectedKeywords, referenceAnswer, requiredSkills });

  if (wordCount === 0) {
    const audioScore = speechActivityRatio !== null && volumeStability !== null
      ? clamp(speechActivityRatio * 0.55 + volumeStability * 0.45, 30, 75)
      : 40;
    return {
      score: audioScore,
      technicalAccuracyScore: 0,
      completenessScore: 20,
      communicationScore: audioScore,
      speakingPaceWpm: 0,
      fillerCount: 0,
      verdict: 'No Transcript',
      matchedKeywords: [],
      missingKeywords: targetConcepts,
      feedback: [
        'No speech transcript was captured. Ensure your microphone/speech recognition is active or add your spoken summary before uploading for full AI technical grading.'
      ],
      evaluatedAt: new Date()
    };
  }

  // 1. Technical Accuracy (55%)
  const { matchedKeywords, missingKeywords, technicalAccuracyScore } = evaluateConcepts(cleanText, targetConcepts);

  // 2. Completeness & Explanation Depth (20%)
  const reasoningMatches = (cleanText.match(REASONING_CUES) || []).length;
  const techToneMatches = (cleanText.match(POSITIVE_TECH_CUES) || []).length;
  const substanceBase = wordCount >= 45 ? 78 : wordCount >= 25 ? 64 : wordCount >= 12 ? 48 : 30;
  const completenessScore = clamp(substanceBase + Math.min(15, reasoningMatches * 5) + Math.min(7, techToneMatches * 3), 25, 98);

  // 3. Delivery & Communication (25%)
  let paceScore = 72;
  if (speakingPaceWpm >= 110 && speakingPaceWpm <= 165) paceScore = 92;
  else if (speakingPaceWpm >= 85 && speakingPaceWpm <= 185) paceScore = 80;
  else if (speakingPaceWpm > 0) paceScore = 62;

  const fillerPenalty = Math.min(20, fillerCount * 4);
  let communicationScore = paceScore - fillerPenalty;
  if (speechActivityRatio !== null && volumeStability !== null) {
    const audioPresence = speechActivityRatio * 0.5 + volumeStability * 0.5;
    communicationScore = communicationScore * 0.7 + audioPresence * 0.3;
  }
  communicationScore = clamp(communicationScore, 35, 98);

  const score = clamp(
    technicalAccuracyScore * 0.55 + completenessScore * 0.20 + communicationScore * 0.25,
    15,
    98
  );

  const verdict = score >= 82
    ? 'Excellent'
    : score >= 65
      ? 'Good'
      : score >= 45
        ? 'Partial'
        : 'Needs Improvement';

  const feedback = [];
  if (matchedKeywords.length > 0) {
    feedback.push(`Covered key concepts: ${matchedKeywords.slice(0, 6).join(', ')}.`);
  }
  if (missingKeywords.length > 0) {
    feedback.push(`Consider addressing: ${missingKeywords.slice(0, 5).join(', ')}.`);
  }
  if (reasoningMatches > 0) {
    feedback.push('Included clear reasoning/tradeoffs in the explanation.');
  } else {
    feedback.push('Adding concrete examples or tradeoffs will strengthen your technical depth.');
  }
  if (fillerCount >= 4) {
    feedback.push(`Detected ${fillerCount} filler words; pausing briefly instead of using fillers improves clarity.`);
  }

  return {
    score,
    technicalAccuracyScore,
    completenessScore,
    communicationScore,
    speakingPaceWpm,
    fillerCount,
    verdict,
    matchedKeywords,
    missingKeywords,
    feedback,
    evaluatedAt: new Date()
  };
}

module.exports = { evaluateMockInterviewAnswer };
