// Parametri del sito. Le funzioni usano windowWidth/windowHeight: vanno chiamate dopo il setup.

// Cartella degli mp3 in public/. Titoli e ordine vengono dai tag (audio-meta.js).
export const AUDIO_DIR = 'assets/audio';

export const CHAR_COLOR = 26;    // #1a1a1a, come --ink in index.html
export const BG_COLOR   = 255;   // come --paper in index.html
export const SPIN_SPEED = 0.4;   // rad/s

// Sotto questa larghezza, layout da telefono. L'header ha un suo @media a 600px.
const COMPACT_MAX_WIDTH = 800;
function isCompact() {
  return windowWidth < COMPACT_MAX_WIDTH;
}

// Il font dei testi è --font-text in index.html; l'arte ASCII resta monospace.
export const ASCII_FONT = 'monospace';
export const FONT_SIZE  = 9;   // px, arte ASCII: più piccolo = più dettaglio

const TEXT_FONT_SIZE_DESKTOP = 20;
export function textFontSize() {
  if (!isCompact()) return TEXT_FONT_SIZE_DESKTOP;
  // 14px a 360px, +1px ogni 60px, tra 12 e il corpo desktop
  const size = Math.round(14 + (windowWidth - 360) / 60);
  return Math.min(TEXT_FONT_SIZE_DESKTOP, Math.max(12, size));
}

// Margine laterale dei testi, in celle
export function textMarginCols() {
  return isCompact() ? 2 : 4;
}

// Lato più lungo dei modelli 3D (©, icone), in px
const MODEL_SIZE_DESKTOP = 640;
const MODEL_SIZE_MOBILE  = 0.72;   // frazione del lato corto dello schermo
export function modelSize() {
  if (!isCompact()) return MODEL_SIZE_DESKTOP;
  return Math.min(windowWidth, windowHeight) * MODEL_SIZE_MOBILE;
}

// Player. SIDE: tabella a sinistra, icona e barra a destra. STACKED: tutto in colonna.
// Posizioni in frazioni dello schermo; BAR_GAP in raggi dell'icona, dal suo centro.
export const PLAYER = {
  SIDE: {
    ICON_X:    0.75,   // 0 = sinistra, 1 = destra
    ICON_Y:    0.5,    // 0 = alto, 1 = basso
    BAR_GAP:   1.1,
    TABLE_GAP: 10,     // caratteri tra la tabella e l'icona
  },
  STACKED: {
    BLOCK_Y:   0.4,    // 0 = sotto l'header, 1 = in fondo
    BAR_GAP:   1.1,
    TABLE_GAP: 5,      // righe tra la barra e la tabella
  },
};

// Effetto "video compresso" (retro.js). SCALE: risoluzione (1 = nitida). QUALITY: JPEG, 0-1.
// FPS (solo ASCII e TEXT): immagini compresse al secondo, la cadenza dell'effetto.
export const RETRO = {
  ALL: true,   // false = solo PLAYING, SELECTED e HOVER
  ASCII:    { SCALE: 1.2,  QUALITY: 0.25, FPS: 30 },   // ©, icone, barra, morph
  TEXT:     { SCALE: 0.9,  QUALITY: 0.27, FPS: 60 },   // pagine di testo
  TEXT_COMPACT: { SCALE: 0.95, QUALITY: 0.37 },        // pagine di testo, layout da telefono
  PLAYING:  { SCALE: 0.7,  QUALITY: 0.08 },   // traccia che suona
  SELECTED: { SCALE: 0.75, QUALITY: 0.1 },    // voce del menu della pagina aperta
  HOVER:    { SCALE: 0.55, QUALITY: 0.05 },   // voce del menu sotto il mouse
};

// SCALE e QUALITY delle pagine di testo. Da telefono il corpo è più piccolo ma i blocchi
// JPEG no: con gli stessi valori l'effetto peserebbe di più.
export function textRetro() {
  return isCompact() ? RETRO.TEXT_COMPACT : RETRO.TEXT;
}

// Arte ASCII (ascii.js)
export const ASCII = {
  RAMP: ' .:-=+*cvxznoaeJCQ0OZmwpdb#W&8%B@',   // dal più scuro al più chiaro
  BLACK_LEVEL: 0.05,   // sotto: spazio
  WHITE_LEVEL: 0.73,   // sopra: glifo più chiaro
  GAMMA:       0.8,    // < 1 espande i mezzi toni
  // Contorni (Sobel), disegnati con / \ | -
  EDGE_THRESHOLD: 220,   // gradiente minimo
  EDGE_MIN_LUM:   6,     // luminanza minima della cella
  EDGE_BG_MAX:    22,    // il vicino più scuro deve stare sotto: solo bordi verso lo sfondo
};

// Luci dei modelli (model.js)
export const LIGHTS = {
  KEY:       180,   // x3
  FILL:      50,    // x2
  AMB:       190,
  DIFFUSE:   210,
  SPECULAR:  140,
  SHININESS: 8,     // più basso = riflesso più largo
};

// Transizioni (navigation.js, particles.js). Durate in secondi.
export const ANIM = {
  ALIGN_DURATION: 0.45,   // raddrizzamento del modello
  HOLD_DURATION:  0.1,    // pausa prima del morph
  MORPH_DURATION: 1.3,
  CURL_STRENGTH:  0.15,   // curvatura delle traiettorie (0 = dritte)
  CHAR_CROSSFADE: 0.1,    // finestra attorno a metà morph in cui il glifo cambia
  // Casualità (0 = morph deterministico)
  TARGET_JITTER:  0.4,    // probabilità di scambiare il bersaglio con un vicino
  SWAP_WINDOW:    3,      // distanza massima dello scambio, in ranghi
  TIME_JITTER:    0.22,   // ritardo massimo di partenza, in frazione del morph
  PATH_WANDER:    1.1,    // ondeggiamento laterale, in celle
  CURL_JITTER:    0.6,    // variazione ± della curvatura
};
