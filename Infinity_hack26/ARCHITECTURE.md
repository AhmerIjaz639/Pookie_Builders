# Architecture

- `server.ts`: routes, auth middleware, chat orchestration, scheduling, and startup
- `server/db.ts`: SQLite schema, seed definitions, password hashing, and doctor configuration
- `src/App.tsx`: login, patient dashboard, chat, and reception views
- `src/api.ts`: browser API client
- `src/index.css`: design tokens and responsive styles

All patient identity comes from the HTTP-only session. AI text triggers a server-owned intent flow. No appointment writes occur until explicit confirmation.

Active double bookings are prevented by a partial SQLite unique index:

```sql
CREATE UNIQUE INDEX uniq_booked_doctor_slot
ON appointments(doctorId, start) WHERE status='BOOKED';
```
