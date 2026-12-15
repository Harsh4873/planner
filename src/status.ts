export interface PlannerStatus {
  name: string;
  state: 'coming-soon';
  label: string;
}

export const STATUS: PlannerStatus = {
  name: 'Planner',
  state: 'coming-soon',
  label: 'Planner, coming soon',
};

export function statusLine(status: PlannerStatus = STATUS): string {
  return status.label;
}
