/**
 * Signature state of a PnP driver package, read from its catalog.
 *
 * `IsSigned` on Win32_PnPSignedDriver only says "firmado", and it is `false`
 * for drivers Windows ships itself, so it can neither prove nor disprove the
 * WHQL claim. The catalog (.cat) named by the driver's INF is signed by the
 * publisher that certified the package, and `Get-AuthenticodeSignature` reads
 * that signature for real.
 *
 * States:
 * - `whql`: catalog signature valid and signed by the Windows Hardware
 *   Compatibility publisher (the WHQL program).
 * - `vendor`: catalog signature valid, signed by someone else.
 * - `unsigned`: a catalog exists but its signature does not validate
 *   (NotSigned, HashMismatch, NotTrusted, UnknownError).
 * - `unverified`: no catalog could be read; it is a missing reading, not a
 *   statement that the driver is unsigned.
 */

/** @typedef {'whql'|'vendor'|'unsigned'|'unverified'} DriverSignatureStatus */

const WHQL_PUBLISHER = /windows hardware compatibility/i;

/**
 * Common name of a certificate subject: "CN=Acme, O=Acme" -> "Acme".
 * @param {string|null|undefined} subject
 * @returns {string|null}
 */
export function readSignerName(subject) {
  if (typeof subject !== 'string') return null;
  const match = /(?:^|,\s*)CN=([^,]+)/i.exec(subject);
  const value = (match ? match[1] : subject).trim();
  return value.length > 0 ? value : null;
}

/**
 * @param {{ catalogStatus?: string|null, signerSubject?: string|null }|null|undefined} reading
 * @returns {{ status: DriverSignatureStatus, signerName: string|null }}
 */
export function classifyDriverSignature(reading) {
  const catalogStatus = reading && typeof reading.catalogStatus === 'string'
    ? reading.catalogStatus.trim()
    : '';
  if (!catalogStatus) {
    return { status: 'unverified', signerName: null };
  }
  const signerName = readSignerName(reading.signerSubject);
  if (catalogStatus.toLowerCase() !== 'valid') {
    return { status: 'unsigned', signerName };
  }
  return {
    status: signerName && WHQL_PUBLISHER.test(signerName) ? 'whql' : 'vendor',
    signerName
  };
}
