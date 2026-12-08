import { describe, it, expect } from 'vitest';
import { rankProcessesByMemory, memorySharePercent } from '../shared/memoryProcesses';
import type { ProcessItem } from '../types/system';

const proc = (pid: number, name: string, memoryMb: number, isSystem = false): ProcessItem => ({
  pid,
  name,
  memoryMb,
  isSystem,
  category: isSystem ? 'System' : 'App',
  cpuPercentage: 0,
  diskMbps: 0,
  networkKbps: 0,
  priority: 'Normal',
  threads: 1
});

describe('rankProcessesByMemory', () => {
  it('lists the biggest memory consumers first', () => {
    const ranked = rankProcessesByMemory([
      proc(1, 'explorer.exe', 120),
      proc(2, 'chrome.exe', 640),
      proc(3, 'node.exe', 310)
    ]);

    expect(ranked.map((p) => p.name)).toEqual(['chrome.exe', 'node.exe', 'explorer.exe']);
  });

  it('breaks ties by name and pid so the order is stable', () => {
    const ranked = rankProcessesByMemory([
      proc(9, 'svchost.exe', 50),
      proc(4, 'msedge.exe', 50),
      proc(7, 'msedge.exe', 50)
    ]);

    expect(ranked.map((p) => `${p.name}:${p.pid}`)).toEqual(['msedge.exe:4', 'msedge.exe:7', 'svchost.exe:9']);
  });

  it('leaves out processes without a usable reading instead of showing 0 MB', () => {
    const ranked = rankProcessesByMemory([
      proc(1, 'zero.exe', 0),
      proc(2, 'nan.exe', Number.NaN),
      proc(3, 'real.exe', 64)
    ]);

    expect(ranked.map((p) => p.name)).toEqual(['real.exe']);
  });

  it('respects the limit and handles a missing list', () => {
    const list = Array.from({ length: 10 }, (_, index) => proc(index + 1, `p${index + 1}.exe`, 100 - index));

    expect(rankProcessesByMemory(list, 3)).toHaveLength(3);
    expect(rankProcessesByMemory(list, 3).map((p) => p.name)).toEqual(['p1.exe', 'p2.exe', 'p3.exe']);
    expect(rankProcessesByMemory(null)).toEqual([]);
    expect(rankProcessesByMemory(undefined, 5)).toEqual([]);
    expect(rankProcessesByMemory(list, 0)).toEqual([]);
  });
});

describe('memorySharePercent', () => {
  it('returns the share of the host RAM with one decimal', () => {
    expect(memorySharePercent(640, 16_384)).toBe(3.9);
    expect(memorySharePercent(2048, 8192)).toBe(25);
  });

  it('returns null when the process or the total was not read', () => {
    expect(memorySharePercent(0, 8192)).toBeNull();
    expect(memorySharePercent(Number.NaN, 8192)).toBeNull();
    expect(memorySharePercent(100, null)).toBeNull();
    expect(memorySharePercent(100, 0)).toBeNull();
  });
});
