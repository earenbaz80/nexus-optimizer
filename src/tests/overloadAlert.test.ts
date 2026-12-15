import { describe, it, expect } from 'vitest';
import { overloadAlertParts } from '../shared/overloadAlert';

describe('overloadAlertParts', () => {
  it('nombra solo la lectura que superó el umbral', () => {
    expect(overloadAlertParts(100, 59, 85)).toEqual(['CPU: 100%']);
    expect(overloadAlertParts(20, 90, 85)).toEqual(['RAM: 90%']);
  });

  it('incluye las dos cuando las dos superan el umbral', () => {
    expect(overloadAlertParts(90, 90, 85)).toEqual(['RAM: 90%', 'CPU: 90%']);
  });

  it('no arma aviso si ninguna lo supera o si faltan lecturas', () => {
    expect(overloadAlertParts(20, 59, 85)).toEqual([]);
    expect(overloadAlertParts(null, null, 85)).toEqual([]);
    expect(overloadAlertParts(85, null, 85)).toEqual(['CPU: 85%']);
  });
});
