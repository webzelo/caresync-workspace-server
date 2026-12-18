const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isDateOnly(value: string): boolean {
  if (!DATE_ONLY_PATTERN.test(value)) {
    return false;
  }

  const parts = value.split("-").map(Number);
  const [year, month, day] = parts;

  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isTimeString(value: string): boolean {
  return TIME_PATTERN.test(value);
}

export function toUtcDateTime(dateOnly: string, time: string): Date {
  const dateParts = dateOnly.split("-").map(Number);
  const [year, month, day] = dateParts;
  const timeParts = time.split(":").map(Number);
  const [hour, minute] = timeParts;

  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined
  ) {
    throw new Error("Invalid date or time value");
  }

  return new Date(Date.UTC(year, month - 1, day, hour, minute));
}

export function dateOnlyAfterDays(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
