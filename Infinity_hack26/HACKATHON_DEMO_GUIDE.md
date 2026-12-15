# Hackathon Demo Guide

Start the application from `app/` with `npm run dev`, then open <http://localhost:3000>.

1. Log in as `bilal@shifacare.example` with `Demo123!`.
2. Ask: “I am busy the day after tomorrow, move my appointment to Friday, same time.”
3. Show the old and proposed appointment details before confirming.
4. Confirm and show the updated appointment in the patient dashboard.
5. Log in as reception and show the Friday 11:00 appointment and change history.
6. Log in as `hira@shifacare.example` and request Dr. Nadia on Friday at 11:00.
7. Show the existing booking conflict and actual alternative slots.
8. As reception, reset demo data and verify the three original seed appointments return.

For AI interpretation in a local demo, configure a valid `GEMINI_API_KEY` in `app/.env`. Without a valid key, deterministic scheduling paths remain available.
