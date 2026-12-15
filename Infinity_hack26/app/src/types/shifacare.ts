export interface UserProfile {
  id: number;
  name: string;
  email: string;
  role: 'patient' | 'reception' | 'doctor';
}

export interface ClinicInfo {
  name: string;
  location: string;
  todayIso: string;
  todayDisplay: string;
  timezone: string;
}

export interface DoctorProfile {
  id: number;
  slug: string;
  name: string;
  specialty: string;
  workingDays: number[];
  workingDayNames: string[];
  startTime: string;
  endTime: string;
  hours: string;
  consultationFeePkr: number;
  room: string;
  bio: string;
}

export interface SlotOption {
  date: string;
  time: string;
  startAt: string;
  label: string;
  doctorSlug: string;
  doctorName: string;
}

export interface AppointmentItem {
  id: number;
  doctorId: number;
  doctorSlug: string;
  doctorName: string;
  specialty: string;
  room: string;
  consultationFeePkr: number;
  patientId: number;
  patientName: string;
  patientEmail: string;
  startAt: string;
  dateIso: string;
  dateFull: string;
  time: string;
  formattedStart: string;
  status: 'booked' | 'cancelled';
  reason: string | null;
  paymentStatus: 'unpaid' | 'paid' | 'waived';
  createdAt: string;
  updatedAt: string;
}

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
  state?: string;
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

export interface ChatMessage {
  id: number;
  sender: 'patient' | 'assistant' | 'system';
  body: string;
  metadata: ChatMessageMetadata;
  timestamp: string;
  createdAt: string;
}

export interface ChangeLogEntry {
  id: number;
  appointmentId: number;
  patientName: string;
  doctorName: string;
  specialty: string;
  action: 'booked' | 'rescheduled' | 'cancelled' | 'edited';
  oldStart: string | null;
  newStart: string | null;
  by: string;
  time: string;
  note: string | null;
}

export interface NotificationItem {
  id: string;
  kind: 'upcoming' | 'change';
  title: string;
  detail: string;
  timestamp: string;
}

export interface PaymentItem {
  id: number;
  appointmentId: number | null;
  patientId: number;
  amountPkr: number;
  provider: 'sandbox' | 'stripe';
  providerReference: string;
  idempotencyKey: string;
  status: 'pending' | 'succeeded' | 'failed' | 'refunded';
  metadata: Record<string, unknown>;
  createdAt: string;
}
