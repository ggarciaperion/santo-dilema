/** Business hours helper — shared by frontend and backend. */

export const BUSINESS_TZ   = "America/Lima";
export const OPEN_HOUR     = 18; // 18:00 Lima
export const CLOSE_HOUR    = 23; // 23:00 Lima
// Open days: 0=Sun, 3=Wed, 4=Thu, 5=Fri, 6=Sat
export const OPEN_DAYS     = new Set([0, 3, 4, 5, 6]);

function peruDate(d = new Date()): Date {
  return new Date(d.toLocaleString("en-US", { timeZone: BUSINESS_TZ }));
}

export function isOpenNow(now = new Date()): boolean {
  const p = peruDate(now);
  return OPEN_DAYS.has(p.getDay()) && p.getHours() >= OPEN_HOUR && p.getHours() < CLOSE_HOUR;
}

export function isScheduledTimeValid(timeStr: string, now = new Date()): boolean {
  // timeStr format: "HH:MM"
  const hour = parseInt(timeStr.split(":")[0], 10);
  if (!Number.isFinite(hour)) return false;
  return hour >= OPEN_HOUR && hour < CLOSE_HOUR;
}

/** Human-readable next opening time in Lima locale */
export function nextOpeningTime(): string {
  return `hoy a las ${OPEN_HOUR}:00` ;
}
