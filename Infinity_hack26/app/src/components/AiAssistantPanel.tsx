import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  AlertTriangle,
  Check,
  X,
  RotateCcw,
  Stethoscope,
  CalendarClock,
  Info,
} from 'lucide-react';
import type { ChatMessage, PendingProposal, SlotOption } from '../types/shifacare';

interface AiAssistantPanelProps {
  patientName: string;
  messages: ChatMessage[];
  pendingProposal: PendingProposal | null;
  loadingHistory: boolean;
  sending: boolean;
  confirming: boolean;
  error: string | null;
  onSendMessage: (text: string) => Promise<void>;
  onConfirmProposal: (proposalId: string) => Promise<void>;
  onCancelProposal: () => Promise<void>;
  onSelectSlot: (slot: SlotOption) => Promise<void>;
  onRetryLast: () => Promise<void>;
}

const SUGGESTED_PROMPTS = [
  'Book an appointment',
  'Reschedule my appointment',
  'Cancel my appointment',
  'Show my appointments',
  'Find available doctors',
];

export function AiAssistantPanel({
  patientName,
  messages,
  pendingProposal,
  loadingHistory,
  sending,
  confirming,
  error,
  onSendMessage,
  onConfirmProposal,
  onCancelProposal,
  onSelectSlot,
  onRetryLast,
}: AiAssistantPanelProps) {
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, confirming]);

  const patientInitials = patientName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending || confirming) return;
    setDraft('');
    await onSendMessage(text);
    inputRef.current?.focus();
  }

  async function handlePromptClick(prompt: string) {
    if (sending || confirming) return;
    await onSendMessage(prompt);
    inputRef.current?.focus();
  }

  return (
    <section
      aria-label="ShifaCare AI Booking Assistant"
      className="bg-white rounded-xl border border-slate-200 flex flex-col h-[640px] lg:h-[720px] overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-[#0F2942] truncate">
            AI Booking Assistant
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            English &amp; Roman Urdu · Live schedule verification · Explicit confirmation before saving
          </p>
        </div>
        {pendingProposal && (
          <span className="text-xs font-medium text-[#0D9488] whitespace-nowrap shrink-0">
            Awaiting confirmation
          </span>
        )}
      </div>

      {/* Message Stream */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-5 py-5 space-y-5 bg-[#F8FAFC]/70"
      >
        {loadingHistory ? (
          <div className="space-y-4">
            <div className="h-14 w-3/4 rounded-lg bg-slate-200/70 animate-pulse" />
            <div className="h-10 w-1/2 ml-auto rounded-lg bg-slate-200/70 animate-pulse" />
            <div className="h-20 w-4/5 rounded-lg bg-slate-200/70 animate-pulse" />
          </div>
        ) : (
          <>
            {messages.length === 0 && (
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#0F2942] text-teal-200 flex items-center justify-center shrink-0">
                  <Stethoscope className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="max-w-[85%] rounded-xl bg-white border border-slate-200 px-4 py-3.5 text-sm text-[#0F2942] leading-relaxed">
                  <p>
                    Assalam-o-Alaikum, <span className="font-semibold">{patientName}</span>. I can
                    help you book, reschedule, or cancel appointments at ShifaCare Family Clinic.
                  </p>
                  <p className="text-xs text-slate-500 mt-2">
                    Try natural English or Roman Urdu, such as &ldquo;I&apos;m busy the day after
                    tomorrow, move my appointment to Friday, same time?&rdquo; or &ldquo;Dentist
                    Wednesday 4 baje&rdquo;.
                  </p>
                </div>
              </div>
            )}

            {messages.map((msg) => {
              const isPatient = msg.sender === 'patient';
              const meta = msg.metadata || {};
              const proposal = meta.proposal;
              const isProposalActive =
                Boolean(proposal) && pendingProposal?.proposalId === proposal?.proposalId;

              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${isPatient ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  {/* Avatar */}
                  <div
                    aria-hidden="true"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0 ${
                      isPatient
                        ? 'bg-[#0D9488] text-white'
                        : meta.emergency
                          ? 'bg-red-600 text-white'
                          : 'bg-[#0F2942] text-teal-200'
                    }`}
                  >
                    {isPatient ? (
                      patientInitials || 'PT'
                    ) : meta.emergency ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <Stethoscope className="w-4 h-4" />
                    )}
                  </div>

                  {/* Message Content */}
                  <div className={`max-w-[85%] space-y-2 ${isPatient ? 'items-end' : 'items-start'}`}>
                    {/* Progress Steps Trace */}
                    {!isPatient && meta.progressSteps && meta.progressSteps.length > 0 && (
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {meta.progressSteps.map((step, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1">
                            {idx > 0 && <span aria-hidden="true">·</span>}
                            <span>{step}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Main Bubble */}
                    <div
                      className={`rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                        isPatient
                          ? 'bg-[#0F2942] text-white'
                          : meta.emergency
                            ? 'bg-red-50 border border-red-300 text-red-950'
                            : 'bg-white border border-slate-200 text-[#0F2942]'
                      }`}
                    >
                      {meta.emergency && (
                        <p className="font-display font-semibold text-red-800 text-xs mb-1.5 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Immediate Medical Emergency Notice</span>
                        </p>
                      )}
                      {msg.body}

                      {meta.fallbackNotice && (
                        <p className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Info className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          <span>{meta.fallbackNotice}</span>
                        </p>
                      )}
                    </div>

                    {/* Confirmation Card (Explicit Patient Confirmation Gate) */}
                    {proposal && (
                      <div
                        className={`rounded-xl border p-4 space-y-3.5 ${
                          isProposalActive
                            ? 'bg-white border-[#0D9488]'
                            : 'bg-slate-50 border-slate-200 opacity-80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <CalendarClock className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
                            <p className="font-display text-xs font-semibold text-[#0F2942]">
                              {proposal.action === 'reschedule'
                                ? 'Confirm Reschedule'
                                : proposal.action === 'cancel'
                                  ? 'Confirm Cancellation'
                                  : 'Confirm New Appointment'}
                            </p>
                          </div>
                          <span className="text-[11px] text-slate-500">
                            {isProposalActive ? 'Not saved yet' : 'Resolved'}
                          </span>
                        </div>

                        <div className="space-y-2 text-xs">
                          {proposal.oldSummary && (
                            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                              <span className="text-slate-500">Old appointment</span>
                              <span className="font-medium text-slate-700 line-through decoration-slate-400 tabular-nums">
                                {proposal.oldSummary}
                              </span>
                            </div>
                          )}
                          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                            <span className="text-slate-500">
                              {proposal.action === 'cancel' ? 'Result' : 'New appointment'}
                            </span>
                            <span className="font-semibold text-[#0F2942] tabular-nums">
                              {proposal.newSummary}
                            </span>
                          </div>
                          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                            <span className="text-slate-500">Specialty</span>
                            <span className="text-slate-700">{proposal.specialty}</span>
                          </div>
                        </div>

                        {isProposalActive && (
                          <div className="pt-2 flex items-center gap-2.5">
                            <button
                              type="button"
                              disabled={confirming || sending}
                              onClick={() => onConfirmProposal(proposal.proposalId)}
                              className="h-9 px-4 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D9488]"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{confirming ? 'Confirming...' : 'Confirm'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={confirming || sending}
                              onClick={() => onCancelProposal()}
                              className="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Cancel</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Live Available Slot Selection Buttons */}
                    {meta.alternatives && meta.alternatives.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {meta.alternatives.map((slot) => (
                          <button
                            key={`${slot.doctorSlug}-${slot.startAt}`}
                            type="button"
                            disabled={sending || confirming}
                            onClick={() => onSelectSlot(slot)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#0D9488] hover:bg-[#ECFDF5]/60 text-xs font-medium text-[#0F2942] transition-colors tabular-nums disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#0D9488]"
                          >
                            {slot.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Timestamp */}
                    <p
                      className={`font-mono text-[11px] text-slate-400 tabular-nums ${
                        isPatient ? 'text-right' : 'text-left'
                      }`}
                    >
                      {msg.timestamp}
                    </p>
                  </div>
                </div>
              );
            })}

            {/* Progress / Typing Indicator */}
            {(sending || confirming) && (
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#0F2942] text-teal-200 flex items-center justify-center shrink-0">
                  <Stethoscope className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="rounded-xl bg-white border border-slate-200 px-4 py-3 text-xs text-slate-600">
                  {confirming
                    ? 'Re-checking live availability and saving your appointment...'
                    : 'Understanding request and checking real-time doctor schedules...'}
                </div>
              </div>
            )}

            {/* Error & Retry State */}
            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between gap-3"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => onRetryLast()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-red-200 text-red-700 font-medium hover:bg-red-50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Suggested Prompts */}
      <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex items-center gap-2 overflow-x-auto">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={sending || confirming}
            onClick={() => handlePromptClick(prompt)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-[#0D9488] text-xs font-medium text-slate-700 hover:text-[#0F2942] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-4 border-t border-slate-200 bg-white flex items-center gap-2.5"
      >
        <label htmlFor="chat-composer" className="sr-only">
          Message ShifaCare AI Assistant
        </label>
        <input
          ref={inputRef}
          id="chat-composer"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={sending || confirming}
          placeholder="Ask to book, reschedule, or cancel in English or Roman Urdu..."
          className="flex-1 h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#0F2942] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488] disabled:bg-slate-50"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending || confirming}
          className="h-11 px-5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D9488]"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>Send</span>
        </button>
      </form>
    </section>
  );
}
