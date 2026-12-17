export function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function localDateBounds(dateKey: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new Error("Fecha inválida");

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const start = new Date(year, month, day);
  if (
    start.getFullYear() !== year ||
    start.getMonth() !== month ||
    start.getDate() !== day
  ) {
    throw new Error("Fecha inválida");
  }
  const end = new Date(year, month, day + 1);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "local"
  };
}

export function isDailyBackupDue(now: Date, scheduledTime: string, lastRunDate: string | null) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduledTime)) return false;
  const today = localDateKey(now);
  if (lastRunDate === today) return false;
  const [hour, minute] = scheduledTime.split(":").map(Number);
  return now.getHours() > hour || (now.getHours() === hour && now.getMinutes() >= minute);
}

export function isSnapshotExpired(snapshotDate: string, today: string, retentionDays: number) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match || !/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) return false;
  const cutoff = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  cutoff.setUTCDate(cutoff.getUTCDate() - retentionDays);
  return snapshotDate < cutoff.toISOString().slice(0, 10);
}
