import { describe, expect, it } from 'vitest';
import { uninstallHostIds, verifyUninstallOutcome } from '../shared/uninstallOutcome.js';

describe('verifyUninstallOutcome', () => {
  it('confirma solo las apps que el host ya no lista', () => {
    const { confirmedRemoved, stillInstalled } = verifyUninstallOutcome(
      ['chrome', 'vlc'],
      ['chrome', 'winrar']
    );

    expect(confirmedRemoved).toEqual(['vlc']);
    expect(stillInstalled).toEqual(['chrome']);
  });

  it('no confirma nada cuando el desinstalador se canceló y la app sigue', () => {
    const { confirmedRemoved, stillInstalled } = verifyUninstallOutcome(['vlc'], ['vlc']);

    expect(confirmedRemoved).toEqual([]);
    expect(stillInstalled).toEqual(['vlc']);
  });

  it('trata un inventario ilegible como desconocido, nunca como "queda en cero"', () => {
    const { confirmedRemoved, stillInstalled } = verifyUninstallOutcome(['chrome', 'vlc'], null);

    expect(confirmedRemoved).toEqual([]);
    expect(stillInstalled).toBeNull();
  });

  it('confirma todas cuando el host no lista ninguna de las intentadas', () => {
    const { confirmedRemoved, stillInstalled } = verifyUninstallOutcome(['chrome', 'vlc'], ['winrar']);

    expect(confirmedRemoved).toEqual(['chrome', 'vlc']);
    expect(stillInstalled).toEqual([]);
  });

  it('un inventario vacío no confirma nada: es una lectura fallida, no un desinstalado', () => {
    const { confirmedRemoved, stillInstalled } = verifyUninstallOutcome(['chrome'], []);

    expect(confirmedRemoved).toEqual([]);
    expect(stillInstalled).toBeNull();
  });

  it('solo confirma las intentadas ausentes, nunca las que no se tocaron', () => {
    // La lista de removibles sale únicamente de las intentadas: winrar no se
    // desinstaló, así que no puede aparecer aunque no esté en el inventario.
    const { confirmedRemoved } = verifyUninstallOutcome(['chrome', 'vlc'], ['winrar']);

    expect(confirmedRemoved).toEqual(['chrome', 'vlc']);
    expect(confirmedRemoved).not.toContain('winrar');
  });

  it('tolera que no haya intentos', () => {
    expect(verifyUninstallOutcome([], ['chrome'])).toEqual({ confirmedRemoved: [], stillInstalled: [] });
    expect(verifyUninstallOutcome(undefined as unknown as string[], null)).toEqual({
      confirmedRemoved: [],
      stillInstalled: null
    });
  });
});

describe('uninstallHostIds', () => {
  it('devuelve los ids cuando la relectura anduvo', () => {
    const inventory = { apps: [{ id: 'chrome' }, { id: 'store-uno' }], storeUnreadable: false };
    expect(uninstallHostIds(inventory, [{ isUwp: false }])).toEqual(['chrome', 'store-uno']);
  });

  it('no confirma una app de la Store si la Store no se pudo leer', () => {
    const inventory = { apps: [{ id: 'chrome' }], storeUnreadable: true };
    expect(uninstallHostIds(inventory, [{ isUwp: true }])).toBeNull();
  });

  it('sí puede verificar una app del registro aunque la Store falle', () => {
    const inventory = { apps: [{ id: 'chrome' }], storeUnreadable: true };
    expect(uninstallHostIds(inventory, [{ isUwp: false }])).toEqual(['chrome']);
  });

  it('sin inventario no hay nada que verificar', () => {
    expect(uninstallHostIds(null, [{ isUwp: false }])).toBeNull();
  });
});
