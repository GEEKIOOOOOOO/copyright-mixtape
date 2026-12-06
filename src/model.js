// Modelli 3D: { render(pg, angle) } disegna nel buffer WEBGL pg, appena azzerato, bianco su nero, a modelSize().

import { LIGHTS, modelSize } from './config.js';

// Una luce non supera 255: la key si somma 3 volte. p5 usa al massimo 5 luci direzionali.
function applyStudioLights(pg) {
  const { KEY, FILL, AMB, DIFFUSE, SPECULAR, SHININESS } = LIGHTS;
  pg.ambientLight(AMB);
  for (let i = 0; i < 3; i++) pg.directionalLight(KEY, KEY, KEY, -0.4, -0.6, -0.6);
  for (let i = 0; i < 2; i++) pg.directionalLight(FILL, FILL, FILL, 0.5, 0.4, 0.4);
  pg.fill(DIFFUSE);
  pg.specularMaterial(SPECULAR);
  pg.shininess(SHININESS);
}

// drawGeometry disegna in un riquadro di `units` unità, scalato a modelSize().
function makeModel(units, drawGeometry) {
  return {
    render(pg, angle) {
      pg.background(0);
      pg.noStroke();
      applyStudioLights(pg);
      pg.scale(modelSize() / units);
      pg.rotateY(angle);
      drawGeometry(pg);
    },
  };
}

// ©, in unità del modello
const RING_R    = 230;
const RING_TUBE = 30;
const C_R       = 126;
const C_TUBE    = 27;
const C_GAP     = 80;   // apertura della C, gradi

// La C si costruisce una volta: rifarla vertice per vertice a ogni frame pesava.
// buildGeometry fissa il fill corrente (DIFFUSE, da applyStudioLights).
let cGeometry = null;

export const CopyrightModel = makeModel(2 * (RING_R + RING_TUBE), pg => {
  pg.torus(RING_R, RING_TUBE, 60, 28);
  cGeometry ??= pg.buildGeometry(() => {
    arcTube(pg, C_R, C_TUBE, radians(C_GAP / 2), radians(360 - C_GAP / 2), 64, 24);
  });
  pg.model(cGeometry);
});

// Icone del player. ICON_R = centro -> punta del triangolo: il raggio usato da layout e click.
const ICON_UNITS = 400;
const ICON_R     = 90;
export function iconRadius() {
  return modelSize() * ICON_R / ICON_UNITS;
}

export const PlayModel = makeModel(ICON_UNITS, pg => drawSharpTriangle(pg, ICON_R, 10));

export const PauseModel = makeModel(ICON_UNITS, pg => {
  for (const x of [-25, 25]) {
    pg.push();
    pg.translate(x, 0, 0);
    pg.box(25, 110, 15);
    pg.pop();
  }
});

// Tubo lungo un arco nel piano XY (la C).
function arcTube(pg, R, r, a0, a1, arcSteps, tubeSteps) {
  for (let i = 0; i < arcSteps; i++) {
    const t0 = lerp(a0, a1, i / arcSteps);
    const t1 = lerp(a0, a1, (i + 1) / arcSteps);
    pg.beginShape(TRIANGLE_STRIP);
    for (let j = 0; j <= tubeSteps; j++) {
      const phi = (j / tubeSteps) * TWO_PI;
      tubeVertex(pg, R, r, t0, phi);
      tubeVertex(pg, R, r, t1, phi);
    }
    pg.endShape();
  }
  endCap(pg, R, r, a0, tubeSteps, -1);
  endCap(pg, R, r, a1, tubeSteps, +1);
}

function tubeVertex(pg, R, r, theta, phi) {
  const cphi = cos(phi), sphi = sin(phi);
  const ct = cos(theta), st = sin(theta);
  pg.normal(cphi * ct, cphi * st, sphi);
  pg.vertex((R + r * cphi) * ct, (R + r * cphi) * st, r * sphi);
}

function endCap(pg, R, r, theta, tubeSteps, dir) {
  const ct = cos(theta), st = sin(theta);
  const nx = -st * dir, ny = ct * dir;
  pg.beginShape(TRIANGLE_FAN);
  pg.normal(nx, ny, 0);
  pg.vertex(R * ct, R * st, 0);
  for (let j = 0; j <= tubeSteps; j++) {
    const phi = (j / tubeSteps) * TWO_PI;
    const cphi = cos(phi), sphi = sin(phi);
    pg.normal(nx, ny, 0);
    pg.vertex((R + r * cphi) * ct, (R + r * cphi) * st, r * sphi);
  }
  pg.endShape();
}

// Prisma triangolare, punta a destra, normali piatte (non deve sembrare tondo).
function drawSharpTriangle(pg, R, depth) {
  const p1 = [R, 0];
  const p2 = [-R/2, R * Math.sqrt(3)/2];
  const p3 = [-R/2, -R * Math.sqrt(3)/2];

  pg.beginShape(TRIANGLES);
  pg.normal(0, 0, 1);
  pg.vertex(p1[0], p1[1], depth);
  pg.vertex(p2[0], p2[1], depth);
  pg.vertex(p3[0], p3[1], depth);
  pg.endShape();

  pg.beginShape(TRIANGLES);
  pg.normal(0, 0, -1);
  pg.vertex(p1[0], p1[1], -depth);
  pg.vertex(p3[0], p3[1], -depth);
  pg.vertex(p2[0], p2[1], -depth);
  pg.endShape();

  drawQuad(pg, p1, p2, depth);
  drawQuad(pg, p2, p3, depth);
  drawQuad(pg, p3, p1, depth);
}

function drawQuad(pg, a, b, depth) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.sqrt(dx*dx + dy*dy);
  const nx = dy / len;
  const ny = -dx / len;

  pg.beginShape(TRIANGLES);
  pg.normal(nx, ny, 0);
  pg.vertex(a[0], a[1], depth);
  pg.vertex(b[0], b[1], depth);
  pg.vertex(b[0], b[1], -depth);

  pg.vertex(a[0], a[1], depth);
  pg.vertex(b[0], b[1], -depth);
  pg.vertex(a[0], a[1], -depth);
  pg.endShape();
}
