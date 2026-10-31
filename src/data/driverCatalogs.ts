import { DriverItem, SoftwareItem } from '../types/system';

// Note: In strict real mode, all drivers and software are dynamically discovered from host and hardware APIs.
// No simulated catalogs are used.
export const WINDOWS_DRIVERS_CATALOG: DriverItem[] = [];
export const WINDOWS_SOFTWARE_CATALOG: SoftwareItem[] = [];
export const ANDROID_DRIVERS_CATALOG: DriverItem[] = [];
export const ANDROID_SOFTWARE_CATALOG: SoftwareItem[] = [];
