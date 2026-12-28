// @vitest-environment node
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  cleanupChromiumTempFiles,
  hashDistAssets,
  snapshotChromiumTempFiles
} from '../shared/chromiumTempFiles.js';

const UUID_A = '11111111-1111-1111-1111-111111111111';
const UUID_B = '22222222-2222-2222-2222-222222222222';
const UUID_C = '33333333-3333-3333-3333-333333333333';

describe('chromiumTempFiles', () => {
  it('hashea solo los recursos del renderer que Chromium puede copiar', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-chromium-dist-'));
    try {
      fs.writeFileSync(path.join(root, 'index.html'), '<html></html>');
      fs.writeFileSync(path.join(root, 'app.js'), 'console.log(1)');
      fs.writeFileSync(path.join(root, 'app.css'), 'body{}');
      fs.writeFileSync(path.join(root, 'icon.png'), 'png');
      const hashes = hashDistAssets(root);
      expect(hashes.size).toBe(3);
      expect(hashes.has(crypto.createHash('sha256').update('<html></html>').digest('hex'))).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('borra solo copias nuevas con el contenido de la app', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-chromium-temp-'));
    try {
      const content = 'console.log("nexus")';
      const digest = crypto.createHash('sha256').update(content).digest('hex');
      const old = path.join(dir, `${UUID_A}.tmp.js`);
      const fresh = path.join(dir, `${UUID_B}.tmp.js`);
      const foreign = path.join(dir, `${UUID_C}.tmp.js`);
      fs.writeFileSync(old, content);
      fs.writeFileSync(foreign, 'console.log("otra app")');
      const baseline = snapshotChromiumTempFiles(dir);
      fs.writeFileSync(fresh, content);
      fs.writeFileSync(path.join(dir, 'ajeno.txt'), content);

      const removed = cleanupChromiumTempFiles({
        dir,
        baseline,
        hashes: new Set([digest])
      });

      expect(removed).toBe(1);
      expect(fs.existsSync(fresh)).toBe(false);
      expect(fs.existsSync(old)).toBe(true);
      expect(fs.existsSync(foreign)).toBe(true);
      expect(fs.existsSync(path.join(dir, 'ajeno.txt'))).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
