// Plugin di Vite: `import TRACKS from 'virtual:audio-meta'` dà la tracklist letta dagli mp3.
// Ordine dal tag TRCK, titolo da TIT2 (o dal nome del file), peso e durata dall'audio.
// [{ file: '© INTRO.mp3', title: '© INTRO', size, seconds }]

import { readdirSync, readFileSync } from 'node:fs';
import { join, parse, sep } from 'node:path';

const VIRTUAL_ID = 'virtual:audio-meta';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

// MPEG audio, Layer III
const BITRATES_KBPS = {
  mpeg1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  mpeg2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],   // anche MPEG-2.5
};
const SAMPLE_RATES = [44100, 48000, 32000];   // MPEG-1; MPEG-2 la metà, MPEG-2.5 un quarto

// Intero ID3v2 a 7 bit per byte
function syncsafe(buf, pos) {
  return (buf[pos] << 21) | (buf[pos + 1] << 14) | (buf[pos + 2] << 7) | buf[pos + 3];
}

const ID3_FRAMES = { TIT2: 'title', TRCK: 'track' };

// Primo byte = codifica: 0 latin1, 1 UTF-16 con BOM, 2 UTF-16BE, 3 UTF-8.
function frameText(data) {
  const enc = data[0];
  let body = data.subarray(1);
  let text;
  if (enc === 0) text = body.toString('latin1');
  else if (enc === 3) text = body.toString('utf8');
  else {
    let bigEndian = enc === 2;
    if (enc === 1 && body.length >= 2) {
      bigEndian = body[0] === 0xfe && body[1] === 0xff;
      body = body.subarray(2);
    }
    body = Buffer.from(body.subarray(0, body.length & ~1));   // copia: swap16 la modifica
    text = (bigEndian ? body.swap16() : body).toString('utf16le');
  }
  return text.split('\0')[0].trim();   // v2.4 separa più valori con \0
}

// { title, track } dal tag ID3v2.3/2.4 in testa, {} se non c'è.
function id3Tags(buf) {
  const tags = {};
  const version = buf[3];
  if (buf.toString('latin1', 0, 3) !== 'ID3' || version < 3) return tags;
  const end = 10 + syncsafe(buf, 6);
  let pos = 10;
  if (buf[5] & 0x40) pos += version === 4 ? syncsafe(buf, 10) : 4 + buf.readUInt32BE(10);   // header esteso
  while (pos + 10 <= end) {
    const id = buf.toString('latin1', pos, pos + 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;   // padding
    const size = version === 4 ? syncsafe(buf, pos + 4) : buf.readUInt32BE(pos + 4);
    if (ID3_FRAMES[id]) tags[ID3_FRAMES[id]] = frameText(buf.subarray(pos + 10, pos + 10 + size));
    pos += 10 + size;
  }
  return tags;
}

// { seconds } dal primo frame audio, o null.
function mp3Meta(buf) {
  // Salta il tag ID3v2 in testa (+10 col footer) e l'ID3v1 in coda.
  let pos = 0;
  if (buf.toString('latin1', 0, 3) === 'ID3') {
    pos = 10 + syncsafe(buf, 6) + (buf[5] & 0x10 ? 10 : 0);
  }
  const end = buf.toString('latin1', buf.length - 128, buf.length - 125) === 'TAG' ? buf.length - 128 : buf.length;

  for (; pos + 4 <= end; pos++) {
    if (buf[pos] !== 0xff || (buf[pos + 1] & 0xe0) !== 0xe0) continue;
    const version = (buf[pos + 1] >> 3) & 3;   // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
    const layer = (buf[pos + 1] >> 1) & 3;     // 1 = Layer III
    const rateIndex = buf[pos + 2] >> 4;
    const freqIndex = (buf[pos + 2] >> 2) & 3;
    if (version === 1 || layer !== 1 || rateIndex === 0 || rateIndex === 15 || freqIndex === 3) continue;

    const mpeg1 = version === 3;
    const kbps = BITRATES_KBPS[mpeg1 ? 'mpeg1' : 'mpeg2'][rateIndex];
    const sampleRate = SAMPLE_RATES[freqIndex] / (mpeg1 ? 1 : version === 2 ? 2 : 4);
    const samplesPerFrame = mpeg1 ? 1152 : 576;
    const mono = buf[pos + 3] >> 6 === 3;

    // Header Xing/Info dopo le side info: numero di frame, quindi durata esatta anche in VBR.
    const x = pos + 4 + (mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    const tag = buf.toString('latin1', x, x + 4);
    if ((tag === 'Xing' || tag === 'Info') && x + 12 <= end && (buf.readUInt32BE(x + 4) & 1)) {
      return { seconds: buf.readUInt32BE(x + 8) * samplesPerFrame / sampleRate };
    }
    return { seconds: (end - pos) * 8 / (kbps * 1000) };   // CBR
  }
  return null;
}

// dir: cartella degli mp3 in public/
export function audioMeta(dir) {
  let root = '';
  return {
    name: 'audio-meta',

    configResolved(config) {
      root = join(config.publicDir, dir);
    },

    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
    },

    load(id) {
      if (id !== RESOLVED_ID) return;
      const tracks = [];
      for (const file of readdirSync(root)) {
        if (!file.toLowerCase().endsWith('.mp3')) continue;
        const buf = readFileSync(join(root, file));
        const info = mp3Meta(buf);
        if (!info) {
          this.warn(`${file}: nessun frame mp3 valido, la traccia non c'è`);
          continue;
        }
        const tags = id3Tags(buf);
        const number = parseInt(tags.track, 10);   // "3" o "3/15"
        if (!(number > 0)) this.warn(`${file}: manca il numero traccia nei tag, va in fondo`);
        tracks.push({
          number: number > 0 ? number : Infinity,
          file,
          title: tags.title || parse(file).name,
          size: buf.length,
          ...info,
        });
      }

      // A pari numero (o senza), per nome del file
      tracks.sort((a, b) => (a.number - b.number) || a.file.localeCompare(b.file));
      tracks.forEach((t, i) => {
        if (i > 0 && t.number !== Infinity && t.number === tracks[i - 1].number) {
          this.warn(`${t.file}: numero traccia ${t.number} ripetuto`);
        }
      });
      return `export default ${JSON.stringify(tracks.map(({ number, ...t }) => t))};`;
    },

    // In dev, un mp3 aggiunto, cambiato o tolto ricarica la pagina.
    configureServer(server) {
      server.watcher.on('all', (event, file) => {
        if (!file.startsWith(root + sep) || !file.toLowerCase().endsWith('.mp3')) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (!mod) return;
        server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      });
    },
  };
}
