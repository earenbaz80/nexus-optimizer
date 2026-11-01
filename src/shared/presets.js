/**
 * Presets inspired by ChrisTitusTech/winutil.
 * Each preset references tweak IDs from tweaks.js.
 */

export const PRESETS = [
  {
    id: 'standard',
    name: 'Standard',
    description: 'Balanced defaults for most users. Disables telemetry, hibernation, and consumer features.',
    tweakIds: ['telemetry-disable', 'hibernation-disable', 'consumer-features-disable', 'activity-disable', 'delivery-optimization-disable'],
  },
  {
    id: 'minimal',
    name: 'Minimal',
    description: 'Minimal changes to suit every user. Only essential privacy tweaks.',
    tweakIds: ['telemetry-disable', 'activity-disable'],
  },
  {
    id: 'advanced',
    name: 'Advanced',
    description: 'Deep tweaks for power users. Includes all essential + advanced tweaks.',
    tweakIds: ['telemetry-disable', 'hibernation-disable', 'consumer-features-disable', 'activity-disable', 'delivery-optimization-disable', 'background-apps-disable', 'storage-sense-disable', 'widgets-remove', 'right-click-menu-classic', 'file-extensions-show', 'end-task-taskbar'],
  },
];

export function getPresetById(id) {
  return PRESETS.find((p) => p.id === id) || null;
}