import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock, Copy, QrCode, ShieldCheck, Smartphone, X } from 'lucide-react';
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
  const [copiedUpi, setCopiedUpi] = useState(false);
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

  function copyUpiId(upiId) {
    navigator.clipboard.writeText(upiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  }

  const pctLeft = Math.max(0, Math.min(100, (secondsLeft / 300) * 100));

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <span className="role-pill">{service.category}</span>
            <h2 style={{ margin: '8px 0 0', fontSize: '1.3rem' }}>{service.name}</h2>
          </div>
          <button className="btn btn-secondary" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        {step < 4 && (
          <div className="stepper">
            <div className={`step-item ${step === 1 ? 'current' : step > 1 ? 'done' : ''}`}>
              <span>1.</span> Verify App
            </div>
            <div className={`step-item ${step === 2 ? 'current' : step > 2 ? 'done' : ''}`}>
              <span>2.</span> Choose Plan
            </div>
            <div className={`step-item ${step === 3 ? 'current' : ''}`}>
              <span>3.</span> 5-Min UPI QR
            </div>
          </div>
        )}

        {error && <div className="alert alert-error">{error}</div>}

        {step === 1 && (
          <form onSubmit={handleVerifyAccount} className="animate-in">
            <div className="alert alert-info" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <ShieldCheck size={20} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Verify Your {service.name} Account</strong>
                <div style={{ fontSize: '0.85rem', marginTop: 4 }}>
                  Sign in with your <strong>{service.name}</strong> login credentials so your token is locked exclusively to your account.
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
          <div className="animate-in">
            <div className="alert alert-success">
              Verified account: <strong>{verifiedEmail}</strong>. Select a plan:
            </div>
            <div className="grid-2">
              {service.plans.map((plan) => (
                <div key={plan.id} className="card card-interactive" style={{ background: 'rgba(5, 8, 17, 0.72)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{plan.name}</h3>
                    {plan.billing_cycle === 'annual' ? (
                      <span className="shimmer-badge">Best Value</span>
                    ) : (
                      <span className="role-pill">{plan.billing_cycle}</span>
                    )}
                  </div>
                  <div style={{ fontSize: '1.75rem', fontWeight: 800, margin: '12px 0 4px', color: '#a5b4fc' }}>
                    ₹{plan.price_inr}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginBottom: 12 }}>
                    Valid for {plan.duration_days} days
                  </div>
                  <ul style={{ paddingLeft: 18, margin: '0 0 16px', fontSize: '0.86rem', color: '#cbd5e1', lineHeight: 1.5 }}>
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
          <div className="animate-in">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Order Ref: <span className="mono">{order.order_ref}</span></div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{selectedPlan?.name} — ₹{order.amount_inr}</div>
              </div>
              <div
                className="status-badge"
                style={{
                  background: secondsLeft > 0 ? 'rgba(245, 158, 11, 0.16)' : 'rgba(239, 68, 68, 0.18)',
                  color: secondsLeft > 0 ? '#fcd34d' : '#fca5a5',
                  borderColor: 'transparent',
                  padding: '6px 12px',
                }}
              >
                <Clock size={14} />
                {secondsLeft > 0 ? `${formatTimer(secondsLeft)}` : 'Expired'}
              </div>
            </div>

            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pctLeft}%` }} />
            </div>

            <div className="card" style={{ textAlign: 'center', background: 'rgba(5, 8, 17, 0.85)', marginBottom: 16 }}>
              <img
                src={order.qr_data_url}
                alt="PRISMATIX4 UPI Payment QR"
                style={{ width: 210, height: 210, borderRadius: 16, background: '#fff', padding: 10, boxShadow: '0 12px 30px rgba(0,0,0,0.4)' }}
              />
              <div style={{ marginTop: 12, fontSize: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>Pay to <strong>{order.payee_name}</strong> (<span className="mono">{order.receiver_upi_id}</span>)</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                  onClick={() => copyUpiId(order.receiver_upi_id)}
                >
                  {copiedUpi ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy UPI</>}
                </button>
              </div>
              {order.receiver_mobile && (
                <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 4 }}>
                  Receiver Mobile: {order.receiver_mobile}
                </div>
              )}
              <div style={{ marginTop: 14 }}>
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
                <label className="label">Enter 12-Digit UPI UTR / Transaction Reference ID</label>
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
          <div className="animate-in" style={{ textAlign: 'center', padding: '16px 0' }}>
            <CheckCircle2 size={54} color="#10b981" />
            <h3 style={{ marginTop: 14, fontSize: '1.25rem' }}>Payment Reference Submitted</h3>
            <p style={{ color: 'var(--muted)', lineHeight: 1.6 }}>{successMsg}</p>
            <p style={{ fontSize: '0.88rem', color: '#cbd5e1', marginBottom: 20 }}>
              Once approved by PRISMATIX4, your single-user subscription token will appear under <strong>My Tokens</strong>.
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
