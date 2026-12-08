import { describe, it, expect } from 'vitest';
import {
  parsePowerSchemeList,
  matchProfilePlan,
  describeProfiles,
  normalizeSchemeName
} from '../shared/powerPlan.js';

/**
 * These use real `powercfg /list` output captured from a Windows host, plus the
 * cases that matter here: a host without the Ultimate Performance scheme must
 * leave MAX unavailable instead of mapping it to something else.
 */
const HOST_LIST = `
Existing Power Schemes (* Active)
-----------------------------------
Power Scheme GUID: 0189d47a-eb8f-42ab-b28c-a85b53b4c8d4  (Driver Booster Power Plan)
Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
Power Scheme GUID: 3d0444c1-6811-45f9-a206-8022c128936d  (Ultimate Performance)
Power Scheme GUID: 627b7ee3-c7da-4ac2-887a-9d122cb0fd1f  (Ultimate Performance)
Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance) *
Power Scheme GUID: a1841308-3541-4fab-bc81-f71556f20b4a  (Power saver)
`;

const WITHOUT_ULTIMATE = `
Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced) *
Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
`;

describe('parsePowerSchemeList', () => {
  it('reads every scheme and marks the active one', () => {
    const { schemes, active } = parsePowerSchemeList(HOST_LIST);
    expect(schemes).toHaveLength(6);
    expect(active).toEqual({ guid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', name: 'High performance' });
    expect(schemes[1]).toEqual({ guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Balanced', active: false });
  });

  it('returns nothing for output it cannot read', () => {
    expect(parsePowerSchemeList('Invalid Parameters -- try "/?" for help')).toEqual({ schemes: [], active: null });
  });
});

describe('matchProfilePlan', () => {
  const { schemes } = parsePowerSchemeList(HOST_LIST);

  it('maps each profile to the scheme the host really has', () => {
    expect(matchProfilePlan(schemes, 'balanced')?.name).toBe('Balanced');
    expect(matchProfilePlan(schemes, 'gaming')?.name).toBe('High performance');
    expect(matchProfilePlan(schemes, 'performance')?.name).toBe('Ultimate Performance');
    expect(matchProfilePlan(schemes, 'eco')?.name).toBe('Power saver');
  });

  it('keeps MAX unavailable when the host has no Ultimate Performance', () => {
    const host = parsePowerSchemeList(WITHOUT_ULTIMATE).schemes;
    expect(matchProfilePlan(host, 'performance')).toBeNull();
    const max = describeProfiles(host).find((profile) => profile.id === 'performance');
    expect(max?.available).toBe(false);
    expect(max?.plan).toBeNull();
  });

  it('never matches a scheme by accident', () => {
    const host = parsePowerSchemeList(HOST_LIST).schemes;
    expect(matchProfilePlan(host, 'work')).toBeNull();
    expect(matchProfilePlan(host, 'unknown')).toBeNull();
    expect(matchProfilePlan([], 'gaming')).toBeNull();
  });
});

describe('normalizeSchemeName', () => {
  it('ignores case, accents and extra spaces', () => {
    expect(normalizeSchemeName('  Ahorro de  Energía ')).toBe('ahorro de energia');
    expect(normalizeSchemeName('Máximo Rendimiento')).toBe('maximo rendimiento');
  });
});
