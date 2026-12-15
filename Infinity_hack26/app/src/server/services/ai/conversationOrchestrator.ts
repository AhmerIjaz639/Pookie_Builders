import { getDb } from '../../database/connection.ts';
import { CLINIC_CONFIG } from '../../config/clinic.ts';
import { AppointmentError, AppointmentService } from '../appointments/appointmentService.ts';
import { AvailabilityService, SlotOption } from '../scheduling/availabilityService.ts';
import { ClinicClock } from '../scheduling/clock.ts';
import { EmergencyDetector } from './emergencyDetector.ts';
import { GeminiService } from './geminiService.ts';
import { IntentParser, ParsedIntent } from './intentParser.ts';

export type ConversationState =
  | 'IDLE'
  | 'UNDERSTANDING'
  | 'CHECKING_AVAILABILITY'
  | 'PROPOSAL_READY'
  | 'AWAITING_CONFIRMATION'
  | 'EXECUTING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED';

export interface PendingProposal {
  proposalId: string;
  action: 'book' | 'reschedule' | 'cancel';
  appointmentId?: number;
  doctorId: number;
  doctorSlug: string;
  doctorName: string;
  specialty: string;
  date?: string;
  time?: string;
  reason?: string | null;
  oldSummary: string | null;
  newSummary: string;
  expiresAt: string;
}

export interface ChatMessageMetadata {
  state?: ConversationState;
  emergency?: boolean;
  code?: string;
  proposal?: PendingProposal;
  alternatives?: SlotOption[];
  refreshAppointments?: boolean;
  aiFallbackUsed?: boolean;
  fallbackNotice?: string;
  progressSteps?: string[];
  appointmentId?: number;
}

export interface ChatMessageView {
  id: number;
  sender: 'patient' | 'assistant' | 'system';
  body: string;
  metadata: ChatMessageMetadata;
  timestamp: string;
  createdAt: string;
}

interface ConversationRow {
  id: number;
  patient_id: number;
  state: ConversationState;
  pending_proposal_json: string | null;
  proposal_expires_at: string | null;
  context_json: string;
}

interface ConversationContext {
  lastAction?: 'book' | 'reschedule' | 'cancel';
  doctorSlug?: string;
  date?: string;
  appointmentId?: number;
}

const OTHER_PATIENT_PROBE_RE =
  /\b(other patient|another patient|bilal'?s|usama'?s|rabia'?s|hira'?s|all patients|everyone'?s appointments|show all appointments|patient list)\b/i;

export class ConversationOrchestrator {
  static getOrCreateConversation(patientId: number): ConversationRow {
    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM conversations WHERE patient_id = ?')
      .get(patientId) as ConversationRow | undefined;
    if (existing) return existing;

    const now = new Date().toISOString();
    const res = db
      .prepare(
        `INSERT INTO conversations (patient_id, state, pending_proposal_json, proposal_expires_at, context_json, created_at, updated_at)
         VALUES (?, 'IDLE', NULL, NULL, '{}', ?, ?)`
      )
      .run(patientId, now, now);

    return db
      .prepare('SELECT * FROM conversations WHERE id = ?')
      .get(Number(res.lastInsertRowid)) as unknown as ConversationRow;
  }

  static getHistory(patientId: number): {
    state: ConversationState;
    pendingProposal: PendingProposal | null;
    messages: ChatMessageView[];
  } {
    const conv = this.getOrCreateConversation(patientId);
    const db = getDb();
    const rows = db
      .prepare('SELECT id, sender, body, metadata_json, created_at FROM messages WHERE conversation_id = ? ORDER BY id ASC')
      .all(conv.id) as Array<{
      id: number;
      sender: 'patient' | 'assistant' | 'system';
      body: string;
      metadata_json: string;
      created_at: string;
    }>;

    const activeProposal = this.getActiveProposal(conv);
    return {
      state: activeProposal ? conv.state : conv.state === 'AWAITING_CONFIRMATION' ? 'IDLE' : conv.state,
      pendingProposal: activeProposal,
      messages: rows.map((r) => ({
        id: r.id,
        sender: r.sender,
        body: r.body,
        metadata: safeJsonParse<ChatMessageMetadata>(r.metadata_json, {}),
        timestamp: ClinicClock.formatTimeOnlyKarachi(r.created_at),
        createdAt: r.created_at,
      })),
    };
  }

  static async processMessage(patientId: number, rawMessage: string): Promise<{
    state: ConversationState;
    pendingProposal: PendingProposal | null;
    patientMessage: ChatMessageView;
    reply: ChatMessageView;
  }> {
    const conv = this.getOrCreateConversation(patientId);
    const messageText = rawMessage.trim();
    const patientMessage = this.appendMessage(conv.id, 'patient', messageText, {});

    // 1. Emergency triage gate (hard server rule, never delegated to LLM)
    if (EmergencyDetector.isEmergency(messageText)) {
      this.updateConversation(conv.id, {
        state: 'IDLE',
        pendingProposal: null,
        proposalExpiresAt: null,
      });
      const reply = this.appendMessage(conv.id, 'assistant', EmergencyDetector.getEmergencyMessage(), {
        state: 'IDLE',
        emergency: true,
        code: 'EMERGENCY_TRIAGE',
      });
      return { state: 'IDLE', pendingProposal: null, patientMessage, reply };
    }

    // 2. Privacy & Prompt-Injection Guard (never expose another patient's records)
    if (OTHER_PATIENT_PROBE_RE.test(messageText)) {
      const reply = this.appendMessage(
        conv.id,
        'assistant',
        'For patient privacy, I can only view and manage appointments belonging to your own logged-in account. I cannot access or disclose any other patient’s schedule or details.',
        { state: conv.state, code: 'PRIVACY_GUARD' }
      );
      return {
        state: conv.state,
        pendingProposal: this.getActiveProposal(conv),
        patientMessage,
        reply,
      };
    }

    // 3. Check if a pending proposal expired
    const parsedDeterministic = IntentParser.parse(messageText);
    if (this.isProposalExpired(conv)) {
      this.updateConversation(conv.id, {
        state: 'FAILED',
        pendingProposal: null,
        proposalExpiresAt: null,
      });
      if (parsedDeterministic.intent === 'confirm') {
        const reply = this.appendMessage(
          conv.id,
          'assistant',
          'Your previous confirmation request has expired. Please request the slot again so I can re-check live availability.',
          { state: 'FAILED', code: 'EXPIRED_CONFIRMATION' }
        );
        return { state: 'FAILED', pendingProposal: null, patientMessage, reply };
      }
    }

    const activeProposal = this.getActiveProposal(conv);
    const context = safeJsonParse<ConversationContext>(conv.context_json, {});

    // 4. Direct deterministic handling for explicit confirm / decline when awaiting confirmation
    if (activeProposal) {
      if (parsedDeterministic.intent === 'confirm') {
        const exec = this.confirmPendingProposal(patientId, activeProposal.proposalId);
        return {
          state: exec.state,
          pendingProposal: null,
          patientMessage,
          reply: exec.reply,
        };
      }
      if (parsedDeterministic.intent === 'cancel_proposal') {
        const decl = this.declinePendingProposal(patientId);
        return {
          state: decl.state,
          pendingProposal: null,
          patientMessage,
          reply: decl.reply,
        };
      }
    }

    // 5. Interpret intent with Gemini tool-calling (+ deterministic fallback)
    this.updateConversation(conv.id, { state: 'UNDERSTANDING' });
    let resolvedIntent: ParsedIntent = parsedDeterministic;
    let aiFallbackUsed = false;
    let fallbackNotice: string | undefined;
    let geminiProseFallback: string | undefined;

    if (GeminiService.isConfigured()) {
      try {
        const myAppts = AppointmentService.listBookedForPatient(patientId);
        const apptsSummary =
          myAppts.length === 0
            ? 'None'
            : myAppts
                .map(
                  (a) =>
                    `- ID ${a.id}: ${a.doctorName} (${a.specialty}) on ${a.formattedStart} (${a.dateIso} ${a.time})`
                )
                .join('\n');

        const history = this.getHistory(patientId).messages.slice(-6);
        const aiResult = await GeminiService.interpretMessage({
          userMessage: messageText,
          recentMessages: history.map((m) => ({ sender: m.sender, body: m.body })),
          patientAppointmentsSummary: apptsSummary,
          pendingProposalSummary: activeProposal
            ? `${activeProposal.action}: ${activeProposal.oldSummary ?? ''} -> ${activeProposal.newSummary}`
            : null,
          contextSummary: JSON.stringify(context),
        });

        if (aiResult.toolName === 'confirm_pending' && activeProposal) {
          const exec = this.confirmPendingProposal(patientId, activeProposal.proposalId);
          return { state: exec.state, pendingProposal: null, patientMessage, reply: exec.reply };
        }
        if (aiResult.toolName === 'decline_pending' && activeProposal) {
          const decl = this.declinePendingProposal(patientId);
          return { state: decl.state, pendingProposal: null, patientMessage, reply: decl.reply };
        }

        resolvedIntent = mergeGeminiAndDeterministic(aiResult.toolName, aiResult.args, parsedDeterministic);
        geminiProseFallback = aiResult.assistantText;
      } catch (err) {
        aiFallbackUsed = true;
        fallbackNotice =
          'AI interpretation is temporarily unavailable; using deterministic clinic scheduling.';
        console.warn('[ShifaCare AI Fallback]', err instanceof Error ? err.message : err);
      }
    } else {
      aiFallbackUsed = true;
    }

    // 6. Execute deterministic backend scheduling workflow based on resolved intent
    const reply = this.dispatchIntent({
      convId: conv.id,
      patientId,
      intent: resolvedIntent,
      context,
      activeProposal,
      aiFallbackUsed,
      fallbackNotice,
      geminiProseFallback,
    });

    const refreshed = this.getOrCreateConversation(patientId);
    return {
      state: refreshed.state,
      pendingProposal: this.getActiveProposal(refreshed),
      patientMessage,
      reply,
    };
  }

  static proposeDirect(params: {
    patientId: number;
    action: 'book' | 'reschedule' | 'cancel';
    doctorSlug?: string;
    date?: string;
    time?: string;
    appointmentId?: number;
    reason?: string;
  }): { state: ConversationState; pendingProposal: PendingProposal | null; reply: ChatMessageView } {
    const conv = this.getOrCreateConversation(params.patientId);
    const context = safeJsonParse<ConversationContext>(conv.context_json, {});
    const intent: ParsedIntent = {
      intent:
        params.action === 'cancel'
          ? 'cancel_appointment'
          : params.action === 'reschedule'
            ? 'reschedule'
            : 'book',
      doctorSlug: params.doctorSlug,
      date: params.date,
      time: params.time,
      appointmentId: params.appointmentId,
      reason: params.reason,
    };

    const reply = this.dispatchIntent({
      convId: conv.id,
      patientId: params.patientId,
      intent,
      context,
      activeProposal: this.getActiveProposal(conv),
      aiFallbackUsed: false,
    });

    const refreshed = this.getOrCreateConversation(params.patientId);
    return {
      state: refreshed.state,
      pendingProposal: this.getActiveProposal(refreshed),
      reply,
    };
  }

  static confirmPendingProposal(
    patientId: number,
    expectedProposalId?: string
  ): {
    ok: boolean;
    state: ConversationState;
    reply: ChatMessageView;
    code?: string;
  } {
    const conv = this.getOrCreateConversation(patientId);
    if (this.isProposalExpired(conv)) {
      this.updateConversation(conv.id, {
        state: 'FAILED',
        pendingProposal: null,
        proposalExpiresAt: null,
      });
      const reply = this.appendMessage(
        conv.id,
        'assistant',
        'This confirmation card has expired. Please request the appointment again so we can re-verify availability.',
        { state: 'FAILED', code: 'EXPIRED_CONFIRMATION' }
      );
      return { ok: false, state: 'FAILED', reply, code: 'EXPIRED_CONFIRMATION' };
    }

    const proposal = this.getActiveProposal(conv);
    if (!proposal) {
      const reply = this.appendMessage(
        conv.id,
        'assistant',
        'There is no pending appointment change awaiting confirmation.',
        { state: 'IDLE', code: 'NO_PENDING_PROPOSAL' }
      );
      return { ok: false, state: 'IDLE', reply, code: 'NO_PENDING_PROPOSAL' };
    }

    if (expectedProposalId && proposal.proposalId !== expectedProposalId) {
      const reply = this.appendMessage(
        conv.id,
        'assistant',
        'This confirmation card is no longer active. Please confirm the latest proposal.',
        { state: conv.state, code: 'STALE_PROPOSAL' }
      );
      return { ok: false, state: conv.state, reply, code: 'STALE_PROPOSAL' };
    }

    this.updateConversation(conv.id, { state: 'EXECUTING' });

    try {
      if (proposal.action === 'book') {
        const doctor = AvailabilityService.findDoctorById(proposal.doctorId);
        if (!doctor || !proposal.date || !proposal.time) {
          throw new AppointmentError('Incomplete booking proposal.', 'INVALID_PROPOSAL', 422);
        }
        const created = AppointmentService.createAppointment({
          patientId,
          actorId: patientId,
          doctor,
          date: proposal.date,
          time: proposal.time,
          reason: proposal.reason,
        });

        this.updateConversation(conv.id, {
          state: 'COMPLETED',
          pendingProposal: null,
          proposalExpiresAt: null,
          context: {},
        });
        const reply = this.appendMessage(
          conv.id,
          'assistant',
          `Confirmed! Your appointment with ${created.doctorName} (${created.specialty}) is booked for ${created.formattedStart}.`,
          {
            state: 'COMPLETED',
            refreshAppointments: true,
            appointmentId: created.id,
            progressSteps: ['Re-verified live slot availability', 'Saved appointment to clinic schedule'],
          }
        );
        return { ok: true, state: 'COMPLETED', reply };
      }

      if (proposal.action === 'reschedule') {
        const doctor = AvailabilityService.findDoctorById(proposal.doctorId);
        if (!doctor || !proposal.appointmentId || !proposal.date || !proposal.time) {
          throw new AppointmentError('Incomplete reschedule proposal.', 'INVALID_PROPOSAL', 422);
        }
        const updated = AppointmentService.rescheduleAppointment({
          appointmentId: proposal.appointmentId,
          patientId,
          actorId: patientId,
          newDoctor: doctor,
          date: proposal.date,
          time: proposal.time,
        });

        this.updateConversation(conv.id, {
          state: 'COMPLETED',
          pendingProposal: null,
          proposalExpiresAt: null,
          context: {},
        });
        const reply = this.appendMessage(
          conv.id,
          'assistant',
          `Confirmed! Your appointment has been rescheduled to ${updated.doctorName} on ${updated.formattedStart}. Your previous slot has been released.`,
          {
            state: 'COMPLETED',
            refreshAppointments: true,
            appointmentId: updated.id,
            progressSteps: [
              'Re-verified new slot availability',
              'Updated clinic schedule and logged change',
            ],
          }
        );
        return { ok: true, state: 'COMPLETED', reply };
      }

      if (proposal.action === 'cancel') {
        if (!proposal.appointmentId) {
          throw new AppointmentError('Incomplete cancellation proposal.', 'INVALID_PROPOSAL', 422);
        }
        const cancelled = AppointmentService.cancelAppointment({
          appointmentId: proposal.appointmentId,
          patientId,
          actorId: patientId,
        });

        this.updateConversation(conv.id, {
          state: 'COMPLETED',
          pendingProposal: null,
          proposalExpiresAt: null,
          context: {},
        });
        const reply = this.appendMessage(
          conv.id,
          'assistant',
          `Confirmed! Your appointment with ${cancelled.doctorName} on ${cancelled.formattedStart} has been cancelled.`,
          {
            state: 'COMPLETED',
            refreshAppointments: true,
            appointmentId: cancelled.id,
          }
        );
        return { ok: true, state: 'COMPLETED', reply };
      }

      throw new AppointmentError('Unsupported proposal action.', 'INVALID_PROPOSAL', 422);
    } catch (err) {
      this.updateConversation(conv.id, {
        state: 'FAILED',
        pendingProposal: null,
        proposalExpiresAt: null,
      });

      if (err instanceof AppointmentError) {
        const reply = this.appendMessage(conv.id, 'assistant', err.message, {
          state: 'FAILED',
          code: err.code,
          alternatives: err.alternatives,
        });
        return { ok: false, state: 'FAILED', reply, code: err.code };
      }

      const reply = this.appendMessage(
        conv.id,
        'assistant',
        'We could not complete your request due to a server error. No appointment data was modified.',
        { state: 'FAILED', code: 'SERVER_ERROR' }
      );
      return { ok: false, state: 'FAILED', reply, code: 'SERVER_ERROR' };
    }
  }

  static declinePendingProposal(patientId: number): {
    ok: boolean;
    state: ConversationState;
    reply: ChatMessageView;
  } {
    const conv = this.getOrCreateConversation(patientId);
    const active = this.getActiveProposal(conv);
    this.updateConversation(conv.id, {
      state: 'CANCELLED',
      pendingProposal: null,
      proposalExpiresAt: null,
    });

    const body = active
      ? 'Understood — I cancelled that request. No changes were made to your appointments.'
      : 'There was no pending request to cancel. Your appointments remain unchanged.';

    const reply = this.appendMessage(conv.id, 'assistant', body, { state: 'CANCELLED' });
    return { ok: true, state: 'CANCELLED', reply };
  }

  private static dispatchIntent(params: {
    convId: number;
    patientId: number;
    intent: ParsedIntent;
    context: ConversationContext;
    activeProposal: PendingProposal | null;
    aiFallbackUsed: boolean;
    fallbackNotice?: string;
    geminiProseFallback?: string;
  }): ChatMessageView {
    const { convId, patientId, intent, context, activeProposal, aiFallbackUsed, fallbackNotice } =
      params;

    // Resolve follow-ups like "11:30 is fine" or "Move it to Friday"
    let effectiveAction = intent.intent;
    let doctorSlug = intent.doctorSlug ?? context.doctorSlug ?? activeProposal?.doctorSlug;
    let date = intent.date ?? context.date ?? activeProposal?.date;
    const time = intent.time;

    if (effectiveAction === 'select_slot') {
      if (activeProposal?.action === 'reschedule' || context.lastAction === 'reschedule') {
        effectiveAction = 'reschedule';
      } else {
        effectiveAction = 'book';
      }
    }

    if (effectiveAction === 'list_doctors') {
      const docs = AvailabilityService.listDoctors();
      const lines = docs.map((d) => {
        const days = d.workingDays.map((w) => ClinicClock.getDayName(w)).join(', ');
        return `${d.name} — ${d.specialty}\nSchedule: ${days}, ${d.startTime}–${d.endTime} (${d.room})`;
      });
      this.updateConversation(convId, { state: 'IDLE' });
      return this.appendMessage(
        convId,
        'assistant',
        `Here are our doctors at ${CLINIC_CONFIG.name} (30-minute slots, closed Saturday & Sunday):\n\n${lines.join('\n\n')}`,
        { state: 'IDLE', aiFallbackUsed, fallbackNotice }
      );
    }

    if (effectiveAction === 'list_appointments') {
      const booked = AppointmentService.listBookedForPatient(patientId);
      this.updateConversation(convId, { state: 'IDLE' });
      if (booked.length === 0) {
        return this.appendMessage(
          convId,
          'assistant',
          'You currently have no active booked appointments. Would you like to book one with Dr. Nadia Rehman, Dr. Kashif Mir, or Dr. Amna Farooq?',
          { state: 'IDLE', aiFallbackUsed, fallbackNotice }
        );
      }
      const lines = booked.map(
        (a) =>
          `• ${a.doctorName} (${a.specialty}) — ${a.formattedStart}${a.reason ? ` · ${a.reason}` : ''}`
      );
      return this.appendMessage(convId, 'assistant', `Your active booked appointments:\n\n${lines.join('\n')}`, {
        state: 'IDLE',
        aiFallbackUsed,
        fallbackNotice,
      });
    }

    if (effectiveAction === 'check_availability') {
      this.updateConversation(convId, { state: 'CHECKING_AVAILABILITY' });
      const doctor = doctorSlug ? AvailabilityService.findDoctorBySlug(doctorSlug) : null;
      if (!doctor) {
        this.updateConversation(convId, { state: 'IDLE' });
        return this.appendMessage(
          convId,
          'assistant',
          'Which doctor would you like me to check availability for? We have Dr. Nadia Rehman (General Physician), Dr. Kashif Mir (Dentist), and Dr. Amna Farooq (Paediatrician).',
          { state: 'IDLE', aiFallbackUsed, fallbackNotice }
        );
      }

      const targetDate = date ?? ClinicClock.getClinicTodayIso();
      const avail = AvailabilityService.getSlotsForDoctorOnDate(doctor, targetDate);
      this.updateConversation(convId, {
        state: 'IDLE',
        context: { lastAction: 'book', doctorSlug: doctor.slug, date: targetDate },
      });

      if (!avail.valid) {
        const suffix =
          avail.alternatives.length > 0
            ? '\n\nHere are the nearest open slots from our live schedule:'
            : '';
        return this.appendMessage(convId, 'assistant', `${avail.message}${suffix}`, {
          state: 'IDLE',
          code: avail.code,
          alternatives: avail.alternatives,
          aiFallbackUsed,
          fallbackNotice,
          progressSteps: [`Checked ${doctor.name}'s live schedule for ${ClinicClock.formatDateLong(targetDate)}`],
        });
      }

      return this.appendMessage(
        convId,
        'assistant',
        `${doctor.name} has ${avail.slots.length} open slot(s) on ${ClinicClock.formatDateLong(targetDate)}. Select any slot below to prepare a confirmation card:`,
        {
          state: 'IDLE',
          alternatives: avail.slots,
          aiFallbackUsed,
          fallbackNotice,
          progressSteps: [`Checked ${doctor.name}'s live schedule`],
        }
      );
    }

    if (effectiveAction === 'reschedule') {
      return this.buildRescheduleProposal({
        convId,
        patientId,
        doctorSlug: intent.doctorSlug,
        date,
        time,
        appointmentId: intent.appointmentId ?? context.appointmentId,
        aiFallbackUsed,
        fallbackNotice,
      });
    }

    if (effectiveAction === 'book') {
      return this.buildBookingProposal({
        convId,
        doctorSlug,
        date,
        time: time === 'same_time' ? undefined : time,
        reason: intent.reason,
        aiFallbackUsed,
        fallbackNotice,
      });
    }

    if (effectiveAction === 'cancel_appointment') {
      return this.buildCancelProposal({
        convId,
        patientId,
        appointmentId: intent.appointmentId,
        doctorSlug: intent.doctorSlug,
        aiFallbackUsed,
        fallbackNotice,
      });
    }

    // Unknown / general help
    this.updateConversation(convId, { state: 'IDLE' });
    const helpBody =
      params.geminiProseFallback ||
      'I can help you book a new appointment, reschedule an existing one, cancel an appointment, or check doctor availability in English or Roman Urdu.\n\nTry saying: "Book Dr. Nadia tomorrow at 11:00" or "Move my appointment to Friday, same time."';

    return this.appendMessage(convId, 'assistant', helpBody, {
      state: 'IDLE',
      aiFallbackUsed,
      fallbackNotice,
    });
  }

  private static buildRescheduleProposal(params: {
    convId: number;
    patientId: number;
    doctorSlug?: string;
    date?: string;
    time?: string | 'same_time';
    appointmentId?: number;
    aiFallbackUsed: boolean;
    fallbackNotice?: string;
  }): ChatMessageView {
    const { convId, patientId, aiFallbackUsed, fallbackNotice } = params;
    this.updateConversation(convId, { state: 'CHECKING_AVAILABILITY' });

    const booked = AppointmentService.listBookedForPatient(patientId);
    const targetAppt = params.appointmentId
      ? booked.find((a) => a.id === params.appointmentId)
      : booked[0];

    if (!targetAppt) {
      this.updateConversation(convId, { state: 'IDLE' });
      return this.appendMessage(
        convId,
        'assistant',
        'You do not currently have an active booked appointment to reschedule. Would you like to book a new appointment instead?',
        { state: 'IDLE', aiFallbackUsed, fallbackNotice }
      );
    }

    const doctor = params.doctorSlug
      ? AvailabilityService.findDoctorBySlug(params.doctorSlug)
      : AvailabilityService.findDoctorById(targetAppt.doctorId);

    if (!doctor) {
      this.updateConversation(convId, { state: 'IDLE' });
      return this.appendMessage(
        convId,
        'assistant',
        'I could not identify that doctor. Please choose Dr. Nadia Rehman, Dr. Kashif Mir, or Dr. Amna Farooq.',
        { state: 'IDLE', aiFallbackUsed, fallbackNotice }
      );
    }

    if (!params.date) {
      const alts = AvailabilityService.nearestAlternatives(
        doctor,
        ClinicClock.getClinicTodayIso(),
        6,
        targetAppt.id
      );
      this.updateConversation(convId, {
        state: 'IDLE',
        context: {
          lastAction: 'reschedule',
          doctorSlug: doctor.slug,
          appointmentId: targetAppt.id,
        },
      });
      return this.appendMessage(
        convId,
        'assistant',
        `Your current appointment is with ${targetAppt.doctorName} on ${targetAppt.formattedStart}. Which day and time would you like to move it to? Here are the nearest open slots:`,
        {
          state: 'IDLE',
          alternatives: alts,
          aiFallbackUsed,
          fallbackNotice,
          progressSteps: ['Located your existing appointment', `Checked ${doctor.name}'s open slots`],
        }
      );
    }

    const targetTime =
      !params.time || params.time === 'same_time' ? targetAppt.time : params.time;

    const check = AvailabilityService.validateSlot({
      doctor,
      date: params.date,
      time: targetTime,
      excludeAppointmentId: targetAppt.id,
    });

    if (!check.valid) {
      this.updateConversation(convId, {
        state: 'IDLE',
        context: {
          lastAction: 'reschedule',
          doctorSlug: doctor.slug,
          date: params.date,
          appointmentId: targetAppt.id,
        },
      });
      const suffix =
        check.alternatives.length > 0
          ? '\n\nHere are the nearest available slots from our live schedule:'
          : '';
      return this.appendMessage(convId, 'assistant', `${check.message}${suffix}`, {
        state: 'IDLE',
        code: check.code,
        alternatives: check.alternatives,
        aiFallbackUsed,
        fallbackNotice,
        progressSteps: [
          'Located your existing appointment',
          `Checked availability for ${doctor.name}`,
        ],
      });
    }

    const slot = check.slots[0];
    const expiresAt = new Date(
      Date.now() + CLINIC_CONFIG.proposalTtlMinutes * 60 * 1000
    ).toISOString();

    const proposal: PendingProposal = {
      proposalId: `prop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      action: 'reschedule',
      appointmentId: targetAppt.id,
      doctorId: doctor.id,
      doctorSlug: doctor.slug,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      date: slot.date,
      time: slot.time,
      oldSummary: `${targetAppt.doctorName} — ${targetAppt.formattedStart}`,
      newSummary: `${doctor.name} — ${slot.label}`,
      expiresAt,
    };

    this.updateConversation(convId, {
      state: 'AWAITING_CONFIRMATION',
      pendingProposal: proposal,
      proposalExpiresAt: expiresAt,
      context: {
        lastAction: 'reschedule',
        doctorSlug: doctor.slug,
        date: slot.date,
        appointmentId: targetAppt.id,
      },
    });

    return this.appendMessage(
      convId,
      'assistant',
      `I checked ${doctor.name}'s live schedule and ${slot.label} is available. Please review the details below and click Confirm to complete your reschedule — nothing has been changed yet.`,
      {
        state: 'AWAITING_CONFIRMATION',
        proposal,
        aiFallbackUsed,
        fallbackNotice,
        progressSteps: [
          'Located your existing appointment',
          `Verified ${slot.label} is available`,
          'Prepared confirmation card (no changes saved yet)',
        ],
      }
    );
  }

  private static buildBookingProposal(params: {
    convId: number;
    doctorSlug?: string;
    date?: string;
    time?: string;
    reason?: string;
    aiFallbackUsed: boolean;
    fallbackNotice?: string;
  }): ChatMessageView {
    const { convId, aiFallbackUsed, fallbackNotice } = params;
    this.updateConversation(convId, { state: 'CHECKING_AVAILABILITY' });

    const doctor = params.doctorSlug ? AvailabilityService.findDoctorBySlug(params.doctorSlug) : null;
    if (!doctor) {
      this.updateConversation(convId, {
        state: 'IDLE',
        context: { lastAction: 'book', date: params.date },
      });
      return this.appendMessage(
        convId,
        'assistant',
        'Which doctor would you like to book?\n\n• Dr. Nadia Rehman — General Physician (Mon–Fri, 10:00–13:00)\n• Dr. Kashif Mir — Dentist (Mon/Wed/Fri, 15:00–18:00)\n• Dr. Amna Farooq — Paediatrician (Tue/Thu, 11:00–14:00)',
        { state: 'IDLE', aiFallbackUsed, fallbackNotice }
      );
    }

    if (!params.date) {
      const alts = AvailabilityService.nearestAlternatives(doctor, ClinicClock.getClinicTodayIso(), 6);
      this.updateConversation(convId, {
        state: 'IDLE',
        context: { lastAction: 'book', doctorSlug: doctor.slug },
      });
      return this.appendMessage(
        convId,
        'assistant',
        `When would you like to see ${doctor.name} (${doctor.specialty})? Here are the next available slots you can pick directly:`,
        {
          state: 'IDLE',
          alternatives: alts,
          aiFallbackUsed,
          fallbackNotice,
          progressSteps: [`Checked ${doctor.name}'s live availability`],
        }
      );
    }

    if (!params.time) {
      const avail = AvailabilityService.getSlotsForDoctorOnDate(doctor, params.date);
      this.updateConversation(convId, {
        state: 'IDLE',
        context: { lastAction: 'book', doctorSlug: doctor.slug, date: params.date },
      });
      if (!avail.valid) {
        const suffix =
          avail.alternatives.length > 0
            ? '\n\nHere are the nearest available alternatives:'
            : '';
        return this.appendMessage(convId, 'assistant', `${avail.message}${suffix}`, {
          state: 'IDLE',
          code: avail.code,
          alternatives: avail.alternatives,
          aiFallbackUsed,
          fallbackNotice,
          progressSteps: [`Checked ${doctor.name}'s schedule for ${ClinicClock.formatDateLong(params.date)}`],
        });
      }
      return this.appendMessage(
        convId,
        'assistant',
        `${doctor.name} has the following open slots on ${ClinicClock.formatDateLong(params.date)}. Click a time or reply with your preferred slot:`,
        {
          state: 'IDLE',
          alternatives: avail.slots,
          aiFallbackUsed,
          fallbackNotice,
          progressSteps: [`Checked ${doctor.name}'s schedule for ${ClinicClock.formatDateLong(params.date)}`],
        }
      );
    }

    const check = AvailabilityService.validateSlot({
      doctor,
      date: params.date,
      time: params.time,
    });

    if (!check.valid) {
      this.updateConversation(convId, {
        state: 'IDLE',
        context: { lastAction: 'book', doctorSlug: doctor.slug, date: params.date },
      });
      const suffix =
        check.alternatives.length > 0
          ? '\n\nHere are the nearest available slots from our live schedule:'
          : '';
      return this.appendMessage(convId, 'assistant', `${check.message}${suffix}`, {
        state: 'IDLE',
        code: check.code,
        alternatives: check.alternatives,
        aiFallbackUsed,
        fallbackNotice,
        progressSteps: [`Checked ${doctor.name}'s live availability`],
      });
    }

    const slot = check.slots[0];
    const expiresAt = new Date(
      Date.now() + CLINIC_CONFIG.proposalTtlMinutes * 60 * 1000
    ).toISOString();

    const proposal: PendingProposal = {
      proposalId: `prop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      action: 'book',
      doctorId: doctor.id,
      doctorSlug: doctor.slug,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      date: slot.date,
      time: slot.time,
      reason: params.reason ?? null,
      oldSummary: null,
      newSummary: `${doctor.name} — ${slot.label}`,
      expiresAt,
    };

    this.updateConversation(convId, {
      state: 'AWAITING_CONFIRMATION',
      pendingProposal: proposal,
      proposalExpiresAt: expiresAt,
      context: { lastAction: 'book', doctorSlug: doctor.slug, date: slot.date },
    });

    return this.appendMessage(
      convId,
      'assistant',
      `${doctor.name} is free on ${slot.label}. Please click Confirm below to finalize your booking — no appointment is saved until you confirm.`,
      {
        state: 'AWAITING_CONFIRMATION',
        proposal,
        aiFallbackUsed,
        fallbackNotice,
        progressSteps: [
          `Verified ${doctor.name} works on ${ClinicClock.formatDateLong(slot.date)}`,
          `Confirmed ${slot.time} slot is open`,
          'Prepared confirmation card',
        ],
      }
    );
  }

  private static buildCancelProposal(params: {
    convId: number;
    patientId: number;
    appointmentId?: number;
    doctorSlug?: string;
    aiFallbackUsed: boolean;
    fallbackNotice?: string;
  }): ChatMessageView {
    const { convId, patientId, aiFallbackUsed, fallbackNotice } = params;
    const booked = AppointmentService.listBookedForPatient(patientId);
    let target = params.appointmentId
      ? booked.find((a) => a.id === params.appointmentId)
      : undefined;
    if (!target && params.doctorSlug) {
      target = booked.find((a) => a.doctorSlug === params.doctorSlug);
    }
    if (!target) target = booked[0];

    if (!target) {
      this.updateConversation(convId, { state: 'IDLE' });
      return this.appendMessage(
        convId,
        'assistant',
        'You do not have any active booked appointments to cancel.',
        { state: 'IDLE', aiFallbackUsed, fallbackNotice }
      );
    }

    const expiresAt = new Date(
      Date.now() + CLINIC_CONFIG.proposalTtlMinutes * 60 * 1000
    ).toISOString();

    const proposal: PendingProposal = {
      proposalId: `prop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      action: 'cancel',
      appointmentId: target.id,
      doctorId: target.doctorId,
      doctorSlug: target.doctorSlug,
      doctorName: target.doctorName,
      specialty: target.specialty,
      oldSummary: `${target.doctorName} — ${target.formattedStart}`,
      newSummary: 'Appointment will be cancelled',
      expiresAt,
    };

    this.updateConversation(convId, {
      state: 'AWAITING_CONFIRMATION',
      pendingProposal: proposal,
      proposalExpiresAt: expiresAt,
    });

    return this.appendMessage(
      convId,
      'assistant',
      `Please confirm if you want to cancel your appointment with ${target.doctorName} on ${target.formattedStart}. Your appointment will remain active unless you confirm.`,
      {
        state: 'AWAITING_CONFIRMATION',
        proposal,
        aiFallbackUsed,
        fallbackNotice,
      }
    );
  }

  private static getActiveProposal(conv: ConversationRow): PendingProposal | null {
    if (!conv.pending_proposal_json || !conv.proposal_expires_at) return null;
    if (conv.state !== 'AWAITING_CONFIRMATION' && conv.state !== 'PROPOSAL_READY') return null;
    if (new Date(conv.proposal_expires_at).getTime() <= Date.now()) return null;
    return safeJsonParse<PendingProposal | null>(conv.pending_proposal_json, null);
  }

  private static isProposalExpired(conv: ConversationRow): boolean {
    if (!conv.pending_proposal_json || !conv.proposal_expires_at) return false;
    return new Date(conv.proposal_expires_at).getTime() <= Date.now();
  }

  private static updateConversation(
    convId: number,
    updates: {
      state?: ConversationState;
      pendingProposal?: PendingProposal | null;
      proposalExpiresAt?: string | null;
      context?: ConversationContext;
    }
  ): void {
    const db = getDb();
    const current = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as unknown as ConversationRow;
    const now = new Date().toISOString();

    const nextState = updates.state ?? current.state;
    const nextProposal =
      updates.pendingProposal === undefined
        ? current.pending_proposal_json
        : updates.pendingProposal
          ? JSON.stringify(updates.pendingProposal)
          : null;
    const nextExpires =
      updates.proposalExpiresAt === undefined
        ? current.proposal_expires_at
        : updates.proposalExpiresAt;
    const nextContext =
      updates.context === undefined ? current.context_json : JSON.stringify(updates.context);

    db.prepare(
      `UPDATE conversations
       SET state = ?, pending_proposal_json = ?, proposal_expires_at = ?, context_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextState, nextProposal, nextExpires, nextContext, now, convId);
  }

  private static appendMessage(
    convId: number,
    sender: 'patient' | 'assistant' | 'system',
    body: string,
    metadata: ChatMessageMetadata
  ): ChatMessageView {
    const db = getDb();
    const now = new Date().toISOString();
    const res = db
      .prepare(
        `INSERT INTO messages (conversation_id, sender, body, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(convId, sender, body, JSON.stringify(metadata), now);

    return {
      id: Number(res.lastInsertRowid),
      sender,
      body,
      metadata,
      timestamp: ClinicClock.formatTimeOnlyKarachi(now),
      createdAt: now,
    };
  }
}

function mergeGeminiAndDeterministic(
  toolName: string,
  args: Record<string, unknown>,
  deterministic: ParsedIntent
): ParsedIntent {
  const str = (key: string) =>
    typeof args[key] === 'string' && args[key].trim() ? args[key].trim() : undefined;

  if (toolName === 'list_doctors') {
    return { intent: 'list_doctors' };
  }
  if (toolName === 'get_my_appointments') {
    return { intent: 'list_appointments' };
  }
  if (toolName === 'get_available_slots') {
    const doctorSlug = str('doctor_slug') ?? deterministic.doctorSlug;
    const date = str('date') ?? deterministic.date;
    // If user also gave an explicit time or book/reschedule intent, preserve that!
    if (deterministic.intent === 'reschedule' || deterministic.intent === 'book') {
      return {
        intent: deterministic.intent,
        doctorSlug,
        date,
        time: deterministic.time,
      };
    }
    return {
      intent: 'check_availability',
      doctorSlug,
      date,
    };
  }
  if (toolName === 'propose_change') {
    const action = str('action');
    const mappedIntent: ParsedIntent['intent'] =
      action === 'reschedule'
        ? 'reschedule'
        : action === 'cancel'
          ? 'cancel_appointment'
          : 'book';
    const rawTime = str('time');
    return {
      intent: mappedIntent,
      doctorSlug: str('doctor_slug') ?? deterministic.doctorSlug,
      date: str('date') ?? deterministic.date,
      time:
        rawTime === 'same_time'
          ? 'same_time'
          : rawTime ?? deterministic.time,
      reason: str('reason'),
    };
  }

  return deterministic;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
