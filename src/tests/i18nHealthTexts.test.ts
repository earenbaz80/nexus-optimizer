import { describe, it, expect } from 'vitest';
import { TRANSLATIONS } from '../i18n/translations';
import { formatHealthCoverage } from '../shared/healthReading';
import { buildSysInfoText } from '../shared/sysinfoReport';
import { generateAsciiReport } from '../utils/reportExporter';
import { NO_READING, measured } from '../shared/measurement';

/**
 * Coverage and missing-reading texts used to be hardcoded in Spanish on the
 * dashboard, header, CLI and exported report. They are translation keys now.
 */

const LANGUAGES = ['es', 'en', 'de', 'fr', 'it', 'pt', 'ja'] as const;

const KEYS = [
  'measurementUnavailable',
  'healthCoverageOne',
  'healthCoverageMany',
  'healthNoCoverage',
  'ramSourceBrowser'
] as const;

describe('textos de lecturas y cobertura', () => {
  it('están definidos en los siete idiomas', () => {
    for (const language of LANGUAGES) {
      for (const key of KEYS) {
        const value = TRANSLATIONS[language][key];
        expect(typeof value, `${language}.${key}`).toBe('string');
        expect(value.trim().length, `${language}.${key}`).toBeGreaterThan(0);
      }

      expect(TRANSLATIONS[language].healthCoverageMany).toContain('{count}');
    }
  });

  it('la cobertura usa singular y plural del idioma pedido', () => {
    const en = {
      one: TRANSLATIONS.en.healthCoverageOne,
      many: TRANSLATIONS.en.healthCoverageMany
    };
    const ja = {
      one: TRANSLATIONS.ja.healthCoverageOne,
      many: TRANSLATIONS.ja.healthCoverageMany
    };

    expect(formatHealthCoverage(1, en)).toBe('1 reading');
    expect(formatHealthCoverage(3, en)).toBe('3 readings');
    expect(formatHealthCoverage(3, ja)).toBe(TRANSLATIONS.ja.healthCoverageMany.replace('{count}', '3'));
  });

  it('el informe ASCII y sysinfo imprimen los textos traducidos', () => {
    const text = {
      unavailable: 'n/a',
      coverageOne: '1 reading',
      coverageMany: '{count} readings',
      browserSource: '(browser)'
    };

    const report = generateAsciiReport(
      {
        healthScore: 90,
        healthSampleCount: 0,
        totalSpaceFreedMb: 0,
        totalIssuesRepaired: 0,
        lastOptimizationDate: 'today',
        report: null,
        hostInfo: undefined
      },
      text
    );

    expect(report).toContain('n/a');
    // Field values and the provenance for missing readings use the given text.
    expect(report).not.toMatch(/^\* .*no disponible/m);
    expect(report).not.toContain('se muestran como "no disponible"');

    const sysinfo = buildSysInfoText({
      hardware: null,
      software: null,
      ram: NO_READING,
      health: measured({ score: 90, sampleCount: 4 }),
      labels: {
        detected: 'detected',
        optimal: 'OPTIMAL',
        unavailable: text.unavailable,
        coverageOne: text.coverageOne,
        coverageMany: text.coverageMany,
        browserSource: text.browserSource
      }
    });

    expect(sysinfo).toContain('n/a');
    expect(sysinfo).toContain('4 readings');
    expect(sysinfo).not.toContain('no disponible');
  });
});
