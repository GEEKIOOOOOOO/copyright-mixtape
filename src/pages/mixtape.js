// Mixtape: icona play/pausa in ASCII, barra di avanzamento e tracklist.
// L'icona segue sempre l'audio: i click comandano solo il Player e update() avvia
// il morph quando icona e audio non coincidono (vale anche per fine mixtape e pause di sistema).

import { ANIM, BG_COLOR, CHAR_COLOR, PLAYER, RETRO, SPIN_SPEED } from '../config.js';
import { textMetrics, useAsciiFont, useTextFont } from '../fonts.js';
import { drawModel, modelLayer } from '../ascii.js';
import { PauseModel, PlayModel, iconRadius } from '../model.js';
import { Particles, easeInOutCubic } from '../particles.js';
import { Player } from '../player.js';
import { createScroller } from '../scroller.js';
import { RetroScreen } from '../retro.js';
import { jpeg, whiten } from '../jpeg.js';

const PROGRESS_COLS = 54;    // larghezza massima della barra, in caratteri ASCII
const PROGRESS_ROWS = 4;     // bordo, due righe di barra, bordo
const ICON_TOP      = 1.1;   // STACKED: spazio sopra il centro dell'icona, in raggi
const TOGGLE_KEY    = ' ';

// Tabella. Misure orizzontali in pitch (textMetrics in fonts.js).
const DOWNLOAD_ICON  = 'assets/logoDown.png';   // in public/
const DOWNLOAD_SCALE = 1.1;   // rispetto al corpo del testo
const COL_GAP        = 2;
const TITLE_MIN      = 16;    // titoli almeno così larghi, o niente layout affiancato
const NUM_LABEL      = '#';
const TITLE_LABEL    = 'title';
const DOWNLOAD_LABEL = 'download';

// Colonne dei metadati, in ordine. Una colonna c'è solo se i titoli restano larghi
// almeno minTitle: più è basso, più è importante. Sul telefono resta la durata.
const META = [
  { label: 'size',    minTitle: 20, value: t => `${(t.size / 1e6).toFixed(1).replace('.', ',')} MB` },
  { label: 'length',  minTitle: TITLE_MIN, value: t => formatTime(t.seconds) },
];

function formatTime(seconds) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// L'attributo download vale solo sullo stesso dominio, e va chiamato dentro il gesto dell'utente.
function downloadTrack(index) {
  const a = document.createElement('a');
  a.href = Player.url(index);
  a.download = Player.tracks[index].file;
  document.body.append(a);
  a.click();
  a.remove();
}

// Quando è pronta va rifatta anche la riga che suona (updatePlaying).
const downloadIcon = new Image();
downloadIcon.onload = () => { playing.key = ''; };
downloadIcon.src = `${import.meta.env.BASE_URL}${DOWNLOAD_ICON}`;

// Tronca con "…" alla larghezza maxW, col font corrente.
function fitText(str, maxW) {
  if (textWidth(str) <= maxW) return str;
  const chars = Array.from(str);
  for (let n = chars.length - 1; n > 0; n--) {
    const cut = chars.slice(0, n).join('').trimEnd() + '…';
    if (textWidth(cut) <= maxW) return cut;
  }
  return '…';
}

// r0 = raggio a dimensione piena. Area cliccabile del 25% più larga.
function makeIcon(cx, cy, r, r0) {
  return {
    cx, cy,
    hitR: 1.25 * r,
    place: { dx: cx - width / 2, dy: cy - height / 2, scale: r / r0 },
  };
}

function makeBar(grid, cx, topY, cols) {
  return {
    col: Math.floor(cx / grid.cellW) - Math.floor(cols / 2),
    row: Math.round(topY / grid.cellH),
    cols,
    cellW: grid.cellW,
    cellH: grid.cellH,
  };
}

// Misure che non dipendono dallo spazio (col font dei testi già impostato).
function measureTable(fontSize, pitch) {
  const tracks = Player.tracks;
  const widest = strs => Math.max(...strs.map(s => textWidth(s)));
  const numW = widest([NUM_LABEL, ...tracks.map((t, i) => `${i + 1}`)]);
  const dlW = textWidth(DOWNLOAD_LABEL);
  const gap = COL_GAP * pitch;
  return {
    dl: Math.round(fontSize * DOWNLOAD_SCALE),
    dlW, numW, gap, pitch,
    titleW: widest([TITLE_LABEL, ...tracks.map(t => t.title)]),
    meta: META.map(c => ({ ...c, w: widest([c.label, ...tracks.map(c.value)]) })),
    base: numW + gap + gap + dlW,   // numero e download con i loro spazi
  };
}

// Colonne in `avail` px da x0: numero, titolo, metadati (a destra), download.
// I titoli prendono lo spazio rimasto e, se serve, si troncano.
function fitTable(M, x0, avail) {
  const shown = new Set();
  let fixed = M.base;
  for (const c of [...M.meta].sort((a, b) => a.minTitle - b.minTitle)) {
    if (avail - (fixed + M.gap + c.w) < Math.min(M.titleW, c.minTitle * M.pitch)) break;
    shown.add(c);
    fixed += M.gap + c.w;
  }
  const titleW = Math.max(0, Math.min(M.titleW, avail - fixed));

  let x = x0;
  const numX = x;                x += M.numW + M.gap;
  const titleX = x;              x += titleW;
  const cols = [];
  for (const c of M.meta) {
    if (!shown.has(c)) continue;
    x += M.gap + c.w;
    cols.push({ label: c.label, value: c.value, right: x });
  }
  x += M.gap;
  const dlX = x;                 x += M.dlW;
  return { x: x0, right: x, numX, titleX, titleW, cols, dlX, dlCx: dlX + M.dlW / 2 };
}

const scroll = createScroller();

// Unica fonte della disposizione (disegno, click, scroll), in px; in cache per dimensione.
//  icon      { cx, cy, hitR, place }
//  table     colonne (fitTable) + headY, ruleY, top, bottom, cellH, lineH, fontSize, pitch, gap, dl, rows
//  progress  { col, row, cols, cellW, cellH }, nella griglia ASCII
let layoutCache = null;
let layoutKey = '';
function layout(app) {
  const key = `${width}x${height}@${app.cellW}`;
  if (layoutCache && layoutKey === key) return layoutCache;

  const { size: fontSize, cellH, pitch, marginX } = textMetrics(app);
  push();
  useTextFont(fontSize);
  const M = measureTable(fontSize, pitch);
  const lineH = 2 * cellH;   // una riga vuota tra le tracce
  const n = Player.tracks.length;
  const rowsH = (n - 1) * lineH + cellH;
  const tableH = lineH + rowsH;   // + intestazione

  // Dalla prima riga libera sotto l'header a una riga dal fondo
  const safeTop = Math.ceil((app.headerBottom + cellH) / cellH) * cellH;
  const bottom = height - cellH;
  const grid = { cellW: app.cellW, cellH: app.cellH };
  const barH = PROGRESS_ROWS * grid.cellH;
  const r0 = iconRadius();

  // SIDE: icona e barra restano dentro il margine destro e tra header e fondo,
  // rimpicciolendosi se serve. La tabella finisce TABLE_GAP prima di loro.
  const S = PLAYER.SIDE;
  const sideCx = width * S.ICON_X;
  const sideRoom = width - marginX - sideCx;
  const sideR = Math.min(r0, (bottom - safeTop - barH) / (1 + S.BAR_GAP), sideRoom);
  const sideBarCols = Math.min(PROGRESS_COLS, Math.floor(2 * sideRoom / grid.cellW));
  const sideLeft = sideCx - Math.max(sideR, sideBarCols * grid.cellW / 2);
  const sideWidth = sideLeft - S.TABLE_GAP * pitch - marginX;
  const fitsSide = sideWidth >= M.base + TITLE_MIN * pitch;
  const mode = (width > height && fitsSide && sideR >= r0 * 0.3) ? 'side' : 'stacked';

  let icon, progress, top, avail;
  if (mode === 'side') {
    const cy = constrain(height * S.ICON_Y, safeTop + sideR, bottom - S.BAR_GAP * sideR - barH);
    icon = makeIcon(sideCx, cy, sideR, r0);
    progress = makeBar(grid, sideCx, cy + S.BAR_GAP * sideR, sideBarCols);
    top = Math.max(safeTop, Math.floor((height - tableH) / 2 / cellH) * cellH);
    avail = sideWidth;
  } else {
    // STACKED: se il blocco non entra parte sotto l'header e le tracce scorrono.
    const C = PLAYER.STACKED;
    const r = Math.max(8, Math.min(r0, width * 0.2, (bottom - safeTop) * 0.12));
    const blockH = (ICON_TOP + C.BAR_GAP) * r + barH + (C.TABLE_GAP + 1) * cellH + tableH;
    const y0 = safeTop + Math.max(0, (bottom - safeTop - blockH) * C.BLOCK_Y);
    const cy = y0 + ICON_TOP * r;
    icon = makeIcon(width / 2, cy, r, r0);
    const barCols = Math.min(PROGRESS_COLS, Math.floor((width - 2 * marginX) / grid.cellW));
    progress = makeBar(grid, width / 2, cy + C.BAR_GAP * r, barCols);
    const barBottom = (progress.row + PROGRESS_ROWS) * grid.cellH;
    top = Math.ceil((barBottom + C.TABLE_GAP * cellH) / cellH) * cellH;
    avail = width - 2 * marginX;
  }

  const cols = fitTable(M, marginX, avail);
  const rows = Player.tracks.map((t, i) => ({
    num: `${i + 1}`,
    title: fitText(t.title, cols.titleW),
    meta: cols.cols.map(c => c.value(t)),
  }));
  pop();

  const table = {
    ...cols,
    headY: top,
    ruleY: Math.round(top + 1.5 * cellH) + 0.5,   // +0.5: linea di 1px nitida
    top: top + lineH,
    bottom, cellH, lineH, fontSize, pitch,
    gap: M.gap, dl: M.dl,
    rows,
  };
  scroll.setMax(Math.ceil(Math.max(0, rowsH - (bottom - table.top)) / cellH));

  layoutCache = { icon, table, progress };
  layoutKey = key;
  return layoutCache;
}

// Y della traccia i con lo scroll; null se fuori vista.
function lineY(L, i) {
  const T = L.table;
  const y = T.top + i * T.lineH - scroll.row * T.cellH;
  return (y >= T.top - 1 && y + T.cellH <= T.bottom + 1) ? y : null;
}

// Porta in vista la traccia attiva.
let shownIndex = -1;
function revealActive(app) {
  const T = layout(app).table;
  const first = Player.current * T.lineH / T.cellH;
  const viewRows = Math.floor((T.bottom - T.top) / T.cellH);
  if (first < scroll.row) scroll.scrollTo(first);
  else if (first + 1 > scroll.row + viewRows) scroll.scrollTo(first + 1 - viewRows);
  shownIndex = Player.current;
}

// { kind: 'track' | 'download', index }, { kind: 'seek', frac }, { kind: 'toggle' } o null.
function hitTest(L, x, y) {
  const T = L.table;
  if (x >= T.x - T.pitch && x < T.right + T.pitch) {
    const pad = (T.lineH - T.cellH) / 2;
    for (let i = 0; i < T.rows.length; i++) {
      const ly = lineY(L, i);
      if (ly === null || y < ly - pad || y >= ly + T.cellH + pad) continue;
      return { kind: x >= T.dlX - T.gap / 2 ? 'download' : 'track', index: i };
    }
  }

  const P = L.progress;
  const px = P.col * P.cellW, pw = P.cols * P.cellW;
  const py = P.row * P.cellH, ph = PROGRESS_ROWS * P.cellH;
  if (x >= px && x < px + pw && y >= py && y < py + ph) {
    return { kind: 'seek', frac: Math.max(0, Math.min(1, (x - px) / pw)) };
  }

  if (dist(x, y, L.icon.cx, L.icon.cy) <= L.icon.hitR) return { kind: 'toggle' };
  return null;
}

let shownCursor = null;
function setCursor(type) {
  if (type === shownCursor) return;
  cursor(type);
  shownCursor = type;
}

// La tabella va nel livello nitido; solo la traccia che suona ha l'effetto (RETRO.PLAYING).
// La sua riga si disegna in un buffer ridotto e si ricomprime solo quando cambia,
// anche in pausa: al play è già pronta.
const playing = {
  g: null,     // buffer della riga
  key: '',     // cosa c'è nel buffer: layout e traccia
  img: null,   // ultima compressione { bmp, key }
};

function drawRow(g, T, row, y) {
  g.text(row.num, T.numX, y);
  g.text(row.title, T.titleX, y);
  g.textAlign(RIGHT, TOP);
  row.meta.forEach((v, k) => g.text(v, T.cols[k].right, y));
  g.textAlign(LEFT, TOP);
  if (downloadIcon.complete && downloadIcon.naturalWidth) {
    g.drawingContext.drawImage(downloadIcon, T.dlCx - T.dl / 2, y + (T.cellH - T.dl) / 2, T.dl, T.dl);
  }
}

// Riquadro di una traccia: tutta la tabella e un'interlinea, con spazio per gli aloni del JPEG.
// pad = dal bordo alto al testo.
function rowBox(T) {
  const x = T.x - T.pitch;
  return { x, w: T.right + T.pitch - x, h: T.lineH, pad: (T.lineH - T.cellH) / 2 };
}

function updatePlaying(T) {
  const key = `${layoutKey}|${Player.current}`;
  if (key === playing.key) return;
  playing.key = key;

  const { SCALE, QUALITY } = RETRO.PLAYING;
  const box = rowBox(T);
  const w = Math.max(1, Math.ceil(box.w * SCALE));
  const h = Math.max(1, Math.ceil(box.h * SCALE));
  if (!playing.g || playing.g.width !== w || playing.g.height !== h) {
    playing.g?.remove();
    playing.g = createGraphics(w, h);
    playing.g.pixelDensity(1);
  }
  const g = playing.g;
  g.push();
  g.background(BG_COLOR);
  g.scale(SCALE);
  g.translate(-box.x, 0);
  useTextFont(T.fontSize, g);
  drawRow(g, T, T.rows[Player.current], box.pad);
  g.pop();

  // Una risposta superata da una riga più nuova si scarta.
  jpeg(g.elt, QUALITY).then(bmp => {
    if (playing.key === key) playing.img = { bmp: whiten(bmp), key };
    bmp.close();
  }).catch(() => {});
}

// Finché la compressione non è pronta, il buffer nitido. Il fondo bianco sparisce col 'multiply'.
function drawPlaying(g, T, y) {
  const box = rowBox(T);
  const ready = playing.img?.key === playing.key;
  const ctx = g.drawingContext;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(ready ? playing.img.bmp : playing.g.elt, box.x, y - box.pad, box.w, box.h);
  ctx.restore();
}

// alpha 0-255 per le dissolvenze
function drawTable(g, L, alpha) {
  const T = L.table;
  g.push();   // ripristina anche globalAlpha
  g.drawingContext.globalAlpha = alpha / 255;
  useTextFont(T.fontSize, g);

  g.text(NUM_LABEL, T.numX, T.headY);
  g.text(TITLE_LABEL, T.titleX, T.headY);
  g.textAlign(RIGHT, TOP);
  for (const col of T.cols) g.text(col.label, col.right, T.headY);
  g.textAlign(LEFT, TOP);
  g.text(DOWNLOAD_LABEL, T.dlX, T.headY);
  g.stroke(CHAR_COLOR);
  g.strokeWeight(1);
  g.line(T.x, T.ruleY, T.right, T.ruleY);
  g.noStroke();

  const now = Player.isPlaying ? Player.current : -1;
  for (let i = 0; i < T.rows.length; i++) {
    const y = lineY(L, i);
    if (y === null) continue;
    if (i === now) drawPlaying(g, T, y);
    else drawRow(g, T, T.rows[i], y);
  }
  g.pop();
}

let icon = PlayModel;
let iconMorph = null;   // { t, eased, to }

function finishIconMorph() {
  if (!iconMorph) return;
  icon = iconMorph.to;
  iconMorph = null;
}

export const Mixtape = {
  spins: true,

  prepare(app) {
    icon = Player.isPlaying ? PauseModel : PlayModel;
    iconMorph = null;
    revealActive(app);
  },

  // Particles serve al morph tra le pagine.
  leave() {
    finishIconMorph();
    setCursor(ARROW);
  },

  layer(app) {
    return modelLayer(app, icon, 0, layout(app).icon.place);
  },

  update(app, dt) {
    scroll.update(dt);
    if (shownIndex !== Player.current) revealActive(app);
    setCursor(hitTest(layout(app), mouseX, mouseY) ? HAND : ARROW);

    if (iconMorph) {
      // Angolo fermo durante il morph: la rotazione riparte da dove arrivano le particelle.
      iconMorph.t += dt;
      const u = Math.min(iconMorph.t / ANIM.MORPH_DURATION, 1);
      iconMorph.eased = easeInOutCubic(u);
      Particles.updateMorph(iconMorph.eased);
      if (u >= 1) finishIconMorph();
      return;
    }

    app.angle += SPIN_SPEED * dt;
    const wanted = Player.isPlaying ? PauseModel : PlayModel;
    if (icon !== wanted) {
      const place = layout(app).icon.place;
      Particles.spawn(modelLayer(app, icon, app.angle, place));
      Particles.assignTargets(modelLayer(app, wanted, app.angle, place));
      iconMorph = { t: 0, eased: 0, to: wanted };
    }
  },

  draw(app) {
    if (iconMorph) {
      background(BG_COLOR);
      Particles.draw(iconMorph.eased);
    } else {
      drawModel(app, icon, app.angle, layout(app).icon.place);
    }
    this.drawUI(app);
  },

  drawUI(app, alpha = 255) {
    const L = layout(app);
    if (alpha <= 0) return;

    updatePlaying(L.table);
    drawTable(RetroScreen.sharpLayer() ?? p5.instance, L, alpha);

    push();
    noStroke();
    useAsciiFont();
    fill(CHAR_COLOR, alpha);
    const P = L.progress;
    const thumb = Math.floor(Player.progress * (P.cols - 1));
    const edge = '-'.repeat(P.cols);
    const bar  = '@'.repeat(thumb) + '|' + '@'.repeat(P.cols - thumb - 1);
    const x = P.col * P.cellW;
    for (let r = 0; r < PROGRESS_ROWS; r++) {
      const isEdge = r === 0 || r === PROGRESS_ROWS - 1;
      text(isEdge ? edge : bar, x, (P.row + r) * P.cellH);
    }
    pop();
  },

  onClick(app, x, y) {
    const hit = hitTest(layout(app), x, y);
    if (!hit) return;
    if (hit.kind === 'track') Player.playTrack(hit.index);
    else if (hit.kind === 'download') downloadTrack(hit.index);
    else if (hit.kind === 'seek') Player.seek(hit.frac);
    else Player.toggle();
  },

  onKey(app, key) {
    if (key !== TOGGLE_KEY) return false;
    Player.toggle();
    return true;
  },

  onWheel(app, deltaY)    { scroll.wheel(deltaY, layout(app).table.cellH); },
  onTouchStart(app, x, y) { scroll.touchStart(y); },
  onTouchMove(app, x, y)  { scroll.touchMove(y, layout(app).table.cellH); },
  onTouchEnd()            { scroll.touchEnd(); },
};
