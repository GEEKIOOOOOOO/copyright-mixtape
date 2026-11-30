// Transizioni tra pagine: [Align] -> Morph -> pagina d'arrivo.
//
// Una pagina (src/pages/) espone:
//   update(app, dt), draw(app)
//   onClick, onWheel, onTouchStart/Move/End, onKey   opzionali; onKey restituisce true se usa il tasto
//   layer(app)        livello di glifi attuale (particles.js): partenza o arrivo del morph
//   spins             ha un modello che gira (app.angle): prima del morph si raddrizza
//   isText            il livello è testo: nel morph l'effetto retro passa ai parametri dei testi
//   drawUI?(app, a)   interfaccia che sfuma nel morph (a = alpha, 0-255)
//   prepare?(app)     sta per diventare l'arrivo
//   leave?(app)       sta per essere lasciata

import { ANIM, BG_COLOR } from './config.js';
import { Particles, easeInOutCubic } from './particles.js';
import { Home } from './pages/home.js';
import { RetroScreen } from './retro.js';

// Porta il modello al multiplo di 2π più vicino, aspetta HOLD_DURATION, poi then().
const Align = {
  enter(app, { page, then }) {
    this.page = page;
    this.then = then;
    this.t = 0;
    this.from = app.angle;
    this.to = Math.round(app.angle / TWO_PI) * TWO_PI;
  },
  update(app, dt) {
    this.t += dt;
    app.angle = lerp(this.from, this.to, easeInOutCubic(Math.min(this.t / ANIM.ALIGN_DURATION, 1)));
    if (this.t >= ANIM.ALIGN_DURATION + ANIM.HOLD_DURATION) this.then();
  },
  draw(app) {
    this.page.draw(app);
  },
};

const Morph = {
  enter(app, { from, to, fromLayer, toLayer }) {
    this.from = from;
    this.to = to;
    this.t = 0;
    Particles.spawn(fromLayer);
    Particles.assignTargets(toLayer);
  },
  progress() {
    return Math.min(this.t / ANIM.MORPH_DURATION, 1);
  },
  update(app, dt) {
    this.t += dt;
    Particles.updateMorph(easeInOutCubic(this.progress()));
    if (this.t >= ANIM.MORPH_DURATION) {
      app.angle = 0;   // dopo Align è un multiplo di 2π
      app.page = this.to;
      app.setState(this.to);
    }
  },
  draw(app) {
    const u = this.progress();
    const eased = easeInOutCubic(u);
    RetroScreen.setTextMix(lerp(this.from.isText ? 1 : 0, this.to.isText ? 1 : 0, eased));
    background(BG_COLOR);
    Particles.draw(eased);
    this.from.drawUI?.(app, (1 - u) * 255);
    this.to.drawUI?.(app, u * 255);
  },
};

// Ripremere la pagina aperta riporta alla home.
// Restituisce la pagina d'arrivo, o null se non parte niente.
export function navigate(app, page) {
  if (app.state !== app.page) return null;   // transizione in corso
  const from = app.page;
  const to = page === from ? Home : page;
  if (to === from) return null;

  // Prima dei livelli: Particles serve anche al morph dell'icona del player.
  from.leave?.(app);
  const start = () => {
    to.prepare?.(app);
    // Ogni livello sovrascrive app.lum: prima la partenza, poi l'arrivo.
    const fromLayer = from.layer(app);
    const toLayer = to.layer(app);
    app.setState(Morph, { from, to, fromLayer, toLayer });
  };
  if (from.spins) app.setState(Align, { page: from, then: start });
  else start();
  return to;
}
