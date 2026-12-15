import crypto from 'node:crypto';
import { getDb } from '../../database/connection.ts';
import { CLINIC_CONFIG } from '../../config/clinic.ts';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'patient' | 'reception' | 'doctor';
}

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  if (expectedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

export class AuthService {
  static authenticate(email: string, password: string): AuthUser | null {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) return null;

    const db = getDb();
    const row = db
      .prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ?')
      .get(cleanEmail) as
      | { id: number; name: string; email: string; role: AuthUser['role']; password_hash: string }
      | undefined;

    if (!row) return null;
    if (!verifyPassword(password, row.password_hash)) return null;

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
    };
  }

  static createSession(userId: number): { token: string; expiresAt: string } {
    const db = getDb();
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + CLINIC_CONFIG.sessionTtlHours * 60 * 60 * 1000);
    const createdAt = now.toISOString();
    const expiresAt = expires.toISOString();

    // Prune expired sessions opportunistically
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(createdAt);

    db.prepare(
      'INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(token, userId, expiresAt, createdAt);

    return { token, expiresAt };
  }

  static resolveSession(token: string | undefined): AuthUser | null {
    if (!token || typeof token !== 'string' || token.length < 32) return null;
    const db = getDb();
    const nowIso = new Date().toISOString();

    const row = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, s.expires_at
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`
      )
      .get(token) as
      | {
          id: number;
          name: string;
          email: string;
          role: AuthUser['role'];
          expires_at: string;
        }
      | undefined;

    if (!row) return null;
    if (row.expires_at <= nowIso) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(token);
      return null;
    }

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
    };
  }

  static destroySession(token: string | undefined): void {
    if (!token) return;
    const db = getDb();
    db.prepare('DELETE FROM sessions WHERE id = ?').run(token);
  }
}
