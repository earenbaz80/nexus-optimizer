/**
 * One shape for every reading the app shows.
 *
 * A value is either something the app actually measured, or an explicit
 * "there is no reading" that the UI renders as "no disponible". Keeping both
 * cases in the type makes it impossible to print a default as if it were a
 * measurement.
 */
import { translateStored } from '../i18n/translations';

export type Measurement<T> = { available: true; value: T } | { available: false };

/** Label for a value the app could not read, in the active language. */
export function unavailableText(): string {
  return translateStored('measurementUnavailable');
}

export const NO_READING: Measurement<never> = { available: false };

export function measured<T>(value: T): Measurement<T> {
  return { available: true, value };
}

export function isAvailable<T>(reading: Measurement<T>): reading is { available: true; value: T } {
  return reading.available === true;
}

export function mapMeasurement<T, U>(reading: Measurement<T>, map: (value: T) => U): Measurement<U> {
  return isAvailable(reading) ? measured(map(reading.value)) : NO_READING;
}

/** Memory or bytes freed: MB under a gigabyte, so 8 MB never prints as 0.01 GB. */
export function formatFreedAmount(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}

export function formatMeasurement<T>(
  reading: Measurement<T>,
  format: (value: T) => string,
  fallback: string = unavailableText()
): string {
  return isAvailable(reading) ? format(reading.value) : fallback;
}
