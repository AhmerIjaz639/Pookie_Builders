export interface ClinicDoctorSeed {
  slug: string;
  name: string;
  specialty: string;
  workingDays: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
  startTime: string; // HH:MM 24-hour
  endTime: string;   // HH:MM 24-hour
  email: string;
  consultationFeePkr: number;
  room: string;
  bio: string;
}

export const CLINIC_CONFIG = {
  name: 'ShifaCare Family Clinic',
  location: 'F-7 Markaz, Islamabad',
  timezone: process.env.CLINIC_TIMEZONE || 'Asia/Karachi',
  timezoneOffset: '+05:00',
  slotDurationMinutes: 30,
  proposalTtlMinutes: 15,
  sessionTtlHours: 12,
  consultationFeePkr: Number(process.env.CONSULTATION_FEE_PKR || 2500),
  paymentRequiredForBooking:
    String(process.env.PAYMENT_REQUIRED_FOR_BOOKING || 'false').toLowerCase() === 'true',
  paymentGatewayMode: (process.env.PAYMENT_GATEWAY_MODE || 'sandbox') as 'sandbox' | 'stripe',
  aiModel: process.env.AI_MODEL || 'gemini-4-hydrogen',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 12000),
  aiMaxRetries: Number(process.env.AI_MAX_RETRIES || 1),
  get clinicToday(): string {
    const raw = process.env.CLINIC_TODAY || '2026-12-15';
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '2026-12-15';
  },
};

export const DEMO_USERS = [
  { name: 'ShifaCare Reception', email: 'reception@shifacare.example', role: 'reception' as const },
  { name: 'Bilal Hassan', email: 'bilal@shifacare.example', role: 'patient' as const },
  { name: 'Usama Tariq', email: 'usama@shifacare.example', role: 'patient' as const },
  { name: 'Rabia Anwar', email: 'rabia@shifacare.example', role: 'patient' as const },
  { name: 'Hira Siddiqui', email: 'hira@shifacare.example', role: 'patient' as const },
  { name: 'Dr. Nadia Rehman', email: 'nadia@shifacare.example', role: 'doctor' as const },
  { name: 'Dr. Kashif Mir', email: 'kashif@shifacare.example', role: 'doctor' as const },
  { name: 'Dr. Amna Farooq', email: 'amna@shifacare.example', role: 'doctor' as const },
];

export const CLINIC_DOCTORS: ClinicDoctorSeed[] = [
  {
    slug: 'nadia-rehman',
    name: 'Dr. Nadia Rehman',
    specialty: 'General Physician',
    workingDays: [1, 2, 3, 4, 5], // Monday - Friday
    startTime: '10:00',
    endTime: '13:00',
    email: 'nadia@shifacare.example',
    consultationFeePkr: 2500,
    room: 'Suite 101',
    bio: 'Primary care, preventive screenings, chronic care, and family medicine.',
  },
  {
    slug: 'kashif-mir',
    name: 'Dr. Kashif Mir',
    specialty: 'Dentist',
    workingDays: [1, 3, 5], // Monday, Wednesday, Friday
    startTime: '15:00',
    endTime: '18:00',
    email: 'kashif@shifacare.example',
    consultationFeePkr: 3000,
    room: 'Dental Wing 204',
    bio: 'Restorative dentistry, routine dental cleanings, and oral diagnostics.',
  },
  {
    slug: 'amna-farooq',
    name: 'Dr. Amna Farooq',
    specialty: 'Paediatrician',
    workingDays: [2, 4], // Tuesday, Thursday
    startTime: '11:00',
    endTime: '14:00',
    email: 'amna@shifacare.example',
    consultationFeePkr: 2800,
    room: 'Paediatric Wing 108',
    bio: 'Child wellness exams, immunizations, and acute paediatric care.',
  },
];

export const SEED_APPOINTMENTS = [
  {
    patientEmail: 'bilal@shifacare.example',
    doctorSlug: 'nadia-rehman',
    date: '2026-12-17',
    time: '11:00',
    reason: 'Routine general consultation',
  },
  {
    patientEmail: 'usama@shifacare.example',
    doctorSlug: 'kashif-mir',
    date: '2026-12-16',
    time: '16:00',
    reason: 'Dental examination',
  },
  {
    patientEmail: 'rabia@shifacare.example',
    doctorSlug: 'amna-farooq',
    date: '2026-12-17',
    time: '11:00',
    reason: 'For her child',
  },
];
