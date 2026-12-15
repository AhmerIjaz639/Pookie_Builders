import React, { useState } from 'react';
import { CreditCard, CheckCircle2, X, ShieldCheck } from 'lucide-react';
import { apiClient, ApiRequestError } from '../services/apiClient';
import type { AppointmentItem, PaymentItem } from '../types/shifacare';

interface PaymentModalProps {
  appointment: AppointmentItem;
  patientName: string;
  onClose: () => void;
  onPaid: (payment: PaymentItem) => void;
}

export function PaymentModal({ appointment, patientName, onClose, onPaid }: PaymentModalProps) {
  const [cardholderName, setCardholderName] = useState(patientName);
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [expiry, setExpiry] = useState('12/29');
  const [cvc, setCvc] = useState('424');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentItem | null>(null);

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 12) {
      setError('Please enter a valid sandbox card number.');
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `shifa_pay_${appointment.id}_${Date.now()}`;
      const intentRes = await apiClient.createPaymentIntent(appointment.id, idempotencyKey);
      const payment = intentRes.payment;

      if (payment.provider === 'sandbox') {
        const confirmRes = await apiClient.confirmSandboxPayment(
          payment.id,
          digits.slice(-4),
          cardholderName
        );
        setReceipt(confirmRes.payment);
        onPaid(confirmRes.payment);
      } else {
        setError(
          'Stripe live checkout requires a configured publishable client element. Switch PAYMENT_GATEWAY_MODE=sandbox for local evaluation.'
        );
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Payment could not be completed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      className="fixed inset-0 z-50 bg-[#0F2942]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
            <h3 id="payment-modal-title" className="font-display text-base font-semibold text-[#0F2942]">
              Consultation Fee Payment
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="w-8 h-8 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Appointment Summary */}
          <div className="pb-4 border-b border-slate-100 space-y-1 text-sm">
            <p className="font-semibold text-[#0F2942]">{appointment.doctorName}</p>
            <p className="text-xs text-slate-500">
              {appointment.specialty} · {appointment.formattedStart}
            </p>
            <div className="pt-2 flex items-baseline justify-between">
              <span className="text-xs text-slate-500">Consultation Fee</span>
              <span className="font-mono text-lg font-semibold text-[#0F2942] tabular-nums">
                PKR {appointment.consultationFeePkr.toLocaleString()}
              </span>
            </div>
          </div>

          {receipt ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-[#ECFDF5] border border-emerald-200 text-emerald-900 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Payment Confirmed</span>
                </div>
                <p className="text-xs text-emerald-800">
                  Reference:{' '}
                  <span className="font-mono tabular-nums">{receipt.providerReference}</span>
                </p>
                <p className="text-xs text-emerald-800">
                  Your consultation fee has been recorded against this appointment.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 rounded-lg bg-[#0F2942] hover:bg-slate-800 text-white text-sm font-medium transition-colors"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handlePay} className="space-y-4">
              {error && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="pay-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Cardholder name
                </label>
                <input
                  id="pay-name"
                  type="text"
                  required
                  value={cardholderName}
                  onChange={(e) => setCardholderName(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
                />
              </div>

              <div>
                <label htmlFor="pay-card" className="block text-xs font-medium text-slate-700 mb-1">
                  Card number (Sandbox test card)
                </label>
                <input
                  id="pay-card"
                  type="text"
                  required
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-exp" className="block text-xs font-medium text-slate-700 mb-1">
                    Expiry
                  </label>
                  <input
                    id="pay-exp"
                    type="text"
                    required
                    value={expiry}
                    onChange={(e) => setExpiry(e.target.value)}
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label htmlFor="pay-cvc" className="block text-xs font-medium text-slate-700 mb-1">
                    CVC
                  </label>
                  <input
                    id="pay-cvc"
                    type="text"
                    required
                    value={cvc}
                    onChange={(e) => setCvc(e.target.value)}
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
                <span>Idempotent payment gateway · Sandbox checkout mode</span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 px-4 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-10 px-5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting
                    ? 'Processing...'
                    : `Pay PKR ${appointment.consultationFeePkr.toLocaleString()}`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
