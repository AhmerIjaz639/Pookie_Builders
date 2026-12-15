# Testing Report

## Verified
- [x] Frontend build
- [x] TypeScript type check
- [x] Demo login
- [x] Reset endpoint
- [x] Seed appointments
- [x] Reschedule proposal and Friday date parsing
- [x] Confirm updates the appointment
- [x] Reception sees the updated start
- [x] Partial unique index is active

## Judge Scenarios
- Reschedule: server proposal, explicit confirmation, persisted update
- Reception: all appointments and change history
- Double booking: availability check and real alternatives
- Saturday and wrong weekday: deterministic rejection
- Emergency: 1122/emergency department response
- Privacy: patient-only appointment API
