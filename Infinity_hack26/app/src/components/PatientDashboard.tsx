import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ReceiptText } from 'lucide-react';
import { apiClient, ApiRequestError } from '../services/apiClient';
import type {
  AppointmentItem,
  ChatMessage,
  ClinicInfo,
  DoctorProfile,
  PaymentItem,
  PendingProposal,
  SlotOption,
  UserProfile,
} from '../types/shifacare';
import { TopNav, type NavItem } from './TopNav';
import { AiAssistantPanel } from './AiAssistantPanel';
import { AppointmentsPanel } from './AppointmentsPanel';
import { DoctorsDirectory } from './DoctorsDirectory';
import { PaymentModal } from './PaymentModal';

interface PatientDashboardProps {
  user: UserProfile;
  clinic: ClinicInfo;
  onLogout: () => Promise<void>;
}

const PATIENT_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'assistant', label: 'AI Assistant' },
  { id: 'appointments', label: 'My Appointments' },
  { id: 'doctors', label: 'Doctors' },
  { id: 'profile', label: 'Profile' },
];

export function PatientDashboard({ user, clinic, onLogout }: PatientDashboardProps) {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [loggingOut, setLoggingOut] = useState(false);

  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [loadingAppts, setLoadingAppts] = useState(true);
  const [apptsError, setApptsError] = useState<string | null>(null);

  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingProposal, setPendingProposal] = useState<PendingProposal | null>(null);
  const [loadingChat, setLoadingChat] = useState(true);
  const [sendingChat, setSendingChat] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastAttemptedMessage, setLastAttemptedMessage] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<AppointmentItem | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 4500);
  }, []);

  const loadAppointments = useCallback(async () => {
    setLoadingAppts(true);
    setApptsError(null);
    try {
      const res = await apiClient.getMyAppointments();
      setAppointments(res.appointments);
    } catch (err) {
      setApptsError(
        err instanceof ApiRequestError ? err.message : 'Unable to load appointments.'
      );
    } finally {
      setLoadingAppts(false);
    }
  }, []);

  const loadChat = useCallback(async () => {
    if (user.role !== 'patient') {
      setLoadingChat(false);
      return;
    }
    setLoadingChat(true);
    try {
      const res = await apiClient.getChatHistory();
      setMessages(res.messages);
      setPendingProposal(res.pendingProposal);
    } catch (err) {
      setChatError(err instanceof ApiRequestError ? err.message : 'Unable to load chat history.');
    } finally {
      setLoadingChat(false);
    }
  }, [user.role]);

  const loadDoctorsAndPayments = useCallback(async () => {
    try {
      const docRes = await apiClient.getDoctors();
      setDoctors(docRes.doctors);
      if (user.role === 'patient') {
        const payRes = await apiClient.getMyPayments();
        setPayments(payRes.payments);
      }
    } catch {
      // non-blocking secondary fetch
    }
  }, [user.role]);

  useEffect(() => {
    loadAppointments();
    loadChat();
    loadDoctorsAndPayments();
  }, [loadAppointments, loadChat, loadDoctorsAndPayments]);

  async function handleSendMessage(text: string) {
    setChatError(null);
    setLastAttemptedMessage(text);
    setSendingChat(true);
    try {
      const res = await apiClient.sendChatMessage(text);
      setMessages((prev) => [...prev, res.patientMessage, res.reply]);
      setPendingProposal(res.pendingProposal);
      if (res.reply.metadata?.refreshAppointments) {
        await loadAppointments();
        showToast('Your appointments have been updated.');
      }
    } catch (err) {
      setChatError(
        err instanceof ApiRequestError
          ? err.message
          : 'Could not reach the assistant. Please retry or use the Doctors tab.'
      );
    } finally {
      setSendingChat(false);
    }
  }

  async function handleConfirmProposal(proposalId: string) {
    setChatError(null);
    setConfirming(true);
    try {
      const res = await apiClient.confirmProposal(proposalId);
      setMessages((prev) => [...prev, res.reply]);
      setPendingProposal(null);
      await loadAppointments();
      if (res.ok) {
        showToast('Appointment change confirmed and saved.');
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setChatError(err.message);
        await loadChat();
      } else {
        setChatError('Unable to confirm proposal right now.');
      }
    } finally {
      setConfirming(false);
    }
  }

  async function handleCancelProposal() {
    setChatError(null);
    setConfirming(true);
    try {
      const res = await apiClient.cancelProposalOrAppointment();
      if (res.reply) {
        setMessages((prev) => [...prev, res.reply!]);
      }
      setPendingProposal(null);
      showToast('Pending request cancelled. No changes were saved.');
    } catch (err) {
      setChatError(err instanceof ApiRequestError ? err.message : 'Unable to cancel proposal.');
    } finally {
      setConfirming(false);
    }
  }

  async function handleSelectSlot(slot: SlotOption) {
    setChatError(null);
    setSendingChat(true);
    try {
      const action = pendingProposal?.action === 'reschedule' ? 'reschedule' : 'book';
      const res = await apiClient.proposeAppointment({
        action,
        doctorSlug: slot.doctorSlug,
        date: slot.date,
        time: slot.time,
      });
      setMessages((prev) => [...prev, res.reply]);
      setPendingProposal(res.pendingProposal);
      if (activeTab !== 'dashboard' && activeTab !== 'assistant') {
        setActiveTab('dashboard');
      }
    } catch (err) {
      setChatError(err instanceof ApiRequestError ? err.message : 'Unable to prepare proposal.');
    } finally {
      setSendingChat(false);
    }
  }

  async function handleRequestReschedule(appt: AppointmentItem) {
    setActiveTab('dashboard');
    await handleSendMessage(
      `I would like to reschedule my appointment with ${appt.doctorName} on ${appt.formattedStart}.`
    );
  }

  async function handleRequestCancel(appt: AppointmentItem) {
    setActiveTab('dashboard');
    setSendingChat(true);
    try {
      const res = await apiClient.proposeAppointment({
        action: 'cancel',
        appointmentId: appt.id,
      });
      setMessages((prev) => [...prev, res.reply]);
      setPendingProposal(res.pendingProposal);
    } catch (err) {
      setChatError(err instanceof ApiRequestError ? err.message : 'Unable to prepare cancellation.');
    } finally {
      setSendingChat(false);
    }
  }

  async function handleLogoutClick() {
    setLoggingOut(true);
    await onLogout();
  }

  const activeBooked = appointments.filter((a) => a.status === 'booked');
  const nextAppt = activeBooked[0] ?? null;

  return (
      <TopNav
        items={PATIENT_NAV}
        activeId={activeTab}
        onSelect={setActiveTab}
        onLogout={handleLogoutClick}
        loggingOut={loggingOut}
        user={user}
        clinic={clinic}
      >

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 bg-[#0F2942] text-white px-4 py-3 rounded-lg shadow-lg text-xs font-medium flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-teal-300 shrink-0" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      <div className="space-y-6">
        {/* Dashboard Context Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="space-y-1">
            <p className="font-mono text-xs text-slate-500 tabular-nums">
              Clinic date: {clinic.todayDisplay} · {clinic.name} · {clinic.location}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0F2942]">
              Welcome, {user.name}
            </h1>
            <p className="text-sm text-slate-600">
              Manage your appointments through the conversational AI assistant or browse live doctor
              schedules.
            </p>
          </div>

          <div className="text-left md:text-right text-xs text-slate-600 space-y-0.5 shrink-0">
            <p className="text-slate-500">Current appointment summary</p>
            {nextAppt ? (
              <p className="font-semibold text-[#0F2942] tabular-nums">
                {nextAppt.doctorName} · {nextAppt.formattedStart}
              </p>
            ) : (
              <p className="font-medium text-slate-700">No upcoming appointments booked</p>
            )}
          </div>
        </section>

        {/* Tab Views */}
        {activeTab === 'dashboard' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              {user.role === 'patient' ? (
                <AiAssistantPanel
                  patientName={user.name}
                  messages={messages}
                  pendingProposal={pendingProposal}
                  loadingHistory={loadingChat}
                  sending={sendingChat}
                  confirming={confirming}
                  error={chatError}
                  onSendMessage={handleSendMessage}
                  onConfirmProposal={handleConfirmProposal}
                  onCancelProposal={handleCancelProposal}
                  onSelectSlot={handleSelectSlot}
                  onRetryLast={async () => {
                    if (lastAttemptedMessage) await handleSendMessage(lastAttemptedMessage);
                  }}
                />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-600">
                  Signed in with doctor view ({user.name}). Your scheduled patient appointments are
                  listed on the right.
                </div>
              )}
            </div>

            <div className="lg:col-span-5">
              <AppointmentsPanel
                appointments={appointments}
                loading={loadingAppts}
                error={apptsError}
                onRefresh={loadAppointments}
                onRequestReschedule={handleRequestReschedule}
                onRequestCancel={handleRequestCancel}
                onOpenPayment={(appt) => setPaymentTarget(appt)}
              />
            </div>
          </div>
        )}

        {activeTab === 'assistant' && user.role === 'patient' && (
          <div className="max-w-4xl">
            <AiAssistantPanel
              patientName={user.name}
              messages={messages}
              pendingProposal={pendingProposal}
              loadingHistory={loadingChat}
              sending={sendingChat}
              confirming={confirming}
              error={chatError}
              onSendMessage={handleSendMessage}
              onConfirmProposal={handleConfirmProposal}
              onCancelProposal={handleCancelProposal}
              onSelectSlot={handleSelectSlot}
              onRetryLast={async () => {
                if (lastAttemptedMessage) await handleSendMessage(lastAttemptedMessage);
              }}
            />
          </div>
        )}

        {activeTab === 'appointments' && (
          <div className="max-w-3xl">
            <AppointmentsPanel
              appointments={appointments}
              loading={loadingAppts}
              error={apptsError}
              onRefresh={loadAppointments}
              onRequestReschedule={handleRequestReschedule}
              onRequestCancel={handleRequestCancel}
              onOpenPayment={(appt) => setPaymentTarget(appt)}
            />
          </div>
        )}

        {activeTab === 'doctors' && (
          <DoctorsDirectory
            doctors={doctors}
            clinicTodayIso={clinic.todayIso}
            onSelectSlotToPropose={handleSelectSlot}
          />
        )}

        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-[#0F2942]">Account Profile</h2>
              <dl className="divide-y divide-slate-100 text-sm">
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500">Full Name</dt>
                  <dd className="font-medium text-[#0F2942]">{user.name}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="font-mono text-xs text-[#0F2942]">{user.email}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500">Role</dt>
                  <dd className="capitalize text-[#0F2942]">{user.role}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-500">Clinic Timezone</dt>
                  <dd className="font-mono text-xs text-slate-600">{clinic.timezone}</dd>
                </div>
              </dl>
            </section>

            <section className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-[#0F2942]">
                  Consultation Payment Receipts
                </h2>
              </div>

              {payments.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
                  No online payments recorded yet. Consultation fees can be settled online or at the
                  clinic desk.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {payments.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-mono font-semibold text-[#0F2942] tabular-nums">
                          {p.providerReference}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          Provider: {p.provider} · Status: {p.status}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-[#059669] tabular-nums">
                        PKR {p.amountPkr.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {paymentTarget && (
        <PaymentModal
          appointment={paymentTarget}
          patientName={user.name}
          onClose={() => setPaymentTarget(null)}
          onPaid={async () => {
            await loadAppointments();
            await loadDoctorsAndPayments();
            showToast('Consultation fee paid and recorded.');
          }}
        />
      )}
      </TopNav>
  );
}
