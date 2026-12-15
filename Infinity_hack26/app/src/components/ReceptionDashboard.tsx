import { useCallback, useEffect, useState } from 'react';
import {
  RotateCcw,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ArrowRight,
  Pencil,
} from 'lucide-react';
import { apiClient, ApiRequestError } from '../services/apiClient';
import type {
  AppointmentItem,
  ChangeLogEntry,
  ClinicInfo,
  DoctorProfile,
  UserProfile,
} from '../types/shifacare';
import { TopNav, type NavItem } from './TopNav';
import { ReceptionEditModal } from './ReceptionEditModal';

interface ReceptionDashboardProps {
  user: UserProfile;
  clinic: ClinicInfo;
  onLogout: () => Promise<void>;
}

const RECEPTION_NAV: NavItem[] = [
  { id: 'schedule', label: 'Schedule' },
  { id: 'history', label: 'Change History' },
  { id: 'doctors', label: 'Doctor Hours' },
];

export function ReceptionDashboard({ user, clinic, onLogout }: ReceptionDashboardProps) {
  const [activeTab, setActiveTab] = useState<string>('schedule');
  const [loggingOut, setLoggingOut] = useState(false);

  const [stats, setStats] = useState({ total: 0, booked: 0, cancelled: 0 });
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [history, setHistory] = useState<ChangeLogEntry[]>([]);
  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);

  const [doctorFilter, setDoctorFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'booked' | 'cancelled'>('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [showResetDialog, setShowResetDialog] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<AppointmentItem | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 4500);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [apptRes, histRes, docRes] = await Promise.all([
        apiClient.getReceptionAppointments({
          doctor: doctorFilter || undefined,
          date: dateFilter || undefined,
          status: statusFilter || undefined,
        }),
        apiClient.getReceptionHistory(),
        apiClient.getDoctors(),
      ]);
      setStats(apptRes.stats);
      setAppointments(apptRes.appointments);
      setHistory(histRes.history);
      setDoctors(docRes.doctors);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load reception data.');
    } finally {
      setLoading(false);
    }
  }, [doctorFilter, dateFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleConfirmReset() {
    setResetting(true);
    setError(null);
    try {
      const res = await apiClient.resetDemoData();
      setDoctorFilter('');
      setDateFilter('');
      setStatusFilter('');
      setStats(res.stats);
      setAppointments(res.appointments);
      setHistory(res.history);
      setShowResetDialog(false);
      showToast(res.message);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to reset demo data.');
    } finally {
      setResetting(false);
    }
  }

  async function handleLogoutClick() {
    setLoggingOut(true);
    await onLogout();
  }

  async function handleEditSaved() {
    setEditingAppointment(null);
    await loadData();
    showToast('Patient and appointment details updated.');
  }

  return (
    <TopNav
      items={RECEPTION_NAV}
      activeId={activeTab}
      onSelect={setActiveTab}
      onLogout={handleLogoutClick}
      loggingOut={loggingOut}
      user={user}
      clinic={clinic}
    >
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
        {/* Header Bar */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="space-y-1">
            <p className="font-mono text-xs text-slate-500 tabular-nums">
              Clinic date: {clinic.todayDisplay} · Reception Desk · {user.email}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0F2942]">
              Reception Management
            </h1>
            <p className="text-sm text-slate-600">
              Monitor live clinic bookings, audit appointment changes, and restore demo seed data.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="h-10 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#0F2942] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowResetDialog(true)}
              className="h-10 px-4 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Demo Data</span>
            </button>
          </div>
        </section>

        {error && (
          <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
            {error}
          </div>
        )}

        {/* Overview KPI Strip */}
        <section aria-label="Appointment statistics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <p className="text-xs font-medium text-slate-500">Total Appointments</p>
            <p className="font-mono text-3xl font-semibold text-[#0F2942] mt-2 tabular-nums">
              {stats.total}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <p className="text-xs font-medium text-slate-500">Booked Appointments</p>
            <p className="font-mono text-3xl font-semibold text-[#059669] mt-2 tabular-nums">
              {stats.booked}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <p className="text-xs font-medium text-slate-500">Cancelled Appointments</p>
            <p className="font-mono text-3xl font-semibold text-slate-600 mt-2 tabular-nums">
              {stats.cancelled}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <p className="text-xs font-medium text-slate-500">Active Doctors</p>
            <p className="font-mono text-3xl font-semibold text-[#0F2942] mt-2 tabular-nums">
              {doctors.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Across clinic specialties</p>
          </div>
        </section>

        {/* Primary Schedule Table + Filters */}
        {activeTab === 'schedule' && (
          <div className="space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <h2 className="font-display text-base font-semibold text-[#0F2942]">
                  Clinic Appointment Schedule
                </h2>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Status Segmented Control */}
                  <div
                    role="group"
                    aria-label="Filter by status"
                    className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                  >
                    {[
                      { value: '', label: 'All' },
                      { value: 'booked', label: 'Booked' },
                      { value: 'cancelled', label: 'Cancelled' },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setStatusFilter(opt.value as '' | 'booked' | 'cancelled')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          statusFilter === opt.value
                            ? 'bg-white text-[#0F2942] shadow-xs'
                            : 'text-slate-600 hover:text-[#0F2942]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Doctor Filter */}
                  <label htmlFor="reception-doctor-filter" className="sr-only">
                    Filter by doctor
                  </label>
                  <select
                    id="reception-doctor-filter"
                    value={doctorFilter}
                    onChange={(e) => setDoctorFilter(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
                  >
                    <option value="">All Doctors</option>
                    {doctors.map((d) => (
                      <option key={d.slug} value={d.slug}>
                        {d.name} ({d.specialty})
                      </option>
                    ))}
                  </select>

                  {/* Date Filter */}
                  <label htmlFor="reception-date-filter" className="sr-only">
                    Filter by date
                  </label>
                  <input
                    id="reception-date-filter"
                    type="date"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-[#0F2942] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
                  />

                  {(doctorFilter || dateFilter || statusFilter) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDoctorFilter('');
                        setDateFilter('');
                        setStatusFilter('');
                      }}
                      className="text-xs font-medium text-[#0D9488] hover:underline whitespace-nowrap"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              </div>

              {/* Desktop Data Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-slate-600">
                      <th className="py-3 px-5">Patient</th>
                      <th className="py-3 px-5">Doctor</th>
                      <th className="py-3 px-5">Specialty</th>
                      <th className="py-3 px-5">Date &amp; Time</th>
                      <th className="py-3 px-5">Reason</th>
                      <th className="py-3 px-5">Status</th>
                      <th className="py-3 px-5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {loading && appointments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 px-5 text-center text-xs text-slate-500">
                          Loading schedule...
                        </td>
                      </tr>
                    ) : appointments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 px-5 text-center text-xs text-slate-500">
                          No appointments match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      appointments.map((appt) => (
                        <tr key={appt.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-5">
                            <p className="font-medium text-[#0F2942]">{appt.patientName}</p>
                            <p className="font-mono text-[11px] text-slate-500">{appt.patientEmail}</p>
                          </td>
                          <td className="py-3.5 px-5 font-medium text-[#0F2942]">
                            {appt.doctorName}
                          </td>
                          <td className="py-3.5 px-5 text-slate-600">{appt.specialty}</td>
                          <td className="py-3.5 px-5 font-mono text-xs text-[#0F2942] tabular-nums">
                            {appt.formattedStart}
                          </td>
                          <td className="py-3.5 px-5 text-xs text-slate-600">
                            {appt.reason || '—'}
                          </td>
                          <td className="py-3.5 px-5">
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                appt.status === 'booked' ? 'text-[#059669]' : 'text-slate-500'
                              }`}
                            >
                              {appt.status === 'booked' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{appt.status === 'booked' ? 'Booked' : 'Cancelled'}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-5">
                            {appt.status === 'booked' ? (
                              <button
                                type="button"
                                onClick={() => setEditingAppointment(appt)}
                                className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0F2942] hover:border-[#0D9488] hover:text-[#0D9488] inline-flex items-center gap-1.5"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                Edit
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden divide-y divide-slate-200">
                {appointments.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    No appointments match the selected filters.
                  </p>
                ) : (
                  appointments.map((appt) => (
                    <div key={appt.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-sm text-[#0F2942]">{appt.patientName}</p>
                        <span
                          className={`text-xs font-semibold ${
                            appt.status === 'booked' ? 'text-[#059669]' : 'text-slate-500'
                          }`}
                        >
                          {appt.status === 'booked' ? 'Booked' : 'Cancelled'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {appt.doctorName} · {appt.specialty}
                      </p>
                      <p className="font-mono text-xs text-[#0F2942] tabular-nums">
                        {appt.formattedStart}
                      </p>
                      {appt.reason && <p className="text-xs text-slate-500">{appt.reason}</p>}
                      {appt.status === 'booked' && (
                        <button
                          type="button"
                          onClick={() => setEditingAppointment(appt)}
                          className="mt-2 h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0F2942] inline-flex items-center gap-1.5"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit details
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Compact Recent Change History Preview */}
            <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-[#0F2942]">
                  Recent Change History
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className="text-xs font-medium text-[#0D9488] hover:underline"
                >
                  View full audit log
                </button>
              </div>
              <ChangeHistoryList entries={history.slice(0, 8)} />
            </section>
          </div>
        )}

        {activeTab === 'history' && (
          <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#0F2942]">
              Appointment Change Audit Log
            </h2>
            <ChangeHistoryList entries={history} />
          </section>
        )}

        {activeTab === 'doctors' && (
          <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {doctors.map((d) => (
              <div key={d.slug} className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
                <h3 className="font-display text-base font-semibold text-[#0F2942]">{d.name}</h3>
                <p className="text-xs font-medium text-[#0D9488]">
                  {d.specialty} · {d.room}
                </p>
                <p className="text-xs text-slate-600 pt-2">
                  Working days: <span className="text-[#0F2942]">{d.workingDayNames.join(', ')}</span>
                </p>
                <p className="font-mono text-xs text-slate-700 tabular-nums">
                  Hours: {d.hours} (30-minute slots)
                </p>
              </div>
            ))}
          </section>
        )}
      </div>

      {editingAppointment && (
        <ReceptionEditModal
          appointment={editingAppointment}
          doctors={doctors}
          minDate={clinic.todayIso}
          onClose={() => setEditingAppointment(null)}
          onSaved={handleEditSaved}
        />
      )}

      {/* Explicit Reset Demo Data Confirmation Dialog */}
      {showResetDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
          className="fixed inset-0 z-50 bg-[#0F2942]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 id="reset-dialog-title" className="font-display text-base font-semibold text-[#0F2942]">
                  Reset Demo Data?
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  This will remove all current appointments, payment records, change logs, and AI
                  chat histories, and restore the exact 3 initial seed appointments:
                </p>
              </div>
            </div>

            <ul className="text-xs text-slate-700 bg-[#F8FAFC] rounded-lg p-3.5 space-y-1.5 font-mono tabular-nums">
              <li>1. Bilal Hassan · Dr. Nadia · Thu 17 Dec 2026, 11:00</li>
              <li>2. Usama Tariq · Dr. Kashif · Wed 16 Dec 2026, 16:00</li>
              <li>3. Rabia Anwar · Dr. Amna · Thu 17 Dec 2026, 11:00</li>
              <li className="text-slate-500">Hira Siddiqui starts with 0 appointments.</li>
            </ul>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setShowResetDialog(false)}
                className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleConfirmReset}
                className="h-10 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
              >
                {resetting ? 'Resetting...' : 'Yes, Reset Demo Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </TopNav>
  );
}

function ChangeHistoryList({ entries }: { entries: ChangeLogEntry[] }) {
  if (entries.length === 0) {
    return (
      <p className="text-xs text-slate-500 py-4 text-center">No change history recorded yet.</p>
    );
  }

  return (
    <div className="divide-y divide-slate-100">
      {entries.map((entry) => (
        <div
          key={entry.id}
          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
        >
          <div className="space-y-0.5">
            <p className="text-[#0F2942]">
              <span
                className={`font-semibold capitalize ${
                  entry.action === 'rescheduled'
                    ? 'text-[#0D9488]'
                    : entry.action === 'cancelled'
                      ? 'text-red-700'
                      : 'text-[#059669]'
                }`}
              >
                {entry.action}
              </span>{' '}
              · <span className="font-medium">{entry.patientName}</span> with{' '}
              <span className="font-medium">{entry.doctorName}</span>
            </p>
            <p className="font-mono text-[11px] text-slate-600 tabular-nums flex flex-wrap items-center gap-1.5">
              {entry.oldStart && <span>{entry.oldStart}</span>}
              {entry.oldStart && entry.newStart && (
                <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
              )}
              {entry.newStart && <span className="text-[#0F2942] font-medium">{entry.newStart}</span>}
            </p>
          </div>
          <p className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
            By {entry.by} · {entry.time}
          </p>
        </div>
      ))}
    </div>
  );
}
