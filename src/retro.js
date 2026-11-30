// Effetto "video compresso": l'immagine si rimpicciolisce, passa dal JPEG del browser e si riscala.

import { BG_COLOR, RETRO } from './config.js';

// Promise<ImageBitmap>. toBlob fotografa il canvas al momento della chiamata.
export function jpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) { reject(new Error('toBlob')); return; }
      createImageBitmap(blob).then(resolve, reject);
    }, 'image/jpeg', quality);
  });
}

// Il JPEG sporca il bianco (fino a 245): sopra KNEE i toni salgono gradualmente a 255
// a WHITE_POINT, così il fondo resta uguale al resto della pagina.
const KNEE = 228;
const WHITE_POINT = 244;
const LEVELS = new Uint8ClampedArray(256).map((_, v) =>
  v <= KNEE ? v : KNEE + (v - KNEE) * (255 - KNEE) / (WHITE_POINT - KNEE));

// Disegna img in out (creato se manca) e ne corregge il bianco.
export function whiten(img, out = document.createElement('canvas')) {
  out.width = img.width;
  out.height = img.height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, out.width, out.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    px[i] = LEVELS[px[i]];
    px[i + 1] = LEVELS[px[i + 1]];
    px[i + 2] = LEVELS[px[i + 2]];
  }
  ctx.putImageData(data, 0, 0);
  return out;
}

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
// e vanno sopra in 'multiply'. Una compressione alla volta: se è lenta, l'immagine scatta.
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
const outAscii = document.createElement('canvas');   // ultima coppia compressa
const outText = document.createElement('canvas');
let shown = null;    // { text }: c'è una coppia pronta
let busy = false;

function asciiParams() {
  return {
    SCALE:   lerp(RETRO.ASCII.SCALE, RETRO.TEXT.SCALE, textMix),
    QUALITY: lerp(RETRO.ASCII.QUALITY, RETRO.TEXT.QUALITY, textMix),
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

  // A fine draw()
  apply() {
    if (!RETRO.ALL) return;
    const ctx = drawingContext;

    if (!busy) {
      busy = true;
      const A = asciiParams();
      const T = RETRO.TEXT;
      const jobs = [jpeg(shrink(ctx.canvas, smallAscii, A.SCALE), A.QUALITY)];
      if (texts.used) jobs.push(jpeg(shrink(texts.g.elt, smallText, T.SCALE), T.QUALITY));
      Promise.all(jobs)
        .then(([a, t]) => {
          whiten(a, outAscii);
          a.close();
          if (t) { whiten(t, outText); t.close(); }
          shown = { text: Boolean(t) };
        })
        .catch(() => {})
        .finally(() => { busy = false; });
    }

    // Nei primissimi frame, prima della prima coppia, resta il canvas nitido.
    if (shown) {
      cover(ctx, outAscii, 'copy');
      if (shown.text) cover(ctx, outText, 'multiply');
    } else if (texts.used) {
      cover(ctx, texts.g.elt, 'multiply');
    }

    if (sharp.used) cover(ctx, sharp.g.elt, 'multiply');
    texts.used = false;
    sharp.used = false;
    textMix = 0;
  },
};
