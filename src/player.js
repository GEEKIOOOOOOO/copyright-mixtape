// Audio del mixtape. Se suona lo dice solo audio.paused: niente flag paralleli
// (play rifiutato dal browser, pausa dalle cuffie o dal sistema).

import { AUDIO_DIR } from './config.js';
import TRACKS from 'virtual:audio-meta';   // [{ file, title, size, seconds }], in ordine

// encodeURI lascia la punteggiatura (il server di Vite non decodifica %2C), ma ? e # chiuderebbero il percorso.
function trackUrl(index) {
  const name = encodeURI(TRACKS[index].file).replace(/[?#]/g, encodeURIComponent);
  return `${import.meta.env.BASE_URL}${AUDIO_DIR}/${name}`;
}

// Nessun mp3 scaricato finché non si preme play.
const audio = new Audio();
audio.preload = 'none';
let loaded = -1;   // traccia nell'elemento audio

function load(index) {
  Player.current = index;
  loaded = index;
  audio.src = trackUrl(index);
}

export const Player = {
  tracks: TRACKS,
  current: 0,   // quella che suona o partirà col play
  url: trackUrl,

  get isPlaying() { return !audio.paused; },

  // 0-1; 0 finché la durata non è nota
  get progress() {
    return audio.duration ? Math.min(Math.max(audio.currentTime / audio.duration, 0), 1) : 0;
  },

  play() {
    if (loaded !== this.current) load(this.current);
    // AbortError = interrotto da un cambio traccia
    audio.play()?.catch(err => {
      if (err.name !== 'AbortError') console.warn('[player] play:', err.message);
    });
  },

  pause() { audio.pause(); },

  toggle() {
    if (this.isPlaying) this.pause();
    else this.play();
  },

  seek(frac) {
    if (audio.duration) audio.currentTime = frac * audio.duration;
  },

  playTrack(index) {
    load(index);
    this.play();
  },
};

// Dopo l'ultima traccia si ferma, pronto a ripartire dalla prima.
audio.addEventListener('ended', () => {
  const next = Player.current + 1;
  if (next < TRACKS.length) Player.playTrack(next);
  else load(0);
});
