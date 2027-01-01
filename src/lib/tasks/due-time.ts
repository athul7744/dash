import { format } from "date-fns";

/**
 * A due date can hold a time of day, which the Android app reminds at. It is kept in the same
 * column, marked by one second past the minute: a plain day is its midnight, which reads as
 * another hour in another time zone, and a task made from an event holds the moment it was made.
 */
export function dueTime(due: Date | undefined): string | null {
  return due && due.getSeconds() === 1 && due.getMilliseconds() === 0 ? format(due, "HH:mm") : null;
}

/** That day at `time` ("HH:mm"), or with no time. */
export function withDueTime(day: Date, time: string | null): Date {
  const [hour, minute] = time?.split(":").map(Number) ?? [0, 0];
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, time ? 1 : 0);
}
