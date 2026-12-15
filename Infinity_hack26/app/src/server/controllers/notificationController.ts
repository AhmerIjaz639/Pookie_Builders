import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { NotificationService } from '../services/notificationService.ts';

export class NotificationController {
  static list(req: AuthenticatedRequest, res: Response): void {
    res.status(200).json({ notifications: NotificationService.listForUser(req.user!) });
  }
}
