import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The project publishes Windows builds without Authenticode signing. This
 * guard fails if the Azure signing configuration, its secrets or a signature
 * verification step come back into the build files, the workflow or the docs.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative: string) => fs.readFileSync(path.join(root, relative), 'utf8');

describe('release sin firma', () => {
  it('package.json no configura firma y expone el smoke test', () => {
    const pkg = JSON.parse(read('package.json')) as {
      build?: { win?: Record<string, unknown> };
      scripts?: Record<string, string>;
    };

    expect(pkg.build?.win).toMatchObject({ target: ['nsis', 'portable'], icon: 'build/icon.ico' });
    expect(pkg.build?.win).not.toHaveProperty('azureSignOptions');
    expect(JSON.stringify(pkg)).not.toMatch(/azure/i);
    expect(pkg.scripts?.['smoke:packaged']).toBe('node scripts/smoke-packaged.mjs');
    expect(pkg.scripts?.['test:coverage']).toBe('vitest run --coverage');
  });

  it('el workflow no firma ni verifica Authenticode y corre el smoke test', () => {
    const workflow = read('.github/workflows/release.yml');

    expect(workflow).not.toMatch(/azure/i);
    expect(workflow).not.toContain('Get-AuthenticodeSignature');
    expect(workflow).not.toContain('Verify Authenticode');
    expect(workflow).toContain('npm run electron:build:win');
    expect(workflow).toContain('npm run smoke:packaged');
  });

  it('el README describe los builds sin firma y el smoke test', () => {
    const readme = read('README.md');

    expect(readme).not.toMatch(/azure/i);
    expect(readme).not.toContain('Get-AuthenticodeSignature');
    expect(readme).toContain('sin firma Authenticode');
    expect(readme).toContain('smoke:packaged');
    expect(readme).toContain('test:coverage');
    expect(readme).toContain('Actualizador integrado');
    expect(readme).toContain('SHA256SUMS.txt');
    expect(readme).toContain('PORTABLE_EXECUTABLE_FILE');
    expect(readme).toContain('Linux');
    expect(readme).toContain('Al iniciar consulta el último release');
    expect(readme).toContain('punto discreto');
  });

  it('el CI corre cobertura y el smoke empaquetado sin firma', () => {
    const ci = read('.github/workflows/ci.yml');

    expect(ci).not.toMatch(/azure/i);
    expect(ci).toContain('run: npm run test:coverage');
    expect(ci).toContain('path: coverage/');
    expect(ci).toContain('name: Packaged smoke test');
    expect(ci).toContain("CSC_IDENTITY_AUTO_DISCOVERY: 'false'");
    expect(ci).toContain('npx electron-builder --win --dir --publish never');
    expect(ci).toContain('run: npm run smoke:packaged');
  });
});
