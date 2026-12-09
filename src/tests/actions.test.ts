import { describe, it, expect } from 'vitest';
import { actionsHeading, describeActions, incompleteRunMessage } from '../shared/actions';
import type { CountTexts, RunTexts } from '../shared/actions';

/**
 * Both toasts used to say "1 acciones completadas" and the audit log always
 * headed its list with "Acciones completadas", even for a single step. These
 * tests pin the sentences the user sees, for the optimization and the RAM
 * purge.
 */

/** The texts the app passes in Spanish; the module has no default of its own. */
const ACTIONS: CountTexts = { one: '1 acción completada', many: '{count} acciones completadas' };
const HEADINGS: CountTexts = { one: 'Acción completada', many: 'Acciones completadas' };
const SPANISH: RunTexts = { template: '{subject} incompleta: {actions}. {failed}', ...ACTIONS };

describe('describeActions', () => {
  it('says one action in singular for a single completed step', () => {
    expect(describeActions(1, ACTIONS)).toBe('1 acción completada');
  });

  it('keeps the plural for zero and for several steps', () => {
    expect(describeActions(0, ACTIONS)).toBe('0 acciones completadas');
    expect(describeActions(2, ACTIONS)).toBe('2 acciones completadas');
  });
});

describe('actionsHeading', () => {
  it('singularises the audit log list header for one step', () => {
    expect(actionsHeading(1, HEADINGS)).toBe('Acción completada');
    expect(actionsHeading(0, HEADINGS)).toBe('Acciones completadas');
    expect(actionsHeading(3, HEADINGS)).toBe('Acciones completadas');
  });
});

describe('incompleteRunMessage', () => {
  it('reports an optimization that completed one step without the plural bug', () => {
    expect(
      incompleteRunMessage('Optimización', 1, ['El host no confirmó la limpieza de temporales.'], SPANISH)
    ).toBe(
      'Optimización incompleta: 1 acción completada. El host no confirmó la limpieza de temporales.'
    );
  });

  it('keeps the plural for several steps, the RAM purge subject and its failure detail', () => {
    const failed = ['No se pudo medir memoria del host: IPC de Electron: fallo inyectado.'];
    expect(incompleteRunMessage('Purga de RAM', 2, failed, SPANISH)).toBe(
      'Purga de RAM incompleta: 2 acciones completadas. No se pudo medir memoria del host: IPC de Electron: fallo inyectado.'
    );
    expect(incompleteRunMessage('Optimización', 0, failed, SPANISH)).toBe(
      'Optimización incompleta: 0 acciones completadas. No se pudo medir memoria del host: IPC de Electron: fallo inyectado.'
    );
  });
});
