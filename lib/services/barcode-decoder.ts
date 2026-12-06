// Moteur de décodage : ZXing-C++ compilé en WebAssembly (zxing-wasm), chargé à la demande.
// Le binaire est servi depuis /public : la CSP de l'application interdit le CDN par défaut.

import type { ReaderOptions } from 'zxing-wasm/reader';

/** Codes 1D rencontrés en commerce. Les codes 2D (QR…) sont exclus : plus rapides à analyser. */
export const READER_OPTIONS: ReaderOptions = {
  formats: ['Code128', 'EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code39', 'Code93', 'ITF', 'Codabar'],
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  maxNumberOfSymbols: 1,
  // Texte brut : identique aux chiffres stockés sur le produit
  textMode: 'Plain',
};

const MAX_FRAME_WIDTH = 1280;

let readerPromise: Promise<typeof import('zxing-wasm/reader')['readBarcodes']> | null = null;

/** Charge le moteur une seule fois et renvoie `readBarcodes`. */
export function loadBarcodeReader() {
  if (!readerPromise) {
    readerPromise = import('zxing-wasm/reader').then((zxing) => {
      zxing.prepareZXingModule({
        overrides: {
          locateFile: (path: string, prefix: string) =>
            path.endsWith('.wasm') ? '/zxing_reader.wasm' : prefix + path,
        },
      });
      return zxing.readBarcodes;
    });
  }
  return readerPromise;
}

/** Extrait la frame courante de la vidéo, ramenée à 1280 px de large au maximum. */
export function grabVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): ImageData | null {
  if (!video.videoWidth || !video.videoHeight) return null;

  const scale = Math.min(1, MAX_FRAME_WIDTH / video.videoWidth);
  const width = Math.round(video.videoWidth * scale);
  const height = Math.round(video.videoHeight * scale);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(video, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

/** Décode les codes 1D d'une image et renvoie le premier texte valide, ou null. */
export async function decodeFrame(imageData: ImageData): Promise<string | null> {
  const readBarcodes = await loadBarcodeReader();
  const results = await readBarcodes(imageData, READER_OPTIONS);
  const first = results.find((result) => result.isValid && result.text);
  return first ? first.text : null;
}