import { Router } from 'express';
import { AuthController } from '../controllers/authController.ts';
import { DoctorController } from '../controllers/doctorController.ts';
import { AppointmentController } from '../controllers/appointmentController.ts';
import { ChatController } from '../controllers/chatController.ts';
import { ReceptionController } from '../controllers/receptionController.ts';
import { PaymentController } from '../controllers/paymentController.ts';
import { NotificationController } from '../controllers/notificationController.ts';
import {
  attachAuth,
  csrfGuard,
  requireAuth,
  requirePatient,
  requireReception,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

const apiRouter = Router();

const loginLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  keyPrefix: 'login',
});

const chatLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 40,
  keyPrefix: 'chat',
});

const generalLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 240,
  keyPrefix: 'api',
});

apiRouter.use(generalLimiter);
apiRouter.use(attachAuth);
apiRouter.use(csrfGuard);

// Health check
apiRouter.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'ShifaCare API' });
});

// Authentication
apiRouter.post('/auth/login', loginLimiter, AuthController.login);
apiRouter.post('/auth/logout', requireAuth, AuthController.logout);
apiRouter.get('/auth/me', requireAuth, AuthController.me);
apiRouter.get('/notifications', requireAuth, NotificationController.list);

// Doctors & Scheduling
apiRouter.get('/doctors', requireAuth, DoctorController.list);

// Patient Appointments
apiRouter.get('/appointments/me', requireAuth, AppointmentController.myAppointments);
apiRouter.get('/appointments/available', requireAuth, AppointmentController.availableSlots);
apiRouter.post('/appointments/propose', requirePatient, AppointmentController.propose);
apiRouter.post('/appointments/confirm', requirePatient, AppointmentController.confirm);
apiRouter.post('/appointments/cancel', requirePatient, AppointmentController.cancel);

// Conversational AI Assistant
apiRouter.get('/chat/history', requirePatient, ChatController.history);
apiRouter.post('/chat/message', requirePatient, chatLimiter, ChatController.message);

// Reception Management (Strictly Reception Role)
apiRouter.get('/reception/appointments', requireReception, ReceptionController.appointments);
apiRouter.patch(
  '/reception/appointments/:appointmentId',
  requireReception,
  ReceptionController.editAppointment
);
apiRouter.get('/reception/history', requireReception, ReceptionController.history);
apiRouter.post('/reception/reset', requireReception, ReceptionController.reset);

// Payment Gateway (Idempotent Consultation Fee Checkout + Signed Webhook)
apiRouter.get('/payments/me', requirePatient, PaymentController.myPayments);
apiRouter.post('/payments/intent', requirePatient, PaymentController.createIntent);
apiRouter.post('/payments/confirm-sandbox', requirePatient, PaymentController.confirmSandbox);
apiRouter.post('/payments/webhook', PaymentController.webhook);

export { apiRouter };
