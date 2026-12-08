import { describe, expect, it } from 'vitest';
import { classifyDriverSignature, readSignerName } from '../shared/driverSignature.js';

const WHQL_SUBJECT =
  'CN=Microsoft Windows Hardware Compatibility Publisher, O=Microsoft Corporation, L=Redmond, S=Washington, C=US';

describe('classifyDriverSignature', () => {
  it('reports whql only for a valid catalog signed by the WHQL publisher', () => {
    expect(classifyDriverSignature({ catalogStatus: 'Valid', signerSubject: WHQL_SUBJECT })).toEqual({
      status: 'whql',
      signerName: 'Microsoft Windows Hardware Compatibility Publisher'
    });
  });

  it('reports vendor when the catalog is valid but signed by another publisher', () => {
    expect(
      classifyDriverSignature({ catalogStatus: 'Valid', signerSubject: 'CN=Acme Devices Ltd, O=Acme, C=US' })
    ).toEqual({ status: 'vendor', signerName: 'Acme Devices Ltd' });
  });

  it('reports unsigned when a catalog exists but its signature does not validate', () => {
    expect(classifyDriverSignature({ catalogStatus: 'NotSigned', signerSubject: null })).toEqual({
      status: 'unsigned',
      signerName: null
    });
    expect(classifyDriverSignature({ catalogStatus: 'HashMismatch', signerSubject: WHQL_SUBJECT }).status).toBe(
      'unsigned'
    );
  });

  it('reports unverified instead of unsigned when there was no catalog to read', () => {
    expect(classifyDriverSignature(null)).toEqual({ status: 'unverified', signerName: null });
    expect(classifyDriverSignature({ catalogStatus: null, signerSubject: null })).toEqual({
      status: 'unverified',
      signerName: null
    });
    expect(classifyDriverSignature({ catalogStatus: '   ' })).toEqual({ status: 'unverified', signerName: null });
  });

  it('extracts the common name and tolerates a subject without CN', () => {
    expect(readSignerName('CN=Microsoft Windows, OU=MOPR, O=Microsoft Corporation')).toBe('Microsoft Windows');
    expect(readSignerName('Acme Devices')).toBe('Acme Devices');
    expect(readSignerName('')).toBeNull();
    expect(readSignerName(undefined)).toBeNull();
  });
});
