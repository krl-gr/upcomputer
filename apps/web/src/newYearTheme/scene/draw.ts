/* Small drawing helpers shared by the New Year scenes. */

export const TAU = Math.PI * 2;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const smooth = (t: number) => t * t * (3 - 2 * t);

/** Seeded, so a scene looks the same every time it opens. */
export function rng(start: number): () => number {
  let seed = start;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Noise = (x: number, y: number, octaves?: number) => number;

/** Smooth value noise from 0 to 1. */
export function makeNoise(seed: number): Noise {
  const random = rng(seed);
  const points = new Float32Array(4096).map(() => random());
  const at = (x: number, y: number) => points[((x & 63) + ((y & 63) << 6)) & 4095]!;
  const layer = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smooth(x - xi);
    const v = smooth(y - yi);
    return lerp(
      lerp(at(xi, yi), at(xi + 1, yi), u),
      lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u),
      v,
    );
  };
  return (x, y, octaves = 1) => {
    let sum = 0;
    let weight = 0;
    for (let octave = 0; octave < octaves; octave++) {
      const amplitude = 0.5 ** octave;
      const frequency = 2.03 ** octave;
      sum += layer(x * frequency, y * frequency) * amplitude;
      weight += amplitude;
    }
    return sum / weight;
  };
}

/** A canvas that takes scene units and holds `px` pixels per unit. */
export function sceneCanvas(width: number, height: number, px: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * px);
  canvas.height = Math.ceil(height * px);
  const context = canvas.getContext("2d")!;
  context.scale(px, px);
  return { canvas, context };
}

export type GradientStops = ReadonlyArray<readonly [offset: number, color: string]>;

/** A soft round sprite for snow, glow and smoke. */
export function softDot(size: number, stops: GradientStops): HTMLCanvasElement {
  const { canvas, context } = sceneCanvas(size, size, 1);
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvas;
}

export function layer(host: HTMLElement, css: string): HTMLDivElement {
  const element = document.createElement("div");
  element.style.cssText = `position:absolute;${css}`;
  host.append(element);
  return element;
}

const tileUrl = (size: number, paint: (pixels: ImageData) => void): string => {
  const { canvas, context } = sceneCanvas(size, size, 1);
  const pixels = context.createImageData(size, size);
  paint(pixels);
  context.putImageData(pixels, 0, 0);
  return canvas.toDataURL();
};

const grainTiles = new Map<number, string>();

/** Film grain and paper tooth; one tile per pixel density. */
export function grainTile(density: 1 | 2): string {
  const known = grainTiles.get(density);
  if (known !== undefined) return known;
  const size = 640;
  const random = rng(91);
  const fine = new Float32Array(size * size).map(() => random() + random() + random() - 1.5);
  // The soft half is a box blur, run along rows and then columns.
  const blurred = (source: Float32Array, stepX: number, stepY: number) =>
    source.map((_, index) => {
      const x = index % size;
      const y = Math.floor(index / size);
      let sum = 0;
      for (let offset = -density; offset <= density; offset++) {
        const column = (x + offset * stepX + size) % size;
        const row = (y + offset * stepY + size) % size;
        sum += source[row * size + column]!;
      }
      return sum;
    });
  const soft = blurred(blurred(fine, 1, 0), 0, 1);
  const url = tileUrl(size, ({ data }) => {
    for (let index = 0; index < fine.length; index++) {
      const value = 128 + (fine[index]! * 0.62 + (soft[index]! / (density * 2 + 1)) * 0.52) * 96;
      data.set([value, value, value * 0.99, 255], index * 4);
    }
  });
  grainTiles.set(density, url);
  return url;
}

let stillNoise: string | undefined;

/** Fine still noise for the chat, which hides the color steps where the picture fades out. */
export function stillNoiseTile(): string {
  stillNoise ??= tileUrl(256, ({ data }) => {
    const random = rng(77);
    for (let index = 0; index < data.length; index += 4) {
      const value = random() + random() - 1;
      const tone = value > 0 ? 255 : 0;
      data.set([tone, tone, tone, Math.round(Math.abs(value) * (value > 0 ? 40 : 7))], index);
    }
  });
  return stillNoise;
}
