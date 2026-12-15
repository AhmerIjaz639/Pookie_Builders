import { getDb } from '../../database/connection.ts';
import { CLINIC_CONFIG } from '../../config/clinic.ts';
import { ClinicClock } from './clock.ts';

export interface DoctorRecord {
  id: number;
  slug: string;
  name: string;
  specialty: string;
  workingDays: number[];
  startTime: string;
  endTime: string;
  consultationFeePkr: number;
  room: string;
  bio: string;
}

export interface SlotOption {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  startAt: string; // ISO +05:00
  label: string; // e.g. "Friday 18 December 2026 at 11:00"
  doctorSlug: string;
  doctorName: string;
}

export interface AvailabilityResult {
  valid: boolean;
  code:
    | 'OK'
    | 'AVAILABLE'
    | 'CLINIC_CLOSED'
    | 'DOCTOR_NOT_WORKING'
    | 'INVALID_TIME'
    | 'OUTSIDE_HOURS'
    | 'PAST_APPOINTMENT'
    | 'SLOT_UNAVAILABLE'
    | 'INVALID_DATE';
  message: string;
  slots: SlotOption[];
  alternatives: SlotOption[];
}

function mapDoctorRow(row: {
  id: number;
  slug: string;
  name: string;
  specialty: string;
  working_days_json: string;
  start_time: string;
  end_time: string;
  consultation_fee_pkr: number;
  room: string;
  bio: string;
}): DoctorRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    specialty: row.specialty,
    workingDays: JSON.parse(row.working_days_json) as number[],
    startTime: row.start_time,
    endTime: row.end_time,
    consultationFeePkr: row.consultation_fee_pkr,
    room: row.room,
    bio: row.bio,
  };
}

export class AvailabilityService {
  static listDoctors(): DoctorRecord[] {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM doctors ORDER BY id ASC').all() as Array<
      Parameters<typeof mapDoctorRow>[0]
    >;
    return rows.map(mapDoctorRow);
  }

  static findDoctorBySlug(slug: string): DoctorRecord | null {
    const db = getDb();
    const row = db.prepare('SELECT * FROM doctors WHERE slug = ?').get(slug) as
      | Parameters<typeof mapDoctorRow>[0]
      | undefined;
    return row ? mapDoctorRow(row) : null;
  }

  static findDoctorById(id: number): DoctorRecord | null {
    const db = getDb();
    const row = db.prepare('SELECT * FROM doctors WHERE id = ?').get(id) as
      | Parameters<typeof mapDoctorRow>[0]
      | undefined;
    return row ? mapDoctorRow(row) : null;
  }

  static findDoctorByUserId(userId: number): DoctorRecord | null {
    const db = getDb();
    const row = db
      .prepare('SELECT d.* FROM doctors d WHERE d.user_id = ?')
      .get(userId) as Parameters<typeof mapDoctorRow>[0] | undefined;
    return row ? mapDoctorRow(row) : null;
  }

  static generateDoctorDaySlots(doctor: DoctorRecord, isoDate: string): SlotOption[] {
    const [startH, startM] = doctor.startTime.split(':').map(Number);
    const [endH, endM] = doctor.endTime.split(':').map(Number);
    const startTotal = startH * 60 + startM;
    const endTotal = endH * 60 + endM;
    const step = CLINIC_CONFIG.slotDurationMinutes;

    const slots: SlotOption[] = [];
    for (let mins = startTotal; mins + step <= endTotal; mins += step) {
      const hh = String(Math.floor(mins / 60)).padStart(2, '0');
      const mm = String(mins % 60).padStart(2, '0');
      const time = `${hh}:${mm}`;
      const startAt = ClinicClock.buildStartIso(isoDate, time);
      slots.push({
        date: isoDate,
        time,
        startAt,
        label: ClinicClock.formatFullStart(startAt),
        doctorSlug: doctor.slug,
        doctorName: doctor.name,
      });
    }
    return slots;
  }

  static validateDateForDoctor(doctor: DoctorRecord, isoDate: string): AvailabilityResult {
    if (!ClinicClock.parseIsoDate(isoDate)) {
      return {
        valid: false,
        code: 'INVALID_DATE',
        message: 'Please provide a valid date (YYYY-MM-DD).',
        slots: [],
        alternatives: this.nearestAlternatives(doctor, ClinicClock.getClinicTodayIso()),
      };
    }

    const clinicToday = ClinicClock.getClinicTodayIso();
    if (ClinicClock.compareDates(isoDate, clinicToday) < 0) {
      return {
        valid: false,
        code: 'PAST_APPOINTMENT',
        message: `${ClinicClock.formatDateLong(isoDate)} is in the past relative to the clinic date (${ClinicClock.getClinicTodayDisplay()}).`,
        slots: [],
        alternatives: this.nearestAlternatives(doctor, clinicToday),
      };
    }

    const wday = ClinicClock.getWeekday(isoDate);
    if (wday === 0 || wday === 6) {
      return {
        valid: false,
        code: 'CLINIC_CLOSED',
        message: `${CLINIC_CONFIG.name} is closed on Saturday and Sunday.`,
        slots: [],
        alternatives: this.nearestAlternatives(doctor, ClinicClock.addDays(isoDate, 1)),
      };
    }

    if (!doctor.workingDays.includes(wday)) {
      const dayNames = doctor.workingDays.map((d) => ClinicClock.getDayName(d)).join(', ');
      return {
        valid: false,
        code: 'DOCTOR_NOT_WORKING',
        message: `${doctor.name} (${doctor.specialty}) is not available on ${ClinicClock.getDayName(wday)}s. Working days: ${dayNames} (${doctor.startTime}–${doctor.endTime}).`,
        slots: [],
        alternatives: this.nearestAlternatives(doctor, ClinicClock.addDays(isoDate, 1)),
      };
    }

    return {
      valid: true,
      code: 'OK',
      message: 'Working day.',
      slots: [],
      alternatives: [],
    };
  }

  static getSlotsForDoctorOnDate(
    doctor: DoctorRecord,
    isoDate: string,
    excludeAppointmentId?: number
  ): AvailabilityResult {
    const dateCheck = this.validateDateForDoctor(doctor, isoDate);
    if (!dateCheck.valid) return dateCheck;

    const allSlots = this.generateDoctorDaySlots(doctor, isoDate);
    const db = getDb();

    const rows = excludeAppointmentId
      ? (db
          .prepare(
            `SELECT start_at FROM appointments
             WHERE doctor_id = ? AND status = 'booked' AND start_at LIKE ? AND id != ?`
          )
          .all(doctor.id, `${isoDate}%`, excludeAppointmentId) as Array<{ start_at: string }>)
      : (db
          .prepare(
            `SELECT start_at FROM appointments
             WHERE doctor_id = ? AND status = 'booked' AND start_at LIKE ?`
          )
          .all(doctor.id, `${isoDate}%`) as Array<{ start_at: string }>);

    const bookedTimes = new Set(rows.map((r) => ClinicClock.extractDateAndTime(r.start_at).time));
    const freeSlots = allSlots.filter((s) => !bookedTimes.has(s.time));

    if (freeSlots.length === 0) {
      return {
        valid: false,
        code: 'SLOT_UNAVAILABLE',
        message: `${doctor.name} is fully booked on ${ClinicClock.formatDateLong(isoDate)}.`,
        slots: [],
        alternatives: this.nearestAlternatives(doctor, ClinicClock.addDays(isoDate, 1)),
      };
    }

    return {
      valid: true,
      code: 'OK',
      message: `Found ${freeSlots.length} available slot(s) for ${doctor.name} on ${ClinicClock.formatDateLong(isoDate)}.`,
      slots: freeSlots,
      alternatives: [],
    };
  }

  static validateSlot(params: {
    doctor: DoctorRecord;
    date: string;
    time: string;
    excludeAppointmentId?: number;
  }): AvailabilityResult {
    const { doctor, date, time, excludeAppointmentId } = params;
    const dateCheck = this.validateDateForDoctor(doctor, date);
    if (!dateCheck.valid) return dateCheck;

    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(time)) {
      return {
        valid: false,
        code: 'INVALID_TIME',
        message: 'Invalid time format. Please select a 30-minute slot such as 10:00 or 11:30.',
        slots: [],
        alternatives: this.nearestAlternatives(doctor, date),
      };
    }

    const minutes = Number(time.split(':')[1]);
    if (minutes !== 0 && minutes !== 30) {
      return {
        valid: false,
        code: 'INVALID_TIME',
        message: 'Only 30-minute appointment slots are permitted (on the hour or half-hour).',
        slots: [],
        alternatives: this.nearestAlternatives(doctor, date),
      };
    }

    const allSlots = this.generateDoctorDaySlots(doctor, date);
    const matchedSlot = allSlots.find((s) => s.time === time);
    if (!matchedSlot) {
      return {
        valid: false,
        code: 'OUTSIDE_HOURS',
        message: `${doctor.name} sees patients between ${doctor.startTime} and ${doctor.endTime} (last appointment starts 30 minutes before closing).`,
        slots: [],
        alternatives: this.nearestAlternatives(doctor, date),
      };
    }

    const db = getDb();
    const conflict = excludeAppointmentId
      ? db
          .prepare(
            `SELECT id FROM appointments
             WHERE doctor_id = ? AND start_at = ? AND status = 'booked' AND id != ?`
          )
          .get(doctor.id, matchedSlot.startAt, excludeAppointmentId)
      : db
          .prepare(
            `SELECT id FROM appointments
             WHERE doctor_id = ? AND start_at = ? AND status = 'booked'`
          )
          .get(doctor.id, matchedSlot.startAt);

    if (conflict) {
      return {
        valid: false,
        code: 'SLOT_UNAVAILABLE',
        message: `${doctor.name} is already booked on ${matchedSlot.label}.`,
        slots: [],
        alternatives: this.nearestAlternatives(doctor, date, 6, excludeAppointmentId),
      };
    }

    return {
      valid: true,
      code: 'AVAILABLE',
      message: `${doctor.name} is available on ${matchedSlot.label}.`,
      slots: [matchedSlot],
      alternatives: [],
    };
  }

  static nearestAlternatives(
    doctor: DoctorRecord,
    fromIsoDate: string,
    limit = 6,
    excludeAppointmentId?: number
  ): SlotOption[] {
    const clinicToday = ClinicClock.getClinicTodayIso();
    let cursor =
      ClinicClock.parseIsoDate(fromIsoDate) && ClinicClock.compareDates(fromIsoDate, clinicToday) >= 0
        ? fromIsoDate
        : clinicToday;

    const results: SlotOption[] = [];
    for (let i = 0; i < 14 && results.length < limit; i++) {
      const check = this.getSlotsForDoctorOnDate(doctor, cursor, excludeAppointmentId);
      if (check.valid) {
        for (const slot of check.slots) {
          results.push(slot);
          if (results.length >= limit) break;
        }
      }
      cursor = ClinicClock.addDays(cursor, 1);
    }
    return results;
  }
}
