const ALLOWED_TIKTOK_HOSTS = new Set([
  'vt.tiktok.com',
  'vm.tiktok.com',
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
]);

export interface ResolvedTikTokVideo {
  videoId: string;
  embedUrl: string;
  cleanUrl: string;
}

function normalizeInputUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:www\.|m\.|vt\.|vm\.)?tiktok\.com\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function parseSafeTikTokUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password || parsed.port) return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_TIKTOK_HOSTS.has(host)) return null;
    parsed.protocol = 'https:';
    return parsed;
  } catch {
    return null;
  }
}

function extractTikTokVideo(parsed: URL): ResolvedTikTokVideo | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'tiktok.com' && host !== 'm.tiktok.com') return null;

  const parts = parsed.pathname.split('/').filter(Boolean);
  let videoId = '';
  let username = '';

  if (
    parts.length >= 3 &&
    parts[0].startsWith('@') &&
    parts[1].toLowerCase() === 'video' &&
    /^\d{10,25}$/.test(parts[2])
  ) {
    username = /^@[a-zA-Z0-9._-]{1,60}$/.test(parts[0]) ? parts[0] : '';
    videoId = parts[2];
  } else if (parts.length >= 2 && parts[0].toLowerCase() === 'v') {
    const candidate = parts[1].replace(/\.html$/i, '');
    if (/^\d{10,25}$/.test(candidate)) videoId = candidate;
  } else if (
    parts.length >= 3 &&
    ((parts[0].toLowerCase() === 'player' && parts[1].toLowerCase() === 'v1') ||
      (parts[0].toLowerCase() === 'embed' && parts[1].toLowerCase() === 'v2')) &&
    /^\d{10,25}$/.test(parts[2])
  ) {
    videoId = parts[2];
  }

  if (!videoId) return null;

  return {
    videoId,
    embedUrl: `https://www.tiktok.com/player/v1/${videoId}?autoplay=0&controls=1&description=1&music_info=1&rel=0`,
    cleanUrl: username
      ? `https://www.tiktok.com/${username}/video/${videoId}`
      : `https://www.tiktok.com/video/${videoId}`,
  };
}

export async function resolveTikTokUrl(rawUrl: string): Promise<ResolvedTikTokVideo | null> {
  const initial = parseSafeTikTokUrl(normalizeInputUrl(rawUrl));
  if (!initial) return null;

  const direct = extractTikTokVideo(initial);
  if (direct) return direct;

  let current = initial;
  const maxHops = 5;

  for (let hop = 0; hop < maxHops; hop++) {
    let nextLocation: string | null = null;

    for (const method of ['HEAD', 'GET'] as const) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(current.toString(), {
          method,
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; BinaAquatikSC/1.0)',
            Accept: 'text/html,application/xhtml+xml',
          },
        });
        const location = res.headers.get('location');
        if (res.body) {
          res.body.cancel().catch(() => {});
        }
        if (location) {
          nextLocation = location;
          break;
        }
        if (res.status >= 200 && res.status < 300) {
          break;
        }
      } catch {
        if (method === 'GET') return null;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!nextLocation) return null;

    let resolvedNext: URL;
    try {
      resolvedNext = new URL(nextLocation, current.toString());
    } catch {
      return null;
    }

    const safeNext = parseSafeTikTokUrl(resolvedNext.toString());
    if (!safeNext) return null;

    const extracted = extractTikTokVideo(safeNext);
    if (extracted) return extracted;

    current = safeNext;
  }

  return null;
}
