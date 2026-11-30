import { defineConfig } from 'vite';
import { audioMeta } from './audio-meta.js';
import { AUDIO_DIR } from './src/config.js';

export default defineConfig({
  base: './',   // percorsi relativi: funziona su qualsiasi dominio
  plugins: [audioMeta(AUDIO_DIR)],
});
