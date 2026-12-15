/**
 * End-to-end verification of ShifaCare Judge Scenarios (Tests 1-4 + Roman Urdu + Payment + Reset).
 * Runs against the Express server in API_BASE (or localhost:3000) using HTTP-only cookies.
 */
import assert from 'node:assert/strict';

const BASE = process.env.API_BASE || 'http://127.0.0.1:3000/api';

class CookieClient {
  private cookie = '';

  async request(path: string, options: { method?: string; body?: unknown } = {}) {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.cookie) {
      headers['Cookie'] = this.cookie;
    }
    const resp = await fetch(`${BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const setCookie = resp.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      if (pair.endsWith('=')) {
        this.cookie = '';
      } else {
        this.cookie = pair;
      }
    }

    const data = await resp.json().catch(() => ({}));
    return { status: resp.status, data };
  }
}

async function run() {
  const reception = new CookieClient();
  const bilal = new CookieClient();
  const hira = new CookieClient();
  const nadia = new CookieClient();

  // 0. Invalid login rejected
  const badLogin = await bilal.request('/auth/login', {
    method: 'POST',
    body: { email: 'bilal@shifacare.example', password: 'WrongPassword!' },
  });
  assert.equal(badLogin.status, 401, 'Invalid login must return 401');

  // Login reception and reset demo data cleanly
  const recLogin = await reception.request('/auth/login', {
    method: 'POST',
    body: { email: 'reception@shifacare.example', password: 'Demo123!' },
  });
  assert.equal(recLogin.status, 200, 'Reception login must succeed');
  const resetRes = await reception.request('/reception/reset', { method: 'POST' });
  assert.equal(resetRes.status, 200, 'Reception reset must succeed');
  assert.equal(resetRes.data.stats.booked, 3, 'Exact 3 initial seed appointments');

  // TEST 1: Bilal reschedules via natural language -> confirmation card -> nothing saved until Confirm
  const bilalLogin = await bilal.request('/auth/login', {
    method: 'POST',
    body: { email: 'bilal@shifacare.example', password: 'Demo123!' },
  });
  assert.equal(bilalLogin.status, 200, 'Bilal login must succeed');

  const initialAppts = await bilal.request('/appointments/me');
  assert.equal(initialAppts.data.appointments[0].formattedStart, 'Thursday 17 December 2026 at 11:00');

  // Role-specific dashboards and notifications are scoped to the signed-in user.
  const patientNotifications = await bilal.request('/notifications');
  assert.equal(patientNotifications.status, 200);
  assert.ok(patientNotifications.data.notifications.length > 0, 'Patient should receive appointment alerts');
  assert.ok(
    patientNotifications.data.notifications.every((n: any) => n.detail.includes('Dr. Nadia')),
    'Patient notifications must not disclose other patients’ appointments'
  );
  const doctorLogin = await nadia.request('/auth/login', {
    method: 'POST',
    body: { email: 'nadia@shifacare.example', password: 'Demo123!' },
  });
  assert.equal(doctorLogin.status, 200, 'Doctor login must succeed');
  const doctorAppointments = await nadia.request('/appointments/me');
  assert.ok(
    doctorAppointments.data.appointments.every((a: any) => a.doctorSlug === 'nadia-rehman'),
    'Doctors must only see appointments assigned to their own doctor record'
  );
  const doctorNotifications = await nadia.request('/notifications');
  assert.ok(
    doctorNotifications.data.notifications.every((n: any) => n.detail.includes('Bilal Hassan')),
    'Doctor notifications must be scoped to that doctor’s appointments'
  );
  assert.equal(
    (await nadia.request('/reception/appointments')).status,
    403,
    'Doctor accounts must not access the reception dashboard data'
  );

  // Reception-only correction endpoint validates current availability and updates audit history.
  const bilalSeed = initialAppts.data.appointments[0];
  const forbiddenEdit = await bilal.request(`/reception/appointments/${bilalSeed.id}`, {
    method: 'PATCH',
    body: {
      patientName: 'Unauthorized Edit',
      patientEmail: bilalSeed.patientEmail,
      doctorSlug: bilalSeed.doctorSlug,
      date: bilalSeed.dateIso,
      time: bilalSeed.time,
      reason: bilalSeed.reason,
    },
  });
  assert.equal(forbiddenEdit.status, 403, 'Only reception may correct patient details');

  const unavailableEdit = await reception.request(`/reception/appointments/${bilalSeed.id}`, {
    method: 'PATCH',
    body: {
      patientName: bilalSeed.patientName,
      patientEmail: bilalSeed.patientEmail,
      doctorSlug: 'kashif-mir',
      date: '2026-12-16',
      time: '16:00',
      reason: bilalSeed.reason,
    },
  });
  assert.equal(unavailableEdit.status, 422, 'Reception edits must reject an already-booked slot');

  const correctedPatient = await reception.request(`/reception/appointments/${bilalSeed.id}`, {
    method: 'PATCH',
    body: {
      patientName: 'Bilal Hassan Corrected',
      patientEmail: bilalSeed.patientEmail,
      doctorSlug: bilalSeed.doctorSlug,
      date: '2026-12-18',
      time: '11:30',
      reason: 'Corrected visit information',
    },
  });
  assert.equal(correctedPatient.status, 200);
  const updatedPatient = await bilal.request('/appointments/me');
  assert.equal(updatedPatient.data.appointments[0].patientName, 'Bilal Hassan Corrected');
  assert.equal(
    updatedPatient.data.appointments[0].formattedStart,
    'Friday 18 December 2026 at 11:30',
    'Reception may only move a visit to a live available slot'
  );

  const restoredPatient = await reception.request(`/reception/appointments/${bilalSeed.id}`, {
    method: 'PATCH',
    body: {
      patientName: bilalSeed.patientName,
      patientEmail: bilalSeed.patientEmail,
      doctorSlug: bilalSeed.doctorSlug,
      date: bilalSeed.dateIso,
      time: bilalSeed.time,
      reason: bilalSeed.reason,
    },
  });
  assert.equal(restoredPatient.status, 200, 'Test must restore the original patient details');
  const restoredAppointments = await bilal.request('/appointments/me');
  assert.equal(restoredAppointments.data.appointments[0].patientName, bilalSeed.patientName);
  assert.equal(restoredAppointments.data.appointments[0].formattedStart, bilalSeed.formattedStart);

  const askMove = await bilal.request('/chat/message', {
    method: 'POST',
    body: { message: "I'm busy the day after tomorrow, move my appointment to Friday, same time?" },
  });
  assert.equal(askMove.status, 200);
  assert.equal(askMove.data.state, 'AWAITING_CONFIRMATION', 'Must await confirmation');
  assert.ok(askMove.data.pendingProposal, 'Must include confirmation proposal');
  assert.equal(
    askMove.data.pendingProposal.newSummary,
    'Dr. Nadia Rehman — Friday 18 December 2026 at 11:00'
  );

  // Verify NOTHING persisted before Confirm
  const beforeConfirm = await bilal.request('/appointments/me');
  assert.equal(
    beforeConfirm.data.appointments[0].formattedStart,
    'Thursday 17 December 2026 at 11:00',
    'Original appointment must remain unchanged prior to Confirm'
  );

  // Now Confirm
  const confirmMove = await bilal.request('/appointments/confirm', {
    method: 'POST',
    body: { proposalId: askMove.data.pendingProposal.proposalId },
  });
  assert.equal(confirmMove.status, 200);
  assert.equal(confirmMove.data.ok, true);

  const afterConfirm = await bilal.request('/appointments/me');
  assert.equal(
    afterConfirm.data.appointments[0].formattedStart,
    'Friday 18 December 2026 at 11:00',
    'Bilal appointment must now be Friday 18 Dec 2026 at 11:00'
  );

  // TEST 2: Reception sees updated appointment, old Thu 17 Dec 11:00 slot is free, change history logged
  const recAppts = await reception.request('/reception/appointments');
  const bilalRow = recAppts.data.appointments.find((a: any) => a.patientName === 'Bilal Hassan');
  assert.equal(bilalRow.formattedStart, 'Friday 18 December 2026 at 11:00');

  const thuSlots = await reception.request('/appointments/available?doctor=nadia-rehman&date=2026-12-17');
  assert.ok(
    thuSlots.data.slots.some((s: any) => s.time === '11:00'),
    'Old Thu 17 Dec 11:00 slot must be free again'
  );

  const recHist = await reception.request('/reception/history');
  assert.equal(recHist.data.history[0].action, 'rescheduled', 'Change history must record reschedule');

  // TEST 3: Hira attempts double booking Dr. Nadia Friday 11:00 -> refused + alternatives + decline creates nothing
  const hiraLogin = await hira.request('/auth/login', {
    method: 'POST',
    body: { email: 'hira@shifacare.example', password: 'Demo123!' },
  });
  assert.equal(hiraLogin.status, 200);

  const doubleBookAttempt = await hira.request('/chat/message', {
    method: 'POST',
    body: { message: 'Book Dr. Nadia on Friday at 11:00' },
  });
  assert.equal(doubleBookAttempt.status, 200);
  assert.equal(doubleBookAttempt.data.reply.metadata.code, 'SLOT_UNAVAILABLE');
  assert.ok(doubleBookAttempt.data.reply.metadata.alternatives.length > 0, 'Must suggest free alternatives');

  // Pick alternative 11:30 then Decline
  const pickAlt = await hira.request('/chat/message', {
    method: 'POST',
    body: { message: '11:30 is fine' },
  });
  assert.equal(pickAlt.data.state, 'AWAITING_CONFIRMATION');

  const declineAlt = await hira.request('/appointments/cancel', { method: 'POST', body: {} });
  assert.equal(declineAlt.status, 200);

  const hiraAppts = await hira.request('/appointments/me');
  assert.equal(hiraAppts.data.appointments.length, 0, 'Declining must create no appointment');

  // TEST 4: Edge cases (Saturday closed, Dentist Tuesday, Roman Urdu, Emergency 1122, IDOR & RBAC)
  const satCheck = await hira.request('/chat/message', {
    method: 'POST',
    body: { message: 'Book Dr. Nadia on Saturday at 11:00' },
  });
  assert.equal(satCheck.data.reply.metadata.code, 'CLINIC_CLOSED');

  const dentistTue = await hira.request('/chat/message', {
    method: 'POST',
    body: { message: 'Book Dentist on Tuesday at 16:00' },
  });
  assert.equal(dentistTue.data.reply.metadata.code, 'DOCTOR_NOT_WORKING');

  const romanUrdu = await hira.request('/chat/message', {
    method: 'POST',
    body: { message: 'Dentist Wednesday 4 baje' },
  });
  // Usama already has Dr. Kashif Wed 16 Dec 16:00! So this must catch the real DB conflict too!
  assert.equal(romanUrdu.data.reply.metadata.code, 'SLOT_UNAVAILABLE');

  const emergency = await hira.request('/chat/message', {
    method: 'POST',
    body: { message: 'I have severe chest pain and difficulty breathing' },
  });
  assert.equal(emergency.data.reply.metadata.emergency, true);
  assert.ok(emergency.data.reply.body.includes('1122'), 'Must instruct calling 1122');

  // IDOR check: Hira tries to cancel Bilal's appointment ID
  const bilalApptId = afterConfirm.data.appointments[0].id;
  const idorCancel = await hira.request('/appointments/cancel', {
    method: 'POST',
    body: { appointmentId: bilalApptId },
  });
  assert.equal(idorCancel.status, 403, 'Patient must not cancel another patient appointment');

  // RBAC check: Hira tries to access reception endpoints
  const rbacRec = await hira.request('/reception/appointments');
  assert.equal(rbacRec.status, 403, 'Patient must not access reception schedule');
  const rbacReset = await hira.request('/reception/reset', { method: 'POST' });
  assert.equal(rbacReset.status, 403, 'Patient must not reset demo data');

  // Payment gateway test: Bilal pays consultation fee via idempotent sandbox intent
  const payIntent = await bilal.request('/payments/intent', {
    method: 'POST',
    body: { appointmentId: bilalApptId, idempotencyKey: `test_idem_${Date.now()}` },
  });
  assert.equal(payIntent.status, 201);
  const payConfirm = await bilal.request('/payments/confirm-sandbox', {
    method: 'POST',
    body: { paymentId: payIntent.data.payment.id, cardLast4: '4242', cardholderName: 'Bilal Hassan' },
  });
  assert.equal(payConfirm.status, 200);
  assert.equal(payConfirm.data.payment.status, 'succeeded');

  // Restore clean initial seed state for judges!
  const finalReset = await reception.request('/reception/reset', { method: 'POST' });
  assert.equal(finalReset.status, 200);
  assert.equal(finalReset.data.stats.booked, 3);

  console.log('ALL SHIFACARE JUDGE SCENARIOS & SECURITY CHECKS PASSED!');
}

run().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
