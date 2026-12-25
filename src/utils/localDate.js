// Date fields want "2026-12-24" in the time zone of the visitor. toISOString() gives the day
// in Greenwich, which here is still yesterday for the first hour or two after midnight.
export const isoDate = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');

/** Today, or the day `days` later, for a date field. */
export function localDate(days = 0) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return isoDate(date);
}
