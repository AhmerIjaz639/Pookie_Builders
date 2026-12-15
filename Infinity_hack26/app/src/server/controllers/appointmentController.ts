import type { NextFunction, Response } from 'express';
import { AppointmentService } from '../services/appointments/appointmentService.ts';
import { AvailabilityService } from '../services/scheduling/availabilityService.ts';
import { ClinicClock } from '../services/scheduling/clock.ts';
import { ConversationOrchestrator } from '../services/ai/conversationOrchestrator.ts';
import { AuthenticatedRequest } from '../middleware/auth.ts';

export class AppointmentController {
  static myAppointments(req: AuthenticatedRequest, res: Response): void {
    const user = req.user!;
    // Patients see strictly their own appointments; doctors see appointments assigned to them
    if (user.role === 'doctor') {
      const doctor = AvailabilityService.findDoctorByUserId(user.id);
      const data = doctor
        ? AppointmentService.listAllForReception({ doctorSlug: doctor.slug }).appointments
        : [];
      res.status(200).json({
        appointments: data,
        clinicDate: ClinicClock.getClinicTodayDisplay(),
      });
      return;
    }

    const appointments = AppointmentService.listForPatient(user.id);
    res.status(200).json({
      appointments,
      clinicDate: ClinicClock.getClinicTodayDisplay(),
    });
  }

  static availableSlots(req: AuthenticatedRequest, res: Response): void {
    const doctorSlug = typeof req.query.doctor === 'string' ? req.query.doctor.trim() : '';
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';

    if (!doctorSlug) {
      res.status(400).json({ error: 'Doctor slug is required.', code: 'INVALID_INPUT' });
      return;
    }

    const doctor = AvailabilityService.findDoctorBySlug(doctorSlug);
    if (!doctor) {
      res.status(404).json({ error: 'Doctor not found.', code: 'NOT_FOUND' });
      return;
    }

    const targetDate = date || ClinicClock.getClinicTodayIso();
    const rawExcludedId =
      req.user?.role === 'reception' && typeof req.query.excludeAppointmentId === 'string'
        ? Number(req.query.excludeAppointmentId)
        : undefined;
    const excludeAppointmentId =
      rawExcludedId && Number.isInteger(rawExcludedId) && rawExcludedId > 0
        ? rawExcludedId
        : undefined;
    const result = AvailabilityService.getSlotsForDoctorOnDate(
      doctor,
      targetDate,
      excludeAppointmentId
    );

    res.status(200).json({
      doctor: {
        id: doctor.id,
        slug: doctor.slug,
        name: doctor.name,
        specialty: doctor.specialty,
      },
      date: targetDate,
      dateFormatted: ClinicClock.formatDateLong(targetDate),
      valid: result.valid,
      code: result.code,
      message: result.message,
      slots: result.slots,
      alternatives: result.alternatives,
    });
  }

  static propose(req: AuthenticatedRequest, res: Response): void {
    const user = req.user!;
    const action = req.body?.action;
    if (action !== 'book' && action !== 'reschedule' && action !== 'cancel') {
      res.status(400).json({
        error: 'Action must be one of: book, reschedule, cancel.',
        code: 'INVALID_INPUT',
      });
      return;
    }

    const result = ConversationOrchestrator.proposeDirect({
      patientId: user.id,
      action,
      doctorSlug: typeof req.body?.doctorSlug === 'string' ? req.body.doctorSlug : undefined,
      date: typeof req.body?.date === 'string' ? req.body.date : undefined,
      time: typeof req.body?.time === 'string' ? req.body.time : undefined,
      appointmentId:
        typeof req.body?.appointmentId === 'number' ? req.body.appointmentId : undefined,
      reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
    });

    res.status(200).json(result);
  }

  static confirm(req: AuthenticatedRequest, res: Response): void {
    const user = req.user!;
    const proposalId =
      typeof req.body?.proposalId === 'string' ? req.body.proposalId : undefined;
    const result = ConversationOrchestrator.confirmPendingProposal(user.id, proposalId);
    const status = result.ok ? 200 : result.code === 'SLOT_TAKEN_DURING_CONFIRMATION' ? 409 : 422;
    res.status(status).json(result);
  }

  static cancel(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    try {
      const user = req.user!;
      const rawApptId = req.body?.appointmentId;

      // Direct cancellation of a specific appointment ID (strictly enforces ownership / IDOR protection)
      if (rawApptId !== undefined && rawApptId !== null) {
        const apptId = Number(rawApptId);
        if (!Number.isInteger(apptId) || apptId <= 0) {
          res.status(400).json({ error: 'Invalid appointment ID.', code: 'INVALID_INPUT' });
          return;
        }
        const cancelled = AppointmentService.cancelAppointment({
          appointmentId: apptId,
          patientId: user.id,
          actorId: user.id,
        });
        res.status(200).json({
          ok: true,
          appointment: cancelled,
          message: `Appointment with ${cancelled.doctorName} on ${cancelled.formattedStart} has been cancelled.`,
        });
        return;
      }

      // Otherwise decline active pending confirmation proposal
      const result = ConversationOrchestrator.declinePendingProposal(user.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
}
