/** The people bar's width, in percent of the largest people count in the list. */
export function peopleBarWidth(people: number, max: number): number {
  if (max <= 0) return 0;
  return Math.round(Math.min(100, Math.max(0, (people / max) * 100)));
}
