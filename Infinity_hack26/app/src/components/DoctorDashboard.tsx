import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CalendarDays, Clock3, Stethoscope } from 'lucide-react';
import { apiClient, ApiRequestError } from '../services/apiClient';
import type { AppointmentItem, ClinicInfo, DoctorProfile, UserProfile } from '../types/shifacare';
import { TopNav, type NavItem } from './TopNav';

interface DoctorDashboardProps {
  user: UserProfile;
  clinic: ClinicInfo;
  onLogout: () => Promise<void>;
}

const DOCTOR_NAV: NavItem[] = [
  { id: 'schedule', label: 'My Schedule' },
  { id: 'profile', label: 'Doctor Profile' },
];

export function DoctorDashboard({ user, clinic, onLogout }: DoctorDashboardProps) {
  const [activeTab, setActiveTab] = useState('schedule');
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [doctor, setDoctor] = useState<DoctorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appointmentResult, doctorResult] = await Promise.all([
        apiClient.getMyAppointments(),
        apiClient.getDoctors(),
      ]);
      setAppointments(appointmentResult.appointments);
      setDoctor(
        doctorResult.doctors.find(
          (profile) => profile.name.toLocaleLowerCase() === user.name.toLocaleLowerCase()
        ) ?? null
      );
    } catch (err) {
      setError(
        err instanceof ApiRequestError ? err.message : 'Unable to load your clinic schedule.'
      );
    } finally {
      setLoading(false);
    }
  }, [user.name]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleLogout() {
    setLoggingOut(true);
    await onLogout();
  }

  const booked = appointments.filter((appointment) => appointment.status === 'booked');
  const nextAppointment = booked.find(
    (appointment) => appointment.dateIso >= clinic.todayIso
  );

  return (
    <TopNav
      items={DOCTOR_NAV}
      activeId={activeTab}
      onSelect={setActiveTab}
      onLogout={handleLogout}
      loggingOut={loggingOut}
      user={user}
      clinic={clinic}
    >
      <section className="shifa-page-head">
        <div>
          <p className="shifa-eyebrow">Care team workspace · {clinic.todayDisplay}</p>
          <h1>{activeTab === 'profile' ? 'Doctor profile' : `Welcome, ${user.name}`}</h1>
          <p>
            {activeTab === 'profile'
              ? 'Your clinical profile and working hours.'
              : 'Your assigned patient appointments and clinic schedule.'}
          </p>
        </div>
        <button type="button" className="shifa-secondary-button" onClick={loadData} disabled={loading}>
          <CalendarClock size={15} aria-hidden="true" />
          {loading ? 'Refreshing…' : 'Refresh schedule'}
        </button>
      </section>

      {error && <div className="shifa-alert-error" role="alert">{error}</div>}

      {activeTab === 'profile' ? (
        <section className="shifa-profile-card">
          <div className="shifa-profile-avatar">
            <Stethoscope size={26} aria-hidden="true" />
          </div>
          <div className="shifa-profile-copy">
            <p className="shifa-eyebrow">Doctor account</p>
            <h2>{doctor?.name ?? user.name}</h2>
            <p>{doctor?.specialty ?? 'Clinical team'} · {clinic.name}</p>
            <span className="shifa-profile-tag">{user.email}</span>
          </div>
          <div className="shifa-profile-hours">
            <span>CLINIC HOURS</span>
            <strong>{doctor?.hours ?? 'See your assigned schedule'}</strong>
            {doctor && <small>{doctor.workingDayNames.join(' · ')}</small>}
          </div>
        </section>
      ) : (
        <>
          <section aria-label="My schedule statistics" className="shifa-stats-grid">
            <article className="shifa-stat-card">
              <div className="shifa-stat-label">Assigned appointments</div>
              <strong>{booked.length}</strong>
              <small>Active visits in your schedule</small>
            </article>
            <article className="shifa-stat-card">
              <div className="shifa-stat-label">Upcoming visits</div>
              <strong>{booked.filter((appointment) => appointment.dateIso >= clinic.todayIso).length}</strong>
              <small>From today onward</small>
            </article>
            <article className="shifa-stat-card">
              <div className="shifa-stat-label">Next appointment</div>
              <strong className="shifa-stat-date">
                {nextAppointment?.dateFull ?? '—'}
              </strong>
              <small>{nextAppointment?.time ?? 'No upcoming visit'}</small>
            </article>
            <article className="shifa-stat-card">
              <div className="shifa-stat-label">Specialty</div>
              <strong className="shifa-stat-date">{doctor?.specialty ?? '—'}</strong>
              <small>{doctor?.room ?? clinic.location}</small>
            </article>
          </section>

          <section className="shifa-panel">
            <div className="shifa-panel-head">
              <div>
                <h2>Upcoming patient schedule</h2>
                <p>Only appointments assigned to your doctor account are shown.</p>
              </div>
              <span className="shifa-count-badge">{booked.length} booked</span>
            </div>
            {loading && appointments.length === 0 ? (
              <p className="shifa-empty-state">Loading your schedule…</p>
            ) : booked.length === 0 ? (
              <p className="shifa-empty-state">No booked appointments are currently assigned to you.</p>
            ) : (
              <div className="shifa-doctor-appointments">
                {booked.map((appointment) => (
                  <article key={appointment.id} className="shifa-doctor-appointment">
                    <div className="shifa-date-tile">
                      <strong>{new Date(`${appointment.dateIso}T00:00:00`).getDate()}</strong>
                      <small>
                        {new Date(`${appointment.dateIso}T00:00:00`).toLocaleDateString('en', { month: 'short' })}
                      </small>
                    </div>
                    <div className="shifa-appointment-patient">
                      <strong>{appointment.patientName}</strong>
                      <small>{appointment.patientEmail} · {appointment.reason || 'Clinic visit'}</small>
                    </div>
                    <div className="shifa-doctor-time">
                      <CalendarDays size={14} aria-hidden="true" />
                      <span>{appointment.dateFull}</span>
                      <Clock3 size={14} aria-hidden="true" />
                      <span>{appointment.time}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </TopNav>
  );
}
