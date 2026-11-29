import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Box,
  Check,
  Copy,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  QrCode,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  User,
  Zap,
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

  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState('catalog');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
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
      setActiveTab(res.user.role === 'owner' ? 'owner' : 'catalog');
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
      <div className="auth-shell animate-in">
        <div>
          <div className="hero-pill" style={{ marginBottom: 18 }}>
            <Sparkles size={15} /> PRISMATIX4 Ecosystem Portal
          </div>
          <h1 className="hero-gradient-text" style={{ fontSize: 'clamp(2rem, 4vw, 3rem)', lineHeight: 1.12, margin: '0 0 16px' }}>
            Discover Apps, Verify Access &amp; Unlock Pro in Seconds.
          </h1>
          <p style={{ color: 'var(--muted)', fontSize: '1.05rem', lineHeight: 1.65, marginBottom: 26, maxWidth: 520 }}>
            One unified workspace for all PRISMATIX4 applications, products, and services. Verify your app account, scan a 5-minute UPI QR, and receive single-user subscription tokens.
          </p>

          <div className="grid-2" style={{ gap: 12, maxWidth: 520 }}>
            <div className="card card-interactive" style={{ padding: 16 }}>
              <QrCode size={22} color="#22d3ee" />
              <div style={{ fontWeight: 700, marginTop: 10 }}>5-Min Dynamic UPI QR</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 4 }}>
                Auto-embedded receiver VPA &amp; exact INR amount.
              </div>
            </div>
            <div className="card card-interactive" style={{ padding: 16 }}>
              <Lock size={22} color="#a5b4fc" />
              <div style={{ fontWeight: 700, marginTop: 10 }}>1-User Token Lock</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 4 }}>
                Bound to your verified app credentials &amp; UID.
              </div>
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: 28 }}>
          <div className="brand" style={{ marginBottom: 18 }}>
            <div className="brand-badge">P4</div>
            <div>
              <div>PRISMATIX4</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--muted)', fontWeight: 500 }}>
                Portal Authentication
              </div>
            </div>
          </div>

          <div className="tabs" style={{ margin: '10px 0 18px' }}>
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
              <label className="label">Email Address</label>
              <input
                className="input"
                type="email"
                required
                placeholder="you@example.com"
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
              />
            </div>
            <div style={{ marginBottom: 20 }}>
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
            <button className="btn btn-primary" style={{ width: '100%', padding: '12px 18px' }} disabled={authLoading}>
              {authLoading ? 'Authenticating...' : authMode === 'register' ? 'Create User Account' : 'Sign In to Portal'}
              <ArrowRight size={16} />
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredServices = services.filter((s) => {
    const matchesCat = categoryFilter === 'all' || s.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.tagline.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const activeTokens = myTokens.filter((t) => t.status === 'active');
  const pendingCount = myOrders.filter((o) => o.status === 'pending_verification').length;

  return (
    <div>
      <header className="navbar">
        <div className="brand">
          <div className="brand-badge">P4</div>
          <span>PRISMATIX4</span>
          <span className="role-pill">{user.role}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>{user.email}</span>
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
            <Box size={16} /> Explore Apps &amp; Services ({services.length})
          </button>
          <button className={`tab-btn ${activeTab === 'subscriptions' ? 'active' : ''}`} onClick={() => setActiveTab('subscriptions')}>
            <KeyRound size={16} /> My Tokens ({activeTokens.length})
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
          <div className="animate-in">
            <div className="card" style={{ marginBottom: 22, background: 'linear-gradient(135deg, rgba(99,102,241,0.18), rgba(15,23,42,0.85))' }}>
              <div className="hero-pill" style={{ marginBottom: 12 }}>
                <Zap size={14} /> PRISMATIX4 Command Hub
              </div>
              <h1 style={{ margin: '0 0 8px', fontSize: '1.65rem' }}>Welcome back, {user.name}</h1>
              <p style={{ margin: 0, color: '#cbd5e1', maxWidth: 680, lineHeight: 1.6 }}>
                Browse PRISMATIX4 applications, verify your service credentials, complete instant 5-minute UPI QR checkout, and manage your active subscription tokens.
              </p>
            </div>

            <div className="grid-3">
              <div className="card card-interactive">
                <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>Available Apps &amp; Services</div>
                <div style={{ fontSize: '2.2rem', fontWeight: 800, margin: '8px 0' }}>{services.length}</div>
                <button className="btn btn-primary" onClick={() => setActiveTab('catalog')}>
                  <Sparkles size={16} /> Explore Catalog
                </button>
              </div>
              <div className="card card-interactive">
                <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>Active Subscription Tokens</div>
                <div style={{ fontSize: '2.2rem', fontWeight: 800, margin: '8px 0', color: '#6ee7b7' }}>{activeTokens.length}</div>
                <button className="btn btn-secondary" onClick={() => setActiveTab('subscriptions')}>
                  Manage Tokens
                </button>
              </div>
              <div className="card card-interactive">
                <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>Pending UPI Verifications</div>
                <div style={{ fontSize: '2.2rem', fontWeight: 800, margin: '8px 0', color: '#fcd34d' }}>{pendingCount}</div>
                <button className="btn btn-secondary" onClick={() => setActiveTab('subscriptions')}>
                  Track Orders
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'catalog' && (
          <div className="animate-in">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 }}>
              <div className="tabs" style={{ margin: 0 }}>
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

              <div className="search-wrap">
                <Search size={16} className="search-icon" />
                <input
                  className="input search-input"
                  placeholder="Search apps, products, services..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {filteredServices.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
                No matching applications or services found.
              </div>
            ) : (
              <div className="pin-grid">
                {filteredServices.map((svc, idx) => {
                  const bannerClass =
                    svc.category === 'product'
                      ? 'pin-banner-product'
                      : svc.category === 'service'
                        ? 'pin-banner-service'
                        : 'pin-banner-app';
                  const minPrice = svc.plans.length > 0 ? Math.min(...svc.plans.map((p) => p.price_inr)) : null;

                  return (
                    <div
                      key={svc.id}
                      className="pin-card animate-in"
                      style={{ animationDelay: `${idx * 60}ms` }}
                    >
                      <div className={`pin-banner ${bannerClass}`}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span className="role-pill">{svc.category}</span>
                          {minPrice !== null && (
                            <span className="shimmer-badge">From ₹{minPrice}</span>
                          )}
                        </div>
                        <h2 style={{ margin: '14px 0 6px', fontSize: '1.28rem' }}>{svc.name}</h2>
                        <p style={{ margin: 0, color: '#e2e8f0', fontSize: '0.9rem', lineHeight: 1.45 }}>
                          {svc.tagline}
                        </p>
                      </div>

                      <div className="pin-body">
                        <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.87rem', lineHeight: 1.55 }}>
                          {svc.description}
                        </p>

                        {svc.plans.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {svc.plans.map((p) => (
                              <span key={p.id} className="feature-chip">
                                {p.billing_cycle === 'annual' ? 'Annual' : 'Monthly'} • ₹{p.price_inr}
                              </span>
                            ))}
                          </div>
                        )}

                        <button
                          className="btn btn-primary"
                          style={{ width: '100%' }}
                          disabled={svc.plans.length === 0}
                          onClick={() => setSelectedService(svc)}
                        >
                          <ShieldCheck size={16} /> Verify &amp; Subscribe
                        </button>

                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', paddingTop: 4, borderTop: '1px solid var(--border)' }}>
                          <a href={`/services/${svc.slug}/privacy`} style={{ color: '#a5b4fc', textDecoration: 'none' }}>
                            Privacy Policy
                          </a>
                          <a href={`/services/${svc.slug}/delete-account`} style={{ color: '#a5b4fc', textDecoration: 'none' }}>
                            Account Deletion
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'subscriptions' && (
          <div className="animate-in">
            <h2 style={{ marginTop: 0 }}>Active &amp; Past Subscription Tokens</h2>
            <div className="grid-2" style={{ marginBottom: 30 }}>
              {myTokens.length === 0 && <div className="card">You do not have any subscription tokens yet.</div>}
              {myTokens.map((t) => (
                <div key={t.id} className="card card-interactive">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{t.service_name}</strong>
                    <span className={`status-badge status-${t.status}`}>
                      {t.status === 'active' && <span className="pulse-dot" />}
                      {t.status}
                    </span>
                  </div>
                  <div style={{ color: 'var(--muted)', fontSize: '0.86rem', marginTop: 6 }}>
                    {t.plan_name} • Bound to {t.service_account_email}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      background: 'rgba(5, 8, 17, 0.85)',
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      padding: '10px 14px',
                      margin: '14px 0',
                    }}
                  >
                    <span className="mono" style={{ fontWeight: 700, color: '#a5b4fc' }}>{t.token_code}</span>
                    <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={() => copyToken(t.token_code)}>
                      {copiedCode === t.token_code ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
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
                    <span className={`status-badge status-${o.status}`}>
                      {o.status === 'pending_verification' && <span className="pulse-dot" />}
                      {o.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <strong>{o.service_name}</strong> — {o.plan_name} (₹{o.amount_inr})
                  </div>
                  {o.utr_number && <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: 4 }}>UTR: <span className="mono">{o.utr_number}</span></div>}
                  {o.rejection_reason && <div style={{ fontSize: '0.85rem', color: '#fca5a5', marginTop: 4 }}>Reason: {o.rejection_reason}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'owner' && user.role === 'owner' && (
          <div className="animate-in">
            <OwnerConsole token={token} services={services} onRefreshServices={() => refreshPortalData(token)} />
          </div>
        )}

        {activeTab === 'profile' && (
          <div className="card animate-in" style={{ maxWidth: 520 }}>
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
