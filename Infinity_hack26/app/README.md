# ShifaCare AI Clinic Booking Assistant

Clinic booking application built for the Infinity Hack '26 AI Clinic Booking Assistant challenge.

## Stack

- React 19, Vite 8, TypeScript
- Express 4 API
- Node.js built-in SQLite (`node:sqlite`)
- Gemini intent interpretation via `@google/genai`

## Run locally

**Prerequisite:** Node.js 24 or newer.

```powershell
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

Open <http://localhost:3000>. The API health check is at `/api/health`.

To type-check and create a production frontend build:

```powershell
npm run lint
npm run build
```

The server reads `.env` from the app directory. Set `GEMINI_API_KEY` to a valid Google AI Studio API key and `AI_MODEL` to a model available to that key. Without a configured key, deterministic scheduling and appointment flows remain available, but natural-language AI interpretation uses the fallback.

## Configuration

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API credential; keep local and never commit |
| `AI_MODEL` | Gemini model name |
| `AI_TIMEOUT_MS` | AI request timeout |
| `AI_MAX_RETRIES` | AI retry count |
| `CLINIC_TODAY` | Fixed clinic date, `2026-12-15` for the challenge |
| `CLINIC_TIMEZONE` | Clinic timezone, `Asia/Karachi` |
| `PORT` | HTTP port; defaults to `3000` |
| `PAYMENT_GATEWAY_MODE` | `sandbox` or `stripe` |
| `PAYMENT_REQUIRED_FOR_BOOKING` | Whether payment is required before booking |
| `CONSULTATION_FEE_PKR` | Consultation amount |
| `STRIPE_SECRET_KEY` | Optional Stripe secret; do not commit |
| `STRIPE_WEBHOOK_SECRET` | Optional Stripe webhook secret; do not commit |

## Demo accounts

Password for all accounts: `Demo123!`

- Reception: `reception@shifacare.example`
- Patients: `bilal@shifacare.example`, `usama@shifacare.example`, `rabia@shifacare.example`, `hira@shifacare.example`
- Doctors: `nadia@shifacare.example`, `kashif@shifacare.example`, `amna@shifacare.example`

Reception can correct patient name/email and appointment details; any schedule change must use a currently available slot. Patients see only their own appointments, doctors see only their assigned schedule, and reception sees the clinic schedule. The notification bell shows role-scoped upcoming appointments and recent activity.

## Documentation

See the parent directory for [API documentation](../API_DOCUMENTATION.md), [architecture](../ARCHITECTURE.md), [testing report](../TESTING_REPORT.md), and the [demo guide](../HACKATHON_DEMO_GUIDE.md).
