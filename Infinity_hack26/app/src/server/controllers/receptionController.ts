import type { NextFunction, Response } from 'express';
import { AppointmentService } from '../services/appointments/appointmentService.ts';
import { DemoService } from '../services/demo/demoService.ts';
import { ClinicClock } from '../services/scheduling/clock.ts';
import { AuthenticatedRequest } from '../middleware/auth.ts';
import { AppointmentError } from '../services/appointments/appointmentService.ts';

export class ReceptionController {
  static appointments(req: AuthenticatedRequest, res: Response): void {
    const doctorSlug = typeof req.query.doctor === 'string' ? req.query.doctor.trim() : undefined;
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;

    const data = AppointmentService.listAllForReception({ doctorSlug, date, status });
    res.status(200).json({
      ...data,
      clinicDate: ClinicClock.getClinicTodayDisplay(),
      clinicTodayIso: ClinicClock.getClinicTodayIso(),
    });
  }

  static history(_req: AuthenticatedRequest, res: Response): void {
    const history = AppointmentService.listChangeHistory(100);
    res.status(200).json({ history });
  }

  static editAppointment(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    try {
      const appointmentId = Number(req.params.appointmentId);
      const {
        patientName,
        patientEmail,
        doctorSlug,
        date,
        time,
        reason,
      } = req.body ?? {};

      if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
        throw new AppointmentError('Invalid appointment ID.', 'INVALID_INPUT', 400);
      }
      if (
        typeof patientName !== 'string' ||
        typeof patientEmail !== 'string' ||
        typeof doctorSlug !== 'string' ||
        typeof date !== 'string' ||
        typeof time !== 'string' ||
        (reason !== null && reason !== undefined && typeof reason !== 'string')
      ) {
        throw new AppointmentError('Complete the patient and appointment details.', 'INVALID_INPUT', 400);
      }
      if (!ClinicClock.parseIsoDate(date) || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(time)) {
        throw new AppointmentError('Choose a valid appointment date and time.', 'INVALID_INPUT', 400);
      }

      const appointment = AppointmentService.editForReception({
        appointmentId,
        actorId: req.user!.id,
        patientName,
        patientEmail,
        doctorSlug,
        date,
        time,
        reason: typeof reason === 'string' ? reason : null,
      });

      res.status(200).json({ ok: true, appointment });
    } catch (err) {
      next(err);
    }
  }

  static reset(_req: AuthenticatedRequest, res: Response): void {
    DemoService.resetDemoData();
    const fresh = AppointmentService.listAllForReception({});
    const history = AppointmentService.listChangeHistory(20);
    res.status(200).json({
      ok: true,
      message:
        'Demo data reset complete. Restored the exact 3 initial appointments and cleared all chat histories.',
      ...fresh,
      history,
    });
  }
}
