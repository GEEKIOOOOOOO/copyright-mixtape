// Morph a particelle: ogni glifo della partenza vola su un glifo dell'arrivo.
//
// Livello: { cells: [{ x, y, char }], cellW, cellH, font, size }, in px, solo glifi non vuoti.
// cellW/cellH sono il passo della griglia (z-buffer e ampiezza del moto); font e size
// servono a disegnarne i glifi, così si può passare dall'ASCII ai testi.
//
// Partenza e arrivo si ordinano per angolo attorno al baricentro e si accoppiano per
// rango: i vicini restano vicini. Modi di una particella:
//   'morph'    coppia: vola e cambia glifo
//   'fadeout'  partenza in più: vola verso la forma e svanisce
//   'fadein'   arrivo in più: nasce da una partenza vicina e compare

import { ANIM, CHAR_COLOR } from './config.js';
import { RetroScreen } from './retro.js';

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Senza assignTargets il bersaglio è la posizione stessa: svanisce sul posto.
function makeParticle(x, y, char) {
  return {
    sx: x, sy: y,   // partenza
    x, y,
    charSrc: char,
    charDst: char,
    char,
    dst: false,     // mostra il glifo dell'arrivo (e il suo font)
    alpha: 255,
    mode: 'fadeout',
    tx: x, ty: y,   // bersaglio
    arcX: 0, arcY: 0,
    delay: 0,       // ritardo di partenza, in frazione del morph
    curlMul: 1,
    wanderX: 0, wanderY: 0,
    swapAt: 0.5,    // quando cambia glifo
  };
}

export const Particles = {
  list: [],
  from: null,
  to: null,

  spawn(from) {
    this.from = from;
    this.to = from;
    this.list = from.cells.map(cell => makeParticle(cell.x, cell.y, cell.char));
  },

  _fadeIn(x0, y0, t) {
    const p = makeParticle(x0, y0, t.char);
    p.dst = true;
    p.alpha = 0;
    p.mode = 'fadein';
    p.tx = t.x;
    p.ty = t.y;
    this._setMotion(p, t.x, t.y);
    return p;
  },

  // Arco e casualità verso il bersaglio (tx, ty).
  _setMotion(p, tx, ty) {
    const dx = tx - p.sx, dy = ty - p.sy;
    // Tutti gli archi curvano nello stesso verso: l'insieme ruota invece di incrociarsi.
    p.arcX = -dy * ANIM.CURL_STRENGTH;
    p.arcY =  dx * ANIM.CURL_STRENGTH;
    p.delay = Math.random() * ANIM.TIME_JITTER;
    p.curlMul = 1 + (Math.random() * 2 - 1) * ANIM.CURL_JITTER;
    // Ondeggiamento perpendicolare al moto, ad ampiezza assoluta: si muovono anche i glifi quasi fermi.
    const len = Math.hypot(dx, dy);
    let ux, uy;
    if (len > 1e-3) { ux = -dy / len; uy = dx / len; }
    else { const a = Math.random() * Math.PI * 2; ux = Math.cos(a); uy = Math.sin(a); }
    const avgCell = (this.from.cellW + this.from.cellH) / 2;
    const amp = (Math.random() * 2 - 1) * ANIM.PATH_WANDER * avgCell;
    p.wanderX = ux * amp;
    p.wanderY = uy * amp;
  },

  assignTargets(to) {
    this.to = to;
    const src = this.list;
    // Copie: il sort non deve toccare le celle, che le pagine di testo tengono in cache.
    const targets = to.cells.map(c => ({ x: c.x, y: c.y, char: c.char }));

    const N = src.length;
    const M = targets.length;
    if (M === 0) return;   // arrivo vuoto: la partenza svanisce sul posto
    if (N === 0) {         // partenza vuota: l'arrivo compare sul posto
      for (const t of targets) src.push(this._fadeIn(t.x, t.y, t));
      return;
    }

    let scx = 0, scy = 0;
    for (const p of src) { scx += p.sx; scy += p.sy; }
    scx /= N; scy /= N;
    let tcx = 0, tcy = 0;
    for (const t of targets) { tcx += t.x; tcy += t.y; }
    tcx /= M; tcy /= M;

    const sortByAngle = (items, gx, gy) => {
      for (const it of items) {
        const dx = it.x - gx, dy = it.y - gy;
        it._a = Math.atan2(dy, dx);
        it._r = dx * dx + dy * dy;
      }
      items.sort((p, q) => (p._a - q._a) || (p._r - q._r));
    };

    const srcOrder = src.map((p, i) => ({ x: p.sx, y: p.sy, i }));
    sortByAngle(srcOrder, scx, scy);
    sortByAngle(targets, tcx, tcy);

    // Coppie: K = min(N, M) ranghi distribuiti uniformemente su entrambi i lati.
    const K = Math.min(N, M);
    const usedSrc = new Uint8Array(N);
    const usedTgt = new Uint8Array(M);
    const denom = K > 1 ? K - 1 : 1;
    const movers = [];
    for (let k = 0; k < K; k++) {
      const si = srcOrder[Math.round(k * (N - 1) / denom)].i;
      const ti = Math.round(k * (M - 1) / denom);
      if (usedSrc[si] || usedTgt[ti]) continue;   // doppioni da arrotondamento
      usedSrc[si] = 1; usedTgt[ti] = 1;
      movers.push({ si, ti });
    }

    // Scambi di bersaglio tra vicini di rango: resta una permutazione, nessun buco.
    for (let idx = 0; idx < movers.length; idx++) {
      if (Math.random() >= ANIM.TARGET_JITTER) continue;
      const off = Math.round((Math.random() * 2 - 1) * ANIM.SWAP_WINDOW);
      const j = idx + off;
      if (j < 0 || j >= movers.length || j === idx) continue;
      const tmp = movers[idx].ti; movers[idx].ti = movers[j].ti; movers[j].ti = tmp;
    }

    for (let idx = 0; idx < movers.length; idx++) {
      const p = src[movers[idx].si];
      const t = targets[movers[idx].ti];
      p.mode = 'morph';
      p.tx = t.x; p.ty = t.y;
      p.charDst = t.char;
      this._setMotion(p, t.x, t.y);
      // Il cambio di glifo scorre lungo il rango, come un'onda.
      const kf = movers.length > 1 ? idx / (movers.length - 1) : 0.5;
      const jitter = (Math.random() * 2 - 1) * ANIM.CHAR_CROSSFADE * 0.5;
      p.swapAt = constrain((0.5 - ANIM.CHAR_CROSSFADE) + kf * 2 * ANIM.CHAR_CROSSFADE + jitter, 0.05, 0.95);
    }

    // Partenze in più (N > M): volano verso la forma e svaniscono.
    for (let o = 0; o < srcOrder.length; o++) {
      const i = srcOrder[o].i;
      if (usedSrc[i]) continue;
      const p = src[i];
      const t = targets[this._surjRank(o, N, M)];
      p.mode = 'fadeout';
      p.tx = t.x; p.ty = t.y;
      p.char = p.charSrc;
      this._setMotion(p, t.x, t.y);
    }

    // Arrivi in più (M > N): nascono da una partenza vicina di rango.
    for (let o = 0; o < targets.length; o++) {
      if (usedTgt[o]) continue;
      const t = targets[o];
      const origin = srcOrder[this._surjRank(o, M, N)];
      src.push(this._fadeIn(origin.x, origin.y, t));
    }
  },

  // Rango o su `big` elementi -> rango su `small`, distribuito uniformemente.
  _surjRank(o, big, small) {
    if (big <= 1) return 0;
    return constrain(Math.round(o * (small - 1) / (big - 1)), 0, small - 1);
  },

  // u = progresso 0-1, già con easing.
  updateMorph(u) {
    const FADE_LO = 0.5, FADE_HI = 0.9;
    for (const p of this.list) {
      const d = 1 - p.delay;
      const localU = d > 0 ? constrain((u - p.delay) / d, 0, 1) : 1;
      const lobe = 4 * localU * (1 - localU);   // 0 agli estremi, 1 a metà
      p.x = lerp(p.sx, p.tx, localU) + (p.arcX * p.curlMul + p.wanderX) * lobe;
      p.y = lerp(p.sy, p.ty, localU) + (p.arcY * p.curlMul + p.wanderY) * lobe;

      if (p.mode === 'morph') {
        p.alpha = 255;
        p.dst = localU >= p.swapAt;
        p.char = p.dst ? p.charDst : p.charSrc;
      } else if (p.mode === 'fadeout') {
        p.alpha = 255 * constrain((FADE_HI - localU) / (FADE_HI - FADE_LO), 0, 1);
      } else {
        p.alpha = 255 * constrain((localU - (1 - FADE_HI)) / (FADE_HI - FADE_LO), 0, 1);
      }
    }
  },

  // Un solo glifo per cella (il più opaco): l'inchiostro non si accumula.
  // Passo della griglia e corpo vanno da quelli della partenza a quelli dell'arrivo.
  draw(t) {
    if (RetroScreen.skipFrame()) return;
    const { from, to } = this;
    const cellW = lerp(from.cellW, to.cellW, t);
    const cellH = lerp(from.cellH, to.cellH, t);
    const size  = lerp(from.size,  to.size,  t);
    noStroke();

    const occ = new Map();
    for (const p of this.list) {
      if (p.alpha <= 1) continue;
      const key = Math.round(p.x / cellW) + ',' + Math.round(p.y / cellH);
      const cur = occ.get(key);
      if (!cur || p.alpha > cur.alpha) occ.set(key, p);
    }

    // Per font (partenza, poi arrivo): prima gli opachi con un solo fill, poi i trasparenti.
    for (const dst of [false, true]) {
      textFont(dst ? to.font : from.font, size);
      fill(CHAR_COLOR);
      for (const p of occ.values()) {
        if (p.dst === dst && p.alpha >= 254) text(p.char, p.x, p.y);
      }
      for (const p of occ.values()) {
        if (p.dst === dst && p.alpha < 254) {
          fill(CHAR_COLOR, p.alpha);
          text(p.char, p.x, p.y);
        }
      }
    }
  },
};
