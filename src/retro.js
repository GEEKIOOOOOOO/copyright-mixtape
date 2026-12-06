// Effetto "video compresso": l'immagine si rimpicciolisce, passa dal JPEG del browser e si riscala.

import { BG_COLOR, RETRO, textRetro } from './config.js';
import { jpeg, whiten } from './jpeg.js';

// Testo di un elemento HTML compresso, una versione per livello ({ nome: { SCALE, QUALITY } }),
// nelle variabili CSS --retro-<nome>. index.html le mostra come sfondo col testo vero trasparente.
export function retroText(el, levels) {
  const box = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const key = `${box.width}x${box.height}@${cs.fontSize}`;
  if (el.dataset.retro === key) return;
  el.dataset.retro = key;

  const range = document.createRange();
  range.selectNodeContents(el);
  const line = range.getBoundingClientRect();

  const versions = Object.entries(levels).map(([name, { SCALE, QUALITY }]) =>
    jpeg(textCanvas(el, cs, box, line, SCALE), QUALITY).then(bmp => {
      const url = whiten(bmp).toDataURL();
      bmp.close();
      return [name, url];
    }));

  // Una risposta superata da una richiesta più nuova si scarta; se fallisce si riprova al prossimo resize.
  Promise.all(versions).then(urls => {
    if (el.dataset.retro !== key) return;
    for (const [name, url] of urls) el.style.setProperty(`--retro-${name}`, `url(${url})`);
    el.classList.add('retro');
  }).catch(() => {
    if (el.dataset.retro === key) delete el.dataset.retro;
  });
}

// Il testo di el in un canvas a `scale`, nella stessa posizione (line = riquadro del testo).
function textCanvas(el, cs, box, line, scale) {
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(box.width * scale));
  small.height = Math.max(1, Math.round(box.height * scale));
  const ctx = small.getContext('2d');
  ctx.fillStyle = cs.getPropertyValue('--paper');
  ctx.fillRect(0, 0, small.width, small.height);
  ctx.scale(scale, scale);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  ctx.letterSpacing = cs.letterSpacing;
  ctx.fillStyle = cs.getPropertyValue('--ink');
  // Linea di base come nell'HTML: il testo occupa ascendente + discendente.
  const m = ctx.measureText(el.textContent);
  const asc = m.fontBoundingBoxAscent;
  const baseline = line.top - box.top + (line.height - asc - m.fontBoundingBoxDescent) / 2 + asc;
  ctx.fillText(el.textContent, line.left - box.left, baseline);
  return small;
}

function shrink(src, small, scale) {
  small.width = Math.max(1, Math.round(width * scale));
  small.height = Math.max(1, Math.round(height * scale));
  const ctx = small.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, small.width, small.height);
  return small;
}

function cover(ctx, img, op) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = op;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

// Tre livelli: ASCII (il canvas di p5), TESTI (textLayer) e NITIDO (sharpLayer, non compresso).
// ASCII e TESTI si comprimono insieme, coi loro parametri, e a schermo va l'ultima coppia
// pronta: i due livelli mostrano sempre lo stesso istante (niente testo mancante o doppio
// quando le lettere passano dalle particelle al testo). TESTI e NITIDO hanno fondo bianco
// e vanno sopra in 'multiply'. FPS compressioni al secondo: negli altri frame resta
// l'ultima coppia, e ASCII e TESTI non vanno disegnati (skipFrame).
let textMix = 0;   // per un frame: 0 = parametri ASCII, 1 = TEXT

// g: p5.Graphics creato alla prima richiesta. used: disegnato in questo frame.
const texts = { g: null, used: false };
const sharp = { g: null, used: false };

// Il livello, pulito alla prima richiesta del frame.
function claim(layer) {
  if (!layer.g) {
    layer.g = createGraphics(width, height);
    layer.g.pixelDensity(pixelDensity());
  } else if (layer.g.width !== width || layer.g.height !== height) {
    layer.g.resizeCanvas(width, height);
  }
  if (!layer.used) {
    layer.g.background(BG_COLOR);
    layer.used = true;
  }
  return layer.g;
}

const smallAscii = document.createElement('canvas');
const smallText = document.createElement('canvas');
let shown = null;     // { ascii, text }: ultima coppia compressa, text null se non c'erano testi
let jobs = 0;         // compressioni in corso
let capture = false;  // questo frame si comprime
let nextAt = 0;       // ms, prossima compressione
let hadText = false;  // l'ultima compressione aveva il livello TESTI: cadenza di TEXT

// Tolleranza sul ritmo dei frame: a 60 Hz con FPS 30 si comprime un frame su due.
const FRAME_SLACK_MS = 4;

// La compressione va nei worker, uno per livello (ASCII e TESTI in parallelo): sul thread
// principale Chrome codifica il JPEG solo quando il thread è libero (o dopo 1 s), e sui
// computer lenti l'immagine si fermava. Stesso encoder, stessi pixel.
// Senza OffscreenCanvas, o se un worker fallisce, qui come prima.
// Due compressioni in coda: il worker parte con la seconda appena finita la prima.
const WORKER_JOBS = 2;
const WORKER_TIMEOUT_MS = 2000;
let workers = null;
const replies = [[], []];   // per worker, le risposte attese in ordine

function stopWorkers() {
  workers?.forEach(w => w.terminate());
  workers = null;
  for (const queue of replies) {
    for (const reply of queue.splice(0)) reply({ error: 'worker' });
  }
}

if (RETRO.ALL && typeof OffscreenCanvas !== 'undefined') {
  try {
    workers = replies.map((queue, i) => {
      const w = new Worker(new URL('./retro-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => queue.shift()?.(data);
      w.onerror = stopWorkers;
      return w;
    });
  } catch {
    stopWorkers();
  }
}

// [{ canvas, quality }] -> Promise<[ImageBitmap]>
function encodeInWorkers(frames) {
  return Promise.all(frames.map(({ canvas, quality }, i) => createImageBitmap(canvas).then(bmp =>
    new Promise((resolve, reject) => {
      const w = workers?.[i];
      if (!w) {
        bmp.close();
        reject(new Error('worker'));
        return;
      }
      const timer = setTimeout(stopWorkers, WORKER_TIMEOUT_MS);
      replies[i].push(data => {
        clearTimeout(timer);
        if (data.error) { stopWorkers(); reject(new Error(data.error)); }
        else resolve(data.out);
      });
      w.postMessage({ bmp, quality }, [bmp]);
    }))));
}

// Senza worker: un canvas d'uscita per livello, riusato.
const outHere = [document.createElement('canvas'), document.createElement('canvas')];
function encodeHere(frames) {
  return Promise.all(frames.map(({ canvas, quality }, i) => jpeg(canvas, quality).then(bmp => {
    whiten(bmp, outHere[i]);
    bmp.close();
    return outHere[i];
  })));
}

// Una coppia più vecchia di quella a schermo si scarta.
let lastSeq = 0;
let shownSeq = 0;
function show(seq, ascii, text) {
  const stale = seq < shownSeq;
  const old = stale ? [ascii, text] : [shown?.ascii, shown?.text];
  const keep = stale ? [shown?.ascii, shown?.text] : [ascii, text];
  for (const img of old) {
    if (img && !keep.includes(img)) img.close?.();   // ImageBitmap dei worker
  }
  if (stale) return;
  shown = { ascii, text };
  shownSeq = seq;
}

function asciiParams(T) {
  return {
    SCALE:   lerp(RETRO.ASCII.SCALE, T.SCALE, textMix),
    QUALITY: lerp(RETRO.ASCII.QUALITY, T.QUALITY, textMix),
  };
}

export const RetroScreen = {
  // null se l'effetto non è su tutto il canvas: allora si disegna sul canvas.
  textLayer() {
    return RETRO.ALL ? claim(texts) : null;
  },

  sharpLayer() {
    return RETRO.ALL ? claim(sharp) : null;
  },

  // Nei morph da o verso un testo le lettere sono particelle (livello ASCII):
  // i parametri sfumano da ASCII a TEXT insieme al morph.
  setTextMix(mix) {
    textMix = mix;
  },

  // A inizio draw(): decide se questo frame si comprime.
  beginFrame() {
    const now = performance.now();
    const maxJobs = workers ? WORKER_JOBS : 1;
    capture = RETRO.ALL && jobs < maxJobs && now >= nextAt - FRAME_SLACK_MS;
    const fps = hadText ? RETRO.TEXT.FPS : RETRO.ASCII.FPS;
    if (capture) nextAt = Math.max(nextAt, now - FRAME_SLACK_MS) + 1000 / fps;
  },

  // true = il canvas e il livello TESTI di questo frame non arrivano a schermo
  // (resta l'ultima compressione): i disegni pesanti si possono saltare.
  skipFrame() {
    return RETRO.ALL && shown !== null && !capture;
  },

  // A fine draw()
  apply() {
    if (!RETRO.ALL) return;
    const ctx = drawingContext;

    if (capture) {
      jobs++;
      const seq = ++lastSeq;
      hadText = texts.used;
      const T = textRetro();
      const A = asciiParams(T);
      const frames = [{ canvas: shrink(ctx.canvas, smallAscii, A.SCALE), quality: A.QUALITY }];
      if (texts.used) frames.push({ canvas: shrink(texts.g.elt, smallText, T.SCALE), quality: T.QUALITY });
      (workers ? encodeInWorkers(frames) : encodeHere(frames))
        .then(([a, t]) => show(seq, a, t ?? null))
        .catch(() => {})
        .finally(() => { jobs--; });
    }

    // Nei primissimi frame, prima della prima coppia, resta il canvas nitido.
    if (shown) {
      cover(ctx, shown.ascii, 'copy');
      if (shown.text) cover(ctx, shown.text, 'multiply');
    } else if (texts.used) {
      cover(ctx, texts.g.elt, 'multiply');
    }

    if (sharp.used) cover(ctx, sharp.g.elt, 'multiply');
    texts.used = false;
    sharp.used = false;
    textMix = 0;
  },
};
