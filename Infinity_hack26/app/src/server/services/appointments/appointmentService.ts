import { getDb, runInTransaction } from '../../database/connection.ts';
import { CLINIC_CONFIG } from '../../config/clinic.ts';
import { AvailabilityService, DoctorRecord, SlotOption } from '../scheduling/availabilityService.ts';
import { ClinicClock } from '../scheduling/clock.ts';

export class AppointmentError extends Error {
  code: string;
  statusCode: number;
  alternatives: SlotOption[];

  constructor(message: string, code: string, statusCode = 422, alternatives: SlotOption[] = []) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.alternatives = alternatives;
  }
}

export interface AppointmentView {
  id: number;
  doctorId: number;
  doctorSlug: string;
  doctorName: string;
  specialty: string;
  room: string;
  consultationFeePkr: number;
  patientId: number;
  patientName: string;
  patientEmail: string;
  startAt: string;
  dateIso: string;
  dateFull: string;
  time: string;
  formattedStart: string;
  status: 'booked' | 'cancelled';
  reason: string | null;
  paymentStatus: 'unpaid' | 'paid' | 'waived';
  createdAt: string;
  updatedAt: string;
}

export interface ChangeLogView {
  id: number;
  appointmentId: number;
  patientName: string;
  doctorName: string;
  specialty: string;
  action: 'booked' | 'rescheduled' | 'cancelled' | 'edited';
  oldStart: string | null;
  newStart: string | null;
  by: string;
  time: string;
  note: string | null;
}

type RawAppointmentRow = {
  id: number;
  doctor_id: number;
  doctor_slug: string;
  doctor_name: string;
  specialty: string;
  room: string;
  consultation_fee_pkr: number;
  patient_id: number;
  patient_name: string;
  patient_email: string;
  start_at: string;
  status: 'booked' | 'cancelled';
  reason: string | null;
  payment_status: 'unpaid' | 'paid' | 'waived';
  created_at: string;
  updated_at: string;
};

function mapAppointmentRow(row: RawAppointmentRow): AppointmentView {
  const { date, time } = ClinicClock.extractDateAndTime(row.start_at);
  return {
    id: row.id,
    doctorId: row.doctor_id,
    doctorSlug: row.doctor_slug,
    doctorName: row.doctor_name,
    specialty: row.specialty,
    room: row.room,
    consultationFeePkr: row.consultation_fee_pkr,
    patientId: row.patient_id,
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    startAt: row.start_at,
    dateIso: date,
    dateFull: ClinicClock.formatDateLong(date),
    time,
    formattedStart: ClinicClock.formatFullStart(row.start_at),
    status: row.status,
    reason: row.reason,
    paymentStatus: row.payment_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const APPOINTMENT_SELECT = `
  SELECT
    a.id, a.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.specialty, d.room,
    d.consultation_fee_pkr, a.patient_id, u.name AS patient_name, u.email AS patient_email,
    a.start_at, a.status, a.reason, a.payment_status, a.created_at, a.updated_at
  FROM appointments a
  INNER JOIN doctors d ON d.id = a.doctor_id
  INNER JOIN users u ON u.id = a.patient_id
`;

export class AppointmentService {
  static listForPatient(patientId: number): AppointmentView[] {
    const db = getDb();
    const rows = db
      .prepare(`${APPOINTMENT_SELECT} WHERE a.patient_id = ? ORDER BY CASE WHEN a.status = 'booked' THEN 0 ELSE 1 END, a.start_at ASC`)
      .all(patientId) as RawAppointmentRow[];
    return rows.map(mapAppointmentRow);
  }

  static listBookedForPatient(patientId: number): AppointmentView[] {
    const db = getDb();
    const rows = db
      .prepare(`${APPOINTMENT_SELECT} WHERE a.patient_id = ? AND a.status = 'booked' ORDER BY a.start_at ASC`)
      .all(patientId) as RawAppointmentRow[];
    return rows.map(mapAppointmentRow);
  }

  static findById(appointmentId: number): AppointmentView | null {
    const db = getDb();
    const row = db
      .prepare(`${APPOINTMENT_SELECT} WHERE a.id = ?`)
      .get(appointmentId) as RawAppointmentRow | undefined;
    return row ? mapAppointmentRow(row) : null;
  }

  static listAllForReception(filters: { doctorSlug?: string; date?: string; status?: string }): {
    stats: { total: number; booked: number; cancelled: number };
    appointments: AppointmentView[];
  } {
    const db = getDb();
    const conditions: string[] = [];
    const params: Array<string> = [];

    if (filters.doctorSlug) {
      conditions.push('d.slug = ?');
      params.push(filters.doctorSlug);
    }
    if (filters.date && ClinicClock.parseIsoDate(filters.date)) {
      conditions.push('a.start_at LIKE ?');
      params.push(`${filters.date}%`);
    }
    if (filters.status && (filters.status === 'booked' || filters.status === 'cancelled')) {
      conditions.push('a.status = ?');
      params.push(filters.status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(`${APPOINTMENT_SELECT} ${whereClause} ORDER BY CASE WHEN a.status = 'booked' THEN 0 ELSE 1 END, a.start_at ASC`)
      .all(...params) as RawAppointmentRow[];

    const counts = db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'booked' THEN 1 ELSE 0 END) AS booked,
          SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
         FROM appointments`
      )
      .get() as { total: number; booked: number | null; cancelled: number | null };

    return {
      stats: {
        total: counts.total ?? 0,
        booked: counts.booked ?? 0,
        cancelled: counts.cancelled ?? 0,
      },
      appointments: rows.map(mapAppointmentRow),
    };
  }

  static listChangeHistory(limit = 100): ChangeLogView[] {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT
          c.id, c.appointment_id, c.action, c.old_start, c.new_start, c.note, c.created_at,
          actor.name AS actor_name,
          patient.name AS patient_name,
          d.name AS doctor_name,
          d.specialty
         FROM change_logs c
         INNER JOIN users actor ON actor.id = c.actor_id
         INNER JOIN appointments a ON a.id = c.appointment_id
         INNER JOIN users patient ON patient.id = a.patient_id
         INNER JOIN doctors d ON d.id = a.doctor_id
         ORDER BY c.id DESC
         LIMIT ?`
      )
      .all(limit) as Array<{
      id: number;
      appointment_id: number;
      action: 'booked' | 'rescheduled' | 'cancelled';
      old_start: string | null;
      new_start: string | null;
      note: string | null;
      created_at: string;
      actor_name: string;
      patient_name: string;
      doctor_name: string;
      specialty: string;
    }>;

    const history: Array<ChangeLogView & { createdAt: string }> = rows.map((r) => ({
      id: r.id,
      appointmentId: r.appointment_id,
      patientName: r.patient_name,
      doctorName: r.doctor_name,
      specialty: r.specialty,
      action: r.action,
      oldStart: r.old_start ? ClinicClock.formatFullStart(r.old_start) : null,
      newStart: r.new_start ? ClinicClock.formatFullStart(r.new_start) : null,
      by: r.actor_name,
      time: ClinicClock.formatTimestampKarachi(r.created_at),
      note: r.note,
      createdAt: r.created_at,
    }));

    const edits = db
      .prepare(
        `SELECT e.id, e.appointment_id, e.summary, e.created_at, actor.name AS actor_name,
          patient.name AS patient_name, d.name AS doctor_name, d.specialty
         FROM reception_edits e
         INNER JOIN users actor ON actor.id = e.actor_id
         INNER JOIN appointments a ON a.id = e.appointment_id
         INNER JOIN users patient ON patient.id = a.patient_id
         INNER JOIN doctors d ON d.id = a.doctor_id
         ORDER BY e.id DESC
         LIMIT ?`
      )
      .all(limit) as Array<{
      id: number;
      appointment_id: number;
      summary: string;
      created_at: string;
      actor_name: string;
      patient_name: string;
      doctor_name: string;
      specialty: string;
    }>;

    history.push(
      ...edits.map((edit) => ({
        id: -edit.id,
        appointmentId: edit.appointment_id,
        patientName: edit.patient_name,
        doctorName: edit.doctor_name,
        specialty: edit.specialty,
        action: 'edited' as const,
        oldStart: null,
        newStart: null,
        by: edit.actor_name,
        time: ClinicClock.formatTimestampKarachi(edit.created_at),
        note: edit.summary,
        createdAt: edit.created_at,
      }))
    );

    return history
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map(({ createdAt: _createdAt, ...entry }) => entry);
  }

  static editForReception(params: {
    appointmentId: number;
    actorId: number;
    patientName: string;
    patientEmail: string;
    doctorSlug: string;
    date: string;
    time: string;
    reason: string | null;
  }): AppointmentView {
    let targetDoctor: DoctorRecord | null = null;
    try {
      runInTransaction((db) => {
        const existing = db
          .prepare(
            `SELECT a.id, a.patient_id, a.doctor_id, a.start_at, a.status,
              u.name AS patient_name, u.email AS patient_email, a.reason
             FROM appointments a INNER JOIN users u ON u.id = a.patient_id
             WHERE a.id = ?`
          )
          .get(params.appointmentId) as
          | {
              id: number;
              patient_id: number;
              doctor_id: number;
              start_at: string;
              status: string;
              patient_name: string;
              patient_email: string;
              reason: string | null;
            }
          | undefined;

        if (!existing) {
          throw new AppointmentError('Appointment not found.', 'NOT_FOUND', 404);
        }
        if (existing.status !== 'booked') {
          throw new AppointmentError(
            'Only active booked appointments can be edited.',
            'INVALID_STATE',
            422
          );
        }

        targetDoctor = AvailabilityService.findDoctorBySlug(params.doctorSlug);
        if (!targetDoctor) {
          throw new AppointmentError('Select a valid doctor.', 'INVALID_DOCTOR', 422);
        }

        const patientName = params.patientName.trim();
        const patientEmail = params.patientEmail.trim().toLowerCase();
        if (!patientName || patientName.length > 120) {
          throw new AppointmentError('Patient name must be between 1 and 120 characters.', 'INVALID_INPUT');
        }
        if (
          patientEmail.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patientEmail)
        ) {
          throw new AppointmentError('Enter a valid patient email address.', 'INVALID_INPUT');
        }
        if (params.reason && params.reason.length > 500) {
          throw new AppointmentError('Visit reason must be 500 characters or fewer.', 'INVALID_INPUT');
        }

        const duplicateEmail = db
          .prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?')
          .get(patientEmail, existing.patient_id);
        if (duplicateEmail) {
          throw new AppointmentError(
            'That email address belongs to another account.',
            'EMAIL_IN_USE',
            409
          );
        }

        const newStart = ClinicClock.buildStartIso(params.date, params.time);
        const scheduleChanged =
          targetDoctor.id !== existing.doctor_id || newStart !== existing.start_at;
        if (scheduleChanged) {
          const availability = AvailabilityService.validateSlot({
            doctor: targetDoctor,
            date: params.date,
            time: params.time,
            excludeAppointmentId: existing.id,
          });
          if (!availability.valid) {
            throw new AppointmentError(
              availability.message,
              availability.code,
              422,
              availability.alternatives
            );
          }
        }

        const now = new Date().toISOString();
        const normalizedReason = params.reason?.trim() || null;
        const profileChanged =
          patientName !== existing.patient_name ||
          patientEmail !== existing.patient_email.toLowerCase() ||
          normalizedReason !== existing.reason;

        db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(
          patientName,
          patientEmail,
          existing.patient_id
        );
        db.prepare(
          `UPDATE appointments
           SET doctor_id = ?, start_at = ?, reason = ?, updated_at = ?
           WHERE id = ?`
        ).run(targetDoctor.id, newStart, normalizedReason, now, existing.id);

        if (scheduleChanged) {
          db.prepare(
            `INSERT INTO change_logs
              (appointment_id, action, old_start, new_start, actor_id, note, created_at)
             VALUES (?, 'rescheduled', ?, ?, ?, ?, ?)`
          ).run(
            existing.id,
            existing.start_at,
            newStart,
            params.actorId,
            `Reception changed appointment to ${targetDoctor.name} · ${ClinicClock.formatFullStart(newStart)}`,
            now
          );
        }
        if (profileChanged) {
          const changedDetails = [
            patientName !== existing.patient_name || patientEmail !== existing.patient_email.toLowerCase()
              ? 'patient details'
              : '',
            normalizedReason !== existing.reason ? 'visit reason' : '',
          ].filter(Boolean);
          db.prepare(
            `INSERT INTO reception_edits (appointment_id, actor_id, summary, created_at)
             VALUES (?, ?, ?, ?)`
          ).run(existing.id, params.actorId, `Reception updated ${changedDetails.join(' and ')}.`, now);
        }
      });

      return this.findById(params.appointmentId)!;
    } catch (err) {
      if (err instanceof AppointmentError) throw err;
      if (isUniqueConstraintError(err)) {
        const alternatives =
          targetDoctor && ClinicClock.parseIsoDate(params.date)
            ? AvailabilityService.nearestAlternatives(
                targetDoctor,
                params.date,
                6,
                params.appointmentId
              )
            : [];
        throw new AppointmentError(
          'That appointment slot is no longer available. Choose an available alternative.',
          'SLOT_TAKEN_DURING_CONFIRMATION',
          409,
          alternatives
        );
      }
      throw err;
    }
  }

  static createAppointment(params: {
    patientId: number;
    actorId: number;
    doctor: DoctorRecord;
    date: string;
    time: string;
    reason?: string | null;
  }): AppointmentView {
    try {
      const createdId = runInTransaction((db) => {
        const check = AvailabilityService.validateSlot({
          doctor: params.doctor,
          date: params.date,
          time: params.time,
        });
        if (!check.valid) {
          throw new AppointmentError(check.message, check.code, 422, check.alternatives);
        }

        const startAt = ClinicClock.buildStartIso(params.date, params.time);
        const now = new Date().toISOString();
        const paymentStatus = CLINIC_CONFIG.paymentRequiredForBooking ? 'unpaid' : 'unpaid';

        const res = db
          .prepare(
            `INSERT INTO appointments
              (doctor_id, patient_id, start_at, status, reason, payment_status, created_at, updated_at)
             VALUES (?, ?, ?, 'booked', ?, ?, ?, ?)`
          )
          .run(
            params.doctor.id,
            params.patientId,
            startAt,
            params.reason?.trim() || null,
            paymentStatus,
            now,
            now
          );

        const appointmentId = Number(res.lastInsertRowid);
        db.prepare(
          `INSERT INTO change_logs
            (appointment_id, action, old_start, new_start, actor_id, note, created_at)
           VALUES (?, 'booked', NULL, ?, ?, ?, ?)`
        ).run(
          appointmentId,
          startAt,
          params.actorId,
          `Booked ${params.doctor.name} for ${ClinicClock.formatFullStart(startAt)}`,
          now
        );

        return appointmentId;
      });

      return this.findById(createdId)!;
    } catch (err) {
      if (err instanceof AppointmentError) throw err;
      if (isUniqueConstraintError(err)) {
        const alts = AvailabilityService.nearestAlternatives(params.doctor, params.date);
        throw new AppointmentError(
          'That slot was just taken by another patient during confirmation. Please choose one of the available alternatives.',
          'SLOT_TAKEN_DURING_CONFIRMATION',
          409,
          alts
        );
      }
      throw err;
    }
  }

  static rescheduleAppointment(params: {
    appointmentId: number;
    patientId: number;
    actorId: number;
    newDoctor?: DoctorRecord;
    date: string;
    time: string;
  }): AppointmentView {
    let targetDoctorForError: DoctorRecord | null = params.newDoctor ?? null;
    try {
      runInTransaction((db) => {
        const existing = db
          .prepare('SELECT id, doctor_id, patient_id, start_at, status FROM appointments WHERE id = ?')
          .get(params.appointmentId) as
          | {
              id: number;
              doctor_id: number;
              patient_id: number;
              start_at: string;
              status: string;
            }
          | undefined;

        if (!existing) {
          throw new AppointmentError('Appointment not found.', 'NOT_FOUND', 404);
        }
        if (existing.patient_id !== params.patientId) {
          throw new AppointmentError(
            'You are not authorized to modify this appointment.',
            'FORBIDDEN',
            403
          );
        }
        if (existing.status !== 'booked') {
          throw new AppointmentError(
            'Only active booked appointments can be rescheduled.',
            'INVALID_STATE',
            422
          );
        }

        const doctor = params.newDoctor ?? AvailabilityService.findDoctorById(existing.doctor_id);
        if (!doctor) {
          throw new AppointmentError('Doctor not found.', 'NOT_FOUND', 404);
        }
        targetDoctorForError = doctor;

        const check = AvailabilityService.validateSlot({
          doctor,
          date: params.date,
          time: params.time,
          excludeAppointmentId: existing.id,
        });
        if (!check.valid) {
          throw new AppointmentError(check.message, check.code, 422, check.alternatives);
        }

        const newStart = ClinicClock.buildStartIso(params.date, params.time);
        const now = new Date().toISOString();

        db.prepare(
          'UPDATE appointments SET doctor_id = ?, start_at = ?, updated_at = ? WHERE id = ?'
        ).run(doctor.id, newStart, now, existing.id);

        db.prepare(
          `INSERT INTO change_logs
            (appointment_id, action, old_start, new_start, actor_id, note, created_at)
           VALUES (?, 'rescheduled', ?, ?, ?, ?, ?)`
        ).run(
          existing.id,
          existing.start_at,
          newStart,
          params.actorId,
          `Rescheduled from ${ClinicClock.formatFullStart(existing.start_at)} to ${ClinicClock.formatFullStart(newStart)}`,
          now
        );
      });

      return this.findById(params.appointmentId)!;
    } catch (err) {
      if (err instanceof AppointmentError) throw err;
      if (isUniqueConstraintError(err)) {
        const alts = targetDoctorForError
          ? AvailabilityService.nearestAlternatives(targetDoctorForError, params.date)
          : [];
        throw new AppointmentError(
          'That slot was just booked by another patient during confirmation. Please choose another available time.',
          'SLOT_TAKEN_DURING_CONFIRMATION',
          409,
          alts
        );
      }
      throw err;
    }
  }

  static cancelAppointment(params: {
    appointmentId: number;
    patientId: number;
    actorId: number;
  }): AppointmentView {
    runInTransaction((db) => {
      const existing = db
        .prepare('SELECT id, patient_id, start_at, status FROM appointments WHERE id = ?')
        .get(params.appointmentId) as
        | { id: number; patient_id: number; start_at: string; status: string }
        | undefined;

      if (!existing) {
        throw new AppointmentError('Appointment not found.', 'NOT_FOUND', 404);
      }
      if (existing.patient_id !== params.patientId) {
        throw new AppointmentError(
          'You are not authorized to cancel this appointment.',
          'FORBIDDEN',
          403
        );
      }
      if (existing.status !== 'booked') {
        throw new AppointmentError('This appointment is already cancelled.', 'ALREADY_CANCELLED', 422);
      }

      const now = new Date().toISOString();
      db.prepare("UPDATE appointments SET status = 'cancelled', updated_at = ? WHERE id = ?").run(
        now,
        existing.id
      );

      db.prepare(
        `INSERT INTO change_logs
          (appointment_id, action, old_start, new_start, actor_id, note, created_at)
         VALUES (?, 'cancelled', ?, NULL, ?, ?, ?)`
      ).run(
        existing.id,
        existing.start_at,
        params.actorId,
        `Cancelled appointment scheduled for ${ClinicClock.formatFullStart(existing.start_at)}`,
        now
      );
    });

    return this.findById(params.appointmentId)!;
  }
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = 'message' in err ? String((err as { message: unknown }).message) : '';
  return msg.includes('UNIQUE constraint failed') || msg.includes('idx_unique_booked_doctor_slot');
}
