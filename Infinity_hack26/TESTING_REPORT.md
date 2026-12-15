# Testing Report

## Verified locally

- `npm install` in `app/`
- `npm run lint`
- `npm run build`
- `GET /api/health`
- Demo patient login
- Multi-turn booking: request → doctor selection → date selection
- Saturday closure and nearest real alternatives
- Reception demo reset restores three seed appointments
- Isolated end-to-end judge suite, including patient/doctor/reception access, scoped notifications, receptionist correction, unavailable-slot rejection, and reset
- Frontend returns HTTP 200

The end-to-end suite passed against a temporary production-mode server and temporary database; no local application database was reset.

## Implemented judge scenarios

- Reschedule proposals require explicit confirmation; backend rechecks availability.
- Reception can view appointment changes and history.
- Active double bookings are blocked by a SQLite unique partial index.
- Emergency messages receive the 1122 / emergency-department instruction.
- Patient routes are scoped to the logged-in patient; reception routes require reception role.

A valid Gemini API key is required to exercise live Gemini interpretation; without it the app uses deterministic fallback handling.
