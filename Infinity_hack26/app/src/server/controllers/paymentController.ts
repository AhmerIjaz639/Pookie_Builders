import type { NextFunction, Request, Response } from 'express';
import { PaymentService } from '../services/payments/paymentService.ts';
import { AuthenticatedRequest } from '../middleware/auth.ts';

export class PaymentController {
  static async createIntent(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const user = req.user!;
      const appointmentId = Number(req.body?.appointmentId);
      if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
        res.status(400).json({ error: 'Valid appointmentId is required.', code: 'INVALID_INPUT' });
        return;
      }

      const idempotencyKey =
        typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;

      const payment = await PaymentService.createIntent({
        patientId: user.id,
        appointmentId,
        idempotencyKey,
      });

      res.status(201).json({ payment });
    } catch (err) {
      next(err);
    }
  }

  static confirmSandbox(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    try {
      const user = req.user!;
      const paymentId = Number(req.body?.paymentId);
      if (!Number.isInteger(paymentId) || paymentId <= 0) {
        res.status(400).json({ error: 'Valid paymentId is required.', code: 'INVALID_INPUT' });
        return;
      }

      const payment = PaymentService.confirmSandboxPayment({
        paymentId,
        patientId: user.id,
        cardLast4: typeof req.body?.cardLast4 === 'string' ? req.body.cardLast4 : undefined,
        cardholderName:
          typeof req.body?.cardholderName === 'string' ? req.body.cardholderName : undefined,
      });

      res.status(200).json({ ok: true, payment });
    } catch (err) {
      next(err);
    }
  }

  static myPayments(req: AuthenticatedRequest, res: Response): void {
    const payments = PaymentService.listForPatient(req.user!.id);
    res.status(200).json({ payments });
  }

  static webhook(req: Request, res: Response, next: NextFunction): void {
    try {
      const rawBody =
        typeof (req as Request & { rawBody?: string }).rawBody === 'string'
          ? (req as Request & { rawBody?: string }).rawBody!
          : JSON.stringify(req.body ?? {});
      const signature = req.headers['stripe-signature'] as string | undefined;
      const result = PaymentService.handleStripeWebhook(rawBody, signature);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
}
