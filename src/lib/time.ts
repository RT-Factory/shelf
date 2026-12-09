const DAY = 86_400_000;
/** "today", "yesterday", "3 days ago", "2 weeks ago"... Plain words (AGENTS.md rule 5). */
export function ago(t: number, now = Date.now()) {
  const d = Math.floor((now - t) / DAY);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`;
  return `${Math.floor(d / 30)} months ago`;
}
