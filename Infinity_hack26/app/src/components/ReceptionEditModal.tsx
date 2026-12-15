import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { apiClient, ApiRequestError } from '../services/apiClient';
import type { AppointmentItem, DoctorProfile, SlotOption } from '../types/shifacare';

interface ReceptionEditModalProps {
  appointment: AppointmentItem;
  doctors: DoctorProfile[];
  minDate: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function ReceptionEditModal({
  appointment,
  doctors,
  minDate,
  onClose,
  onSaved,
}: ReceptionEditModalProps) {
  const [patientName, setPatientName] = useState(appointment.patientName);
  const [patientEmail, setPatientEmail] = useState(appointment.patientEmail);
  const [doctorSlug, setDoctorSlug] = useState(appointment.doctorSlug);
  const [date, setDate] = useState(appointment.dateIso);
  const [time, setTime] = useState(appointment.time);
  const [reason, setReason] = useState(appointment.reason ?? '');
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingSlots(true);
    setError(null);
    apiClient
      .getAvailableSlots(doctorSlug, date, appointment.id)
      .then((result) => {
        if (!active) return;
        const options = result.slots;
        setSlots(options);
        setTime((current) =>
          options.some((slot) => slot.time === current) ? current : (options[0]?.time ?? '')
        );
        if (!options.length) {
          setError(result.message || 'No available slots for this doctor on the selected date.');
        }
      })
      .catch((err) => {
        if (!active) return;
        setSlots([]);
        setError(
          err instanceof ApiRequestError
            ? err.message
            : 'Could not load live availability for the selected date.'
        );
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });

    return () => {
      active = false;
    };
  }, [appointment.id, date, doctorSlug]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiClient.editReceptionAppointment(appointment.id, {
        patientName,
        patientEmail,
        doctorSlug,
        date,
        time,
        reason: reason.trim() || null,
      });
      await onSaved();
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? [
              err.message,
              ...(err.alternatives?.length
                ? [`Available alternatives: ${err.alternatives.map((slot) => slot.label).join('; ')}`]
                : []),
            ].join(' ')
          : 'Unable to save these corrections. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  }

  const selectedDoctor = doctors.find((doctor) => doctor.slug === doctorSlug);
  const appointmentChanged =
    doctorSlug !== appointment.doctorSlug || date !== appointment.dateIso || time !== appointment.time;
  const selectedSlotAvailable = slots.some((slot) => slot.time === time);

  return (
    <div
      className="shifa-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="shifa-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reception-edit-title"
      >
        <header className="shifa-edit-modal-head">
          <div>
            <p className="shifa-eyebrow">Reception-only correction</p>
            <h2 id="reception-edit-title">Edit patient or appointment details</h2>
            <p>Slot changes are checked against live clinic availability before saving.</p>
          </div>
          <button type="button" className="shifa-close-button" aria-label="Close dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="shifa-edit-form">
          <div className="shifa-edit-grid">
            <label>
              Patient name
              <input
                required
                maxLength={120}
                value={patientName}
                onChange={(event) => setPatientName(event.target.value)}
              />
            </label>
            <label>
              Patient email
              <input
                required
                type="email"
                maxLength={254}
                value={patientEmail}
                onChange={(event) => setPatientEmail(event.target.value)}
              />
            </label>
            <label>
              Doctor
              <select value={doctorSlug} onChange={(event) => setDoctorSlug(event.target.value)}>
                {doctors.map((doctor) => (
                  <option key={doctor.slug} value={doctor.slug}>
                    {doctor.name} · {doctor.specialty}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Appointment date
              <input
                required
                type="date"
                min={minDate}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <label>
              Available time
              <select
                required
                value={time}
                onChange={(event) => setTime(event.target.value)}
                disabled={loadingSlots || !slots.length}
              >
                {slots.map((slot) => (
                  <option key={slot.startAt} value={slot.time}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="shifa-edit-reason">
              Visit reason
              <textarea
                maxLength={500}
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Optional reason for the visit"
              />
            </label>
          </div>

          {loadingSlots && <p className="shifa-edit-info">Checking live availability…</p>}
          {error && (
            <div className="shifa-edit-error" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="shifa-edit-actions">
            <button type="button" className="shifa-secondary-button" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button
              type="submit"
              className="shifa-primary-button"
              disabled={
                saving ||
                loadingSlots ||
                !patientName.trim() ||
                !patientEmail.trim() ||
                !time ||
                (appointmentChanged && !selectedSlotAvailable)
              }
            >
              {saving ? 'Saving…' : 'Save correction'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
