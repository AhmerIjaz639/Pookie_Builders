import { CLINIC_CONFIG } from '../../config/clinic.ts';

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const SHORT_DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Deterministic calendar helper anchored to CLINIC_TODAY in Asia/Karachi (+05:00).
 * Never depends on the host machine's local timezone or wall clock for date math.
 */
export class ClinicClock {
  static getClinicTodayIso(): string {
    return CLINIC_CONFIG.clinicToday;
  }

  static parseIsoDate(isoDate: string): { year: number; month: number; day: number } | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() + 1 !== month ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return { year, month, day };
  }

  static getWeekday(isoDate: string): number {
    const parsed = this.parseIsoDate(isoDate);
    if (!parsed) throw new Error(`Invalid ISO date: ${isoDate}`);
    return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
  }

  static addDays(isoDate: string, days: number): string {
    const parsed = this.parseIsoDate(isoDate);
    if (!parsed) throw new Error(`Invalid ISO date: ${isoDate}`);
    const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  static compareDates(isoA: string, isoB: string): number {
    if (isoA === isoB) return 0;
    return isoA < isoB ? -1 : 1;
  }

  static getDayName(weekday: number): string {
    return DAY_NAMES[weekday] ?? 'Unknown';
  }

  static getClinicTodayDisplay(): string {
    const parsed = this.parseIsoDate(this.getClinicTodayIso())!;
    const wd = this.getWeekday(this.getClinicTodayIso());
    return `${SHORT_DAY_NAMES[wd]} ${parsed.day} ${SHORT_MONTH_NAMES[parsed.month - 1]} ${parsed.year}`;
  }

  static formatDateLong(isoDate: string): string {
    const parsed = this.parseIsoDate(isoDate);
    if (!parsed) return isoDate;
    const wd = this.getWeekday(isoDate);
    return `${DAY_NAMES[wd]} ${parsed.day} ${MONTH_NAMES[parsed.month - 1]} ${parsed.year}`;
  }

  static buildStartIso(isoDate: string, timeHHMM: string): string {
    return `${isoDate}T${timeHHMM}:00${CLINIC_CONFIG.timezoneOffset}`;
  }

  static extractDateAndTime(startIso: string): { date: string; time: string } {
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(startIso);
    if (!match) {
      return { date: startIso.slice(0, 10), time: startIso.slice(11, 16) };
    }
    return { date: match[1], time: match[2] };
  }

  static formatFullStart(startIso: string): string {
    const { date, time } = this.extractDateAndTime(startIso);
    return `${this.formatDateLong(date)} at ${time}`;
  }

  static formatTimestampKarachi(isoUtc: string): string {
    const date = new Date(isoUtc);
    if (Number.isNaN(date.getTime())) return isoUtc;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: CLINIC_CONFIG.timezone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('day')} ${get('month')} ${get('year')} · ${get('hour')}:${get('minute')}`;
  }

  static formatTimeOnlyKarachi(isoUtc: string): string {
    const date = new Date(isoUtc);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: CLINIC_CONFIG.timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }
}
