import { describe, it, expect } from 'vitest';
import { TWEAKS, getTweakById, getTweaksByCategory, TWEAK_CATEGORIES } from '../shared/tweaks.js';
import { APP_CATALOG, getAppsByCategory, APP_CATEGORIES } from '../shared/appCatalog.js';
import { PRESETS, getPresetById } from '../shared/presets.js';

describe('tweaks module', () => {
  it('has tweaks', () => {
    expect(TWEAKS.length).toBeGreaterThan(0);
  });

  it('all tweaks have required fields', () => {
    for (const t of TWEAKS) {
      expect(t.id).toBeTruthy();
      expect(t.name).toBeTruthy();
      expect(t.description).toBeTruthy();
      expect(t.category).toBeTruthy();
      expect(t.type).toBeTruthy();
    }
  });

  it('getTweakById finds existing tweak', () => {
    const t = getTweakById('telemetry-disable');
    expect(t).not.toBeNull();
    expect(t!.id).toBe('telemetry-disable');
  });

  it('getTweakById returns null for unknown', () => {
    expect(getTweakById('nonexistent')).toBeNull();
  });

  it('getTweaksByCategory filters correctly', () => {
    const essential = getTweaksByCategory(TWEAK_CATEGORIES.ESSENTIAL);
    expect(essential.length).toBeGreaterThan(0);
    for (const t of essential) {
      expect(t.category).toBe(TWEAK_CATEGORIES.ESSENTIAL);
    }
  });

  it('no duplicate tweak ids', () => {
    const ids = TWEAKS.map((t) => t.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });
});

describe('appCatalog module', () => {
  it('has apps', () => {
    expect(APP_CATALOG.length).toBeGreaterThan(0);
  });

  it('all apps have wingetId', () => {
    for (const app of APP_CATALOG) {
      expect(app.wingetId).toBeTruthy();
      expect(/^[A-Za-z0-9._+-]+$/.test(app.wingetId)).toBe(true);
    }
  });

  it('no duplicate app ids', () => {
    const ids = APP_CATALOG.map((a) => a.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('getAppsByCategory filters correctly', () => {
    const browsers = getAppsByCategory(APP_CATEGORIES.BROWSERS);
    expect(browsers.length).toBeGreaterThan(0);
    for (const a of browsers) {
      expect(a.category).toBe(APP_CATEGORIES.BROWSERS);
    }
  });
});

describe('presets module', () => {
  it('has presets', () => {
    expect(PRESETS.length).toBeGreaterThan(0);
  });

  it('all preset tweakIds reference existing tweaks', () => {
    const tweakIds = new Set(TWEAKS.map((t) => t.id));
    for (const preset of PRESETS) {
      for (const id of preset.tweakIds) {
        expect(tweakIds.has(id)).toBe(true);
      }
    }
  });

  it('getPresetById finds existing preset', () => {
    const p = getPresetById('standard');
    expect(p).not.toBeNull();
    expect(p!.id).toBe('standard');
  });

  it('getPresetById returns null for unknown', () => {
    expect(getPresetById('nonexistent')).toBeNull();
  });
});