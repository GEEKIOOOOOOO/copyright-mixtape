// Scroll verticale con rotella, trascinamento e inerzia, in righe di testo.

const FLING_GAIN  = 0.3;    // quanto della velocità del dito diventa inerzia
const FRICTION_60 = 0.92;   // attrito per frame a 60 fps, scalato su dt
const MIN_VELOCITY = 0.01;  // righe/s
const HOLD_MS     = 100;    // dito fermo più di così prima di sollevarlo: niente inerzia

export function createScroller() {
  return {
    offset: 0,      // righe, non arrotondato
    max: 0,
    velocity: 0,    // righe/s
    _lastY: null,   // px, null = nessun trascinamento
    _lastT: 0,

    // Riga da disegnare
    get row() { return Math.round(this.offset); },

    reset() {
      this.offset = 0;
      this.velocity = 0;
      this._lastY = null;
    },

    setMax(max) {
      this.max = Math.max(0, max);
      this.offset = this._clamp(this.offset);
    },

    scrollTo(offset) {
      this.velocity = 0;
      this.offset = this._clamp(offset);
    },

    // deltaY e unitPx (altezza di riga) in px
    wheel(deltaY, unitPx) {
      if (this.max <= 0) return;
      this.velocity = 0;
      this.offset = this._clamp(this.offset + deltaY / unitPx);
    },

    touchStart(y) {
      this._lastY = y;
      this._lastT = performance.now();
      this.velocity = 0;
    },

    touchMove(y, unitPx) {
      if (this._lastY === null || this.max <= 0) return;
      const deltaUnits = (this._lastY - y) / unitPx;
      this.offset = this._clamp(this.offset + deltaUnits);
      const now = performance.now();
      const dt = (now - this._lastT) / 1000;
      if (dt > 0) this.velocity = deltaUnits / dt * FLING_GAIN;
      this._lastY = y;
      this._lastT = now;
    },

    touchEnd() {
      if (performance.now() - this._lastT > HOLD_MS) this.velocity = 0;
      this._lastY = null;
    },

    update(dt) {
      if (this._lastY !== null) return;
      if (Math.abs(this.velocity) <= MIN_VELOCITY) { this.velocity = 0; return; }
      this.offset = this._clamp(this.offset + this.velocity * dt);
      this.velocity *= Math.pow(FRICTION_60, dt * 60);
    },

    _clamp(v) {
      return Math.max(0, Math.min(v, this.max));
    },
  };
}
