/**
 * Tests unitaires du proxy HLS (hors réseau).
 *
 * Vidzy/FSvid listent leurs sous-playlists sans la signature ?s=TOK&e=EXP ;
 * le lecteur du site la rajoute en JS, Stremio ne l'exécute pas. Le proxy
 * propage la query parente aux sous-playlists et segments et réécrit les URIs.
 */

const assert = require('assert');
const {
    validateUpstreamUrl,
    buildProxyUrl,
    rewritePlaylist,
} = require('../lib/hls-proxy');

let passed = 0;
let failed = 0;

function check(label, fn) {
    try {
        fn();
        passed++;
        console.log(`  ✓ ${label}`);
    } catch (err) {
        failed++;
        console.error(`  ✗ ${label} — ${err.message}`);
    }
}

console.log('\nHLS proxy rewriting\n===================\n');

const BASE = 'http://192.168.1.10:7000';
const REF = 'https://vidzy.org/embed-f97addca69ed.html';
const MASTER = 'https://u14.vidzy.org/hls/f97addca69ed/master.m3u8?s=TOK&e=EXP';

check('master : sous-playlist relative réécrite via le proxy avec la signature', () => {
    const out = rewritePlaylist('#EXTM3U\nv_src/index.m3u8\n', MASTER, REF, BASE);
    const line = out.split('\n')[1];
    assert(line.startsWith(`${BASE}/hls/playlist.m3u8?`), `proxy url attendue: ${line}`);
    const params = new URL(line).searchParams;
    assert.strictEqual(params.get('u'), 'https://u14.vidzy.org/hls/f97addca69ed/v_src/index.m3u8?s=TOK&e=EXP');
    assert.strictEqual(params.get('ref'), REF);
});

check('master : #EXT-X-MEDIA URI audio réécrite via le proxy', () => {
    const playlist = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",URI="a0/index.m3u8"\n';
    const out = rewritePlaylist(playlist, MASTER, REF, BASE);
    const m = out.match(/URI="([^"]+)"/);
    assert(m);
    const params = new URL(m[1]).searchParams;
    assert.strictEqual(params.get('u'), 'https://u14.vidzy.org/hls/f97addca69ed/a0/index.m3u8?s=TOK&e=EXP');
});

check('sous-playlist : segments absolus signés avec la query parente', () => {
    const child = 'https://u14.vidzy.org/hls/f97addca69ed/v_src/index.m3u8?s=TOK&e=EXP';
    const out = rewritePlaylist('#EXTM3U\nseg0000.ts\nseg0001.ts\n', child, REF, BASE);
    const lines = out.split('\n');
    assert.strictEqual(lines[1], 'https://u14.vidzy.org/hls/f97addca69ed/v_src/seg0000.ts?s=TOK&e=EXP');
    assert.strictEqual(lines[2], 'https://u14.vidzy.org/hls/f97addca69ed/v_src/seg0001.ts?s=TOK&e=EXP');
});

check('sous-playlist : sous-titres .vtt signés avec la query parente', () => {
    const child = 'https://u14.vidzy.org/hls/f97addca69ed/s0/index.m3u8?s=TOK&e=EXP';
    const out = rewritePlaylist('#EXTM3U\n#EXTINF:5218,\nsub.vtt\n', child, REF, BASE);
    assert.strictEqual(out.split('\n')[2], 'https://u14.vidzy.org/hls/f97addca69ed/s0/sub.vtt?s=TOK&e=EXP');
});

check('voe/uqload : URI absolue déjà signée non modifiée ni dupliquée', () => {
    const child = 'https://cdn.tld/hls2/abc/master.m3u8?t=T&s=S&e=14400';
    const line = 'index-v1.m3u8?t=T&s=S&e=14400';
    const out = rewritePlaylist(`#EXTM3U\n${line}\n`, child, REF, BASE);
    const proxied = out.split('\n')[1];
    const params = new URL(proxied).searchParams;
    assert.strictEqual(params.get('u'), 'https://cdn.tld/hls2/abc/index-v1.m3u8?t=T&s=S&e=14400');
    assert.strictEqual((params.get('u').match(/s=/g) || []).length, 1);
});

check('ne touche pas data: ni les lignes vides', () => {
    const out = rewritePlaylist('#EXTM3U\n#EXT-X-KEY:METHOD=NONE\n\n', MASTER, REF, BASE);
    assert.strictEqual(out, '#EXTM3U\n#EXT-X-KEY:METHOD=NONE\n\n');
});

check('validateUpstreamUrl rejette file:, localhost, IP privées', () => {
    assert.strictEqual(validateUpstreamUrl('file:///etc/passwd'), null);
    assert.strictEqual(validateUpstreamUrl('http://localhost:7000/x'), null);
    assert.strictEqual(validateUpstreamUrl('http://127.0.0.1/x'), null);
    assert.strictEqual(validateUpstreamUrl('http://192.168.1.1/x'), null);
    assert.strictEqual(validateUpstreamUrl('http://10.0.0.1/x'), null);
    assert.strictEqual(validateUpstreamUrl('http://172.16.0.1/x'), null);
    assert(validateUpstreamUrl('https://u14.vidzy.org/hls/x/master.m3u8'));
});

const variantUris = (out) => out.split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => new URL(new URL(l).searchParams.get('u')).pathname.split('/').slice(-2)[0]);

check('audio séparé + plusieurs qualités : seule la meilleure reste, audio et sous-titres conservés', () => {
    const variants = [
        '#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=9999999,BANDWIDTH=900000,AUDIO="aud"\nv_sd/index.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=2652532,AUDIO="aud"\nv_src/index.m3u8',
    ];
    const media = '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="VF",URI="a0/index.m3u8"\n'
        + '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="VO",URI="a1/index.m3u8"\n'
        + '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Francais",URI="s0/index.m3u8"\n';
    for (const order of [variants, [...variants].reverse()]) {
        const out = rewritePlaylist(`#EXTM3U\n${media}${order.join('\n')}\n`, MASTER, REF, BASE);
        assert.deepStrictEqual(variantUris(out), ['v_src']);
        assert.strictEqual((out.match(/#EXT-X-STREAM-INF/g) || []).length, 1);
        assert.strictEqual((out.match(/#EXT-X-MEDIA/g) || []).length, 3);
    }
});

check('audio intégré : toutes les qualités sont conservées', () => {
    const out = rewritePlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nlow/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2\nhigh/index.m3u8\n', MASTER, REF, BASE);
    assert.deepStrictEqual(variantUris(out), ['low', 'high']);
});

check('buildProxyUrl sans referer', () => {
    const url = buildProxyUrl('https://cdn.tld/a/master.m3u8?s=1', '', BASE);
    assert(url.startsWith(`${BASE}/hls/playlist.m3u8?`));
    const params = new URL(url).searchParams;
    assert.strictEqual(params.get('u'), 'https://cdn.tld/a/master.m3u8?s=1');
    assert.strictEqual(params.get('ref'), null);
});

console.log(`\n  ${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
