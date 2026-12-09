import React from 'react';
import { Measurement, unavailableText, isAvailable } from '../../shared/measurement';

interface MeasuredValueProps<T> {
  reading: Measurement<T>;
  format: (value: T) => React.ReactNode;
  /** Shown when there is no reading; defaults to "no disponible". */
  fallback?: React.ReactNode;
  className?: string;
}

/**
 * Single place that decides how a missing reading looks, so every panel says
 * "no disponible" instead of inventing a value or printing "undefined".
 */
export function MeasuredValue<T>({ reading, format, fallback = unavailableText(), className }: MeasuredValueProps<T>) {
  return <span className={className}>{isAvailable(reading) ? format(reading.value) : fallback}</span>;
}
