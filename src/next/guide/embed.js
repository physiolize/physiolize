// من لينك فيديو لعنوان المشغّل بتاعه. المواقع المعروفة بس: يوتيوب، Vimeo، جوجل درايف، أو ملف mp4 مباشر.
// العنوان بيتبني من رقم الفيديو، فمفيش أي عنوان مكتوب بيتفتح زي ما هو جوه السيستم.
const seconds = (s) => { const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(s || ''); return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0; };

/** { kind: 'frame' | 'file', src, open, site } أو null لو اللينك مش لفيديو نعرف نشغّله */
export function embedOf(raw) {
  let u;
  try { const s = String(raw || '').trim(); u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''); const seg = u.pathname.split('/').filter(Boolean);
  if (['youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) {
    const id = host === 'youtu.be' ? seg[0] : ['shorts', 'embed', 'live', 'v'].includes(seg[0]) ? seg[1] : u.searchParams.get('v');
    if (!/^[\w-]{11}$/.test(id || '')) return null;
    const at = seconds(u.searchParams.get('t') || u.searchParams.get('start'));
    // بيبدأ لوحده ومن غير صوت: المريض ممكن يكون قاعد جنبك، والصوت بضغطة
    return { kind: 'frame', site: 'YouTube', src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&rel=0&playsinline=1${at ? `&start=${at}` : ''}`, open: `https://www.youtube.com/watch?v=${id}${at ? `&t=${at}s` : ''}` };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const n = seg.findIndex((s) => /^\d{6,12}$/.test(s)); if (n < 0) return null;
    const key = u.searchParams.get('h') || seg[n + 1]; const h = /^[0-9a-f]{6,20}$/i.test(key || '') ? key : '';
    return { kind: 'frame', site: 'Vimeo', src: `https://player.vimeo.com/video/${seg[n]}?${h ? `h=${h}&` : ''}autoplay=1&muted=1&playsinline=1`, open: `https://vimeo.com/${seg[n]}${h ? `/${h}` : ''}` };
  }
  if (host === 'drive.google.com') {
    const id = seg[0] === 'file' && seg[1] === 'd' ? seg[2] : u.searchParams.get('id');
    return /^[\w-]{20,80}$/.test(id || '') ? { kind: 'frame', site: 'Google Drive', src: `https://drive.google.com/file/d/${id}/preview`, open: `https://drive.google.com/file/d/${id}/view` } : null;
  }
  return u.protocol === 'https:' && host.includes('.') && /\.(mp4|webm|m4v|mov)$/i.test(u.pathname) ? { kind: 'file', site: host, src: u.href, open: u.href } : null;
}
