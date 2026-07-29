import dayjs from 'dayjs';

export function formatDate(dateStr: string): string {
  return dayjs(dateStr).format('YYYY-MM-DD HH:mm');
}

export function formatRelativeDate(dateStr: string): string {
  const d = dayjs(dateStr);
  const now = dayjs();
  const diffDays = now.diff(d, 'day');

  if (diffDays === 0) return d.format('HH:mm');
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
  return d.format('YYYY-MM-DD');
}

export function truncateSha(sha: string, len = 7): string {
  return sha.substring(0, len);
}
