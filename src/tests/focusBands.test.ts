import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { toBands, pickIndicator, findHairline, hasRing, scanEdge, css, ratio } =
  require('../../scripts/focus-bands.cjs');

type Rgb = { r: number; g: number; b: number };

const BG: Rgb = { r: 246, g: 249, b: 252 };
const INK: Rgb = { r: 11, g: 11, b: 11 };
const PANEL: Rgb = { r: 30, g: 30, b: 30 };
const LIGHT: Rgb = { r: 250, g: 250, b: 250 };

const px = (d: number, c: Rgb) => ({ d, c });
const outline = (color: Rgb, width: number, offset: number) => ({ color: css(color), width, offset });

describe('band reading', () => {
  it('groups contiguous pixels of the same colour', () => {
    const bands = toBands([px(-3, BG), px(-2, BG), px(-1, INK), px(0, INK)]);

    expect(bands).toEqual([
      { from: -3, to: -2, pixels: 2, color: BG },
      { from: -1, to: 0, pixels: 2, color: INK }
    ]);
  });

  it('keeps a single pixel as a band of one', () => {
    const bands = toBands([px(4, INK)]);

    expect(bands).toEqual([{ from: 4, to: 4, pixels: 1, color: INK }]);
    expect(toBands([])).toEqual([]);
  });

  it('picks the band with the highest minimum contrast', () => {
    const bands = toBands([px(-2, BG), px(-1, INK), px(0, BG), px(1, BG)]);
    const indicator = pickIndicator(bands);

    expect(indicator.index).toBe(1);
    expect(indicator.color).toBe(css(INK));
    expect(indicator.min).toBe(ratio(INK, BG));
    expect(indicator.passes).toBe(true);
  });

  it('fails a band below the minimum ratio', () => {
    const grey: Rgb = { r: 60, g: 60, b: 60 };
    const lighter: Rgb = { r: 70, g: 70, b: 70 };
    const bands = toBands([px(-2, BG), px(-1, grey), px(0, lighter), px(1, lighter)]);
    const indicator = pickIndicator(bands);

    expect(indicator.color).toBe(css(grey));
    expect(indicator.min).toBeLessThan(3);
    expect(indicator.passes).toBe(false);
  });

  it('has no indicator without a band between two neighbours', () => {
    const bands = toBands([px(-3, BG), px(-1, INK)]);

    expect(bands).toHaveLength(2);
    expect(pickIndicator(bands)).toBeNull();
  });

  it('finds a one-pixel hairline next to the indicator', () => {
    const bands = toBands([px(-4, BG), px(-2, INK), px(-1, LIGHT), px(0, PANEL), px(4, PANEL)]);
    const indicator = pickIndicator(bands);
    const hairline = findHairline(bands, indicator);

    expect(indicator.color).toBe(css(INK));
    expect(hairline.visible).toBe(true);
    expect(hairline.sameAsIndicator).toBe(false);
    expect(hairline.color).toBe(css(LIGHT));
    expect(hairline.width).toBe(1);
  });

  it('counts the indicator itself as hairline when it is light and thin', () => {
    const bands = toBands([px(-4, BG), px(-1, LIGHT), px(0, INK), px(3, INK), px(5, INK)]);
    const indicator = pickIndicator(bands);
    const hairline = findHairline(bands, indicator);

    expect(indicator.color).toBe(css(LIGHT));
    expect(hairline.visible).toBe(true);
    expect(hairline.sameAsIndicator).toBe(true);
    expect(hairline.color).toBe(css(LIGHT));
  });

  it('reports no hairline when no thin light band is drawn', () => {
    const bands = toBands([px(-4, BG), px(-2, INK), px(0, INK), px(3, PANEL)]);
    const hairline = findHairline(bands, pickIndicator(bands));

    expect(hairline.visible).toBe(false);
    expect(hairline.width).toBe(0);
  });
});

describe('ring detection per side', () => {
  it('accepts an outside ring with the declared colour and width', () => {
    const bands = toBands([px(-4, BG), px(-3, INK), px(-1, INK), px(0, BG)]);

    expect(hasRing(bands, outline(INK, 2, 1))).toBe(true);
  });

  it('rejects a band of the ring colour that reaches inside the box', () => {
    // Offset positivo: el anillo va por fuera, con d <= 0. Una banda que llega
    // a d = 1 es relleno del mismo color, no el anillo.
    const bands = toBands([px(-1, INK), px(0, INK), px(1, INK), px(3, BG)]);

    expect(hasRing(bands, outline(INK, 2, 1))).toBe(false);
  });

  it('accepts an inset ring that starts at the border', () => {
    const bands = toBands([px(-3, BG), px(-1, BG), px(0, INK), px(1, INK), px(4, BG)]);

    expect(hasRing(bands, outline(INK, 2, -2))).toBe(true);
  });

  it('rejects a band that starts outside when the ring is inset', () => {
    // Offset negativo: el anillo va por dentro, con d >= -1.
    const bands = toBands([px(-4, BG), px(-3, INK), px(-1, INK), px(2, BG)]);

    expect(hasRing(bands, outline(INK, 2, -2))).toBe(false);
  });

  it('rejects a band of another colour', () => {
    const bands = toBands([px(-4, BG), px(-3, PANEL), px(-1, PANEL), px(0, BG)]);

    expect(hasRing(bands, outline(INK, 2, 1))).toBe(false);
  });

  it('rejects a band thinner than the outline', () => {
    const bands = toBands([px(-4, BG), px(-3, INK), px(-2, BG), px(0, BG)]);

    expect(hasRing(bands, outline(INK, 3, 1))).toBe(false);
    expect(hasRing(bands, outline(INK, 2, 1))).toBe(true);
  });

  it('rejects every side when the outline width is zero', () => {
    const bands = toBands([px(-4, BG), px(-3, INK), px(-1, INK), px(0, BG)]);

    expect(hasRing(bands, outline(INK, 0, 1))).toBe(false);
  });

  it('reads a clipped side as no ring', () => {
    // Un contenedor con overflow deja solo el fondo: no hay banda de anillo.
    const edge = scanEdge(() => BG, 6, outline(INK, 2, 1));

    expect(edge.bands).toHaveLength(1);
    expect(edge.indicator).toBeNull();
    expect(edge.ring).toBe(false);
  });

  it('uses the minimum ratio it receives', () => {
    const at = (d: number) => (d >= -3 && d <= -1 ? INK : BG);
    const strict = scanEdge(at, 6, outline(INK, 2, 1), 100);
    const normal = scanEdge(at, 6, outline(INK, 2, 1), 3);

    expect(strict.ring).toBe(true);
    expect(strict.indicator.passes).toBe(false);
    expect(normal.indicator.passes).toBe(true);
  });

  it('reads a painted side as ring through the pixel reader', () => {
    const at = (d: number) => (d >= -3 && d <= -1 ? INK : BG);
    const edge = scanEdge(at, 6, outline(INK, 2, 1));

    expect(edge.ring).toBe(true);
    expect(edge.indicator.color).toBe(css(INK));
    expect(edge.indicator.width).toBe(3);
    expect(edge.indicator.passes).toBe(true);
    expect(edge.bands.map((band: { from: number; to: number }) => [band.from, band.to])).toEqual([
      [-6, -4],
      [-3, -1],
      [0, 6]
    ]);
  });
});
