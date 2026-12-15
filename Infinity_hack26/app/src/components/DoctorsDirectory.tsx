import { useEffect, useState } from 'react';
import { Calendar, Clock, MapPin } from 'lucide-react';
import { DOCTOR_AVATARS } from '../constants/assets';
import { apiClient, ApiRequestError } from '../services/apiClient';
import type { DoctorProfile, SlotOption } from '../types/shifacare';

interface DoctorsDirectoryProps {
  doctors: DoctorProfile[];
  clinicTodayIso: string;
  onSelectSlotToPropose: (slot: SlotOption) => void;
}

export function DoctorsDirectory({
  doctors,
  clinicTodayIso,
  onSelectSlotToPropose,
}: DoctorsDirectoryProps) {
  const [selectedDoctor, setSelectedDoctor] = useState<string>(doctors[0]?.slug ?? 'nadia-rehman');
  const [selectedDate, setSelectedDate] = useState<string>(clinicTodayIso || '2026-12-15');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string>('');
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [alternatives, setAlternatives] = useState<SlotOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!selectedDoctor || !selectedDate) return;
    let active = true;
    setLoading(true);
    setError(null);

    apiClient
      .getAvailableSlots(selectedDoctor, selectedDate)
      .then((res) => {
        if (!active) return;
        setMessage(res.message);
        setSlots(res.slots);
        setAlternatives(res.alternatives);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiRequestError ? err.message : 'Unable to check availability.');
        setSlots([]);
        setAlternatives([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDoctor, selectedDate]);

  return (
    <div className="space-y-6">
      {/* Doctors Roster */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {doctors.map((doc) => {
          const isSelected = doc.slug === selectedDoctor;
          const avatarSrc = DOCTOR_AVATARS[doc.slug];
          const showImg = avatarSrc && !failedImages[doc.slug];

          return (
            <button
              key={doc.slug}
              type="button"
              onClick={() => setSelectedDoctor(doc.slug)}
              className={`text-left rounded-xl border p-5 bg-white transition-colors ${
                isSelected ? 'border-[#0D9488] ring-1 ring-[#0D9488]/20' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-3.5">
                {showImg ? (
                  <img
                    src={avatarSrc}
                    alt={doc.name}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages((prev) => ({ ...prev, [doc.slug]: true }))}
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-[#0F2942] text-teal-200 flex items-center justify-center font-semibold text-sm shrink-0">
                    {doc.name.slice(4, 6).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-semibold text-[#0F2942] truncate">
                    {doc.name}
                  </h3>
                  <p className="text-xs text-[#0D9488] font-medium truncate">{doc.specialty}</p>
                </div>
              </div>

              <p className="text-xs text-slate-600 mt-3.5 leading-relaxed">{doc.bio}</p>

              <div className="mt-4 pt-3.5 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{doc.workingDayNames.join(', ')}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{doc.hours} (30-min slots)</span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    {doc.room}
                  </span>
                  <span className="font-mono font-semibold text-[#0F2942] tabular-nums">
                    PKR {doc.consultationFeePkr.toLocaleString()}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Deterministic Live Slot Checker (also acts as zero-AI fallback booking browser) */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="font-display text-base font-semibold text-[#0F2942]">
              Live Slot Availability
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a date to view real-time open 30-minute slots directly from the clinic database.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label htmlFor="slot-date-picker" className="text-xs font-medium text-slate-600">
              Date
            </label>
            <input
              id="slot-date-picker"
              type="date"
              value={selectedDate}
              min={clinicTodayIso}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-3 font-mono text-xs text-[#0F2942] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
            />
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-10 rounded-lg bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">{message}</p>

            {slots.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                {slots.map((slot) => (
                  <button
                    key={slot.startAt}
                    type="button"
                    onClick={() => onSelectSlotToPropose(slot)}
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white hover:border-[#0D9488] hover:bg-[#ECFDF5]/60 font-mono text-xs font-semibold text-[#0F2942] tabular-nums transition-colors"
                  >
                    {slot.time}
                  </button>
                ))}
              </div>
            )}

            {slots.length === 0 && alternatives.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <p className="text-xs font-medium text-[#0F2942]">Nearest available alternatives:</p>
                <div className="flex flex-wrap gap-2">
                  {alternatives.map((slot) => (
                    <button
                      key={slot.startAt}
                      type="button"
                      onClick={() => onSelectSlotToPropose(slot)}
                      className="px-3 py-2 rounded-lg border border-slate-200 bg-[#F8FAFC] hover:border-[#0D9488] hover:bg-white text-xs font-medium text-[#0F2942] tabular-nums transition-colors"
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
