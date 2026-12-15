import type { Meal } from './data.ts';
export const TARGETS = { kcal: 2350, protein_g: 160, carbs_g: 280, fat_g: 65, fiber_g: 35 } as const;
export type Macro = keyof typeof TARGETS;
export const MACROS: { key: Macro; label: string; unit: string }[] = [
  { key: 'kcal', label: 'Calories', unit: 'kcal' },
  { key: 'protein_g', label: 'Protein', unit: 'g' },
  { key: 'carbs_g', label: 'Carbs', unit: 'g' },
  { key: 'fat_g', label: 'Fat', unit: 'g' },
  { key: 'fiber_g', label: 'Fiber', unit: 'g' },
];
export function macroSummary(meals: Meal[], key: Macro): { eaten: number | null; remaining: number | null; partial: boolean; target: number } {
  const values = meals.map((meal) => meal[key]).filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const eaten = values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  return { eaten, remaining: eaten === null ? null : TARGETS[key] - eaten, partial: values.length > 0 && values.length < meals.length, target: TARGETS[key] };
}
