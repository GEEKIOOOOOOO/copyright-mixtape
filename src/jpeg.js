// JPEG del browser e correzione del bianco. Senza DOM né p5: lo usa anche retro-worker.js.

// Promise<ImageBitmap>. Il canvas viene fotografato al momento della chiamata.
export function jpeg(canvas, quality) {
  if (canvas.convertToBlob) {   // OffscreenCanvas
    return canvas.convertToBlob({ type: 'image/jpeg', quality }).then(blob => createImageBitmap(blob));
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) { reject(new Error('toBlob')); return; }
      createImageBitmap(blob).then(resolve, reject);
    }, 'image/jpeg', quality);
  });
}

// Il JPEG sporca il bianco (fino a 245): sopra KNEE i toni salgono gradualmente a 255
// a WHITE_POINT, così il fondo resta uguale al resto della pagina.
const KNEE = 228;
const WHITE_POINT = 244;
const LEVELS = new Uint8ClampedArray(256).map((_, v) =>
  v <= KNEE ? v : KNEE + (v - KNEE) * (255 - KNEE) / (WHITE_POINT - KNEE));

// Disegna img (opaca) in out (canvas o OffscreenCanvas, creato se manca) e ne corregge il bianco.
export function whiten(img, out = document.createElement('canvas')) {
  // Riassegnare le misure rialloca il canvas: solo se cambiano.
  if (out.width !== img.width || out.height !== img.height) {
    out.width = img.width;
    out.height = img.height;
  }
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, out.width, out.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    px[i] = LEVELS[px[i]];
    px[i + 1] = LEVELS[px[i + 1]];
    px[i + 2] = LEVELS[px[i + 2]];
  }
  ctx.putImageData(data, 0, 0);
  return out;
}
