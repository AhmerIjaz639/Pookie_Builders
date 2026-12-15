import { CLINIC_DOCTORS, DEMO_USERS, SEED_APPOINTMENTS } from '../config/clinic.ts';
import { getDb, runInTransaction } from './connection.ts';
import { hashPassword } from '../services/auth/authService.ts';
import { ClinicClock } from '../services/scheduling/clock.ts';

const DEMO_PASSWORD = process.env.DEMO_ACCOUNT_PASSWORD || 'Demo123!';

export function ensureInitialSeed(): void {
  const db = getDb();
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const doctorCount = (db.prepare('SELECT COUNT(*) as c FROM doctors').get() as { c: number }).c;

  if (userCount === 0 || doctorCount === 0) {
    seedUsersAndDoctors();
    const apptCount = (db.prepare('SELECT COUNT(*) as c FROM appointments').get() as { c: number }).c;
    if (apptCount === 0) {
      resetAppointmentsAndChats();
    }
  }
}

export function seedUsersAndDoctors(): void {
  runInTransaction((db) => {
    const now = new Date().toISOString();
    const passwordHash = hashPassword(DEMO_PASSWORD);

    const findUser = db.prepare('SELECT id FROM users WHERE email = ?');
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    const updateUser = db.prepare('UPDATE users SET name = ?, role = ? WHERE id = ?');

    for (const u of DEMO_USERS) {
      const existing = findUser.get(u.email.toLowerCase()) as { id: number } | undefined;
      if (!existing) {
        insertUser.run(u.name, u.email.toLowerCase(), passwordHash, u.role, now);
      } else {
        updateUser.run(u.name, u.role, existing.id);
      }
    }

    const findDoctor = db.prepare('SELECT id FROM doctors WHERE slug = ?');
    const insertDoctor = db.prepare(
      `INSERT INTO doctors
        (slug, name, specialty, working_days_json, start_time, end_time, consultation_fee_pkr, room, bio, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const updateDoctor = db.prepare(
      `UPDATE doctors
       SET name = ?, specialty = ?, working_days_json = ?, start_time = ?, end_time = ?,
           consultation_fee_pkr = ?, room = ?, bio = ?, user_id = ?
       WHERE id = ?`
    );

    for (const d of CLINIC_DOCTORS) {
      const userRow = findUser.get(d.email.toLowerCase()) as { id: number } | undefined;
      const existing = findDoctor.get(d.slug) as { id: number } | undefined;
      if (!existing) {
        insertDoctor.run(
          d.slug,
          d.name,
          d.specialty,
          JSON.stringify(d.workingDays),
          d.startTime,
          d.endTime,
          d.consultationFeePkr,
          d.room,
          d.bio,
          userRow?.id ?? null,
          now
        );
      } else {
        updateDoctor.run(
          d.name,
          d.specialty,
          JSON.stringify(d.workingDays),
          d.startTime,
          d.endTime,
          d.consultationFeePkr,
          d.room,
          d.bio,
          userRow?.id ?? null,
          existing.id
        );
      }
    }
  });
}

export function resetAppointmentsAndChats(): void {
  runInTransaction((db) => {
    db.exec('DELETE FROM payments;');
    db.exec('DELETE FROM messages;');
    db.exec('DELETE FROM conversations;');
    db.exec('DELETE FROM change_logs;');
    db.exec('DELETE FROM reception_edits;');
    db.exec('DELETE FROM appointments;');

    const now = new Date().toISOString();
    const findUser = db.prepare('SELECT id, name FROM users WHERE email = ?');
    const findDoctor = db.prepare('SELECT id FROM doctors WHERE slug = ?');
    const insertAppt = db.prepare(
      `INSERT INTO appointments
        (doctor_id, patient_id, start_at, status, reason, payment_status, created_at, updated_at)
       VALUES (?, ?, ?, 'booked', ?, 'waived', ?, ?)`
    );
    const insertLog = db.prepare(
      `INSERT INTO change_logs
        (appointment_id, action, old_start, new_start, actor_id, note, created_at)
       VALUES (?, 'booked', NULL, ?, ?, ?, ?)`
    );

    for (const seed of SEED_APPOINTMENTS) {
      const patient = findUser.get(seed.patientEmail.toLowerCase()) as
        | { id: number; name: string }
        | undefined;
      const doctor = findDoctor.get(seed.doctorSlug) as { id: number } | undefined;
      if (!patient || !doctor) {
        throw new Error(`Missing seed user or doctor for ${seed.patientEmail} / ${seed.doctorSlug}`);
      }

      const startIso = ClinicClock.buildStartIso(seed.date, seed.time);
      const res = insertAppt.run(doctor.id, patient.id, startIso, seed.reason, now, now);
      const appointmentId = Number(res.lastInsertRowid);

      insertLog.run(
        appointmentId,
        startIso,
        patient.id,
        `Initial seed appointment for ${patient.name}`,
        now
      );
    }
  });
}
