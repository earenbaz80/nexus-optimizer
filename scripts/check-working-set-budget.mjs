#!/usr/bin/env node
/**
 * Fails when the idle working set measured by measure-working-set.mjs exceeds
 * the budget. Reads the same JSON the workflow uploads as an artifact.
 *
 * Usage:
 *   node scripts/check-working-set-budget.mjs working-set.json 550
 *   WORKING_SET_BUDGET_MB=550 node scripts/check-working-set-budget.mjs working-set.json
 */
import { readFileSync } from 'node:fs';

const [jsonPath, budgetArg] = process.argv.slice(2);
const budget = Number(budgetArg ?? process.env.WORKING_SET_BUDGET_MB);

if (!jsonPath) {
  console.error('Falta la ruta al JSON de la medición (working-set.json)');
  process.exit(2);
}
if (!Number.isFinite(budget) || budget <= 0) {
  console.error('Falta un presupuesto válido en MB (argumento o WORKING_SET_BUDGET_MB)');
  process.exit(2);
}

let result;
try {
  result = JSON.parse(readFileSync(jsonPath, 'utf8'));
} catch (error) {
  console.error(`No se pudo leer ${jsonPath}: ${error.message}`);
  process.exit(2);
}

const { medianMb } = result;
if (typeof medianMb !== 'number' || !Number.isFinite(medianMb)) {
  console.error(`${jsonPath} no tiene una mediana válida (medianMb: ${medianMb})`);
  process.exit(2);
}

console.log(`working set en reposo: ${medianMb} MB (presupuesto: ${budget} MB)`);

if (medianMb > budget) {
  console.error(
    `Regresión: ${medianMb} MB supera el presupuesto de ${budget} MB por ${(medianMb - budget).toFixed(1)} MB.`
  );
  process.exit(1);
}

console.log(`Dentro del presupuesto: ${(budget - medianMb).toFixed(1)} MB de margen.`);
