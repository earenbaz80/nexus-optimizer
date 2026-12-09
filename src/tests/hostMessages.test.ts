import { describe, expect, it } from 'vitest';
import { responseText } from '../shared/hostMessages';
import { TRANSLATIONS } from '../i18n/translations';

const fr = (key: string) => TRANSLATIONS.fr[key] ?? key;

describe('responseText', () => {
  it('traduce una clave de elevación anidada dentro de la frase', () => {
    const body = {
      success: false,
      messageKey: 'hostDnsError',
      messageParams: { message: { key: 'hostElevationCanceled' } },
    };

    const text = responseText(body, fr, 'fallback');

    expect(text).toContain(TRANSLATIONS.fr.hostElevationCanceled);
    expect(text).not.toContain('hostElevationCanceled');
  });

  it('deja el texto propio de un error que no trae clave', () => {
    const body = {
      success: false,
      messageKey: 'hostScanError',
      messageParams: { message: 'pnputil: access is denied' },
    };

    expect(responseText(body, fr, 'fallback')).toContain('pnputil: access is denied');
  });
});
