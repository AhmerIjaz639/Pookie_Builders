import { ClinicClock } from '../scheduling/clock.ts';

export type ParsedIntentType =
  | 'confirm'
  | 'cancel_proposal'
  | 'book'
  | 'reschedule'
  | 'cancel_appointment'
  | 'list_appointments'
  | 'list_doctors'
  | 'check_availability'
  | 'select_slot'
  | 'unknown';

export interface ParsedIntent {
  intent: ParsedIntentType;
  doctorSlug?: string;
  date?: string; // YYYY-MM-DD
  time?: string | 'same_time'; // HH:MM or 'same_time'
  reason?: string;
  appointmentId?: number;
}

const CONFIRM_RE =
  /^\s*(yes|yep|yeah|confirm|confirmed|ok|okay|sure|go ahead|do it|theek hai|thik hai|haan|han|ji|hanji|kar do|kardo|book kar do|done)\s*[.!?]*\s*$/i;

const DECLINE_RE =
  /^\s*(no|nope|cancel|nevermind|never mind|decline|abort|don'?t|mat karo|nahi|na|rehne do|choro|chodo)\s*[.!?]*\s*$/i;

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export class IntentParser {
  static parse(rawText: string, clinicTodayIso = ClinicClock.getClinicTodayIso()): ParsedIntent {
    const clean = rawText.trim();
    if (!clean) return { intent: 'unknown' };

    if (CONFIRM_RE.test(clean)) return { intent: 'confirm' };
    if (DECLINE_RE.test(clean)) return { intent: 'cancel_proposal' };

    const intent = this.detectIntent(clean);
    const doctorSlug = this.detectDoctor(clean);

    // For rescheduling phrases like "I'm busy the day after tomorrow, move my appointment to Friday, same time?",
    // prioritize the target clause ("to Friday", "Friday ko shift") before scanning the whole sentence.
    let date: string | undefined;
    if (intent === 'reschedule') {
      const targetClause = this.extractRescheduleTargetClause(clean);
      if (targetClause) {
        date = this.detectDate(targetClause, clinicTodayIso);
      }
    }
    if (!date) {
      date = this.detectDate(clean, clinicTodayIso);
    }

    const time = this.detectTime(clean);

    // If user simply replied with a slot like "11:30 is fine" or "Friday at 11:30"
    if (intent === 'unknown' && (time || date || doctorSlug)) {
      return { intent: 'select_slot', doctorSlug, date, time };
    }

    return { intent, doctorSlug, date, time };
  }

  static extractRescheduleTargetClause(text: string): string | null {
    // English: "move ... to Friday", "reschedule ... to next Monday", "shift ... for Friday"
    const toMatch = /\b(?:move|shift|reschedule|change|postpone)\b.*?\b(?:to|for|on)\s+(.+)$/i.exec(
      text
    );
    if (toMatch) return toMatch[1];

    // Roman Urdu: "Friday ko shift kar do" or "kal par shift kardo"
    const urduMatch =
      /\b((?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|kal|parson|parso|aaj|\d{4}-\d{2}-\d{2})\s+(?:ko|par|pe)\s+(?:shift|move|kar|tabdeel)/i.exec(
        text
      );
    if (urduMatch) return urduMatch[1];

    return null;
  }

  static detectIntent(text: string): ParsedIntentType {
    const t = text.toLowerCase();

    if (/\b(reschedule|move|shift|change|postpone|tabdeel|badal)\b/.test(t)) {
      return 'reschedule';
    }
    if (
      /\b(cancel|delete|remove|drop|khatam|cancel kar)\b/.test(t) &&
      /\b(appointment|booking|slot|my|meri|mera|dr|doctor)\b/.test(t)
    ) {
      return 'cancel_appointment';
    }
    if (
      /\b(my appointment|my appointments|show.*appointment|view.*appointment|meri appointment|mera appointment|appointments dikha)\b/.test(
        t
      )
    ) {
      return 'list_appointments';
    }
    if (
      /\b(find.*doctor|available doctor|list.*doctor|which doctor|show.*doctor|doctors|kaun se doctor|doctor kon)\b/.test(
        t
      ) &&
      !/\b(book|schedule|at \d|\d{1,2}:\d{2}|baje)\b/.test(t)
    ) {
      return 'list_doctors';
    }
    if (/\b(available slots|availability|free slots|when is .* free|free time|khaali)\b/.test(t)) {
      return 'check_availability';
    }
    if (
      /\b(book|appointment|schedule|reserve|milna|checkup|consultation|see dr|see the|dentist|paediatrician|pediatrician|physician|gp)\b/.test(
        t
      )
    ) {
      return 'book';
    }
    return 'unknown';
  }

  static detectDoctor(text: string): string | undefined {
    const t = text.toLowerCase();
    if (/\b(nadia|rehman|general physician|general|physician|gp|bukhar|fever|flu|cold)\b/.test(t)) {
      return 'nadia-rehman';
    }
    if (/\b(kashif|mir|dentist|dental|tooth|teeth|daant|dant|molar|cavity)\b/.test(t)) {
      return 'kashif-mir';
    }
    if (/\b(amna|farooq|paediatrician|pediatrician|paed|pediatric|child|baby|kid|baccha|bacha|bachay|beti|beta)\b/.test(t)) {
      return 'amna-farooq';
    }
    return undefined;
  }

  static detectDate(text: string, clinicTodayIso: string): string | undefined {
    const t = text.toLowerCase();

    // Exact ISO date
    const isoMatch = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(t);
    if (isoMatch && ClinicClock.parseIsoDate(isoMatch[1])) {
      return isoMatch[1];
    }

    // "18 Dec" / "18 December 2026" / "Dec 18"
    const dmyMatch =
      /\b(\d{1,2})\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)(?:\s+(20\d{2}))?\b/i.exec(
        t
      );
    if (dmyMatch) {
      const day = Number(dmyMatch[1]);
      const month = MONTH_MAP[dmyMatch[2].toLowerCase()];
      const year = dmyMatch[3] ? Number(dmyMatch[3]) : Number(clinicTodayIso.slice(0, 4));
      const candidate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (ClinicClock.parseIsoDate(candidate)) return candidate;
    }

    const mdyMatch =
      /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b/i.exec(
        t
      );
    if (mdyMatch) {
      const month = MONTH_MAP[mdyMatch[1].toLowerCase()];
      const day = Number(mdyMatch[2]);
      const year = mdyMatch[3] ? Number(mdyMatch[3]) : Number(clinicTodayIso.slice(0, 4));
      const candidate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (ClinicClock.parseIsoDate(candidate)) return candidate;
    }

    // Relative expressions (check day-after-tomorrow BEFORE tomorrow)
    if (/\b(day after tomorrow|parson|parso)\b/.test(t)) {
      return ClinicClock.addDays(clinicTodayIso, 2);
    }
    if (/\b(tomorrow|kal)\b/.test(t)) {
      return ClinicClock.addDays(clinicTodayIso, 1);
    }
    if (/\b(yesterday)\b/.test(t)) {
      return ClinicClock.addDays(clinicTodayIso, -1);
    }
    if (/\b(today|aaj)\b/.test(t)) {
      return clinicTodayIso;
    }

    // Day-of-week resolution anchored strictly to CLINIC_TODAY (Tue 15 Dec 2026)
    const dayMatch =
      /\b(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.exec(t);
    if (dayMatch) {
      const isNext = Boolean(dayMatch[1]);
      const targetWday = DAY_NAMES.indexOf(dayMatch[2]);
      const todayWday = ClinicClock.getWeekday(clinicTodayIso);
      let delta = (targetWday - todayWday + 7) % 7;

      // Exact spec rules for Tue 15 Dec 2026:
      // - "Tuesday" (without next) => today (2026-12-15)
      // - "Next Tuesday" => 2026-12-22 (delta = 7)
      // - "Next Monday" => 2026-12-21 (delta = 6)
      // - "Friday" => 2026-12-18 (delta = 3)
      // - "Saturday" => 2026-12-19 (delta = 4)
      if (isNext && delta === 0) {
        delta = 7;
      }
      return ClinicClock.addDays(clinicTodayIso, delta);
    }

    return undefined;
  }

  static detectTime(text: string): string | 'same_time' | undefined {
    const t = text.toLowerCase();
    if (/\b(same time|usi waqt|wohi time|wohi waqt)\b/.test(t)) {
      return 'same_time';
    }

    // HH:MM with optional am/pm
    const hhmm = /\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/.exec(t);
    if (hhmm) {
      let hour = Number(hhmm[1]);
      const min = Number(hhmm[2]);
      const meridiem = hhmm[3];
      if (meridiem === 'pm' && hour < 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
      // If user writes "4:00" or "3:30" without am/pm in a clinic operating 10:00-18:00, map 1-6 -> 13-18
      if (!meridiem && hour >= 1 && hour <= 6) hour += 12;
      if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
        return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      }
    }

    // "4 pm", "11 am", "4 baje", "11 baje"
    const hourOnly = /\b(\d{1,2})\s*(am|pm|baje|o'?clock)\b/.exec(t);
    if (hourOnly) {
      let hour = Number(hourOnly[1]);
      const tag = hourOnly[2];
      if (tag === 'pm' && hour < 12) hour += 12;
      if (tag === 'am' && hour === 12) hour = 0;
      if ((tag === 'baje' || tag.startsWith('o')) && hour >= 1 && hour <= 6) hour += 12;
      if (hour >= 0 && hour <= 23) {
        return `${String(hour).padStart(2, '0')}:00`;
      }
    }

    return undefined;
  }
}
