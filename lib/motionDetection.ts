import { decode } from 'jpeg-js';

/**
 * Tiny frame-differencing motion detector used to wake the kiosk screensaver
 * when someone walks up to the tablet.
 *
 * Frames are reduced to a coarse brightness grid (GRID_W x GRID_H) so the work
 * per frame is trivial, sensor noise averages out, and nothing resembling an
 * image is ever kept: only the previous grid of numbers lives in memory.
 */

export const GRID_W = 32;
export const GRID_H = 24;

/** Refuse to decode anything bigger than this — a full-res still would stall the JS thread. */
const MAX_DECODE_MEGAPIXELS = 2;

/** Samples per grid cell per axis; plenty to average out noise without touching every pixel. */
const SAMPLES_PER_CELL_AXIS = 4;

export type MotionOptions = {
  /** Brightness change (0–255, after removing overall brightness drift) for a cell to count as "moved". */
  cellDelta: number;
  /** Fraction of the grid that must have moved for a frame pair to count as motion. */
  minChangedFraction: number;
  /** Consecutive moving frame pairs required before reporting motion (filters one-off flickers). */
  consecutiveHits: number;
  /** Frames to ignore while the camera's auto-exposure settles. */
  warmupFrames: number;
};

export const DEFAULT_MOTION_OPTIONS: MotionOptions = {
  cellDelta: 16,
  minChangedFraction: 0.04,
  consecutiveHits: 2,
  warmupFrames: 2,
};

/**
 * Reduces raw pixel data to a GRID_W x GRID_H grid of mean luminance, with the
 * frame's overall mean subtracted. Removing the mean makes the comparison
 * immune to auto-exposure and room-lighting changes (including the screen's own
 * animation lighting the room), which shift every cell by about the same amount.
 */
export function lumaGridFromPixels(
  data: ArrayLike<number>,
  width: number,
  height: number,
  channels: 3 | 4
): Float32Array {
  const grid = new Float32Array(GRID_W * GRID_H);
  let total = 0;

  for (let gy = 0; gy < GRID_H; gy++) {
    const y0 = Math.floor((gy * height) / GRID_H);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / GRID_H));
    const yStep = Math.max(1, Math.floor((y1 - y0) / SAMPLES_PER_CELL_AXIS));

    for (let gx = 0; gx < GRID_W; gx++) {
      const x0 = Math.floor((gx * width) / GRID_W);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / GRID_W));
      const xStep = Math.max(1, Math.floor((x1 - x0) / SAMPLES_PER_CELL_AXIS));

      let sum = 0;
      let count = 0;
      for (let y = y0; y < y1 && y < height; y += yStep) {
        for (let x = x0; x < x1 && x < width; x += xStep) {
          const i = (y * width + x) * channels;
          sum += 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
          count++;
        }
      }

      const mean = count > 0 ? sum / count : 0;
      grid[gy * GRID_W + gx] = mean;
      total += mean;
    }
  }

  const overall = total / grid.length;
  for (let i = 0; i < grid.length; i++) grid[i] = (grid[i] ?? 0) - overall;
  return grid;
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Decodes a base64 JPEG (as returned by the camera) straight to a luminance
 * grid. Returns null if the frame can't be decoded or is unreasonably large.
 */
export function lumaGridFromJpegBase64(base64: string): Float32Array | null {
  try {
    const image = decode(base64ToBytes(base64), {
      useTArray: true,
      formatAsRGBA: false,
      maxResolutionInMP: MAX_DECODE_MEGAPIXELS,
    });
    return lumaGridFromPixels(image.data, image.width, image.height, 3);
  } catch {
    return null;
  }
}

/** Fraction of cells whose brightness changed by at least `cellDelta` between two grids. */
export function changedFraction(a: Float32Array, b: Float32Array, cellDelta: number): number {
  const length = Math.min(a.length, b.length);
  if (length === 0) return 0;
  let changed = 0;
  for (let i = 0; i < length; i++) {
    if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) >= cellDelta) changed++;
  }
  return changed / length;
}

/**
 * Smallest picture size (by pixel count) from a list like ["1920x1080", "176x144"].
 * Android lists the sizes a camera supports; we want the cheapest one to decode.
 */
export function pickSmallestPictureSize(sizes: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestPixels = Infinity;
  for (const size of sizes) {
    const match = /^(\d+)\s*x\s*(\d+)$/i.exec(size.trim());
    if (!match) continue;
    const pixels = Number(match[1]) * Number(match[2]);
    // Anything under ~QQVGA is too coarse to see a person in.
    if (pixels >= 120 * 90 && pixels < bestPixels) {
      best = size.trim();
      bestPixels = pixels;
    }
  }
  return best;
}

export class MotionDetector {
  private readonly options: MotionOptions;
  private previous: Float32Array | null = null;
  private framesSeen = 0;
  private hits = 0;

  constructor(options: Partial<MotionOptions> = {}) {
    this.options = { ...DEFAULT_MOTION_OPTIONS, ...options };
  }

  /** Feed the next frame. Returns true once enough consecutive frames show movement. */
  push(grid: Float32Array): boolean {
    const previous = this.previous;
    this.previous = grid;
    this.framesSeen++;

    if (previous === null || this.framesSeen <= this.options.warmupFrames) {
      return false;
    }

    const fraction = changedFraction(previous, grid, this.options.cellDelta);
    this.hits = fraction >= this.options.minChangedFraction ? this.hits + 1 : 0;
    return this.hits >= this.options.consecutiveHits;
  }

  reset(): void {
    this.previous = null;
    this.framesSeen = 0;
    this.hits = 0;
  }
}
