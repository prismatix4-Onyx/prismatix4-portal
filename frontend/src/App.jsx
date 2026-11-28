import React, { useEffect, useState } from 'react';
import {
  Box,
  Copy,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Shield,
  Sparkles,
  User,
} from 'lucide-react';
import { apiRequest } from './api';
import OwnerConsole from './components/OwnerConsole';
import ServiceLegalPage from './components/ServiceLegalPage';
import SubscriptionFlowModal from './components/SubscriptionFlowModal';

export default function App() {
  const legalMatch = window.location.pathname.match(/^\/services\/([^/]+)\/(privacy|delete-account)\/?$/);
  if (legalMatch) {
    return <ServiceLegalPage slug={legalMatch[1]} docType={legalMatch[2]} />;
  }
  const [token, setToken] = useState(() => localStorage.getItem('px4_token') || '');
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('px4_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [authMode, setAuthMode] = useState('login'); // login | register
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState('overview'); // overview | catalog | subscriptions | owner | profile
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [services, setServices] = useState([]);
  const [myTokens, setMyTokens] = useState([]);
  const [myOrders, setMyOrders] = useState([]);
  const [selectedService, setSelectedService] = useState(null);
  const [copiedCode, setCopiedCode] = useState('');

  async function refreshPortalData(authToken = token) {
    if (!authToken) return;
    try {
      const [svcRes, tokRes, ordRes] = await Promise.all([
        apiRequest('/api/services', { token: authToken }),
        apiRequest('/api/my/tokens', { token: authToken }),
        apiRequest('/api/my/orders', { token: authToken }),
      ]);
      setServices(svcRes.services || []);
      setMyTokens(tokRes.tokens || []);
      setMyOrders(ordRes.orders || []);
    } catch (e) {
      if (String(e.message).toLowerCase().includes('expired') || String(e.message).toLowerCase().includes('authentication')) {
        handleLogout();
      }
    }
  }

  useEffect(() => {
    if (token) {
      refreshPortalData(token);
    }
  }, [token]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const path = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        authMode === 'register'
          ? { name: authForm.name, email: authForm.email, password: authForm.password }
          : { email: authForm.email, password: authForm.password };
      const res = await apiRequest(path, { method: 'POST', body });
      localStorage.setItem('px4_token', res.access_token);
      localStorage.setItem('px4_user', JSON.stringify(res.user));
      setToken(res.access_token);
      setUser(res.user);
      setActiveTab(res.user.role === 'owner' ? 'owner' : 'overview');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem('px4_token');
    localStorage.removeItem('px4_user');
    setToken('');
    setUser(null);
    setServices([]);
    setMyTokens([]);
    setMyOrders([]);
  }

  function copyToken(code) {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(''), 2000);
  }

  if (!token || !user) {
    return (
      <div className="container" style={{ maxWidth: 460, paddingTop: 72 }}>
        <div className="card">
          <div className="brand" style={{ marginBottom: 16 }}>
            <div className="brand-badge">P4</div>
            <div>
              <div>PRISMATIX4</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--muted)', fontWeight: 500 }}>
                Unified Applications, Services &amp; Subscriptions
              </div>
            </div>
          </div>

          <div className="tabs" style={{ marginTop: 8 }}>
            <button
              className={`tab-btn ${authMode === 'login' ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => { setAuthMode('login'); setAuthError(''); }}
            >
              Sign In
            </button>
            <button
              className={`tab-btn ${authMode === 'register' ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => { setAuthMode('register'); setAuthError(''); }}
            >
              Create Account
            </button>
          </div>

          {authError && <div className="alert alert-error">{authError}</div>}

          <form onSubmit={handleAuthSubmit}>
            {authMode === 'register' && (
              <div style={{ marginBottom: 12 }}>
                <label className="label">Full Name</label>
                <input
                  className="input"
                  required
                  minLength={2}
                  placeholder="Your name"
                  value={authForm.name}
                  onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                />
              </div>
            )}
            <div style={{ marginBottom: 12 }}>
              <label className="label">Email</label>
              <input
                className="input"
                type="email"
                required
                placeholder="you@example.com"
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
              />
            </div>
            <div style={{ marginBottom: 18 }}>
              <label className="label">Password</label>
              <input
                className="input"
                type="password"
                required
                minLength={6}
                placeholder="••••••••"
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              />
            </div>
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={authLoading}>
              {authLoading ? 'Please wait...' : authMode === 'register' ? 'Create User Account' : 'Sign In to Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredServices =
    categoryFilter === 'all' ? services : services.filter((s) => s.category === categoryFilter);
  const activeTokens = myTokens.filter((t) => t.status === 'active');

  return (
    <div>
      <header className="navbar">
        <div className="brand">
          <div className="brand-badge">P4</div>
          <span>PRISMATIX4</span>
          <span className="role-pill">{user.role}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>{user.email}</span>
          <button className="btn btn-secondary" onClick={handleLogout}>
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </header>

      <main className="container">
        <div className="tabs">
          <button className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>
            <LayoutDashboard size={16} /> Overview
          </button>
          <button className={`tab-btn ${activeTab === 'catalog' ? 'active' : ''}`} onClick={() => setActiveTab('catalog')}>
            <Box size={16} /> Products &amp; Apps ({services.length})
          </button>
          <button className={`tab-btn ${activeTab === 'subscriptions' ? 'active' : ''}`} onClick={() => setActiveTab('subscriptions')}>
            <KeyRound size={16} /> My Subscriptions &amp; Tokens ({activeTokens.length})
          </button>
          {user.role === 'owner' && (
            <button className={`tab-btn ${activeTab === 'owner' ? 'active' : ''}`} onClick={() => setActiveTab('owner')}>
              <Shield size={16} /> Owner Console
            </button>
          )}
          <button className={`tab-btn ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => setActiveTab('profile')}>
            <User size={16} /> Profile
          </button>
        </div>

        {activeTab === 'overview' && (
          <div>
            <div className="card" style={{ marginBottom: 20 }}>
              <h1 style={{ margin: '0 0 8px', fontSize: '1.5rem' }}>Welcome back, {user.name}</h1>
              <p style={{ margin: 0, color: 'var(--muted)' }}>
                Access all PRISMATIX4 applications, products, and services, verify your app account, pay securely via 5-minute UPI QR, and manage your active subscription tokens.
              </p>
            </div>

            <div className="grid-3">
              <div className="card">
                <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>Available Apps &amp; Services</div>
                <div style={{ fontSize: '2rem', fontWeight: 800, margin: '8px 0' }}>{services.length}</div>
                <button className="btn btn-primary" onClick={() => setActiveTab('catalog')}>
                  <Sparkles size={16} /> Explore Catalog
                </button>
              </div>
              <div className="card">
                <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>Active Subscription Tokens</div>
                <div style={{ fontSize: '2rem', fontWeight: 800, margin: '8px 0', color: '#6ee7b7' }}>{activeTokens.length}</div>
                <button className="btn btn-secondary" onClick={() => setActiveTab('subscriptions')}>
                  View My Tokens
                </button>
              </div>
              <div className="card">
                <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>Pending UPI Verifications</div>
                <div style={{ fontSize: '2rem', fontWeight: 800, margin: '8px 0', color: '#fcd34d' }}>
                  {myOrders.filter((o) => o.status === 'pending_verification').length}
                </div>
                <button className="btn btn-secondary" onClick={() => setActiveTab('subscriptions')}>
                  Check Order Status
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'catalog' && (
          <div>
            <div className="tabs" style={{ marginTop: 0 }}>
              {['all', 'application', 'product', 'service'].map((cat) => (
                <button
                  key={cat}
                  className={`tab-btn ${categoryFilter === cat ? 'active' : ''}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat === 'all' ? 'All' : `${cat[0].toUpperCase()}${cat.slice(1)}s`}
                </button>
              ))}
            </div>

            <div className="grid-3">
              {filteredServices.map((svc) => (
                <div key={svc.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <span className="role-pill">{svc.category}</span>
                    <h2 style={{ margin: '10px 0 6px', fontSize: '1.2rem' }}>{svc.name}</h2>
                    <p style={{ margin: '0 0 10px', color: '#cbd5e1', fontSize: '0.92rem' }}>{svc.tagline}</p>
                    <p style={{ margin: '0 0 16px', color: 'var(--muted)', fontSize: '0.85rem', lineHeight: 1.5 }}>
                      {svc.description}
                    </p>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginBottom: 10 }}>
                      {svc.plans.length} subscription plan(s) available
                    </div>
                    <button
                      className="btn btn-primary"
                      style={{ width: '100%' }}
                      disabled={svc.plans.length === 0}
                      onClick={() => setSelectedService(svc)}
                    >
                      Verify Account &amp; Subscribe
                    </button>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: '0.8rem' }}>
                      <a href={`/services/${svc.slug}/privacy`} style={{ color: '#a5b4fc' }}>Privacy Policy</a>
                      <a href={`/services/${svc.slug}/delete-account`} style={{ color: '#a5b4fc' }}>Account Deletion</a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'subscriptions' && (
          <div>
            <h2 style={{ marginTop: 0 }}>Active &amp; Past Subscription Tokens</h2>
            <div className="grid-2" style={{ marginBottom: 28 }}>
              {myTokens.length === 0 && <div className="card">You do not have any subscription tokens yet.</div>}
              {myTokens.map((t) => (
                <div key={t.id} className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{t.service_name}</strong>
                    <span className={`status-badge status-${t.status}`}>{t.status}</span>
                  </div>
                  <div style={{ color: 'var(--muted)', fontSize: '0.86rem', marginTop: 4 }}>
                    {t.plan_name} • Bound to {t.service_account_email}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      background: '#090f1d',
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      padding: '10px 12px',
                      margin: '12px 0',
                    }}
                  >
                    <span className="mono" style={{ fontWeight: 700, color: '#a5b4fc' }}>{t.token_code}</span>
                    <button className="btn btn-secondary" style={{ padding: '6px 10px' }} onClick={() => copyToken(t.token_code)}>
                      <Copy size={14} /> {copiedCode === t.token_code ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                    Valid until: <strong>{new Date(t.expires_at).toLocaleString()}</strong>
                  </div>
                </div>
              ))}
            </div>

            <h2>UPI Payment Orders</h2>
            <div className="grid-2">
              {myOrders.length === 0 && <div className="card">No payment orders yet.</div>}
              {myOrders.map((o) => (
                <div key={o.id} className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="mono">{o.order_ref}</span>
                    <span className={`status-badge status-${o.status}`}>{o.status.replace('_', ' ')}</span>
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <strong>{o.service_name}</strong> — {o.plan_name} (₹{o.amount_inr})
                  </div>
                  {o.utr_number && <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>UTR: <span className="mono">{o.utr_number}</span></div>}
                  {o.rejection_reason && <div style={{ fontSize: '0.85rem', color: '#fca5a5', marginTop: 4 }}>Reason: {o.rejection_reason}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'owner' && user.role === 'owner' && (
          <OwnerConsole token={token} services={services} onRefreshServices={() => refreshPortalData(token)} />
        )}

        {activeTab === 'profile' && (
          <div className="card" style={{ maxWidth: 520 }}>
            <h2 style={{ marginTop: 0 }}>Account Profile</h2>
            <p><strong>Name:</strong> {user.name}</p>
            <p><strong>Email:</strong> {user.email}</p>
            <p><strong>Role:</strong> <span className="role-pill">{user.role}</span></p>
          </div>
        )}
      </main>

      {selectedService && (
        <SubscriptionFlowModal
          service={selectedService}
          token={token}
          onClose={() => setSelectedService(null)}
          onOrderCompleted={() => refreshPortalData(token)}
        />
      )}
    </div>
  );
}
