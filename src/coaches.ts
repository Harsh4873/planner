// Coaches: short, rule-based notes from the last seven days of logs.
// Every line says what it is based on, and nothing is made up when data is missing.

import type { DayKey, PlannerState } from './types.ts';
import { formatHours } from './dates.ts';
import { checklistDone, lastDays, series, sleepQuality, trend, type Trend } from './metrics.ts';

export interface CoachNote {
  id: string;
  title: string;
  trend: Trend;
  headline: string;
  detail: string;
  tip: string;
}

const avg = (v: (number | null)[]) => {
  const xs = v.filter((x): x is number => x !== null);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
};
const count = (v: (number | null)[]) => v.filter((x) => x !== null).length;

export function coachNotes(state: PlannerState, today: DayKey): CoachNote[] {
  const s = state.settings;
  const notes: CoachNote[] = [];

  const sleep = series(state, today, (d) => (d.sleep ? d.sleep.minutes : null));
  const sleepAvg = avg(sleep);
  notes.push({
    id: 'sleep',
    title: 'Sleep coach',
    trend: trend(sleep, s.sleepGoalMin * 60),
    headline: sleepAvg === null ? 'No sleep logged this week yet.' : `You averaged ${formatHours(sleepAvg)} h over ${count(sleep)} logged nights.`,
    detail: sleepAvg === null ? `Your goal is ${s.sleepGoalMin} to ${s.sleepGoalMax} hours.` : `That reads as ${sleepQuality(sleepAvg, s.sleepGoalMin, s.sleepGoalMax)} against your ${s.sleepGoalMin} to ${s.sleepGoalMax} hour goal.`,
    tip: sleepAvg !== null && sleepAvg < s.sleepGoalMin * 60
      ? `Try going to bed ${Math.min(60, Math.round((s.sleepGoalMin * 60 - sleepAvg) / 15) * 15) || 15} minutes earlier tonight.`
      : 'Keep the same wake-up time, weekends included.',
  });

  const water = series(state, today, (d) => d.water);
  const waterAvg = avg(water);
  const daysHit = water.filter((w) => w !== null && w >= s.waterGoal).length;
  notes.push({
    id: 'food',
    title: 'Food coach',
    trend: trend(water, s.waterGoal),
    headline: waterAvg === null ? 'No water logged this week yet.' : `You hit your water goal on ${daysHit} of the last 7 days.`,
    detail: waterAvg === null ? `Your goal is ${s.waterGoal} glasses a day.` : `You average ${waterAvg.toFixed(1)} of ${s.waterGoal} glasses.`,
    tip: daysHit < 4 ? 'Keep a glass by you and log one with every meal.' : 'Nice rhythm. Add a bottle on training days.',
  });

  const steps = series(state, today, (d) => (d.steps ? d.steps : null));
  const stepsAvg = avg(steps);
  notes.push({
    id: 'move',
    title: 'Fitness coach',
    trend: trend(steps, s.stepsGoal),
    headline: stepsAvg === null ? 'No steps logged this week yet.' : `You average ${Math.round(stepsAvg).toLocaleString()} steps on logged days.`,
    detail: `Your goal is ${s.stepsGoal.toLocaleString()} steps.`,
    tip: stepsAvg !== null && stepsAvg < s.stepsGoal ? 'A 15 minute walk after lunch adds about 1,500 steps.' : 'Add one strength session this week.',
  });

  const energy = series(state, today, (d) => d.mind.energy);
  const focus = series(state, today, (d) => d.mind.focus);
  const eAvg = avg(energy);
  const fAvg = avg(focus);
  const calm = state.cards.find((c) => c.id === 'calm');
  const calmVals = calm && calm.items.length ? series(state, today, (d) => checklistDone(calm, d) / calm.items.length) : [];
  notes.push({
    id: 'mind',
    title: 'Mind coach',
    trend: trend(energy, 7),
    headline: eAvg === null ? 'No check-ins this week yet.' : `Energy averaged ${eAvg.toFixed(1)} of 10${fAvg !== null ? ` and focus ${fAvg.toFixed(1)}` : ''}.`,
    detail: calmVals.length && count(calmVals) ? `Calm mind habits done on ${calmVals.filter((v) => v !== null && v >= 1).length} of 7 days.` : 'Check in once a day on Today to see patterns.',
    tip: eAvg !== null && eAvg < 6 ? 'Low energy days often follow short nights. Compare with your sleep.' : 'Try one breathing round before your hardest task.',
  });

  const reading = series(state, today, (d) => (d.reading ? d.reading : null));
  const total = reading.reduce<number>((a, b) => a + (b ?? 0), 0);
  notes.push({
    id: 'reading',
    title: 'Reading coach',
    trend: trend(reading, s.readingGoal),
    headline: total ? `You read ${total} pages in the last 7 days.` : 'No pages logged this week yet.',
    detail: `Your goal is ${s.readingGoal} pages a day.`,
    tip: total < s.readingGoal * 3 ? 'Read 10 pages before bed in place of scrolling.' : 'You are building a real habit. Keep the book where you can see it.',
  });

  const days = lastDays(today);
  const planned = days.map((k) => state.tasks.filter((t) => t.date === k));
  const plannedDays = planned.filter((l) => l.length).length;
  const doneShare = planned.flat().length ? planned.flat().filter((t) => t.done).length / planned.flat().length : null;
  notes.push({
    id: 'plan',
    title: 'Plan coach',
    trend: doneShare === null ? 'Just starting' : doneShare >= 0.8 ? 'On track' : doneShare >= 0.5 ? 'Getting there' : 'Needs love',
    headline: doneShare === null ? 'No plans made this week yet.' : `You finished ${Math.round(doneShare * 100)}% of what you planned on ${plannedDays} days.`,
    detail: 'Based on tasks with a day on your timeline.',
    tip: doneShare !== null && doneShare < 0.6 ? 'Plan three things a day, not ten.' : 'Use Review today each evening to carry what is left.',
  });

  return notes;
}
