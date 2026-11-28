// Funny level wording. Only fixed, friendly titles are varied; numbers, names and error details are never touched.
// Level 0 changes nothing. Each entry lists [level 1, level 2, level 3] as { en, yue }.
export const VARIANTS = {
  'Torrent added': [
    { en: 'Torrent added, nice one', yue: '加咗個種子,正' },
    { en: 'Torrent added. Off it goes', yue: '加咗個種子,出發喇' },
    { en: 'Torrent added! Let the download party begin', yue: '加咗個種子!下載派對開始喇' }],
  'Download finished': [
    { en: 'Download finished, enjoy', yue: '下載完晒,慢慢享用' },
    { en: 'All done. That one is yours now', yue: '搞掂,呢個係你嘅喇' },
    { en: 'Ta-da! Download finished', yue: '當當當!下載完晒' }],
  'Torrent created': [
    { en: 'Torrent created, ready to share', yue: '整好個種子,可以分享' },
    { en: 'Your torrent is baked and ready', yue: '你個種子焗好喇' },
    { en: 'Fresh out of the oven: your torrent!', yue: '啱啱出爐:你個種子!' }],
  'Removed': [
    { en: 'Removed, all tidy', yue: '移除咗,乾淨企理' },
    { en: 'Removed. Nice and tidy', yue: '移除咗,好整齊' },
    { en: 'Poof! Removed', yue: '噗!移除咗' }],
  'Download goal reached': [
    { en: 'Download goal reached, well done', yue: '達到下載目標,叻' },
    { en: 'Goal reached. Right on target', yue: '達標喇,啱啱好' },
    { en: 'Bullseye! Download goal reached', yue: '正中紅心!達到下載目標' }],
  'Magnet link copied': [
    { en: 'Magnet link copied, ready to paste', yue: '磁力連結複製咗,可以貼上' },
    { en: 'Copied. Paste away', yue: '複製咗,盡情貼啦' },
    { en: 'Snap! Magnet link copied', yue: '啪!磁力連結複製咗' }],
  'No torrents yet': [
    { en: 'No torrents yet. Add one to begin', yue: '仲未有種子,加個開始啦' },
    { en: 'It is quiet in here. Add a torrent', yue: '呢度好靜,加個種子啦' },
    { en: 'Crickets... Add a torrent to liven things up', yue: '得個靜字...加個種子熱鬧吓' }],
  'Nothing matches': [
    { en: 'Nothing matches this search', yue: '搜唔到相符嘅' },
    { en: 'Hmm, nothing matches. Try another search', yue: '嗯,搵唔到。試吓第二個搜尋' },
    { en: 'The search came back empty-handed', yue: '搜尋空手而回' }],
  'Pick a torrent': [
    { en: 'Pick a torrent to see more', yue: '揀個種子睇多啲' },
    { en: 'Pick a torrent and take a look', yue: '揀個種子睇吓' },
    { en: 'Pick a torrent. Go on, do not be shy', yue: '揀個種子啦,唔好怕醜' }],
  'Torrent file added': [
    { en: 'Torrent file added, nice', yue: '加咗個種子檔,正' },
    { en: 'Torrent file added. Off it goes', yue: '加咗個種子檔,出發' },
    { en: 'Torrent file added! Here we go', yue: '加咗個種子檔!開波' }],
  'Speed limits applied': [
    { en: 'Speed limits applied', yue: '限速套用咗' },
    { en: 'Speed limits are set', yue: '限速設好喇' },
    { en: 'Speed limits set. Cruising along', yue: '限速設好,慢慢滑' }],
};

// The variant for a title at a level, or null when there is none (level 0, unknown title, or a level above 3).
export function funnyVariant(title, level, lang = 'en') {
  const lv = Math.max(0, Math.min(3, Math.round(Number(level) || 0)));
  if (lv === 0) return null;
  const list = VARIANTS[String(title).trim()];
  if (!list) return null;
  const v = list[lv - 1];
  return lang === 'yue' ? v.yue : v.en;
}

// Dialog title emoji; unknown titles get the default.
export const TITLE_EMOJI = {
  'Add a torrent': '🧲', 'Remove torrents?': '🗑️', 'Create a torrent': '🛠️', 'Command palette': '⌨️', 'Welcome to Material qBittorrent': '👋',
  'Notifications': '🔔', 'Dim sum surprise': '🥟',
};
export const DEFAULT_EMOJI = '✨';
export function withEmoji(title) {
  const t = String(title);
  if (/^\p{Extended_Pictographic}/u.test(t)) return t;
  return `${TITLE_EMOJI[t.trim()] || DEFAULT_EMOJI} ${t}`;
}
