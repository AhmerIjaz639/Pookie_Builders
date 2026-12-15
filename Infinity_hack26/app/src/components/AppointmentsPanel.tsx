import { useState } from 'react';
import {
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  CreditCard,
  RefreshCw,
  ArrowRightLeft,
} from 'lucide-react';
import { DOCTOR_AVATARS } from '../constants/assets';
import type { AppointmentItem } from '../types/shifacare';

interface AppointmentsPanelProps {
  appointments: AppointmentItem[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onRequestReschedule: (appt: AppointmentItem) => void;
  onRequestCancel: (appt: AppointmentItem) => void;
  onOpenPayment: (appt: AppointmentItem) => void;
}

export function AppointmentsPanel({
  appointments,
  loading,
  error,
  onRefresh,
  onRequestReschedule,
  onRequestCancel,
  onOpenPayment,
}: AppointmentsPanelProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const booked = appointments.filter((a) => a.status === 'booked');
  const cancelled = appointments.filter((a) => a.status === 'cancelled');

  return (
    <section
      aria-label="My Appointments"
      className="bg-white rounded-xl border border-slate-200 overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0F2942]">My Appointments</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {booked.length} active booked · {cancelled.length} cancelled
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh appointments"
          className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="p-5">
        {error && (
          <div role="alert" className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
            {error}
          </div>
        )}

        {loading && appointments.length === 0 ? (
          <div className="space-y-3">
            <div className="h-28 rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-28 rounded-lg bg-slate-100 animate-pulse" />
          </div>
        ) : appointments.length === 0 ? (
          <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-lg bg-[#F8FAFC]">
            <p className="font-display text-sm font-semibold text-[#0F2942]">
              No appointments scheduled
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
              Use the AI Assistant or browse Doctors &amp; Availability to book your next 30-minute
              consultation.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {appointments.map((appt) => {
              const isBooked = appt.status === 'booked';
              const avatarSrc = DOCTOR_AVATARS[appt.doctorSlug];
              const showImg = avatarSrc && !failedImages[appt.doctorSlug];

              return (
                <article
                  key={appt.id}
                  className={`py-4 first:pt-0 last:pb-0 space-y-3 ${!isBooked ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {showImg ? (
                        <img
                          src={avatarSrc}
                          alt={appt.doctorName}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [appt.doctorSlug]: true }))
                          }
                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-[#0F2942] text-teal-200 flex items-center justify-center text-xs font-semibold shrink-0">
                          {appt.doctorName
                            .replace('Dr. ', '')
                            .split(' ')
                            .map((w) => w[0])
                            .join('')}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-semibold text-[#0F2942] truncate">
                          {appt.doctorName}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          {appt.specialty} · {appt.room}
                        </p>
                      </div>
                    </div>

                    {/* Clean unboxed semantic status text + icon (zero-pill discipline) */}
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                        isBooked ? 'text-[#059669]' : 'text-slate-500'
                      }`}
                    >
                      {isBooked ? (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isBooked ? 'Booked' : 'Cancelled'}</span>
                    </span>
                  </div>

                  {/* Full Date & Time Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 bg-[#F8FAFC] rounded-lg px-3.5 py-2.5">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="tabular-nums font-medium">{appt.dateFull}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="font-mono font-medium tabular-nums">
                        {appt.time} (30 min)
                      </span>
                    </div>
                    {appt.reason && (
                      <div className="sm:col-span-2 text-slate-600 pt-1 border-t border-slate-200/70">
                        Reason: <span className="text-[#0F2942]">{appt.reason}</span>
                      </div>
                    )}
                  </div>

                  {/* Actions & Payment Status */}
                  {isBooked && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-xs text-slate-500 tabular-nums">
                        Fee: PKR {appt.consultationFeePkr.toLocaleString()} ·{' '}
                        <span
                          className={
                            appt.paymentStatus === 'paid'
                              ? 'text-[#059669] font-medium'
                              : 'text-slate-600'
                          }
                        >
                          {appt.paymentStatus === 'paid'
                            ? 'Paid online'
                            : appt.paymentStatus === 'waived'
                              ? 'Pay at clinic'
                              : 'Payment optional'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {appt.paymentStatus !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => onOpenPayment(appt)}
                            className="h-8 px-3 rounded-md bg-[#0F2942] hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                          >
                            <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Pay Fee</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRequestReschedule(appt)}
                          className="h-8 px-3 rounded-md border border-slate-200 hover:border-[#0D9488] text-xs font-medium text-[#0F2942] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                          <span>Reschedule</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestCancel(appt)}
                          className="h-8 px-3 rounded-md border border-slate-200 hover:border-red-300 hover:text-red-700 text-xs font-medium text-slate-600 transition-colors whitespace-nowrap shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
