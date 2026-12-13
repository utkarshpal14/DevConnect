/**
 * Offline Multi-Dimensional Pitch & Sentiment Analysis Service (Zero External APIs)
 * Evaluates 60-second video pitches across 5 weighted dimensions:
 *   1. Delivery & Voice Presence (25%) - WPM pace, filler density, Web Audio mic activity/stability
 *   2. Job & Skill Relevance (25%)     - Alignment with job requiredSkills & title via skillTaxonomy
 *   3. Elevator Pitch Structure (20%)  - Intro/Background, Project/Work Proof, Role Interest/Closing
 *   4. Confidence & Sentiment (20%)    - Action lexicon + metrics with negation awareness
 *   5. Content Completeness (10%)      - Word substance relative to recording duration
 */

const { SKILL_ALIASES, normalizeSkill } = require('../constants/skillTaxonomy');

const POSITIVE_ACTION_WORDS = new Set([
  'built', 'created', 'designed', 'developed', 'launched', 'led', 'improved',
  'optimized', 'solved', 'passionate', 'excited', 'confident', 'delivered',
  'collaborated', 'scaled', 'engineered', 'achieved', 'automated', 'strong',
  'experience', 'impact', 'ready', 'eager', 'love', 'enjoy', 'innovative',
  'architected', 'mentored', 'streamlined', 'deployed'
]);

const HESITANT_WORDS = new Set([
  'maybe', 'probably', 'guess', 'unsure', 'sorry', 'difficult', 'struggle',
  'weak', 'confused', 'afraid', 'nervous', 'cannot', "can't", 'nothing', 'hoping'
]);

const NEGATIONS = new Set(['not', 'never', 'no', 'hardly', "don't", "didn't", "can't", "won't", 'without']);
const FILLER_REGEX = /\b(um+|uh+|er+|ah+|like|basically|actually|literally|you know|sort of|kind of)\b/gi;

const INTRO_CUES = /\b(hello|hi|hey|good morning|good afternoon|good evening|my name|i am|i'm|pursuing|graduated|degree|b\.?tech|btech|m\.?tech|bca|mca|university|college|student|developer|engineer)\b/i;
const PROOF_CUES = /\b(built|developed|created|designed|engineered|implemented|led|worked|project|projects|internship|application|system|app|website|deployed|hackathon)\b/i;
const CLOSING_CUES = /\b(excited|passionate|looking for|interested|role|position|company|team|contribute|impact|opportunity|hire|thank you|thanks)\b/i;
const DOMAIN_FALLBACK_CUES = /\b(api|apis|database|frontend|backend|fullstack|full stack|software|code|coding|cloud|testing|architecture|algorithm|model|ui|ux|web|mobile|react|node|python|java|docker|mongodb|sql|deployment|scalable|engineering)\b/gi;

const clamp = (val, min = 30, max = 98) => Math.max(min, Math.min(max, Math.round(val)));

function matchRequiredSkills(cleanText, words, requiredSkills = []) {
  if (!Array.isArray(requiredSkills) || requiredSkills.length === 0) {
    return { matched: [], missing: [], score: null };
  }

  const lowerText = cleanText.toLowerCase();
  const normalizedSpoken = new Set();
  words.forEach((w) => {
    normalizedSpoken.add(w);
    if (SKILL_ALIASES[w]) normalizedSpoken.add(SKILL_ALIASES[w].toLowerCase());
  });

  // Also check 2-word phrases for aliases like "node js", "machine learning", "rest api"
  for (let i = 0; i < words.length - 1; i += 1) {
    const bigram = `${words[i]} ${words[i + 1]}`;
    if (SKILL_ALIASES[bigram]) normalizedSpoken.add(SKILL_ALIASES[bigram].toLowerCase());
  }

  const matched = [];
  const missing = [];

  requiredSkills.forEach((skill) => {
    if (!skill || typeof skill !== 'string') return;
    const rawLower = skill.trim().toLowerCase();
    const canonical = normalizeSkill(skill).toLowerCase();
    const compact = rawLower.replace(/[.\-\s]/g, '');

    const isMatched =
      lowerText.includes(rawLower) ||
      lowerText.includes(canonical) ||
      normalizedSpoken.has(rawLower) ||
      normalizedSpoken.has(canonical) ||
      (compact.length >= 2 && words.some((w) => w.replace(/[.\-]/g, '') === compact));

    if (isMatched) matched.push(skill);
    else missing.push(skill);
  });

  const ratio = matched.length / requiredSkills.length;
  const score = ratio >= 0.65 ? 94 : ratio >= 0.35 ? 82 : ratio > 0 ? 70 : 48;
  return { matched, missing, score };
}

function analyzePitch({
  transcript = '',
  durationSeconds = 0,
  jobTitle = '',
  requiredSkills = [],
  audioMetrics = null
} = {}) {
  const cleanText = String(transcript || '').trim();
  const words = cleanText ? cleanText.toLowerCase().match(/[a-z0-9'.]+/g) || [] : [];
  const wordCount = words.length;

  const duration = Math.min(Math.max(Number(durationSeconds) || 0, 1), 65);
  const speakingPaceWpm = wordCount > 0 ? Math.round((wordCount / duration) * 60) : 0;

  const fillerMatches = cleanText.match(FILLER_REGEX) || [];
  const fillerCount = fillerMatches.length;

  const speechActivityRatio = typeof audioMetrics?.speechActivityRatio === 'number'
    ? Math.max(0, Math.min(100, Math.round(audioMetrics.speechActivityRatio)))
    : null;
  const volumeStability = typeof audioMetrics?.volumeStability === 'number'
    ? Math.max(0, Math.min(100, Math.round(audioMetrics.volumeStability)))
    : null;

  // Fallback if no transcript was captured (uses real mic audio metrics if present)
  if (wordCount === 0) {
    const durationFit = duration >= 20 && duration <= 60 ? 72 : 58;
    const audioScore = speechActivityRatio !== null && volumeStability !== null
      ? clamp(speechActivityRatio * 0.55 + volumeStability * 0.45, 35, 92)
      : durationFit;
    const highlights = [];
    if (speechActivityRatio !== null) {
      highlights.push(`Voice activity: ${speechActivityRatio}% active speaking${volumeStability !== null ? `, ${volumeStability}% volume stability` : ''}`);
    }
    highlights.push('No speech transcript captured — add/edit transcript for full skill & structure scoring');
    return {
      label: speechActivityRatio !== null && speechActivityRatio >= 50 ? 'Voice Recorded (No Transcript)' : 'Low Audio / No Transcript',
      confidenceScore: audioScore,
      communicationScore: audioScore,
      speakingPaceWpm: 0,
      fillerCount: 0,
      highlights
    };
  }

  // 1. Delivery & Voice Presence (25%)
  let paceScore = 92;
  if (speakingPaceWpm < 75 || speakingPaceWpm > 200) paceScore = 58;
  else if (speakingPaceWpm < 100 || speakingPaceWpm > 175) paceScore = 76;

  const fillersPer100 = (fillerCount / Math.max(wordCount, 1)) * 100;
  const fillerScore = fillerCount === 0 ? 95 : fillersPer100 < 3 ? 84 : fillersPer100 < 7 ? 70 : 54;

  let deliveryScore = paceScore * 0.6 + fillerScore * 0.4;
  if (speechActivityRatio !== null) {
    const activityFit = speechActivityRatio >= 50 && speechActivityRatio <= 94 ? 90 : speechActivityRatio >= 30 ? 72 : 48;
    const stabilityFit = volumeStability !== null ? volumeStability : activityFit;
    const voiceScore = activityFit * 0.6 + stabilityFit * 0.4;
    deliveryScore = paceScore * 0.35 + fillerScore * 0.3 + voiceScore * 0.35;
  }

  // 2. Confidence, Sentiment & Negation Check (20%)
  const positiveMatches = [];
  let hesitantCount = 0;
  words.forEach((w, idx) => {
    const prev1 = idx > 0 ? words[idx - 1] : '';
    const prev2 = idx > 1 ? words[idx - 2] : '';
    const isNegated = NEGATIONS.has(prev1) || NEGATIONS.has(prev2);

    if (POSITIVE_ACTION_WORDS.has(w)) {
      if (isNegated) hesitantCount += 1;
      else positiveMatches.push(w);
    } else if (HESITANT_WORDS.has(w)) {
      hesitantCount += 1;
    }
  });
  const uniquePositives = [...new Set(positiveMatches)];
  const hasMetrics = /\b\d+(%|ms|k|x|\+| users| clients| projects)?\b/i.test(cleanText);

  let confidenceRaw = 60 + Math.min(uniquePositives.length * 7, 28) + (hasMetrics ? 6 : 0) - hesitantCount * 9 - Math.min(fillerCount * 2, 12);
  if (volumeStability !== null) {
    confidenceRaw = confidenceRaw * 0.78 + volumeStability * 0.22;
  }
  const confidenceScore = clamp(confidenceRaw, 35, 98);

  // 3. Elevator Pitch Structure (20%)
  const hasIntro = INTRO_CUES.test(cleanText);
  const hasProof = PROOF_CUES.test(cleanText);
  const hasClosing = CLOSING_CUES.test(cleanText);
  const pillarCount = [hasIntro, hasProof, hasClosing].filter(Boolean).length;
  const structureScore = pillarCount === 3 ? 95 : pillarCount === 2 ? 76 : pillarCount === 1 ? 55 : 38;

  // 4. Job & Skill Relevance (25%)
  const skillMatch = matchRequiredSkills(cleanText, words, requiredSkills);
  let relevanceScore = skillMatch.score;
  if (relevanceScore === null) {
    const domainHits = new Set((cleanText.match(DOMAIN_FALLBACK_CUES) || []).map((d) => d.toLowerCase()));
    relevanceScore = domainHits.size >= 3 ? 90 : domainHits.size >= 1 ? 74 : 52;
  }

  // 5. Content Completeness (10%)
  const completenessScore = wordCount >= 45 ? 95 : wordCount >= 25 ? 82 : wordCount >= 15 ? 66 : 46;

  const communicationScore = clamp(
    deliveryScore * 0.25 +
      relevanceScore * 0.25 +
      structureScore * 0.20 +
      confidenceScore * 0.20 +
      completenessScore * 0.10,
    30,
    98
  );

  let label = 'Neutral / Informative';
  if (communicationScore >= 82 && confidenceScore >= 78 && hesitantCount === 0) label = 'Enthusiastic & Confident';
  else if (communicationScore >= 70) label = 'Positive & Clear';
  else if (communicationScore < 56 || hesitantCount >= 2) label = 'Needs Structure & Energy';

  // Build transparent diagnostic highlights
  const highlights = [];
  const missingPillars = [
    !hasIntro && 'intro',
    !hasProof && 'project/work proof',
    !hasClosing && 'role interest/closing'
  ].filter(Boolean);
  highlights.push(
    missingPillars.length === 0
      ? 'Strong pitch structure (3/3: intro, project proof, closing)'
      : `Pitch structure ${pillarCount}/3 — add ${missingPillars.join(' & ')}`
  );

  if (requiredSkills.length > 0) {
    if (skillMatch.matched.length > 0) {
      highlights.push(`Role skills mentioned (${skillMatch.matched.length}/${requiredSkills.length}): ${skillMatch.matched.slice(0, 4).join(', ')}`);
    } else {
      highlights.push(`No job skills mentioned yet (try mentioning ${requiredSkills.slice(0, 3).join(', ')})`);
    }
  } else if (jobTitle) {
    highlights.push(`Evaluated for ${jobTitle}`);
  }

  if (uniquePositives.length > 0) {
    highlights.push(`Action cues: ${uniquePositives.slice(0, 4).join(', ')}`);
  }

  const paceNote = speakingPaceWpm >= 100 && speakingPaceWpm <= 170
    ? `Steady pace (${speakingPaceWpm} WPM)`
    : `${speakingPaceWpm} WPM (${speakingPaceWpm < 100 ? 'speak slightly brisker' : 'slow down slightly'})`;
  highlights.push(`${paceNote} • ${fillerCount} filler word${fillerCount === 1 ? '' : 's'}`);

  if (speechActivityRatio !== null) {
    highlights.push(`Mic audio: ${speechActivityRatio}% active speaking${volumeStability !== null ? ` • ${volumeStability}% voice stability` : ''}`);
  }

  return {
    label,
    confidenceScore,
    communicationScore,
    speakingPaceWpm,
    fillerCount,
    highlights
  };
}

module.exports = { analyzePitch };
