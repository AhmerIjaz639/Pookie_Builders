import type {
  AppointmentItem,
  ChangeLogEntry,
  ChatMessage,
  ClinicInfo,
  DoctorProfile,
  PaymentItem,
  PendingProposal,
  NotificationItem,
  SlotOption,
  UserProfile,
} from '../types/shifacare';

// Held strictly in JS memory (never localStorage/sessionStorage) as an automatic
// iframe fallback alongside HTTP-only session cookies.
let inMemorySessionToken: string | null = null;

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  alternatives?: SlotOption[];

  constructor(message: string, status: number, code?: string, alternatives?: SlotOption[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.alternatives = alternatives;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  if (inMemorySessionToken) {
    headers['Authorization'] = `Bearer ${inMemorySessionToken}`;
  }

  const resp = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    throw new ApiRequestError(
      typeof data.error === 'string' ? data.error : 'Request failed. Please try again.',
      resp.status,
      typeof data.code === 'string' ? data.code : undefined,
      Array.isArray(data.alternatives) ? (data.alternatives as SlotOption[]) : undefined
    );
  }
  return data as T;
}

export const apiClient = {
  async login(email: string, password: string) {
    const res = await request<{
      user: UserProfile;
      sessionToken: string;
      clinic: ClinicInfo;
      redirectTo: string;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    inMemorySessionToken = res.sessionToken;
    return res;
  },

  async logout() {
    try {
      await request<{ ok: boolean }>('/auth/logout', { method: 'POST' });
    } finally {
      inMemorySessionToken = null;
    }
  },

  async me() {
    return request<{ user: UserProfile; clinic: ClinicInfo }>('/auth/me');
  },

  async getNotifications() {
    return request<{ notifications: NotificationItem[] }>('/notifications');
  },

  async getDoctors() {
    return request<{ doctors: DoctorProfile[]; clinicDate: string; clinicTodayIso: string }>(
      '/doctors'
    );
  },

  async getMyAppointments() {
    return request<{ appointments: AppointmentItem[]; clinicDate: string }>('/appointments/me');
  },

  async getAvailableSlots(doctorSlug: string, date: string, excludeAppointmentId?: number) {
    const q = new URLSearchParams({ doctor: doctorSlug, date });
    if (excludeAppointmentId) q.set('excludeAppointmentId', String(excludeAppointmentId));
    return request<{
      doctor: { id: number; slug: string; name: string; specialty: string };
      date: string;
      dateFormatted: string;
      valid: boolean;
      code: string;
      message: string;
      slots: SlotOption[];
      alternatives: SlotOption[];
    }>(`/appointments/available?${q.toString()}`);
  },

  async proposeAppointment(payload: {
    action: 'book' | 'reschedule' | 'cancel';
    doctorSlug?: string;
    date?: string;
    time?: string;
    appointmentId?: number;
    reason?: string;
  }) {
    return request<{
      state: string;
      pendingProposal: PendingProposal | null;
      reply: ChatMessage;
    }>('/appointments/propose', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async confirmProposal(proposalId?: string) {
    return request<{
      ok: boolean;
      state: string;
      reply: ChatMessage;
      code?: string;
    }>('/appointments/confirm', {
      method: 'POST',
      body: JSON.stringify({ proposalId }),
    });
  },

  async cancelProposalOrAppointment(appointmentId?: number) {
    return request<{
      ok: boolean;
      state?: string;
      reply?: ChatMessage;
      message?: string;
    }>('/appointments/cancel', {
      method: 'POST',
      body: JSON.stringify(appointmentId ? { appointmentId } : {}),
    });
  },

  async getChatHistory() {
    return request<{
      state: string;
      pendingProposal: PendingProposal | null;
      messages: ChatMessage[];
    }>('/chat/history');
  },

  async sendChatMessage(message: string) {
    return request<{
      state: string;
      pendingProposal: PendingProposal | null;
      patientMessage: ChatMessage;
      reply: ChatMessage;
    }>('/chat/message', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  },

  async getReceptionAppointments(filters: { doctor?: string; date?: string; status?: string }) {
    const q = new URLSearchParams();
    if (filters.doctor) q.set('doctor', filters.doctor);
    if (filters.date) q.set('date', filters.date);
    if (filters.status) q.set('status', filters.status);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    return request<{
      stats: { total: number; booked: number; cancelled: number };
      appointments: AppointmentItem[];
      clinicDate: string;
      clinicTodayIso: string;
    }>(`/reception/appointments${suffix}`);
  },

  async getReceptionHistory() {
    return request<{ history: ChangeLogEntry[] }>('/reception/history');
  },

  async resetDemoData() {
    return request<{
      ok: boolean;
      message: string;
      stats: { total: number; booked: number; cancelled: number };
      appointments: AppointmentItem[];
      history: ChangeLogEntry[];
    }>('/reception/reset', { method: 'POST' });
  },

  async editReceptionAppointment(
    appointmentId: number,
    payload: {
      patientName: string;
      patientEmail: string;
      doctorSlug: string;
      date: string;
      time: string;
      reason: string | null;
    }
  ) {
    return request<{ ok: boolean; appointment: AppointmentItem }>(
      `/reception/appointments/${appointmentId}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  },

  async getMyPayments() {
    return request<{ payments: PaymentItem[] }>('/payments/me');
  },

  async createPaymentIntent(appointmentId: number, idempotencyKey?: string) {
    return request<{ payment: PaymentItem }>('/payments/intent', {
      method: 'POST',
      body: JSON.stringify({ appointmentId, idempotencyKey }),
    });
  },

  async confirmSandboxPayment(paymentId: number, cardLast4: string, cardholderName: string) {
    return request<{ ok: boolean; payment: PaymentItem }>('/payments/confirm-sandbox', {
      method: 'POST',
      body: JSON.stringify({ paymentId, cardLast4, cardholderName }),
    });
  },
};
