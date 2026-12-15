import { describe, it, expect } from 'vitest';
import { mergeHostApps } from '../utils/realSystemEngine';

describe('mergeHostApps', () => {
  it('deja la lista del registro cuando la Store falla', () => {
    const registered = [{ name: '7-Zip', packageName: '7zip' }];
    expect(mergeHostApps(registered, null)).toEqual(registered);
  });

  it('no duplica un programa que el registro también lista', () => {
    const merged = mergeHostApps(
      [{ name: 'Misma (Windows Store App)', packageName: 'Reg.Uno' }],
      [{ name: 'Misma (Windows Store App)', packageName: 'Pkg.Uno' }]
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].packageName).toBe('Reg.Uno');
  });

  it('conserva dos paquetes de la Store con el mismo nombre visible', () => {
    const merged = mergeHostApps(
      [{ name: '7-Zip' }],
      [
        { name: 'Misma App (Windows Store App)', packageName: 'Pkg.Uno_1.0' },
        { name: 'Misma App (Windows Store App)', packageName: 'Pkg.Dos_2.0' }
      ]
    );
    expect(merged.map((app) => app.packageName)).toEqual([undefined, 'Pkg.Uno_1.0', 'Pkg.Dos_2.0']);
  });
});
