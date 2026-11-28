import React, { useEffect, useState } from 'react';
import { Check, PlusCircle, ShieldAlert, Wallet, XCircle } from 'lucide-react';
import { apiRequest } from '../api';

export default function OwnerConsole({ token, services, onRefreshServices }) {
  const [subTab, setSubTab] = useState('orders'); // orders | services | tokens | upi
  const [orders, setOrders] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [upiSettings, setUpiSettings] = useState({ upi_id: '', payee_name: 'PRISMATIX4', receiver_mobile: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // New service form
  const [svcForm, setSvcForm] = useState({
    slug: '',
    name: '',
    category: 'application',
    tagline: '',
    description: '',
  });

  // New plan form
  const [planForm, setPlanForm] = useState({
    service_id: '',
    name: '',
    billing_cycle: 'monthly',
    price_inr: '199',
    duration_days: '30',
    features: 'Priority access, Cloud sync',
  });

  async function loadOwnerData() {
    try {
      const [ordRes, tokRes, payRes] = await Promise.all([
        apiRequest('/api/owner/orders', { token }),
        apiRequest('/api/owner/tokens', { token }),
        apiRequest('/api/owner/payment-settings', { token }),
      ]);
      setOrders(ordRes.orders || []);
      setTokens(tokRes.tokens || []);
      if (payRes.payment_settings) setUpiSettings(payRes.payment_settings);
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    loadOwnerData();
  }, []);

  async function handleApprove(orderRef) {
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest(`/api/owner/orders/${orderRef}/approve`, { method: 'POST', token });
      setMsg(`Order ${orderRef} approved. Issued token: ${res.token?.token_code}`);
      await loadOwnerData();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleReject(orderRef) {
    setErr('');
    setMsg('');
    try {
      await apiRequest(`/api/owner/orders/${orderRef}/reject`, {
        method: 'POST',
        token,
        body: { reason: 'UTR could not be matched with PRISMATIX4 bank statement.' },
      });
      setMsg(`Order ${orderRef} rejected.`);
      await loadOwnerData();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleRevokeToken(tokenId) {
    setErr('');
    setMsg('');
    try {
      await apiRequest(`/api/owner/tokens/${tokenId}/revoke`, { method: 'POST', token });
      setMsg('Subscription token revoked.');
      await loadOwnerData();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleSaveUpi(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiRequest('/api/owner/payment-settings', {
        method: 'PUT',
        token,
        body: upiSettings,
      });
      setMsg('PRISMATIX4 receiver UPI settings updated.');
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleCreateService(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiRequest('/api/owner/services', { method: 'POST', token, body: svcForm });
      setSvcForm({ slug: '', name: '', category: 'application', tagline: '', description: '' });
      setMsg('New application/service added.');
      onRefreshServices?.();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleCreatePlan(e) {
    e.preventDefault();
    if (!planForm.service_id) return setErr('Select a service first.');
    setErr('');
    setMsg('');
    try {
      await apiRequest(`/api/owner/services/${planForm.service_id}/plans`, {
        method: 'POST',
        token,
        body: {
          name: planForm.name,
          billing_cycle: planForm.billing_cycle,
          price_inr: Number(planForm.price_inr),
          duration_days: Number(planForm.duration_days),
          features: planForm.features.split(',').map((s) => s.trim()).filter(Boolean),
        },
      });
      setPlanForm({ ...planForm, name: '' });
      setMsg('Subscription plan added.');
      onRefreshServices?.();
    } catch (e) {
      setErr(e.message);
    }
  }

  return (
    <div>
      <div className="tabs" style={{ marginTop: 0 }}>
        <button className={`tab-btn ${subTab === 'orders' ? 'active' : ''}`} onClick={() => setSubTab('orders')}>
          UPI Verifications ({orders.filter((o) => o.status === 'pending_verification').length})
        </button>
        <button className={`tab-btn ${subTab === 'services' ? 'active' : ''}`} onClick={() => setSubTab('services')}>
          Manage Services &amp; Plans
        </button>
        <button className={`tab-btn ${subTab === 'tokens' ? 'active' : ''}`} onClick={() => setSubTab('tokens')}>
          Issued Tokens ({tokens.length})
        </button>
        <button className={`tab-btn ${subTab === 'upi' ? 'active' : ''}`} onClick={() => setSubTab('upi')}>
          <Wallet size={16} /> Receiver UPI Settings
        </button>
      </div>

      {err && <div className="alert alert-error">{err}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      {subTab === 'orders' && (
        <div className="grid-2">
          {orders.length === 0 && <div className="card">No UPI orders yet.</div>}
          {orders.map((o) => (
            <div key={o.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="mono">{o.order_ref}</strong>
                <span className={`status-badge status-${o.status}`}>{o.status.replace('_', ' ')}</span>
              </div>
              <div style={{ marginTop: 8, fontSize: '0.92rem' }}>
                <div><strong>{o.service_name}</strong> — {o.plan_name} (₹{o.amount_inr})</div>
                <div style={{ color: 'var(--muted)' }}>Portal User: {o.user_email}</div>
                <div style={{ color: 'var(--muted)' }}>App Account: {o.service_account_email}</div>
                {o.utr_number && <div style={{ marginTop: 6 }}>UTR: <strong className="mono">{o.utr_number}</strong></div>}
              </div>
              {(o.status === 'pending_verification' || o.status === 'pending_payment') && (
                <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                  <button className="btn btn-success" onClick={() => handleApprove(o.order_ref)}>
                    <Check size={16} /> Approve &amp; Issue Token
                  </button>
                  <button className="btn btn-danger" onClick={() => handleReject(o.order_ref)}>
                    <XCircle size={16} /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'services' && (
        <div className="grid-2">
          <form className="card" onSubmit={handleCreateService}>
            <h3 style={{ marginTop: 0 }}><PlusCircle size={18} style={{ verticalAlign: 'middle' }} /> Add Application / Service</h3>
            <div style={{ marginBottom: 10 }}>
              <label className="label">Slug (unique ID, e.g. sara-web)</label>
              <input className="input" required value={svcForm.slug} onChange={(e) => setSvcForm({ ...svcForm, slug: e.target.value })} />
            </div>
            <div style={{ marginBottom: 10 }}>
              <label className="label">Name</label>
              <input className="input" required value={svcForm.name} onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })} />
            </div>
            <div style={{ marginBottom: 10 }}>
              <label className="label">Category</label>
              <select className="input" value={svcForm.category} onChange={(e) => setSvcForm({ ...svcForm, category: e.target.value })}>
                <option value="application">Application</option>
                <option value="product">Product</option>
                <option value="service">Service</option>
              </select>
            </div>
            <div style={{ marginBottom: 10 }}>
              <label className="label">Tagline</label>
              <input className="input" required value={svcForm.tagline} onChange={(e) => setSvcForm({ ...svcForm, tagline: e.target.value })} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label className="label">Description</label>
              <textarea className="input" rows={3} required value={svcForm.description} onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })} />
            </div>
            <button className="btn btn-primary">Create Service</button>
          </form>

          <form className="card" onSubmit={handleCreatePlan}>
            <h3 style={{ marginTop: 0 }}>Add Subscription Plan</h3>
            <div style={{ marginBottom: 10 }}>
              <label className="label">Target Service / App</label>
              <select className="input" required value={planForm.service_id} onChange={(e) => setPlanForm({ ...planForm, service_id: e.target.value })}>
                <option value="">-- Select Service --</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div style={{ marginBottom: 10 }}>
              <label className="label">Plan Name</label>
              <input className="input" required placeholder="Pro Monthly" value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
            </div>
            <div className="grid-2" style={{ gap: 10, marginBottom: 10 }}>
              <div>
                <label className="label">Billing Cycle</label>
                <select
                  className="input"
                  value={planForm.billing_cycle}
                  onChange={(e) => setPlanForm({
                    ...planForm,
                    billing_cycle: e.target.value,
                    duration_days: e.target.value === 'annual' ? '365' : '30',
                  })}
                >
                  <option value="monthly">Monthly</option>
                  <option value="annual">Annual</option>
                </select>
              </div>
              <div>
                <label className="label">Price (INR)</label>
                <input className="input" type="number" min="1" required value={planForm.price_inr} onChange={(e) => setPlanForm({ ...planForm, price_inr: e.target.value })} />
              </div>
            </div>
            <div style={{ marginBottom: 10 }}>
              <label className="label">Duration (Days)</label>
              <input className="input" type="number" min="1" required value={planForm.duration_days} onChange={(e) => setPlanForm({ ...planForm, duration_days: e.target.value })} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label className="label">Features (comma separated)</label>
              <input className="input" value={planForm.features} onChange={(e) => setPlanForm({ ...planForm, features: e.target.value })} />
            </div>
            <button className="btn btn-primary">Add Plan</button>
          </form>
        </div>
      )}

      {subTab === 'tokens' && (
        <div className="grid-2">
          {tokens.length === 0 && <div className="card">No subscription tokens issued yet.</div>}
          {tokens.map((t) => (
            <div key={t.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="mono">{t.token_code}</strong>
                <span className={`status-badge status-${t.status}`}>{t.status}</span>
              </div>
              <div style={{ marginTop: 8, fontSize: '0.9rem' }}>
                <div>{t.service_name} — {t.plan_name}</div>
                <div style={{ color: 'var(--muted)' }}>User: {t.user_email} • App Account: {t.service_account_email}</div>
                <div style={{ color: 'var(--muted)' }}>Expires: {new Date(t.expires_at).toLocaleString()}</div>
              </div>
              {t.status === 'active' && (
                <button className="btn btn-danger" style={{ marginTop: 12 }} onClick={() => handleRevokeToken(t.id)}>
                  <ShieldAlert size={16} /> Revoke Token
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'upi' && (
        <form className="card" style={{ maxWidth: 520 }} onSubmit={handleSaveUpi}>
          <h3 style={{ marginTop: 0 }}>PRISMATIX4 Receiver UPI Configuration</h3>
          <div style={{ marginBottom: 12 }}>
            <label className="label">Receiver UPI ID (VPA)</label>
            <input
              className="input mono"
              required
              placeholder="9876543210@ybl or prismatix4@okicici"
              value={upiSettings.upi_id}
              onChange={(e) => setUpiSettings({ ...upiSettings, upi_id: e.target.value })}
            />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label className="label">Payee Display Name</label>
            <input
              className="input"
              required
              value={upiSettings.payee_name}
              onChange={(e) => setUpiSettings({ ...upiSettings, payee_name: e.target.value })}
            />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label className="label">Receiver Mobile Number (Display Reference)</label>
            <input
              className="input mono"
              placeholder="+91 9876543210"
              value={upiSettings.receiver_mobile || ''}
              onChange={(e) => setUpiSettings({ ...upiSettings, receiver_mobile: e.target.value })}
            />
          </div>
          <button className="btn btn-primary">Save UPI Settings</button>
        </form>
      )}
    </div>
  );
}
