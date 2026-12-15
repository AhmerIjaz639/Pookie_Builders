# API Documentation

All endpoints are mounted under `/api`. Mutating requests must include the same-origin request header used by the SPA (`X-Requested-With: ShifaCareSPA` or `XMLHttpRequest`).

## Health and authentication

- `GET /api/health`
- `POST /api/auth/login` — `{ "email": "...", "password": "..." }`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/notifications` — returns upcoming appointments and recent booking activity scoped to the logged-in role.

Authentication uses an HTTP-only `shifacare_session` cookie.

## Patient

- `GET /api/doctors`
- `GET /api/appointments/me`
- `GET /api/appointments/available?doctor=nadia-rehman&date=2026-12-18`
- `POST /api/appointments/propose`
- `POST /api/appointments/confirm`
- `POST /api/appointments/cancel`
- `GET /api/chat/history`
- `POST /api/chat/message` — `{ "message": "..." }`
- `GET /api/payments/me`
- `POST /api/payments/intent`
- `POST /api/payments/confirm-sandbox`

The chat response includes the assistant reply and metadata such as state, proposal, alternatives, and progress steps. A proposal does not persist a booking until the authenticated patient confirms it.

## Reception

- `GET /api/reception/appointments`
- `PATCH /api/reception/appointments/:appointmentId` — correct patient name/email and visit reason, and optionally move the appointment to an available doctor/date/time.
- `GET /api/reception/history`
- `POST /api/reception/reset`

Reception endpoints require the reception role. The edit endpoint accepts `patientName`, `patientEmail`, `doctorSlug`, `date`, `time`, and `reason`; the server validates the slot and rejects conflicts. Patients can only access their own appointment and payment records; doctors see only appointments assigned to their doctor account.

## Webhook

- `POST /api/payments/webhook` — Stripe webhook; validated using the configured webhook signature.
