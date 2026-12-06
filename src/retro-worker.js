// Compressione di un livello di retro.js fuori dal thread principale.
// Riceve { bmp, quality }, risponde { out: ImageBitmap } o { error }, in ordine di arrivo.

import { jpeg, whiten } from './jpeg.js';

const src = new OffscreenCanvas(1, 1);
const out = new OffscreenCanvas(1, 1);

async function encode({ bmp, quality }) {
  try {
    if (src.width !== bmp.width || src.height !== bmp.height) {
      src.width = bmp.width;
      src.height = bmp.height;
    }
    const ctx = src.getContext('2d');
    ctx.clearRect(0, 0, src.width, src.height);
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = await jpeg(src, quality);
    whiten(img, out);
    img.close();
    const result = out.transferToImageBitmap();
    postMessage({ out: result }, [result]);
  } catch (err) {
    postMessage({ error: String(err) });
  }
}

// Una alla volta: i canvas sono condivisi.
let queue = Promise.resolve();
onmessage = ({ data }) => {
  queue = queue.then(() => encode(data));
};
