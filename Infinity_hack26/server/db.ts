import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type Role = 'PATIENT' | 'RECEPTION' | 'DOCTOR';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  passwordHash: string;
  passwordSalt: string;
}

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  workDays: number[];
  openMinutes: number;
  closeMinutes: number;
}

export const DOCTORS: Doctor[] = [
  { id: 'nadia', name: 'Dr. Nadia Rehman', specialty: 'General Physician', workDays: [1,2,3,4,5], openMinutes: 600, closeMinutes: 780 },
  { id: 'kashif', name: 'Dr. Kashif Mir', specialty: 'Dentist', workDays: [1,3,5], openMinutes: 900, closeMinutes: 1080 },
  { id: 'amna', name: 'Dr. Amna Farooq', specialty: 'Paediatrician', workDays: [2,4], openMinutes: 660, closeMinutes: 840 },
];

export function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, hash: string) {
  const candidate = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(hash, 'hex'));
}

const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });
export const sqlite = new Database(path.join(dataDir, 'shifacare.sqlite'));
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL,
    passwordHash TEXT NOT NULL,
    passwordSalt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS appointments (
    id TEXT PRIMARY KEY,
    doctorId TEXT NOT NULL,
    patientId TEXT NOT NULL,
    start TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('BOOKED','CANCELLED')),
    reason TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    FOREIGN KEY(patientId) REFERENCES users(id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS uniq_booked_doctor_slot
    ON appointments(doctorId, start) WHERE status='BOOKED';
  CREATE TABLE IF NOT EXISTS change_logs (
    id TEXT PRIMARY KEY,
    appointmentId TEXT NOT NULL,
    action TEXT NOT NULL,
    oldStart TEXT,
    newStart TEXT,
    byUserId TEXT NOT NULL,
    time TEXT NOT NULL,
    FOREIGN KEY(appointmentId) REFERENCES appointments(id)
  );
  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    patientId TEXT NOT NULL,
    state TEXT NOT NULL,
    proposal TEXT,
    updatedAt TEXT NOT NULL,
    FOREIGN KEY(patientId) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversationId TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    FOREIGN KEY(conversationId) REFERENCES conversations(id)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    FOREIGN KEY(userId) REFERENCES users(id)
  );
`);
