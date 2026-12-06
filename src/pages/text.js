// Pagine di testo (manifesto, crediti, lyrics), da un .txt di questa cartella.
//
// Formato del .txt:
//   - ogni riga va a capo; se è troppo larga, va a capo da sola
//   - una riga vuota separa paragrafi e strofe
//   - "# Titolo" apre una sezione: spazio sopra e una linea sotto

import { BG_COLOR, CHAR_COLOR } from '../config.js';
import { textFamily, textMetrics, useTextFont } from '../fonts.js';
import { createScroller } from '../scroller.js';
import { RetroScreen } from '../retro.js';
import MANIFESTO from './manifesto.txt?raw';
import CREDITI from './crediti.txt?raw';
import LYRICS from './lyrics.txt?raw';

const MARGIN_ROWS = 3;         // margine verticale, in righe
const PARA_GAP    = 1;         // righe vuote tra paragrafi
const TITLE_GAP   = 2;         // righe vuote prima di un titolo
const MIN_COLS    = 10;        // più stretto di così (in pitch) il testo non si impagina
const TITLE       = /^#\s+/;

// Righe non vuote: { text, title, gap }, gap = righe vuote prima.
function parse(raw) {
  const lines = [];
  let blank = false;
  for (const str of raw.split('\n')) {
    const text = str.trim();
    if (!text) {
      blank = true;
      continue;
    }
    const title = TITLE.test(text);
    const prev = lines[lines.length - 1];
    const gap = !prev || prev.title ? 0 : title ? TITLE_GAP : blank ? PARA_GAP : 0;
    lines.push({ text: title ? text.replace(TITLE, '') : text, title, gap });
    blank = false;
  }
  return lines;
}

// A capo sulla larghezza maxW, col font corrente; una parola troppo lunga si spezza.
function wrapLine(text, maxW, out) {
  let line = '';
  for (const word of text.split(/\s+/)) {
    const candidate = line ? line + ' ' + word : word;
    if (textWidth(candidate) <= maxW) {
      line = candidate;
      continue;
    }
    if (line) out.push(line);
    line = '';
    for (const ch of word) {
      if (line && textWidth(line + ch) > maxW) {
        out.push(line);
        line = '';
      }
      line += ch;
    }
  }
  if (line) out.push(line);
}

// Il font è proporzionale: la x di ogni glifo è la larghezza del testo che lo precede.
//   rows   [[{ dx, char }]], solo glifi non vuoti
//   rules  righe con la linea di un titolo
//   step   distanza minima tra due glifi vicini
function typeset(lines, m, maxW) {
  push();
  useTextFont(m.size);
  const strs = [];
  const rules = new Set();
  for (const line of lines) {
    for (let g = 0; g < line.gap; g++) strs.push('');
    wrapLine(line.text, maxW, strs);
    if (line.title) {
      rules.add(strs.length);
      strs.push('');
    }
  }
  let step = Infinity;
  const rows = strs.map(str => {
    const glyphs = [];
    let prefix = '';
    let prevDx = null;
    for (const ch of str) {
      if (ch !== ' ') {
        const dx = textWidth(prefix);
        if (prevDx !== null) step = Math.min(step, dx - prevDx);
        prevDx = dx;
        glyphs.push({ dx, char: ch });
      }
      prefix += ch;
    }
    return glyphs;
  });
  pop();
  return { rows, rules, step: Number.isFinite(step) ? step : m.pitch };
}

// Cosa si vede alla riga di scroll data: livello di glifi, linee dei titoli, righe da scorrere.
function layout(app, typesetAt, scrollRow) {
  const m = textMetrics(app);
  // Celle dello z-buffer più strette di step: due glifi non finiscono mai nella stessa.
  const layer = (cells, step) => ({
    cells,
    cellW: Math.max(1, step * 0.9),
    cellH: m.cellH,
    font: textFamily(),
    size: m.size,
  });
  const rules = { x0: m.marginX, x1: width - m.marginX, ys: [] };

  const maxW = width - 2 * m.marginX;
  const rows = Math.floor(height / m.cellH);
  const usableRows = rows - MARGIN_ROWS * 2;
  if (maxW < MIN_COLS * m.pitch || usableRows < 4) {
    return { layer: layer([], m.pitch), rules, maxScroll: 0 };
  }

  const set = typesetAt(m, maxW);
  const totalRows = set.rows.length;

  // Da una riga sotto l'header; in fondo restano MARGIN_ROWS righe a fine scroll.
  const topRow = Math.ceil((app.headerBottom + m.cellH) / m.cellH);
  const viewRows = rows - MARGIN_ROWS - topRow;

  // Se entra, centrato; altrimenti scorre.
  const startRow = totalRows <= viewRows
    ? Math.max(topRow, MARGIN_ROWS + Math.floor((usableRows - totalRows) / 2))
    : topRow - scrollRow;

  const cells = [];
  for (let r = 0; r < totalRows; r++) {
    const screenRow = startRow + r;
    if (screenRow < topRow || screenRow > rows) continue;
    const y = screenRow * m.cellH;
    for (const g of set.rows[r]) cells.push({ x: m.marginX + g.dx, y, char: g.char });
    if (set.rules.has(r)) rules.ys.push(Math.round(y + m.cellH / 2) + 0.5);   // +0.5: linea di 1px nitida
  }

  return { layer: layer(cells, set.step), rules, maxScroll: totalRows - viewRows };
}

function createTextPage(raw) {
  const lines = parse(raw);
  const scroll = createScroller();

  // L'impaginazione dipende solo da larghezza e corpo.
  let set = null;
  let setKey = '';
  function typesetAt(m, maxW) {
    const key = `${maxW}@${m.size}`;
    if (key !== setKey) {
      set = typeset(lines, m, maxW);
      setKey = key;
    }
    return set;
  }

  let view = null;
  let viewKey = '';
  function current(app) {
    const key = `${width}x${height}@${scroll.row}`;
    if (key !== viewKey) {
      view = layout(app, typesetAt, scroll.row);
      viewKey = key;
      scroll.setMax(view.maxScroll);
    }
    return view;
  }

  return {
    isText: true,

    layer(app) {
      return current(app).layer;
    },

    // Si arriva sempre all'inizio.
    prepare() {
      scroll.reset();
    },

    update(app, dt) {
      scroll.update(dt);
    },

    draw(app) {
      const { layer } = current(app);
      background(BG_COLOR);
      if (RetroScreen.skipFrame()) return;
      const g = RetroScreen.textLayer() ?? p5.instance;
      g.push();
      useTextFont(layer.size, g);
      for (const c of layer.cells) g.text(c.char, c.x, c.y);
      g.pop();
      this.drawUI(app);
    },

    // Linee dei titoli: non sono glifi, nei morph sfumano.
    drawUI(app, alpha = 255) {
      const { rules } = current(app);
      if (alpha <= 0 || rules.ys.length === 0) return;
      const g = RetroScreen.textLayer() ?? p5.instance;
      g.push();
      g.stroke(CHAR_COLOR, alpha);
      g.strokeWeight(1);
      for (const y of rules.ys) g.line(rules.x0, y, rules.x1, y);
      g.pop();
    },

    onWheel(app, deltaY)    { scroll.wheel(deltaY, current(app).layer.cellH); },
    onTouchStart(app, x, y) { scroll.touchStart(y); },
    onTouchMove(app, x, y)  { scroll.touchMove(y, current(app).layer.cellH); },
    onTouchEnd()            { scroll.touchEnd(); },
  };
}

export const Manifesto = createTextPage(MANIFESTO);
export const Crediti   = createTextPage(CREDITI);
export const Lyrics    = createTextPage(LYRICS);
