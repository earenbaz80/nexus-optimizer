/**
 * Funciones puras del auditor de foco: leen una línea de píxeles, la agrupan en
 * bandas y deciden si cada lado tiene el anillo. No tocan Electron ni el DOM,
 * para poder probarlas con vitest sin ventana ni server.
 */

const channel = (v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const luminance = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
const ratio = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  return Number(((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)).toFixed(2));
};
const css = (c) => `rgb(${c.r}, ${c.g}, ${c.b})`;
const same = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;

/** Agrupa píxeles contiguos del mismo color en bandas con su ancho. */
function toBands(pixels) {
  const bands = [];
  for (const pixel of pixels) {
    const last = bands[bands.length - 1];
    if (last && same(last.color, pixel.c)) {
      last.pixels += 1;
      last.to = pixel.d;
    } else {
      bands.push({ from: pixel.d, to: pixel.d, pixels: 1, color: pixel.c });
    }
  }
  return bands;
}

/**
 * El indicador es la banda del borde que más contrasta contra sus dos vecinas.
 * Una hairline interior no gana: su vecina de adentro es el propio elemento.
 */
function pickIndicator(bands, minRatio = 3) {
  let best = null;
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i];
    if (i === 0 || i === bands.length - 1) continue;
    const before = bands[i - 1];
    const after = bands[i + 1];
    const contrastBefore = ratio(band.color, before.color);
    const contrastAfter = ratio(band.color, after.color);
    const min = Math.min(contrastBefore, contrastAfter);
    if (!best || min > best.min) {
      best = {
        index: i,
        color: css(band.color),
        width: band.pixels,
        from: band.from,
        to: band.to,
        contrastBefore,
        contrastAfter,
        beforeColor: css(before.color),
        afterColor: css(after.color),
        min,
        passes: min >= minRatio
      };
    }
  }
  return best;
}

/**
 * Hairline: banda angosta y clara junto al borde. Si la banda elegida como
 * indicador ya es clara y de 1-2px (p. ej. la línea blanca de la consola en
 * tema claro), esa misma banda cuenta como hairline: se informa con
 * `sameAsIndicator: true` en vez de decir que no hay hairline.
 */
function describeBand(bands, index, sameAsIndicator) {
  const band = bands[index];
  const before = bands[index - 1];
  const after = bands[index + 1];
  return {
    color: css(band.color),
    width: band.pixels,
    from: band.from,
    to: band.to,
    contrastBefore: ratio(band.color, before.color),
    contrastAfter: ratio(band.color, after.color),
    beforeColor: css(before.color),
    afterColor: css(after.color),
    sameAsIndicator,
    visible: true
  };
}

const isHairline = (band) => band.pixels <= 2 && luminance(band.color) >= 0.6;

/** El fondo de la página no es una hairline: es el hueco entre anillo y borde. */
const isPageBackground = (bands, index) =>
  same(bands[index].color, bands[0].color) || same(bands[index].color, bands[bands.length - 1].color);

function findHairline(bands, indicator) {
  if (indicator) {
    const own = bands[indicator.index];
    if (own && isHairline(own)) return describeBand(bands, indicator.index, true);
  }
  for (let i = 1; i < bands.length - 1; i += 1) {
    if (indicator && indicator.index === i) continue;
    if (!isHairline(bands[i]) || isPageBackground(bands, i)) continue;
    return describeBand(bands, i, false);
  }
  return {
    color: null,
    width: 0,
    sameAsIndicator: false,
    visible: false,
    reason: 'ninguna banda clara de 1-2px sobre el borde: el box-shadow interior queda bajo el outline'
  };
}

/**
 * Un lado tiene anillo si aparece una banda con el color y el ancho que el
 * navegador declara para el outline, y en el lado correcto del borde: por
 * fuera con offset positivo, por dentro con offset negativo. Sin eso, el
 * relleno del mismo color que el anillo daría un falso positivo.
 * `ring.width` va en píxeles de la captura.
 */
function hasRing(bands, ring) {
  const ringWidth = Math.max(1, Math.round(ring.width));
  return ring.width > 0 && bands.some((b) => {
    if (css(b.color) !== ring.color) return false;
    if (b.pixels < Math.max(1, ringWidth - 1)) return false;
    // Un píxel de tolerancia: con zoom o escala de pantalla el borde cae
    // entre dos píxeles de la captura.
    return ring.offset > 0 ? b.to <= 0 : b.from >= -1;
  });
}

/** Lee una línea de `reach` píxeles a cada lado del borde y la resume. */
function scanEdge(at, reach, ring, minRatio = 3) {
  const pixels = [];
  for (let d = -reach; d <= reach; d += 1) pixels.push({ d, c: at(d) });
  const bands = toBands(pixels);
  const indicator = pickIndicator(bands, minRatio);
  return { bands, indicator, hairline: findHairline(bands, indicator), ring: hasRing(bands, ring) };
}

module.exports = {
  channel,
  luminance,
  ratio,
  css,
  same,
  toBands,
  pickIndicator,
  findHairline,
  hasRing,
  scanEdge
};
