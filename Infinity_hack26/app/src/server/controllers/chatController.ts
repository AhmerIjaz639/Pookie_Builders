import type { NextFunction, Response } from 'express';
import { ConversationOrchestrator } from '../services/ai/conversationOrchestrator.ts';
import { AuthenticatedRequest } from '../middleware/auth.ts';

export class ChatController {
  static history(req: AuthenticatedRequest, res: Response): void {
    const user = req.user!;
    const data = ConversationOrchestrator.getHistory(user.id);
    res.status(200).json(data);
  }

  static async message(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const user = req.user!;
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

      if (!message) {
        res.status(400).json({ error: 'Please type a message to send.', code: 'INVALID_INPUT' });
        return;
      }
      if (message.length > 1000) {
        res.status(400).json({
          error: 'Message is too long (maximum 1,000 characters).',
          code: 'INVALID_INPUT',
        });
        return;
      }

      const result = await ConversationOrchestrator.processMessage(user.id, message);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
}
