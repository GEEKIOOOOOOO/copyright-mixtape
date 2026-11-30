// Home: il © che gira.

import { SPIN_SPEED } from '../config.js';
import { drawModel, modelLayer } from '../ascii.js';
import { CopyrightModel } from '../model.js';

export const Home = {
  spins: true,

  update(app, dt) {
    app.angle += SPIN_SPEED * dt;
  },

  draw(app) {
    drawModel(app, CopyrightModel, app.angle);
  },

  layer(app) {
    return modelLayer(app, CopyrightModel, 0);
  },
};
