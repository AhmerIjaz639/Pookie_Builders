import { getDb } from '../database/connection.ts';
import type { AuthUser } from './auth/authService.ts';
import { AppointmentService } from './appointments/appointmentService.ts';
import { ClinicClock } from './scheduling/clock.ts';

export interface NotificationItem {
  id: string;
  kind: 'upcoming' | 'change';
  title: string;
  detail: string;
  timestamp: string;
}

export class NotificationService {
  static listForUser(user: AuthUser): NotificationItem[] {
    const db = getDb();
    const today = ClinicClock.getClinicTodayIso();
    const upcomingConditions = ["a.status = 'booked'", 'a.start_at >= ?'];
    const upcomingParams: Array<string | number> = [
      ClinicClock.buildStartIso(today, '00:00'),
    ];

    if (user.role === 'patient') {
      upcomingConditions.push('a.patient_id = ?');
      upcomingParams.push(user.id);
    } else if (user.role === 'doctor') {
      upcomingConditions.push('d.user_id = ?');
      upcomingParams.push(user.id);
    }

    const upcomingRows = db
      .prepare(
        `SELECT a.id, a.start_at, d.name AS doctor_name, patient.name AS patient_name
         FROM appointments a
         INNER JOIN doctors d ON d.id = a.doctor_id
         INNER JOIN users patient ON patient.id = a.patient_id
         WHERE ${upcomingConditions.join(' AND ')}
         ORDER BY a.start_at ASC
         LIMIT 5`
      )
      .all(...upcomingParams) as Array<{
      id: number;
      start_at: string;
      doctor_name: string;
      patient_name: string;
    }>;

    const upcoming: NotificationItem[] = upcomingRows.map((row) => ({
      id: `upcoming-${row.id}-${row.start_at}`,
      kind: 'upcoming',
      title: 'Upcoming appointment',
      detail:
        user.role === 'reception'
          ? `${row.patient_name} · ${row.doctor_name} · ${ClinicClock.formatFullStart(row.start_at)}`
          : user.role === 'doctor'
            ? `${row.patient_name} · ${ClinicClock.formatFullStart(row.start_at)}`
            : `${row.doctor_name} · ${ClinicClock.formatFullStart(row.start_at)}`,
      timestamp: ClinicClock.formatTimestampKarachi(row.start_at),
    }));

    if (user.role === 'reception') {
      const recentChanges = AppointmentService.listChangeHistory(5).map((entry) => ({
        id: `change-${entry.id}`,
        kind: 'change' as const,
        title: `Appointment ${entry.action}`,
        detail:
          entry.note ||
          `${entry.patientName} · ${entry.doctorName}${entry.newStart ? ` · ${entry.newStart}` : ''}`,
        timestamp: entry.time,
      }));
      return [...recentChanges, ...upcoming];
    }

    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const changeScope = user.role === 'doctor' ? 'd.user_id = ?' : 'a.patient_id = ?';
    const changedRows = db
      .prepare(
        `SELECT a.id, a.updated_at, a.start_at, d.name AS doctor_name, patient.name AS patient_name
         FROM appointments a
         INNER JOIN doctors d ON d.id = a.doctor_id
         INNER JOIN users patient ON patient.id = a.patient_id
         WHERE a.updated_at >= ? AND ${changeScope}
         ORDER BY a.updated_at DESC
         LIMIT 5`
      )
      .all(cutoff, user.id) as Array<{
      id: number;
      updated_at: string;
      start_at: string;
      doctor_name: string;
      patient_name: string;
    }>;
    const changes: NotificationItem[] = changedRows.map((row) => ({
      id: `change-${row.id}-${row.updated_at}`,
      kind: 'change',
      title: 'Appointment activity',
      detail:
        user.role === 'doctor'
          ? `${row.patient_name} · ${ClinicClock.formatFullStart(row.start_at)}`
          : `${row.doctor_name} · ${ClinicClock.formatFullStart(row.start_at)}`,
      timestamp: ClinicClock.formatTimestampKarachi(row.updated_at),
    }));

    return [...changes, ...upcoming];
  }
}
