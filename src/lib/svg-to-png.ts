import { initWasm, Resvg } from '@resvg/resvg-wasm';
// @ts-ignore
import wasm from './resvg.wasm';

let initialized = false;

export async function svgToPng(svg: string): Promise<Uint8Array> {
  if (!initialized) {
    try {
      await initWasm(wasm);
      initialized = true;
    } catch (error) {
      console.error('Failed to initialize resvg WASM:', error);
      throw error;
    }
  }

  try {
    const resvg = new Resvg(svg, {
      fitTo: {
        mode: 'original',
      },
    });
    const pngData = resvg.render();
    const pngBuffer = pngData.asPng();
    return pngBuffer;
  } catch (error) {
    console.error('SVG to PNG conversion failed:', error);
    throw error;
  }
}
