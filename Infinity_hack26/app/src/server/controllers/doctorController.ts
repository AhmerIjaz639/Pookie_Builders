import type { Response } from 'express';
import { AvailabilityService } from '../services/scheduling/availabilityService.ts';
import { ClinicClock } from '../services/scheduling/clock.ts';
import { AuthenticatedRequest } from '../middleware/auth.ts';

export class DoctorController {
  static list(_req: AuthenticatedRequest, res: Response): void {
    const doctors = AvailabilityService.listDoctors().map((d) => ({
      id: d.id,
      slug: d.slug,
      name: d.name,
      specialty: d.specialty,
      workingDays: d.workingDays,
      workingDayNames: d.workingDays.map((w) => ClinicClock.getDayName(w)),
      startTime: d.startTime,
      endTime: d.endTime,
      hours: `${d.startTime}–${d.endTime}`,
      consultationFeePkr: d.consultationFeePkr,
      room: d.room,
      bio: d.bio,
    }));

    res.status(200).json({
      doctors,
      clinicDate: ClinicClock.getClinicTodayDisplay(),
      clinicTodayIso: ClinicClock.getClinicTodayIso(),
    });
  }
}
