import type { Response } from 'express';
import { AuthService } from '../services/auth/authService.ts';
import { ClinicClock } from '../services/scheduling/clock.ts';
import { CLINIC_CONFIG } from '../config/clinic.ts';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  setSessionCookie,
} from '../middleware/auth.ts';

export class AuthController {
  static login(req: AuthenticatedRequest, res: Response): void {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({
        error: 'Please enter both your email address and password.',
        code: 'INVALID_INPUT',
      });
      return;
    }

    const user = AuthService.authenticate(email, password);
    if (!user) {
      res.status(401).json({
        error: 'Invalid email or password. Please check your credentials and try again.',
        code: 'INVALID_LOGIN',
      });
      return;
    }

    // Destroy any previous session token to prevent session fixation
    if (req.sessionToken) {
      AuthService.destroySession(req.sessionToken);
    }

    const { token } = AuthService.createSession(user.id);
    setSessionCookie(req, res, token);

    res.status(200).json({
      user,
      sessionToken: token,
      clinic: {
        name: CLINIC_CONFIG.name,
        location: CLINIC_CONFIG.location,
        todayIso: ClinicClock.getClinicTodayIso(),
        todayDisplay: ClinicClock.getClinicTodayDisplay(),
        timezone: CLINIC_CONFIG.timezone,
      },
      redirectTo: user.role === 'reception' ? '/reception' : '/dashboard',
    });
  }

  static logout(req: AuthenticatedRequest, res: Response): void {
    if (req.sessionToken) {
      AuthService.destroySession(req.sessionToken);
    }
    clearSessionCookie(req, res);
    res.status(200).json({ ok: true });
  }

  static me(req: AuthenticatedRequest, res: Response): void {
    if (!req.user) {
      res.status(401).json({ error: 'Not authenticated.', code: 'UNAUTHORIZED' });
      return;
    }
    res.status(200).json({
      user: req.user,
      clinic: {
        name: CLINIC_CONFIG.name,
        location: CLINIC_CONFIG.location,
        todayIso: ClinicClock.getClinicTodayIso(),
        todayDisplay: ClinicClock.getClinicTodayDisplay(),
        timezone: CLINIC_CONFIG.timezone,
      },
    });
  }
}
