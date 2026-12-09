/**
 * Auditor de contraste WCAG para la UI de Nexus Optimizer.
 *
 * Se ejecuta en la página (DevTools, `preview_evaluate` o el runner) y devuelve
 * los textos cuyo contraste contra su fondo real no llega al mínimo.
 *
 * Resuelve el fondo efectivo de cada texto, no sólo el `background-color` del
 * elemento:
 *  - apila las capas de los ancestros y las compone con su alfa (rgba);
 *  - si una capa trae `background-image` con gradientes, extrae sus paradas de
 *    color y calcula el contraste contra cada una, quedándose con la peor —
 *    el texto puede caer sobre cualquier punto del degradado;
 *  - si una capa trae una imagen (`url(...)`), se carga en un canvas y se usan
 *    el píxel más oscuro y el más claro como extremos: el texto puede caer
 *    sobre cualquier parte de la imagen, así que se mide el peor caso. Las
 *    imágenes se resuelven antes de auditar con `resolveImages()`; la que no se
 *    pudo cargar se informa como no resoluble, con su motivo.
 *
 * Uso:
 *   window.auditContrast()            // todo el documento
 *   window.auditContrast({ root })    // sólo un subárbol
 *   window.auditContrast({ minRatio: 3, ignore: ['[data-contrast-ignore]'] })
 */
(function () {
  // Chromium serializa los colores del tema en oklch(), lab(), color(), etc.
  // El canvas normaliza cualquiera de esos formatos al sRGB que usa el resto
  // del auditor, sin reimplementar la matemática de cada espacio de color.
  // Chromium puede devolver el color en el mismo espacio en que fue escrito
  // (oklch(...) incluido), así que la serialización de fillStyle no sirve como
  // normalizador: se pinta el píxel y se lee el sRGB real. Dos pasadas (sobre
  // negro y sobre blanco) permiten recuperar el alfa sin perder precisión.
  let normCtx = null;
  const colorCache = new Map();
  const normalizeColor = (value) => {
    const key = String(value).trim();
    if (colorCache.has(key)) return colorCache.get(key);
    if (!normCtx) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      normCtx = canvas.getContext('2d', { willReadFrequently: true });
    }
    const SENTINEL = '#010203';
    const sample = (backdrop) => {
      normCtx.clearRect(0, 0, 1, 1);
      normCtx.fillStyle = backdrop;
      normCtx.fillRect(0, 0, 1, 1);
      normCtx.fillStyle = SENTINEL;
      try {
        normCtx.fillStyle = key;
      } catch (e) {
        return null;
      }
      if (String(normCtx.fillStyle) === SENTINEL && key.toLowerCase() !== SENTINEL) return null;
      normCtx.fillRect(0, 0, 1, 1);
      return normCtx.getImageData(0, 0, 1, 1).data;
    };
    const overBlack = sample('#000000');
    if (!overBlack) {
      colorCache.set(key, null);
      return null;
    }
    const overWhite = sample('#ffffff');
    const a = 1 - (overWhite[0] - overBlack[0]) / 255;
    const alpha = a > 0.999 ? 1 : a < 0.001 ? 0 : Number(a.toFixed(3));
    const result = alpha === 0
      ? { r: 0, g: 0, b: 0, a: 0 }
      : { r: Math.round(overBlack[0] / alpha), g: Math.round(overBlack[1] / alpha), b: Math.round(overBlack[2] / alpha), a: alpha };
    colorCache.set(key, result);
    return result;
  };

  const parseColor = (value) => {
    if (!value) return null;
    const v = String(value).trim().toLowerCase();
    if (v === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    const m = v.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
      return { r: parts[0] | 0, g: parts[1] | 0, b: parts[2] | 0, a: parts.length > 3 ? parts[3] : 1 };
    }
    const hex = v.match(/^#([0-9a-f]{3,8})$/);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      if (h.length === 4) h = h.split('').map((c) => c + c).join('');
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
    // Nombres que los temas usan (white/black) sin pasar por el canvas.
    if (v === 'white') return { r: 255, g: 255, b: 255, a: 1 };
    if (v === 'black') return { r: 0, g: 0, b: 0, a: 1 };

    // oklch()/lab()/hsl()/color(): se resuelven midiendo el píxel en el canvas.
    return normalizeColor(value);
  };

  const toCss = (c) => (c.a === 1 ? `rgb(${c.r}, ${c.g}, ${c.b})` : `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})`);

  const blend = (fg, bg) => {
    const a = fg.a;
    return {
      r: Math.round(fg.r * a + bg.r * (1 - a)),
      g: Math.round(fg.g * a + bg.g * (1 - a)),
      b: Math.round(fg.b * a + bg.b * (1 - a)),
      a: 1
    };
  };

  const channel = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);

  const ratio = (a, b) => {
    const la = luminance(a);
    const lb = luminance(b);
    const hi = Math.max(la, lb);
    const lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  };

  /** Colores de las paradas de un `linear-gradient(...)`/`radial-gradient(...)`. */
  const gradientStops = (backgroundImage) => {
    if (!backgroundImage || backgroundImage === 'none') return [];
    const stops = [];
    // Las paradas pueden venir en rgb(), oklch(), lab(), hsl(), color() o hex.
    const re = /(?:rgba?|oklch|oklab|lab|lch|hsla?|hwb|color)\([^()]*\)|#[0-9a-fA-F]{3,8}/g;
    let m;
    while ((m = re.exec(backgroundImage))) {
      const c = parseColor(m[0]);
      if (c) stops.push(c);
    }
    return stops;
  };

  /** URLs de todas las imágenes de un `background-image`. */
  const imageUrls = (backgroundImage) => {
    if (!backgroundImage || backgroundImage === 'none') return [];
    const urls = [];
    const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
    let m;
    while ((m = re.exec(backgroundImage))) {
      const url = m[2].trim();
      if (url && url !== 'none') urls.push(url);
    }
    return urls;
  };

  /**
   * Colores extremos de una imagen de fondo, medidos con un canvas.
   * Se descartan los píxeles transparentes: debajo de ellos se ve la capa
   * siguiente, que ya se compone aparte.
   * @type {Map<string, {stops: any[], failed: string|null, width?: number, height?: number}>}
   */
  const imageCache = new Map();

  const loadImageColors = (url) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = Math.max(1, Math.min(48, img.naturalWidth || 1));
          const h = Math.max(1, Math.min(48, img.naturalHeight || 1));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          const pixels = [];
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 250) continue;
            pixels.push({ r: data[i], g: data[i + 1], b: data[i + 2], a: 1 });
          }
          if (!pixels.length) {
            resolve({ stops: [], failed: 'la imagen no tiene píxeles opacos' });
            return;
          }
          pixels.sort((a, b) => luminance(a) - luminance(b));
          const pick = (pct) => pixels[Math.round((pixels.length - 1) * pct)];
          resolve({ stops: [pick(0.02), pick(0.98)], failed: null, width: img.naturalWidth, height: img.naturalHeight });
        } catch (err) {
          resolve({ stops: [], failed: String((err && err.message) || err) });
        }
      };
      img.onerror = () => resolve({ stops: [], failed: 'no se pudo cargar la imagen' });
      img.src = url;
    });

  /**
   * Fondos candidatos para un elemento: cada combinación posible de paradas de
   * gradiente compuesta con las capas de arriba. Se acota a las paradas con
   * luminancia mínima y máxima más la capa sólida, que son las que pueden dar
   * el peor caso.
   */
  const backgroundsFor = (el) => {
    const layers = [];
    let unresolvedImage = false;
    const unresolvedUrls = [];
    let node = el;
    let base = null;

    while (node && node.nodeType === 1) {
      const cs = getComputedStyle(node);
      const img = cs.backgroundImage;
      const stops = gradientStops(img);
      // Una imagen de fondo no tiene un color: se usan sus píxeles extremos,
      // ya medidos por resolveImages(), como candidatos del peor caso.
      for (const url of imageUrls(img)) {
        const cached = imageCache.get(url);
        if (cached && cached.stops.length) layers.push({ kind: 'image', stops: cached.stops, url });
        else {
          unresolvedImage = true;
          unresolvedUrls.push(url);
        }
      }
      const color = parseColor(cs.backgroundColor) || { r: 0, g: 0, b: 0, a: 0 };

      if (stops.length) layers.push({ kind: 'gradient', stops });
      if (color.a > 0) layers.push({ kind: 'solid', color });

      if (color.a === 1) {
        base = color;
        break;
      }
      node = node.parentElement;
    }

    if (!base) {
      const html = getComputedStyle(document.documentElement).backgroundColor;
      const body = getComputedStyle(document.body).backgroundColor;
      base = (parseColor(body) && parseColor(body).a === 1 ? parseColor(body) : null) ||
        (parseColor(html) && parseColor(html).a === 1 ? parseColor(html) : null) ||
        { r: 255, g: 255, b: 255, a: 1 };
    }

    // De abajo hacia arriba: cada capa se compone sobre el fondo ya resuelto.
    let candidates = [base];
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if (layer.kind === 'solid') {
        candidates = candidates.map((bg) => (layer.color.a === 1 ? layer.color : blend(layer.color, bg)));
      } else {
        const next = [];
        for (const bg of candidates) {
          for (const stop of layer.stops) {
            next.push(stop.a === 1 ? stop : blend(stop, bg));
          }
        }
        candidates = next;
      }
    }

    // Sólo interesan los extremos de luminancia: son el peor y el mejor caso.
    candidates.sort((a, b) => luminance(a) - luminance(b));
    const unique = [];
    for (const c of candidates) {
      if (!unique.some((u) => u.r === c.r && u.g === c.g && u.b === c.b)) unique.push(c);
    }
    const extremes = unique.length <= 2 ? unique : [unique[0], unique[unique.length - 1]];
    return {
      backgrounds: extremes,
      hasGradient: layers.some((l) => l.kind === 'gradient'),
      hasImage: layers.some((l) => l.kind === 'image'),
      unresolvedImage,
      unresolvedUrls
    };
  };

  const selectorFor = (el) => {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 4) {
      const cls = (node.className || '').toString().split(/\s+/).filter(Boolean).slice(0, 2).join('.');
      const part = node.tagName.toLowerCase() + (node.id ? `#${node.id}` : '') + (cls ? `.${cls}` : '');
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(' > ');
  };

  const isVisible = (el) => {
    if (el.closest('[aria-hidden="true"]')) return false;
    const rects = el.getClientRects();
    if (!rects.length) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
    return true;
  };

  window.auditContrast = function auditContrast(options) {
    const opts = options || {};
    const root = opts.root || document.body;
    const defaultMin = opts.minRatio ?? 4.5;
    const ignore = opts.ignore || ['script', 'style', 'noscript'];
    const maxIssues = opts.maxIssues ?? 400;

    const issues = [];
    const unresolved = [];
    const details = [];
    let checked = 0;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        // Barras de progreso, separadores y glifos decorativos (░ ░░ | ·) no son texto
        // legible: medirlos como si lo fueran sólo agrega ruido al informe.
        if (!/[\p{L}\p{N}]/u.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        if (ignore.some((sel) => node.parentElement && node.parentElement.closest(sel))) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let textNode;
    while ((textNode = walker.nextNode())) {
      const el = textNode.parentElement;
      if (!el || !isVisible(el)) continue;

      const cs = getComputedStyle(el);
      const fgRaw = parseColor(cs.color);
      if (!fgRaw) continue;

      const fontSize = parseFloat(cs.fontSize) || 16;
      const weight = Number(cs.fontWeight) || 400;
      const isLarge = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700);
      const minRatio = isLarge ? Math.max(3, defaultMin - 1.5) : defaultMin;

      const { backgrounds, hasGradient, hasImage, unresolvedImage, unresolvedUrls } = backgroundsFor(el);
      const fg = fgRaw.a === 1 ? fgRaw : blend(fgRaw, backgrounds[0]);

      let worst = null;
      for (const bg of backgrounds) {
        const r = ratio(fg, bg);
        if (!worst || r < worst.ratio) worst = { ratio: r, bg };
      }

      if (unresolvedImage) {
        unresolved.push({
          selector: selectorFor(el),
          text: textNode.nodeValue.trim().slice(0, 48),
          reason: 'background-image con url() sin resolver',
          urls: unresolvedUrls.slice(0, 3)
        });
        continue;
      }

      checked++;
      if (opts.includeAll) {
        details.push({
          selector: selectorFor(el),
          text: textNode.nodeValue.trim().replace(/\s+/g, ' ').slice(0, 56),
          ratio: worst ? Number(worst.ratio.toFixed(2)) : null,
          fg: toCss(fg),
          bg: worst ? toCss(worst.bg) : null,
          gradient: hasGradient,
          image: hasImage
        });
      }
      if (worst && worst.ratio < minRatio) {
        issues.push({
          selector: selectorFor(el),
          text: textNode.nodeValue.trim().replace(/\s+/g, ' ').slice(0, 56),
          ratio: Number(worst.ratio.toFixed(2)),
          min: minRatio,
          fg: toCss(fg),
          bg: toCss(worst.bg),
          gradient: hasGradient,
          image: hasImage,
          fontSize: Math.round(fontSize)
        });
        if (issues.length >= maxIssues) break;
      }
    }

    return {
      checked,
      failures: issues.length,
      issues,
      details,
      unresolved: unresolved.slice(0, 30),
      unresolvedCount: unresolved.length
    };
  };
  /** Diagnóstico: qué fondos resuelve el auditor para un elemento. */
  window.auditContrast.backgroundsFor = (el) => {
    const res = backgroundsFor(el);
    return { ...res, backgrounds: res.backgrounds.map(toCss) };
  };
  /** Diagnóstico: paradas de gradiente detectadas en un background-image. */
  window.auditContrast.gradientStops = (value) => gradientStops(value).map(toCss);
  /**
   * Carga en un canvas las imágenes usadas como fondo dentro de `root`, para
   * que la auditoría pueda medir el texto que va encima.
   */
  window.auditContrast.resolveImages = async (root) => {
    const host = root || document.body;
    const urls = new Set();
    imageUrls(getComputedStyle(host).backgroundImage).forEach((u) => urls.add(u));
    for (const el of host.querySelectorAll('*')) {
      imageUrls(getComputedStyle(el).backgroundImage).forEach((u) => urls.add(u));
    }
    const result = { found: urls.size, resolved: 0, failed: [], urls: [...urls] };
    for (const url of urls) {
      if (!imageCache.has(url)) imageCache.set(url, await loadImageColors(url));
      const cached = imageCache.get(url);
      if (cached.stops.length) result.resolved += 1;
      else result.failed.push({ url, reason: cached.failed || 'sin colores' });
    }
    return result;
  };
  /** Lista las imágenes de fondo del subárbol con los colores que resolvió. */
  window.auditContrast.imageBackgrounds = (root) => {
    const host = root || document.body;
    const seen = new Map();
    const collect = (el) => {
      for (const url of imageUrls(getComputedStyle(el).backgroundImage)) {
        if (seen.has(url)) {
          seen.get(url).uses += 1;
          continue;
        }
        const cached = imageCache.get(url);
        seen.set(url, {
          url,
          uses: 1,
          resolved: !!(cached && cached.stops.length),
          stops: cached ? cached.stops.map(toCss) : [],
          reason: cached ? cached.failed : 'no resuelta'
        });
      }
    };
    collect(host);
    for (const el of host.querySelectorAll('*')) collect(el);
    return [...seen.values()];
  };
})();
