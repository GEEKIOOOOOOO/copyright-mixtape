// Font del canvas: i testi usano --font-text di index.html, l'arte ASCII ASCII_FONT.

import { ASCII_FONT, CHAR_COLOR, FONT_SIZE, textFontSize, textMarginCols } from './config.js';

const TEXT_FONT_VAR = '--font-text';

const GENERIC = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui',
  'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded',
]);

// Se manca, il browser ripiega e la larghezza del testo di prova non cambia.
function isInstalled(ctx, family) {
  const PROBE = 'mmmmmmmmmmlli10WQ@&';
  return ['monospace', 'serif'].some(base => {
    ctx.font = `72px ${base}`;
    const fallbackW = ctx.measureText(PROBE).width;
    ctx.font = `72px "${family}", ${base}`;
    return ctx.measureText(PROBE).width !== fallbackW;
  });
}

// p5 accetta una sola famiglia (una lista CSS diventerebbe un nome inesistente):
// si prende la prima installata, la stessa che usa l'header.
let textFamilyCache = null;
export function textFamily() {
  if (textFamilyCache) return textFamilyCache;
  const list = getComputedStyle(document.documentElement).getPropertyValue(TEXT_FONT_VAR);
  const families = list.split(',')
    .map(f => f.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter(Boolean);
  if (families.length === 0) console.warn(`[fonts] ${TEXT_FONT_VAR} non definita in index.html`);
  const ctx = document.createElement('canvas').getContext('2d');
  textFamilyCache = families.find(f => GENERIC.has(f.toLowerCase()) || isInstalled(ctx, f)) || 'sans-serif';
  return textFamilyCache;
}

export function useAsciiFont() {
  textFont(ASCII_FONT, FONT_SIZE);
}

// Stile dei testi su g (il canvas o un livello).
export function useTextFont(size, g = p5.instance) {
  g.textFont(textFamily(), size);
  g.textAlign(LEFT, TOP);
  g.fill(CHAR_COLOR);
  g.noStroke();
}

// Metriche dei testi. pitch = passo della griglia ASCII al corpo del testo:
// misura margini e spazi, non i glifi (il font è proporzionale).
export function textMetrics(app) {
  const size = textFontSize();
  const pitch = app.cellW * size / FONT_SIZE;
  return { size, cellH: size, pitch, marginX: textMarginCols() * pitch };
}
