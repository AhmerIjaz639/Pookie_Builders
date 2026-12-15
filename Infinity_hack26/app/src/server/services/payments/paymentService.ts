import crypto from 'node:crypto';
import { getDb, runInTransaction } from '../../database/connection.ts';
import { CLINIC_CONFIG } from '../../config/clinic.ts';

export class PaymentError extends Error {
  statusCode: number;
  code: string;
  constructor(message: string, code: string, statusCode = 422) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface PaymentRecord {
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

type RawPaymentRow = {
  id: number;
  appointment_id: number | null;
  patient_id: number;
  amount_pkr: number;
  provider: 'sandbox' | 'stripe';
  provider_reference: string;
  idempotency_key: string;
  status: 'pending' | 'succeeded' | 'failed' | 'refunded';
  metadata_json: string;
  created_at: string;
};

function mapPaymentRow(r: RawPaymentRow): PaymentRecord {
  return {
    id: r.id,
    appointmentId: r.appointment_id,
    patientId: r.patient_id,
    amountPkr: r.amount_pkr,
    provider: r.provider,
    providerReference: r.provider_reference,
    idempotencyKey: r.idempotency_key,
    status: r.status,
    metadata: JSON.parse(r.metadata_json || '{}') as Record<string, unknown>,
    createdAt: r.created_at,
  };
}

export class PaymentService {
  static async createIntent(params: {
    patientId: number;
    appointmentId: number;
    idempotencyKey?: string;
  }): Promise<PaymentRecord> {
    const db = getDb();
    const appt = db
      .prepare(
        `SELECT a.id, a.patient_id, a.status, a.payment_status, d.consultation_fee_pkr, d.name AS doctor_name
         FROM appointments a
         INNER JOIN doctors d ON d.id = a.doctor_id
         WHERE a.id = ?`
      )
      .get(params.appointmentId) as
      | {
          id: number;
          patient_id: number;
          status: string;
          payment_status: string;
          consultation_fee_pkr: number;
          doctor_name: string;
        }
      | undefined;

    if (!appt) {
      throw new PaymentError('Appointment not found.', 'NOT_FOUND', 404);
    }
    if (appt.patient_id !== params.patientId) {
      throw new PaymentError('You are not authorized to pay for this appointment.', 'FORBIDDEN', 403);
    }
    if (appt.status !== 'booked') {
      throw new PaymentError('Cannot pay for a cancelled appointment.', 'INVALID_STATE', 422);
    }
    if (appt.payment_status === 'paid') {
      throw new PaymentError('This appointment has already been paid.', 'ALREADY_PAID', 409);
    }

    const idemKey =
      params.idempotencyKey?.trim() ||
      `appt_${appt.id}_patient_${params.patientId}_${crypto.randomUUID()}`;

    const existing = db
      .prepare('SELECT * FROM payments WHERE idempotency_key = ? AND patient_id = ?')
      .get(idemKey, params.patientId) as RawPaymentRow | undefined;
    if (existing) return mapPaymentRow(existing);

    const amountPkr = appt.consultation_fee_pkr || CLINIC_CONFIG.consultationFeePkr;
    const now = new Date().toISOString();
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();

    if (CLINIC_CONFIG.paymentGatewayMode === 'stripe' && stripeKey) {
      const formBody = new URLSearchParams({
        amount: String(amountPkr * 100),
        currency: 'pkr',
        'metadata[appointment_id]': String(appt.id),
        'metadata[patient_id]': String(params.patientId),
      });

      const resp = await fetch('https://api.stripe.com/v1/payment_intents', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Idempotency-Key': idemKey,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formBody.toString(),
      });

      if (!resp.ok) {
        throw new PaymentError('Unable to initialize Stripe payment intent.', 'GATEWAY_ERROR', 502);
      }

      const stripeData = (await resp.json()) as { id: string; client_secret: string };
      const inserted = db
        .prepare(
          `INSERT INTO payments
            (appointment_id, patient_id, amount_pkr, provider, provider_reference, idempotency_key, status, metadata_json, created_at, updated_at)
           VALUES (?, ?, ?, 'stripe', ?, ?, 'pending', ?, ?, ?)`
        )
        .run(
          appt.id,
          params.patientId,
          amountPkr,
          stripeData.id,
          idemKey,
          JSON.stringify({ clientSecret: stripeData.client_secret, doctorName: appt.doctor_name }),
          now,
          now
        );

      const row = db
        .prepare('SELECT * FROM payments WHERE id = ?')
        .get(Number(inserted.lastInsertRowid)) as RawPaymentRow;
      return mapPaymentRow(row);
    }

    // Sandbox payment gateway (deterministic checkout for live evaluation)
    const providerReference = `shifa_sbx_${crypto.randomBytes(8).toString('hex')}`;
    const inserted = db
      .prepare(
        `INSERT INTO payments
          (appointment_id, patient_id, amount_pkr, provider, provider_reference, idempotency_key, status, metadata_json, created_at, updated_at)
         VALUES (?, ?, ?, 'sandbox', ?, ?, 'pending', ?, ?, ?)`
      )
      .run(
        appt.id,
        params.patientId,
        amountPkr,
        providerReference,
        idemKey,
        JSON.stringify({ mode: 'sandbox', doctorName: appt.doctor_name }),
        now,
        now
      );

    const row = db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .get(Number(inserted.lastInsertRowid)) as RawPaymentRow;
    return mapPaymentRow(row);
  }

  static confirmSandboxPayment(params: {
    paymentId: number;
    patientId: number;
    cardLast4?: string;
    cardholderName?: string;
  }): PaymentRecord {
    return runInTransaction((db) => {
      const payment = db
        .prepare('SELECT * FROM payments WHERE id = ?')
        .get(params.paymentId) as RawPaymentRow | undefined;

      if (!payment) {
        throw new PaymentError('Payment intent not found.', 'NOT_FOUND', 404);
      }
      if (payment.patient_id !== params.patientId) {
        throw new PaymentError('Unauthorized payment confirmation.', 'FORBIDDEN', 403);
      }
      if (payment.provider !== 'sandbox') {
        throw new PaymentError('Sandbox confirmation only applies to sandbox payments.', 'INVALID_PROVIDER', 422);
      }
      if (payment.status === 'succeeded') {
        return mapPaymentRow(payment);
      }

      const now = new Date().toISOString();
      const meta = {
        ...JSON.parse(payment.metadata_json || '{}'),
        cardLast4: (params.cardLast4 || '4242').slice(-4),
        cardholderName: params.cardholderName?.trim() || 'Patient',
        receiptNumber: `RCP-${Date.now().toString().slice(-6)}`,
        paidAt: now,
      };

      db.prepare("UPDATE payments SET status = 'succeeded', metadata_json = ?, updated_at = ? WHERE id = ?").run(
        JSON.stringify(meta),
        now,
        payment.id
      );

      if (payment.appointment_id) {
        db.prepare("UPDATE appointments SET payment_status = 'paid', updated_at = ? WHERE id = ?").run(
          now,
          payment.appointment_id
        );
      }

      const updated = db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id) as RawPaymentRow;
      return mapPaymentRow(updated);
    });
  }

  static handleStripeWebhook(rawPayload: string, signatureHeader: string | undefined): { received: boolean } {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!secret) {
      throw new PaymentError('Stripe webhook secret is not configured.', 'WEBHOOK_NOT_CONFIGURED', 503);
    }
    if (!signatureHeader) {
      throw new PaymentError('Missing Stripe-Signature header.', 'INVALID_SIGNATURE', 400);
    }

    const parts = Object.fromEntries(
      signatureHeader.split(',').map((pair) => {
        const [k, v] = pair.split('=');
        return [k?.trim(), v?.trim()];
      })
    );
    const timestamp = parts.t;
    const sig = parts.v1;
    if (!timestamp || !sig) {
      throw new PaymentError('Malformed Stripe-Signature header.', 'INVALID_SIGNATURE', 400);
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}.${rawPayload}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expected, 'hex');
    const actualBuf = Buffer.from(sig, 'hex');
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      throw new PaymentError('Invalid webhook signature.', 'INVALID_SIGNATURE', 400);
    }

    const event = JSON.parse(rawPayload) as {
      type?: string;
      data?: { object?: { id?: string } };
    };

    if (event.type === 'payment_intent.succeeded' && event.data?.object?.id) {
      const ref = event.data.object.id;
      runInTransaction((db) => {
        const payment = db
          .prepare('SELECT id, appointment_id FROM payments WHERE provider_reference = ?')
          .get(ref) as { id: number; appointment_id: number | null } | undefined;
        if (!payment) return;
        const now = new Date().toISOString();
        db.prepare("UPDATE payments SET status = 'succeeded', updated_at = ? WHERE id = ?").run(
          now,
          payment.id
        );
        if (payment.appointment_id) {
          db.prepare("UPDATE appointments SET payment_status = 'paid', updated_at = ? WHERE id = ?").run(
            now,
            payment.appointment_id
          );
        }
      });
    }

    return { received: true };
  }

  static listForPatient(patientId: number): PaymentRecord[] {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM payments WHERE patient_id = ? ORDER BY id DESC LIMIT 20')
      .all(patientId) as RawPaymentRow[];
    return rows.map(mapPaymentRow);
  }
}
