// Modelli 3D in ASCII: render nel buffer WEBGL (app.gfx) -> luminanza per cella (app.lum) -> glifi.

import { ASCII, ASCII_FONT, BG_COLOR, CHAR_COLOR, FONT_SIZE } from './config.js';
import { useAsciiFont } from './fonts.js';
import { RetroScreen } from './retro.js';

const {
  RAMP, BLACK_LEVEL, WHITE_LEVEL, GAMMA,
  EDGE_THRESHOLD, EDGE_MIN_LUM, EDGE_BG_MAX,
} = ASCII;

// Posizione: spostamento dal centro dello schermo (px) e scala.
const CENTER = { dx: 0, dy: 0, scale: 1 };

function renderModel(app, model, angle, place) {
  // Un buffer WEBGL non azzera da sé matrice e luci tra un frame e l'altro.
  app.gfx.reset();
  app.gfx.translate(place.dx, place.dy, 0);
  app.gfx.scale(place.scale);
  model.render(app.gfx, angle);

  app.gfx.loadPixels();
  sampleLuminance(app.gfx, app.cols, app.rows, app.cellW, app.cellH, app.lum);
}

export function drawModel(app, model, angle, place = CENTER) {
  if (RetroScreen.skipFrame()) return;
  renderModel(app, model, angle, place);
  background(BG_COLOR);
  fill(CHAR_COLOR);
  useAsciiFont();
  drawGrid(app.lum, app.cols, app.rows, app.cellH);
}

// Livello di glifi (particles.js). Sovrascrive app.lum.
export function modelLayer(app, model, angle, place = CENTER) {
  renderModel(app, model, angle, place);
  return {
    cells: gridToCells(app.lum, app.cols, app.rows, app.cellW, app.cellH),
    cellW: app.cellW,
    cellH: app.cellH,
    font: ASCII_FONT,
    size: FONT_SIZE,
  };
}

// Media di 2x2 campioni per cella.
function sampleLuminance(gfx, cols, rows, cellW, cellH, out) {
  const d  = gfx.pixelDensity();
  const pw = gfx.width * d;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const px = floor((c + (sx + 0.5) / 2) * cellW);
          const py = floor((r + (sy + 0.5) / 2) * cellH);
          const idx = 4 * ((py * d) * pw + px * d);
          sum += gfx.pixels[idx];   // scena in grigi: basta il rosso
        }
      }
      out[r * cols + c] = sum * 0.25;
    }
  }
}

// Contorno verso lo sfondo -> glifo-linea; altrimenti rampa tonale.
function charAt(lum, c, r, cols, rows) {
  const i = r * cols + c;
  const b = lum[i];

  if (b > EDGE_MIN_LUM && r > 0 && c > 0 && r < rows - 1 && c < cols - 1) {
    const tl = lum[i - cols - 1], tc = lum[i - cols], tr = lum[i - cols + 1];
    const ml = lum[i - 1],                            mr = lum[i + 1];
    const bl = lum[i + cols - 1], bc = lum[i + cols], br = lum[i + cols + 1];
    const minNb = Math.min(tl, tc, tr, ml, mr, bl, bc, br);
    if (minNb < EDGE_BG_MAX) {
      const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      if (gx * gx + gy * gy > EDGE_THRESHOLD * EDGE_THRESHOLD) {
        return edgeGlyph(gx, gy);
      }
    }
  }

  let t = constrain((b / 255 - BLACK_LEVEL) / (WHITE_LEVEL - BLACK_LEVEL), 0, 1);
  t = pow(t, GAMMA);
  return RAMP.charAt(constrain(floor(t * RAMP.length), 0, RAMP.length - 1));
}

// Una riga alla volta: molto più veloce di un text() per cella.
function drawGrid(lum, cols, rows, cellH) {
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      line += charAt(lum, c, r, cols, rows);
    }
    text(line, 0, r * cellH);
  }
}

function gridToCells(lum, cols, rows, cellW, cellH) {
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = charAt(lum, c, r, cols, rows);
      if (ch !== ' ') cells.push({ x: c * cellW, y: r * cellH, char: ch });
    }
  }
  return cells;
}

// La linea è perpendicolare al gradiente.
function edgeGlyph(gx, gy) {
  let a = atan2(gy, gx);
  if (a < 0) a += PI;
  const deg = degrees(a);
  if (deg < 22.5 || deg >= 157.5) return '|';
  if (deg < 67.5)                 return '/';
  if (deg < 112.5)                return '-';
  return '\\';
}
