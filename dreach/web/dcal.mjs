// Adapted from DecentCalendar's when-picker.js at 08e60c4 (Apache-2.0).
// Use UTC getters throughout: the sandbox's clock never uses the host timezone.
export function monthGrid(anchor) {
  const year = anchor.getUTCFullYear(), month = anchor.getUTCMonth();
  const first = new Date(Date.UTC(year, month, 1));
  return Array.from({ length: 42 }, (_, i) => new Date(Date.UTC(year, month, 1 - first.getUTCDay() + i)));
}
