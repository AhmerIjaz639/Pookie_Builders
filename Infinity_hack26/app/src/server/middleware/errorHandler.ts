import type { NextFunction, Request, Response } from 'express';
import { AppointmentError } from '../services/appointments/appointmentService.ts';
import { PaymentError } from '../services/payments/paymentService.ts';

export function apiErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppointmentError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      alternatives: err.alternatives,
    });
    return;
  }

  if (err instanceof PaymentError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
    return;
  }

  console.error('[ShifaCare API Error]', err);
  res.status(500).json({
    error: 'An unexpected server error occurred. Please try again.',
    code: 'SERVER_ERROR',
  });
}
