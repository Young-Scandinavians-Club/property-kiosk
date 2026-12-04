import { encode } from 'jpeg-js';

import {
  GRID_H,
  GRID_W,
  MotionDetector,
  changedFraction,
  lumaGridFromJpegBase64,
  lumaGridFromPixels,
  pickSmallestPictureSize,
} from '@/lib/motionDetection';

const W = 64;
const H = 48;

/** Flat grey RGB frame, optionally with a bright rectangle ("a person") at the given spot. */
function frame(
  background: number,
  box?: { x: number; y: number; w: number; h: number; value: number }
): Uint8Array {
  const data = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inBox =
        box && x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h ? true : false;
      const v = inBox ? box!.value : background;
      const i = (y * W + x) * 3;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
  }
  return data;
}

const grid = (data: Uint8Array) => lumaGridFromPixels(data, W, H, 3);

describe('lumaGridFromPixels', () => {
  it('produces a fixed-size grid centred on zero', () => {
    const g = grid(frame(100, { x: 0, y: 0, w: 32, h: 24, value: 220 }));
    expect(g).toHaveLength(GRID_W * GRID_H);
    const mean = g.reduce((a, b) => a + b, 0) / g.length;
    expect(Math.abs(mean)).toBeLessThan(0.01);
  });

  it('copes with frames smaller than the grid', () => {
    const tiny = new Uint8Array(4 * 4 * 4).fill(128);
    expect(lumaGridFromPixels(tiny, 4, 4, 4)).toHaveLength(GRID_W * GRID_H);
  });
});

describe('MotionDetector', () => {
  const still = () => grid(frame(90));
  const person = (x: number) => grid(frame(90, { x, y: 8, w: 18, h: 32, value: 230 }));

  it('ignores a perfectly still scene', () => {
    const detector = new MotionDetector();
    for (let i = 0; i < 10; i++) expect(detector.push(still())).toBe(false);
  });

  it('ignores a global brightness change (auto-exposure / room lights)', () => {
    const detector = new MotionDetector();
    const results = [90, 105, 120, 140, 110, 90, 130].map((level) =>
      detector.push(grid(frame(level)))
    );
    expect(results.every((r) => r === false)).toBe(true);
  });

  it('ignores sensor noise', () => {
    const detector = new MotionDetector();
    for (let i = 0; i < 10; i++) {
      const noisy = grid(frame(90));
      for (let c = 0; c < noisy.length; c++) noisy[c] = (noisy[c] ?? 0) + (Math.random() - 0.5) * 6;
      expect(detector.push(noisy)).toBe(false);
    }
  });

  it('detects someone moving across the frame, but only after consecutive hits', () => {
    const detector = new MotionDetector();
    expect(detector.push(still())).toBe(false); // warm-up
    expect(detector.push(still())).toBe(false); // warm-up
    expect(detector.push(person(4))).toBe(false); // first hit — not enough yet
    expect(detector.push(person(20))).toBe(true); // second consecutive hit
  });

  it('does not fire on a single flicker followed by stillness', () => {
    const detector = new MotionDetector();
    detector.push(still());
    detector.push(still());
    expect(detector.push(person(10))).toBe(false);
    expect(detector.push(person(10))).toBe(false); // identical frame, streak reset
    expect(detector.push(person(10))).toBe(false);
  });

  it('ignores motion during warm-up frames', () => {
    const detector = new MotionDetector({ warmupFrames: 3 });
    expect(detector.push(still())).toBe(false);
    expect(detector.push(person(4))).toBe(false);
    expect(detector.push(person(30))).toBe(false);
  });

  it('can be reset', () => {
    const detector = new MotionDetector();
    detector.push(still());
    detector.push(still());
    detector.push(person(4));
    detector.reset();
    expect(detector.push(person(20))).toBe(false); // back in warm-up
  });
});

describe('changedFraction', () => {
  it('counts cells over the threshold', () => {
    const a = new Float32Array([0, 0, 0, 0]);
    const b = new Float32Array([20, 5, -20, 0]);
    expect(changedFraction(a, b, 16)).toBe(0.5);
  });

  it('is 0 for empty input', () => {
    expect(changedFraction(new Float32Array(), new Float32Array(), 10)).toBe(0);
  });
});

describe('lumaGridFromJpegBase64', () => {
  const toJpegBase64 = (data: Uint8Array, width = W, height = H) => {
    const rgba = new Uint8Array(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      rgba[p * 4] = data[p * 3] ?? 0;
      rgba[p * 4 + 1] = data[p * 3 + 1] ?? 0;
      rgba[p * 4 + 2] = data[p * 3 + 2] ?? 0;
      rgba[p * 4 + 3] = 255;
    }
    return Buffer.from(encode({ data: rgba, width, height }, 80).data).toString('base64');
  };

  it('decodes a JPEG and sees a bright region', () => {
    const g = lumaGridFromJpegBase64(
      toJpegBase64(frame(60, { x: 0, y: 0, w: 32, h: 48, value: 220 }))
    );
    expect(g).not.toBeNull();
    const left = g![5 * GRID_W + 2]!;
    const right = g![5 * GRID_W + 29]!;
    expect(left).toBeGreaterThan(right + 50);
  });

  it('accepts a data-URI prefix', () => {
    const b64 = toJpegBase64(frame(100));
    expect(lumaGridFromJpegBase64(`data:image/jpeg;base64,${b64}`)).not.toBeNull();
  });

  it('returns null for garbage', () => {
    expect(lumaGridFromJpegBase64('bm90IGEganBlZw==')).toBeNull();
  });

  it('refuses full-resolution frames rather than stalling the JS thread', () => {
    const big = toJpegBase64(new Uint8Array(1800 * 1200 * 3).fill(128), 1800, 1200);
    expect(lumaGridFromJpegBase64(big)).toBeNull();
  });
});

describe('pickSmallestPictureSize', () => {
  it('picks the cheapest size to decode', () => {
    expect(pickSmallestPictureSize(['1920x1080', '640x480', '352x288', '176x144'])).toBe('176x144');
  });

  it('skips unparsable and absurdly small entries', () => {
    expect(pickSmallestPictureSize(['Photo', '64x48', '320x240'])).toBe('320x240');
  });

  it('returns undefined when nothing usable is offered', () => {
    expect(pickSmallestPictureSize([])).toBeUndefined();
    expect(pickSmallestPictureSize(['High'])).toBeUndefined();
  });
});
