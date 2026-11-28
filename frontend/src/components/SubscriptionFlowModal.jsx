import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, QrCode, ShieldCheck, Smartphone, X } from 'lucide-react';
import { apiRequest } from '../api';

export default function SubscriptionFlowModal({ service, token, onClose, onOrderCompleted }) {
  const [step, setStep] = useState(1); // 1 = Verify App Account, 2 = Select Plan, 3 = 5-min UPI QR, 4 = Submitted
  const [serviceEmail, setServiceEmail] = useState('');
  const [servicePassword, setServicePassword] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [order, setOrder] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [utr, setUtr] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (step !== 3 || !order?.expires_at) return;
    const tick = () => {
      const diff = Math.max(0, Math.floor((new Date(order.expires_at).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [step, order]);

  const formatTimer = (sec) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  async function handleVerifyAccount(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest(`/api/services/${service.id}/verify-account`, {
        method: 'POST',
        token,
        body: { service_email: serviceEmail, service_password: servicePassword },
      });
      setVerifiedEmail(res.service_account_email);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateUpiOrder(plan) {
    setError('');
    setSelectedPlan(plan);
    setLoading(true);
    try {
      const res = await apiRequest('/api/orders/upi', {
        method: 'POST',
        token,
        body: { service_id: service.id, plan_id: plan.id },
      });
      setOrder(res.order);
      setSecondsLeft(res.order.ttl_seconds || 300);
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitUtr(e) {
    e.preventDefault();
    if (!order) return;
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest(`/api/orders/${order.order_ref}/submit-utr`, {
        method: 'POST',
        token,
        body: { utr_number: utr },
      });
      setSuccessMsg(res.message);
      setStep(4);
      onOrderCompleted?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <span className="role-pill">{service.category}</span>
            <h2 style={{ margin: '8px 0 0', fontSize: '1.25rem' }}>{service.name}</h2>
          </div>
          <button className="btn btn-secondary" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {step === 1 && (
          <form onSubmit={handleVerifyAccount}>
            <div className="alert alert-info" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <ShieldCheck size={20} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Step 1: Verify Your {service.name} Account</strong>
                <div style={{ fontSize: '0.85rem', marginTop: 4 }}>
                  Sign in with the exact credentials you use inside <strong>{service.name}</strong> so your subscription token is bound to the right account.
                </div>
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label className="label">Application Login Email</label>
              <input
                className="input"
                type="email"
                required
                placeholder="you@example.com"
                value={serviceEmail}
                onChange={(e) => setServiceEmail(e.target.value)}
              />
            </div>
            <div style={{ marginBottom: 18 }}>
              <label className="label">Application Password</label>
              <input
                className="input"
                type="password"
                required
                minLength={6}
                placeholder="Enter your app password"
                value={servicePassword}
                onChange={(e) => setServicePassword(e.target.value)}
              />
            </div>
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Verifying Credentials...' : 'Verify Account & View Plans'}
            </button>
          </form>
        )}

        {step === 2 && (
          <div>
            <div className="alert alert-success">
              Verified account: <strong>{verifiedEmail}</strong>. Select a subscription plan below:
            </div>
            <div className="grid-2">
              {service.plans.map((plan) => (
                <div key={plan.id} className="card" style={{ background: '#0b1222' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{plan.name}</h3>
                    <span className="role-pill">{plan.billing_cycle}</span>
                  </div>
                  <div style={{ fontSize: '1.6rem', fontWeight: 800, margin: '12px 0 4px', color: '#a5b4fc' }}>
                    ₹{plan.price_inr}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginBottom: 12 }}>
                    Valid for {plan.duration_days} days
                  </div>
                  <ul style={{ paddingLeft: 18, margin: '0 0 16px', fontSize: '0.88rem', color: '#cbd5e1' }}>
                    {(plan.features || []).map((f, i) => (
                      <li key={i} style={{ marginBottom: 4 }}>{f}</li>
                    ))}
                  </ul>
                  <button
                    className="btn btn-primary"
                    style={{ width: '100%' }}
                    disabled={loading}
                    onClick={() => handleCreateUpiOrder(plan)}
                  >
                    <QrCode size={16} />
                    Pay ₹{plan.price_inr} via UPI QR
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 3 && order && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>Order Ref: <span className="mono">{order.order_ref}</span></div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{selectedPlan?.name} — ₹{order.amount_inr}</div>
              </div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 999,
                  background: secondsLeft > 0 ? 'rgba(245, 158, 11, 0.16)' : 'rgba(239, 68, 68, 0.18)',
                  color: secondsLeft > 0 ? '#fcd34d' : '#fca5a5',
                  fontWeight: 700,
                }}
              >
                <Clock size={16} />
                {secondsLeft > 0 ? `Expires in ${formatTimer(secondsLeft)}` : 'QR Expired'}
              </div>
            </div>

            <div className="card" style={{ textAlign: 'center', background: '#0b1222', marginBottom: 16 }}>
              <img
                src={order.qr_data_url}
                alt="PRISMATIX4 UPI Payment QR"
                style={{ width: 210, height: 210, borderRadius: 12, background: '#fff', padding: 8 }}
              />
              <div style={{ marginTop: 10, fontSize: '0.9rem' }}>
                Pay to <strong>{order.payee_name}</strong> (<span className="mono">{order.receiver_upi_id}</span>)
                {order.receiver_mobile ? ` • ${order.receiver_mobile}` : ''}
              </div>
              <div style={{ marginTop: 12 }}>
                <a
                  href={order.upi_uri}
                  className="btn btn-secondary"
                  style={{ textDecoration: 'none' }}
                >
                  <Smartphone size={16} />
                  Open Default UPI App (₹{order.amount_inr})
                </a>
              </div>
            </div>

            {secondsLeft > 0 ? (
              <form onSubmit={handleSubmitUtr}>
                <label className="label">Enter UPI UTR / Transaction Reference ID after payment</label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input
                    className="input mono"
                    required
                    minLength={8}
                    maxLength={32}
                    placeholder="e.g. 412345678901"
                    value={utr}
                    onChange={(e) => setUtr(e.target.value)}
                  />
                  <button className="btn btn-success" disabled={loading}>
                    {loading ? 'Submitting...' : 'Submit UTR'}
                  </button>
                </div>
              </form>
            ) : (
              <button
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={() => handleCreateUpiOrder(selectedPlan)}
              >
                Generate New 5-Minute QR
              </button>
            )}
          </div>
        )}

        {step === 4 && (
          <div style={{ textAlign: 'center', padding: '12px 0' }}>
            <CheckCircle2 size={48} color="#10b981" />
            <h3 style={{ marginTop: 12 }}>Payment Reference Submitted</h3>
            <p style={{ color: 'var(--muted)', lineHeight: 1.6 }}>{successMsg}</p>
            <p style={{ fontSize: '0.88rem', color: '#cbd5e1' }}>
              Once verified by PRISMATIX4, your active subscription token will appear under <strong>My Subscriptions &amp; Tokens</strong>.
            </p>
            <button className="btn btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
