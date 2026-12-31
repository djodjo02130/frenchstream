const nodeFetch = require('node-fetch');
const { HEADERS } = require('./utils');
const { getRequestBaseUrl } = require('./request-context');

const UPSTREAM_TIMEOUT = 10000;

function isPrivateHost(host) {
    const h = host.toLowerCase().replace(/^\[|\]$/g, '');
    if (h === 'localhost' || h === '0.0.0.0' || h === '::1') return true;
    if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)) return true;
    if (/^169\.254\./.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
    return false;
}

/**
 * Validate an upstream URL passed to the HLS proxy.
 * Rejects non-http(s) schemes and local/private targets (SSRF guard).
 */
function validateUpstreamUrl(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    let url;
    try {
        url = new URL(raw);
    } catch {
        return null;
    }
    if (!/^https?:$/i.test(url.protocol)) return null;
    if (!url.hostname || isPrivateHost(url.hostname)) return null;
    if (url.username || url.password) return null;
    return url;
}

function isPlaylistUrl(url) {
    const path = url.pathname.toLowerCase();
    return path.endsWith('.m3u8') || path.endsWith('.m3u') || path.includes('.m3u8');
}

function mergeMissingQuery(childUrl, parentUrl) {
    if (!parentUrl.search) return;
    for (const [key, value] of parentUrl.searchParams) {
        if (!childUrl.searchParams.has(key)) childUrl.searchParams.set(key, value);
    }
}

function buildProxyUrl(upstreamUrl, referer, addonBaseUrl) {
    const base = String(addonBaseUrl).replace(/\/+$/, '');
    const params = new URLSearchParams();
    params.set('u', upstreamUrl);
    if (referer) params.set('ref', referer);
    return `${base}/hls/playlist.m3u8?${params.toString()}`;
}

function rewriteUri(rawUri, parentUrl, referer, addonBaseUrl) {
    const trimmed = String(rawUri || '').trim();
    if (!trimmed || /^data:/i.test(trimmed)) return rawUri;

    let abs;
    try {
        abs = new URL(trimmed, parentUrl.href);
    } catch {
        return rawUri;
    }
    if (!/^https?:$/i.test(abs.protocol)) return rawUri;

    // Vidzy's player signs every /hls/ request in JS (videojs.Vhs.xhr.beforeRequest).
    // Without that JS, relative child playlists/segments lose ?s=TOK&e=EXP → 403.
    // Propagate missing query params from the parent playlist down to its children.
    mergeMissingQuery(abs, parentUrl);

    if (isPlaylistUrl(abs)) {
        return buildProxyUrl(abs.href, referer, addonBaseUrl);
    }
    return abs.href;
}

/**
 * mpv (Stremio desktop) exposes no audio track when several variants share an
 * external audio group. Keep only the highest-bandwidth variant in that case;
 * masters with muxed audio keep all their variants.
 */
function keepBestVariant(lines) {
    if (!lines.some((l) => /^#EXT-X-MEDIA:.*TYPE=AUDIO.*URI="/.test(l))) return lines;

    const variants = [];
    lines.forEach((line, start) => {
        if (!line.startsWith('#EXT-X-STREAM-INF:')) return;
        let end = start + 1;
        while (end < lines.length && (!lines[end].trim() || lines[end].startsWith('#'))) end++;
        const bandwidth = Number((line.match(/[:,]BANDWIDTH=(\d+)/) || [])[1]) || 0;
        variants.push({ start, end, bandwidth });
    });
    if (variants.length < 2) return lines;

    const best = variants.reduce((a, b) => (b.bandwidth > a.bandwidth ? b : a));
    return lines.filter((_, i) => !variants.some((v) => v !== best && i >= v.start && i <= v.end));
}

/**
 * Rewrite all URI references in an HLS playlist:
 * - sub-playlists -> our proxy endpoint (so their children get signed too)
 * - segments/subtitles/keys -> absolute upstream URLs with parent query propagated
 */
function rewritePlaylist(text, playlistUrl, referer, addonBaseUrl) {
    const parent = new URL(playlistUrl);
    return keepBestVariant(String(text).split(/\r?\n/)).map((line) => {
        if (!line) return line;
        if (line.startsWith('#')) {
            if (line.includes('URI="')) {
                return line.replace(/URI="([^"]*)"/g, (m, uri) => `URI="${rewriteUri(uri, parent, referer, addonBaseUrl)}"`);
            }
            return line;
        }
        if (/^\s*$/.test(line)) return line;
        return rewriteUri(line, parent, referer, addonBaseUrl);
    }).join('\n');
}

async function fetchPlaylist(upstreamUrl, referer) {
    const url = validateUpstreamUrl(upstreamUrl);
    if (!url) throw new Error('invalid upstream url');

    const headers = { ...HEADERS };
    if (referer && validateUpstreamUrl(referer)) headers.Referer = referer;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT);
    try {
        const resp = await nodeFetch(url.href, {
            headers,
            redirect: 'follow',
            signal: controller.signal,
        });
        const text = await resp.text();
        if (!resp.ok) throw new Error(`upstream HTTP ${resp.status}`);
        if (!text.trimStart().startsWith('#EXTM3U')) throw new Error('not a m3u8 playlist');
        return { text, finalUrl: resp.url || url.href };
    } finally {
        clearTimeout(timer);
    }
}

function createHlsRouter(express) {
    const router = express.Router();

    router.options('/playlist.m3u8', (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
        res.end();
    });

    router.get('/playlist.m3u8', async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        const upstream = typeof req.query.u === 'string' ? req.query.u : '';
        const referer = typeof req.query.ref === 'string' ? req.query.ref : '';
        const addonBaseUrl = getRequestBaseUrl() || `${req.protocol}://${req.get('host')}`;

        try {
            const { text, finalUrl } = await fetchPlaylist(upstream, referer);
            const rewritten = rewritePlaylist(text, finalUrl, referer, addonBaseUrl);
            res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
            res.setHeader('Cache-Control', 'no-store');
            res.send(rewritten);
        } catch (err) {
            console.error(`[HLS] ${String(upstream).slice(0, 120)}: ${err.message}`);
            res.status(502).type('text/plain').send('Bad Gateway');
        }
    });

    return router;
}

module.exports = {
    validateUpstreamUrl,
    isPlaylistUrl,
    mergeMissingQuery,
    buildProxyUrl,
    rewriteUri,
    rewritePlaylist,
    fetchPlaylist,
    createHlsRouter,
};
