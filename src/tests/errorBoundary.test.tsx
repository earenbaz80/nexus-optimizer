import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'fs';
import path from 'path';
import ErrorBoundary from '../components/common/ErrorBoundary';

// The app starts in English now; these cases check the Spanish texts.
localStorage.setItem('nexus_lang', 'es');

/**
 * `main.tsx` passed `fallback={<App />}`: an error remounted the very tree that
 * failed, and a second throw left the window blank. The boundary must show its
 * own retry panel, and that panel must be reachable from the root.
 */

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

function Boom(): never {
  throw new Error('fallo de prueba');
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    vi.restoreAllMocks();
  });

  it('renders its children when nothing throws', () => {
    const html = renderToStaticMarkup(
      <ErrorBoundary>
        <p>contenido normal</p>
      </ErrorBoundary>
    );

    expect(html).toContain('contenido normal');
    expect(html).not.toContain('Reintentar');
  });

  it('shows the retry panel instead of a blank screen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const container = document.createElement('div');
    root = createRoot(container);

    act(() => root!.render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    ));

    expect(container.textContent).toContain('La interfaz falló al cargar.');
    expect(container.textContent).toContain('fallo de prueba');
    expect(container.querySelector('button')?.textContent).toContain('Reintentar');
    expect(container.innerHTML).not.toBe('');
  });

  it('remounts the children when Reintentar is clicked', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;
    function Flaky() {
      if (shouldThrow) throw new Error('fallo de prueba');
      return <p>contenido recuperado</p>;
    }

    const container = document.createElement('div');
    root = createRoot(container);

    act(() => root!.render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>
    ));

    const button = container.querySelector('button');
    expect(button?.textContent).toContain('Reintentar');

    shouldThrow = false;
    act(() => {
      button!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.textContent).toContain('contenido recuperado');
    expect(container.textContent).not.toContain('Reintentar');
  });

  it('is not given a fallback that remounts App', () => {
    const mainSource = fs.readFileSync(path.resolve(process.cwd(), 'src/main.tsx'), 'utf8');

    const boundaryTag = mainSource.match(/<ErrorBoundary[^>]*>/)?.[0] ?? '';

    expect(boundaryTag).toContain('<ErrorBoundary');
    // The comment above the render also mentions the old prop, so only the tag counts.
    expect(boundaryTag).not.toContain('fallback');
  });
});
