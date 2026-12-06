// Avvio e input. p5 è in global mode (p5.min.js in index.html): gli hook vanno su window.

import { FONT_SIZE, RETRO } from './config.js';
import { useAsciiFont } from './fonts.js';
import { navigate } from './navigation.js';
import { RetroScreen, retroText } from './retro.js';
import { Home } from './pages/home.js';
import { Crediti, Lyrics, Manifesto } from './pages/text.js';
import { Mixtape } from './pages/mixtape.js';

// Per data-page dei link dell'header
const PAGES = { home: Home, manifesto: Manifesto, mixtape: Mixtape, crediti: Crediti, lyrics: Lyrics };

const App = {
  state: null,      // pagina a riposo o transizione: riceve update, draw e input
  page: Home,       // cambia a fine transizione
  angle: 0,         // rotazione dei modelli, rad
  gfx: null,        // buffer WEBGL nascosto
  lum: null,        // luminanza per cella
  cols: 0, rows: 0, cellW: 0, cellH: 0,   // griglia ASCII
  headerBottom: 0,  // px, il contenuto sta sotto

  setState(state, opts) {
    this.state = state;
    state.enter?.(this, opts);
  },
};

function setup() {
  createCanvas(windowWidth, windowHeight);
  App.gfx = createGraphics(width, height, WEBGL);
  App.gfx.pixelDensity(1);

  textAlign(LEFT, TOP);
  noStroke();

  refreshGrid();
  App.setState(Home);

  // Niente ricaricamento: la musica continua. Con i tasti modificatori decide il browser.
  for (const link of document.querySelectorAll('[data-page]')) {
    link.addEventListener('click', e => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      closeSubmenus();
      const page = navigate(App, PAGES[link.dataset.page]);
      if (page) markActiveLink(page);
    });
  }
  setupSubmenus();
  retroNav();
}

// Col mouse il sottomenu si apre in CSS (hover); il click sulla voce lo apre e chiude.
function setupSubmenus() {
  for (const toggle of document.querySelectorAll('.nav-toggle')) {
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      closeSubmenus();
      toggle.setAttribute('aria-expanded', String(open));
    });
  }
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('.nav-group')) closeSubmenus();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeSubmenus();
  });
}

function closeSubmenus() {
  for (const toggle of document.querySelectorAll('.nav-toggle')) {
    toggle.setAttribute('aria-expanded', 'false');
  }
}

function markActiveLink(page) {
  for (const link of document.querySelectorAll('.header-nav [data-page]')) {
    if (PAGES[link.dataset.page] === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

// Da rifare quando cambia il corpo delle voci (@media di index.html).
function retroNav() {
  for (const item of document.querySelectorAll('.header-nav a, .nav-toggle')) {
    retroText(item, { selected: RETRO.SELECTED, hover: RETRO.HOVER });
  }
}

// La griglia si misura nel font ASCII, qualunque font abbia lasciato la pagina.
function refreshGrid() {
  useAsciiFont();
  App.cellW = textWidth('M');
  App.cellH = FONT_SIZE;
  App.cols  = floor(width / App.cellW);
  App.rows  = floor(height / App.cellH);
  const n = App.cols * App.rows;
  if (!App.lum || App.lum.length < n) App.lum = new Float32Array(n);
  App.headerBottom = document.querySelector('.site-header').getBoundingClientRect().bottom;
}

function draw() {
  // Limite: primo frame e ritorno da una scheda in background
  const dt = min(deltaTime, 100) / 1000;
  App.state.update(App, dt);
  RetroScreen.beginFrame();
  App.state.draw(App);
  RetroScreen.apply();
}

function windowResized() {
  // true = senza ridisegnare subito, prima di refreshGrid(): le pagine
  // metterebbero in cache il layout col vecchio headerBottom.
  resizeCanvas(windowWidth, windowHeight, true);
  App.gfx.resizeCanvas(width, height);
  textAlign(LEFT, TOP);
  refreshGrid();
  retroNav();
}

// L'input va allo stato corrente. Le transizioni non lo gestiscono.

// Esclude gli eventi nati sull'header.
function onCanvas(event) {
  return !event || !event.target || event.target.tagName === 'CANVAS';
}

function mousePressed(event) {
  if (!onCanvas(event)) return;
  if (event && event.button !== 0) return;
  App.state?.onClick?.(App, mouseX, mouseY);
}

function mouseWheel(event) {
  if (!App.state?.onWheel) return;
  // deltaMode 1 = in righe invece che in px
  App.state.onWheel(App, event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY);
  return false;
}

// La pagina restituisce true se usa il tasto: solo allora si blocca il default
// (lo spazio premerebbe il bottone dell'header col focus).
function keyPressed(event) {
  if (!event || event.ctrlKey || event.metaKey || event.altKey) return;
  if (App.state?.onKey?.(App, event.key)) return false;
}

// Tap = dito sollevato senza essersi mosso; altrimenti è uno swipe.
// Sollevare il dito è anche il gesto che sblocca l'audio sui telefoni.
const TAP_SLOP_PX = 10;
const touch = { active: false, x0: 0, y0: 0, x: 0, y: 0 };

function touchStarted(event) {
  if (!onCanvas(event)) return;
  touch.active = true;
  touch.x0 = touch.x = mouseX;
  touch.y0 = touch.y = mouseY;
  App.state?.onTouchStart?.(App, mouseX, mouseY);
  return false;   // niente scroll, zoom né click emulato
}

function touchMoved() {
  if (!touch.active) return;
  touch.x = mouseX;
  touch.y = mouseY;
  App.state?.onTouchMove?.(App, mouseX, mouseY);
  return false;
}

function touchEnded() {
  // p5 1.9 dopo un tocco ignora per sempre i mousedown (flag touchstart mai
  // azzerato): su schermi touch con mouse il click sul canvas smetterebbe di funzionare.
  p5.instance.touchstart = false;

  if (!touch.active) return;
  touch.active = false;
  App.state?.onTouchEnd?.(App);
  const isTap = dist(touch.x0, touch.y0, touch.x, touch.y) < TAP_SLOP_PX;
  if (isTap) App.state?.onClick?.(App, touch.x0, touch.y0);
  return false;
}

window.setup         = setup;
window.draw          = draw;
window.windowResized = windowResized;
window.mousePressed  = mousePressed;
window.touchStarted  = touchStarted;
window.touchMoved    = touchMoved;
window.touchEnded    = touchEnded;
window.mouseWheel    = mouseWheel;
window.keyPressed    = keyPressed;
