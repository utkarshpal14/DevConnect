const StudentProfile = require('../models/StudentProfile');
const platforms = ['leetcode', 'codeforces', 'github'];
const DAY = 86400000;
async function json(url, options = {}) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Provider HTTP ${r.status}`);
  return r.json();
}
async function fetchStats(platform, username) {
  const u = encodeURIComponent(username);
  if (platform === 'github') {
    const headers = { 'User-Agent': 'DevConnect', Accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_API_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_API_TOKEN}`;
    const p = await json(`https://api.github.com/users/${u}`, { headers });
    const events = await json(`https://api.github.com/users/${u}/events/public?per_page=100`, { headers });
    return { repositories: p.public_repos, followers: p.followers, following: p.following, recentPublicEvents: events.length };
  }
  if (platform === 'codeforces') {
    const p = await json(`https://codeforces.com/api/user.info?handles=${u}`);
    if (p.status !== 'OK' || !p.result?.length) throw new Error('Profile unavailable');
    const a = p.result[0];
    return { rating: a.rating ?? null, maxRating: a.maxRating ?? null, rank: a.rank ?? 'Unrated' };
  }
  const p = await json('https://leetcode.com/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({query: 'query($username:String!){matchedUser(username:$username){profile{ranking} submitStats{acSubmissionNum{difficulty count}}}}', variables: {username}}) });
  const a = p.data?.matchedUser;
  if (!a || p.errors?.length) throw new Error('Profile unavailable');
  const counts = Object.fromEntries(a.submitStats.acSubmissionNum.map(x => [x.difficulty, x.count]));
  return { solved: counts.All, easy: counts.Easy, medium: counts.Medium, hard: counts.Hard, globalRank: a.profile.ranking };
}
async function sync(profile, force = false) {
  for (const platform of platforms) {
    const entry = profile.codingProfiles?.[platform];
    if (!entry?.username || (!force && entry.lastAttemptAt && Date.now() - new Date(entry.lastAttemptAt) < DAY)) continue;
    const path = `codingProfiles.${platform}`;
    const update = { [`${path}.lastAttemptAt`]: new Date() };
    try { update[`${path}.stats`] = await fetchStats(platform, entry.username); update[`${path}.lastSyncedAt`] = new Date(); update[`${path}.status`] = 'synced'; }
    catch { update[`${path}.status`] = 'unavailable'; }
    await StudentProfile.updateOne({ _id: profile._id, [`${path}.username`]: entry.username }, { $set: update });
  }
  return (await StudentProfile.findById(profile._id)).codingProfiles;
}
function startScheduler() {
  let running = false;
  const tick = async () => { if (running) return; running = true; try {
    for await (const p of StudentProfile.find({ $or: platforms.map(k => ({ [`codingProfiles.${k}.username`]: { $exists: true, $ne: '' } })) }).cursor()) await sync(p);
  } catch (e) { console.error('Coding sync:', e.message); } finally { running = false; } };
  const timer = setInterval(tick, 3600000); timer.unref(); return timer;
}
module.exports = { platforms, sync, startScheduler, fetchStats };
