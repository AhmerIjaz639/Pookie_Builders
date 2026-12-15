# API Documentation

## Authentication
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

## Patient
- `GET /api/doctors`
- `GET /api/appointments/me`
- `GET /api/appointments/available?doctorId=nadia&date=2026-12-18`
- `POST /api/chat/message`
- `GET /api/chat/history`
- `POST /api/appointments/confirm`
- `POST /api/appointments/cancel`

## Reception
- `GET /api/reception/appointments`
- `GET /api/reception/history`
- `POST /api/reception/reset`

All sensitive routes require authentication; reception routes require the `RECEPTION` role.
