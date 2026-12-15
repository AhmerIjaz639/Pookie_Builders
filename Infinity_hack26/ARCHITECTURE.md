# Architecture

The application root is `app/`.

- `server.ts` boots Express, initializes the demo database, mounts the API, and serves Vite or the production build.
- `src/server/routes/` maps HTTP routes to controllers.
- `src/server/controllers/` handles authentication, chat, appointments, reception, doctors, and payments.
- `src/server/services/notificationService.ts` returns role-scoped upcoming appointment and recent activity notifications.
- `src/server/services/ai/` handles emergency checks, deterministic intent parsing, Gemini tool interpretation, and conversation state.
- `src/server/services/scheduling/` resolves clinic dates and real availability.
- `src/server/services/appointments/` validates and commits appointment transactions.
- `src/server/database/` creates/migrates the SQLite schema and demo seed.
- `src/services/apiClient.ts` is the browser API client.
- `src/components/` contains the login, patient, reception, appointment, and assistant views.

Patient identity is resolved from the authenticated HTTP-only session. AI produces intent/tool arguments only; backend services validate every schedule change and require explicit confirmation before committing.

Reception staff can correct a booked appointment's patient name/email, reason, doctor, or time through a dedicated role-protected endpoint. Schedule changes are revalidated against live availability inside a database transaction; the edit is recorded for the reception audit history. Doctor schedule queries are scoped to the authenticated user's linked doctor record.

SQLite enforces active-slot uniqueness with a partial unique index on `(doctor_id, start_at)` where status is `booked`. Sessions, conversations, proposals, change logs, and appointments are stored server-side.
