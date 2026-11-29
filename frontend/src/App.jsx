import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  Copy,
  Globe,
  Heart,
  Home,
  KeyRound,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Play,
  QrCode,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
  X,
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

  // Animated pre-site Splash Screen state
  const [splashPhase, setSplashPhase] = useState('visible'); // 'visible' | 'exit' | 'hidden'

  useEffect(() => {
    const tExit = setTimeout(() => setSplashPhase('exit'), 1150);
    const tHide = setTimeout(() => setSplashPhase('hidden'), 1700);
    return () => {
      clearTimeout(tExit);
      clearTimeout(tHide);
    };
  }, []);

  const [token, setToken] = useState(() => localStorage.getItem('px4_token') || '');
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('px4_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // Public & authenticated state
  const [services, setServices] = useState([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [myTokens, setMyTokens] = useState([]);
  const [myOrders, setMyOrders] = useState([]);

  // Navigation & smooth tab transition animation state
  const [activeNav, setActiveNav] = useState('home'); // home | applications | services | saved | about | community | tokens | owner
  const [tabTransitioning, setTabTransitioning] = useState(false);
  const [tabSweepKey, setTabSweepKey] = useState(0);
  const tabTimerRef = useRef(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [savedIds, setSavedIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('px4_saved_ids') || '[]');
    } catch {
      return [];
    }
  });

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [pendingServiceAfterAuth, setPendingServiceAfterAuth] = useState(null);

  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [selectedService, setSelectedService] = useState(null);
  const [copiedCode, setCopiedCode] = useState('');

  function switchTab(nextTab) {
    if (nextTab === activeNav) return;
    if (tabTimerRef.current) clearTimeout(tabTimerRef.current);
    setTabSweepKey((k) => k + 1);
    setTabTransitioning(true);
    tabTimerRef.current = setTimeout(() => {
      setActiveNav(nextTab);
      setTabTransitioning(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 190);
  }

  useEffect(() => {
    return () => {
      if (tabTimerRef.current) clearTimeout(tabTimerRef.current);
    };
  }, []);

  async function loadPublicServices(authToken = token) {
    setLoadingServices(true);
    try {
      const svcRes = await apiRequest('/api/services', { token: authToken || undefined });
      setServices(svcRes.services || []);
    } catch {
      // Keep UI graceful even if backend is waking up
    } finally {
      setLoadingServices(false);
    }
  }

  async function loadPrivateUserData(authToken = token) {
    if (!authToken) return;
    try {
      const [tokRes, ordRes] = await Promise.all([
        apiRequest('/api/my/tokens', { token: authToken }),
        apiRequest('/api/my/orders', { token: authToken }),
      ]);
      setMyTokens(tokRes.tokens || []);
      setMyOrders(ordRes.orders || []);
    } catch (e) {
      const msg = String(e.message).toLowerCase();
      if (msg.includes('expired') || msg.includes('invalid authentication')) {
        handleLogout();
      }
    }
  }

  useEffect(() => {
    loadPublicServices(token);
    if (token) {
      loadPrivateUserData(token);
    }
  }, [token]);

  function toggleSaved(id) {
    setSavedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      localStorage.setItem('px4_saved_ids', JSON.stringify(next));
      return next;
    });
  }

  function handleSelectSubscribe(svc) {
    if (!token || !user) {
      setPendingServiceAfterAuth(svc);
      setAuthMode('login');
      setAuthError('');
      setAuthModalOpen(true);
      return;
    }
    setSelectedService(svc);
  }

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
      setAuthModalOpen(false);
      setAuthForm({ name: '', email: '', password: '' });

      if (pendingServiceAfterAuth) {
        setSelectedService(pendingServiceAfterAuth);
        setPendingServiceAfterAuth(null);
      } else if (res.user.role === 'owner') {
        switchTab('owner');
      }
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
    setMyTokens([]);
    setMyOrders([]);
    if (activeNav === 'tokens' || activeNav === 'owner') {
      switchTab('home');
    }
  }

  function copyToken(code) {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(''), 2000);
  }

  const featuredService = services.length > 0 ? services[featuredIndex % services.length] : null;
  const activeTokens = myTokens.filter((t) => t.status === 'active');

  const catalogServices = services.filter((s) => {
    if (activeNav === 'applications' && s.category !== 'application') return false;
    if (activeNav === 'services' && s.category !== 'service' && s.category !== 'product') return false;
    if (activeNav === 'saved' && !savedIds.includes(s.id)) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.tagline.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
    );
  });

  const userInitials = user?.name
    ? user.name
        .replace(/[^a-zA-Z0-9 ]/g, ' ')
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 3)
        .toUpperCase() || 'PX4'
    : 'PX4';

  const shortUserLabel = user?.name ? user.name.split(/[@\s]/)[0] : '';

  return (
    <>
      {/* Animated Pre-Site Splash Screen */}
      {splashPhase !== 'hidden' && (
        <div className={`splash-overlay ${splashPhase === 'exit' ? 'splash-exit' : ''}`} aria-live="polite">
          <div className="splash-monogram-ring">
            <div className="splash-px4">
              PX4<span>.</span>
            </div>
          </div>
          <div className="splash-wordmark">PRISMATIX4</div>
          <div className="splash-tagline">Platforms That Inspire</div>
          <div className="splash-progress">
            <div className="splash-progress-fill" />
          </div>
        </div>
      )}

      {/* Smooth Tab Transition Progress Bar & Micro Indicator */}
      {tabSweepKey > 0 && <div key={tabSweepKey} className="tab-loader-bar" />}
      {tabTransitioning && (
        <div className="tab-spinner-pill">
          <span className="mini-spinner" />
          <span>Switching View</span>
        </div>
      )}

      <div className="portal-stage">
        {/* Top 3-Zone Editorial Navigation Bar */}
        <header className="editorial-topbar">
          <div className="brand-lockup" onClick={() => switchTab('home')}>
            <div className="brand-monogram">
              PX4<span>.</span>
            </div>
            <div className="brand-wordmark">PRISMATIX4</div>
          </div>

          <div className="nav-pill-wrap">
            <nav className="nav-pill-bar" aria-label="Primary Navigation">
              <button className={`nav-pill-item ${activeNav === 'home' ? 'active' : ''}`} onClick={() => switchTab('home')}>
                Home
              </button>
              <button className={`nav-pill-item ${activeNav === 'applications' ? 'active' : ''}`} onClick={() => switchTab('applications')}>
                Applications
              </button>
              <button className={`nav-pill-item ${activeNav === 'services' ? 'active' : ''}`} onClick={() => switchTab('services')}>
                Services
              </button>
              <button className={`nav-pill-item ${activeNav === 'about' ? 'active' : ''}`} onClick={() => switchTab('about')}>
                About
              </button>
              <button className={`nav-pill-item ${activeNav === 'community' ? 'active' : ''}`} onClick={() => switchTab('community')}>
                Community
              </button>
              {user && (
                <button className={`nav-pill-item ${activeNav === 'tokens' ? 'active' : ''}`} onClick={() => switchTab('tokens')}>
                  My Tokens ({activeTokens.length})
                </button>
              )}
              {user?.role === 'owner' && (
                <button className={`nav-pill-item ${activeNav === 'owner' ? 'active' : ''}`} onClick={() => switchTab('owner')}>
                  Owner Console
                </button>
              )}
            </nav>
          </div>

          <div className="topbar-actions">
            <button
              className="circle-icon-btn"
              title="Search Ecosystem"
              onClick={() => {
                setSearchOpen((v) => !v);
                if (activeNav === 'about' || activeNav === 'community' || activeNav === 'owner') {
                  switchTab('home');
                }
              }}
            >
              <Search size={17} />
            </button>

            {!user ? (
              <button
                className="cta-pill-btn"
                onClick={() => {
                  setPendingServiceAfterAuth(null);
                  setAuthMode('register');
                  setAuthError('');
                  setAuthModalOpen(true);
                }}
              >
                <span className="cta-pill-label">Join Community</span>
                <span className="cta-pill-arrow">
                  <ArrowRight size={15} />
                </span>
              </button>
            ) : (
              <>
                <button
                  className="cta-pill-btn"
                  title={user.name}
                  onClick={() => switchTab(user.role === 'owner' ? 'owner' : 'tokens')}
                >
                  <span className="cta-pill-label">{shortUserLabel}</span>
                  <span className="cta-pill-arrow">
                    <ArrowUpRight size={15} />
                  </span>
                </button>
                <button className="circle-icon-btn" title="Sign Out" onClick={handleLogout}>
                  <LogOut size={16} />
                </button>
              </>
            )}
          </div>
        </header>

        {/* Expandable Search Bar */}
        {searchOpen && (
          <div className="animate-in" style={{ maxWidth: 560, margin: '16px auto 0' }}>
            <input
              className="input"
              autoFocus
              style={{ borderRadius: 999, padding: '12px 20px' }}
              placeholder="Search PRISMATIX4 applications, AI systems, or cloud services..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}

        {/* Main Layout: Left Floating Vertical Dock + Dynamic Stage */}
        <div className="stage-layout">
          <aside className="side-dock" aria-label="Quick Dock">
            <button
              className={`dock-btn ${activeNav === 'home' ? 'active' : ''}`}
              title="Home Showcase"
              onClick={() => switchTab('home')}
            >
              <Home size={18} />
            </button>
            <button
              className={`dock-btn ${activeNav === 'applications' ? 'active' : ''}`}
              title="Explore Applications"
              onClick={() => switchTab('applications')}
            >
              <LayoutGrid size={18} />
            </button>
            <button
              className={`dock-btn ${activeNav === 'saved' ? 'active' : ''}`}
              title="Saved Favorites"
              onClick={() => switchTab('saved')}
            >
              <Heart size={18} />
              {savedIds.length > 0 && <span className="dock-badge">{savedIds.length}</span>}
            </button>
            <button
              className={`dock-btn ${activeNav === 'community' ? 'active' : ''}`}
              title="PRISMATIX4 Community"
              onClick={() => switchTab('community')}
            >
              <MessageSquare size={18} />
            </button>
            {user && (
              <button
                className={`dock-btn ${activeNav === 'tokens' ? 'active' : ''}`}
                title="My Subscription Tokens"
                onClick={() => switchTab('tokens')}
              >
                <KeyRound size={18} />
              </button>
            )}
            {user?.role === 'owner' && (
              <button
                className={`dock-btn ${activeNav === 'owner' ? 'active' : ''}`}
                title="Owner Console"
                onClick={() => switchTab('owner')}
              >
                <Shield size={18} />
              </button>
            )}

            <div className="dock-divider" />

            <div
              className="dock-avatar"
              title={user ? `${user.name} (${user.role})` : 'Guest Explorer — Click to Sign In'}
              style={{ cursor: 'pointer' }}
              onClick={() => {
                if (!user) {
                  setAuthMode('login');
                  setAuthModalOpen(true);
                } else {
                  switchTab('community');
                }
              }}
            >
              {userInitials}
            </div>

            <button className="dock-btn dock-guide-btn" title="How UPI Token Works" onClick={() => setGuideModalOpen(true)}>
              <Play size={16} />
            </button>
            <div className="dock-caption">How It<br />Works</div>
          </aside>

          <div className={tabTransitioning ? 'tab-switching-stage' : 'tab-ready-stage'} key={activeNav}>
            {/* HOME VIEW: Editorial Hero + Bento Row + Live Public Catalog */}
            {activeNav === 'home' && (
              <div className="animate-in">
                <section className="hero-showcase">
                  <div>
                    <div className="hero-kicker">APPLICATIONS &nbsp;—&nbsp; AI SYSTEMS &nbsp;—&nbsp; CLOUD SERVICES</div>
                    <h1 className="hero-title">
                      Platforms<br />
                      That <span className="bronze-accent">Inspire</span>
                    </h1>
                    <p className="hero-subtitle">
                      Explore every application and digital service crafted by PRISMATIX4—openly accessible to browse, with verified instant UPI activation when you are ready.
                    </p>
                    <div className="hero-cta-row">
                      <a href="#ecosystem-catalog" className="dark-solid-pill" style={{ textDecoration: 'none' }}>
                        <span>Explore Our Apps</span>
                        <ArrowRight size={16} />
                      </a>
                      <button className="play-trigger" onClick={() => setGuideModalOpen(true)}>
                        <span className="play-circle">
                          <Play size={15} style={{ marginLeft: 2 }} />
                        </span>
                        <span>How Activation Works</span>
                      </button>
                    </div>
                  </div>

                  <div className="hero-visual-card">
                    <div className="hero-traits">
                      INTELLIGENT<br />
                      VERIFIED<br />
                      FUNCTIONAL<br />
                      TIMELESS
                    </div>

                    <div className="pavilion-preview">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span className="role-pill">Live Ecosystem</span>
                        <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>PX4-CORE</span>
                      </div>
                      <div className="serif-display" style={{ fontSize: '1.55rem', color: 'var(--charcoal)', marginBottom: 4 }}>
                        Unified Subscription Architecture
                      </div>
                      <div style={{ fontSize: '0.84rem', color: 'var(--muted)', lineHeight: 1.5 }}>
                        Browse freely without signing in. Verify your app credentials, scan a 5-minute dynamic UPI QR, and unlock single-user tokens.
                      </div>
                    </div>
                  </div>
                </section>

                {/* Signature 3-Card Editorial Bento Row */}
                <section className="hero-bento-row">
                  {/* 1. Featured Project / App Carousel Card */}
                  <div className="featured-bento">
                    <div className="featured-thumb">
                      <span className="featured-tag">Featured App</span>
                      <div>
                        <div className="serif-display" style={{ fontSize: '1.35rem', lineHeight: 1.1, marginBottom: 10 }}>
                          {featuredService ? featuredService.name.split(' ')[0] : 'SARA'}
                        </div>
                        <div className="avatar-cluster">
                          <div className="mini-avatar">S</div>
                          <div className="mini-avatar" style={{ background: '#c9b39b' }}>A</div>
                          <div className="mini-avatar" style={{ background: '#fff' }}>+</div>
                        </div>
                      </div>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <h3 style={{ margin: 0, fontSize: '1.08rem' }}>
                          {featuredService ? featuredService.name : 'SARA AI Assistant'}
                        </h3>
                        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--muted)', flexShrink: 0 }}>
                          {services.length > 0
                            ? `${String((featuredIndex % services.length) + 1).padStart(2, '0')} / ${String(services.length).padStart(2, '0')}`
                            : '01 / 01'}
                        </span>
                      </div>
                      <p style={{ color: 'var(--muted)', fontSize: '0.84rem', lineHeight: 1.5, margin: '8px 0 12px' }}>
                        {featuredService
                          ? featuredService.tagline
                          : 'Voice-first AI assistant for reminders, calendar schedules, and scheduled calls.'}
                      </p>
                      {featuredService && (
                        <button
                          onClick={() => handleSelectSubscribe(featuredService)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            fontWeight: 700,
                            fontSize: '0.83rem',
                            color: 'var(--charcoal)',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          View Application <ArrowRight size={14} />
                        </button>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                        <div style={{ display: 'flex', gap: 5 }}>
                          {(services.length > 0 ? services : [{ id: 1 }]).map((s, idx) => (
                            <span
                              key={s.id}
                              style={{
                                width: idx === featuredIndex % Math.max(1, services.length) ? 18 : 8,
                                height: 3,
                                borderRadius: 99,
                                background: idx === featuredIndex % Math.max(1, services.length) ? 'var(--charcoal)' : 'rgba(34,32,30,0.2)',
                                transition: 'all 0.25s ease',
                              }}
                            />
                          ))}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            className="circle-icon-btn"
                            style={{ width: 32, height: 32 }}
                            onClick={() => setFeaturedIndex((i) => (i - 1 + Math.max(1, services.length)) % Math.max(1, services.length))}
                            aria-label="Previous featured service"
                          >
                            <ArrowLeft size={14} />
                          </button>
                          <button
                            className="circle-icon-btn"
                            style={{ width: 32, height: 32, background: 'var(--charcoal)', color: '#fff' }}
                            onClick={() => setFeaturedIndex((i) => (i + 1) % Math.max(1, services.length))}
                            aria-label="Next featured service"
                          >
                            <ArrowRight size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 2. Stats Bento Card */}
                  <div className="stats-bento">
                    <div className="stat-col">
                      <Building2 size={19} color="#7e5738" />
                      <div className="stat-value">{Math.max(1, services.length)}+</div>
                      <div className="stat-label">Live Releases</div>
                    </div>
                    <div className="stat-col">
                      <Users size={19} color="#7e5738" />
                      <div className="stat-value">5 Min</div>
                      <div className="stat-label">Instant UPI QR</div>
                    </div>
                    <div className="stat-col">
                      <Globe size={19} color="#7e5738" />
                      <div className="stat-value">1 : 1</div>
                      <div className="stat-label">Single-User Lock</div>
                    </div>
                  </div>

                  {/* 3. Dark Charcoal Community / Vision Card */}
                  <div
                    className="dark-cta-bento"
                    onClick={() => {
                      if (!user) {
                        setAuthMode('register');
                        setAuthModalOpen(true);
                      } else {
                        switchTab('tokens');
                      }
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div className="dock-avatar" style={{ width: 42, height: 42, border: '1px solid rgba(255,255,255,0.35)' }}>
                        PX4
                      </div>
                      <span className="cta-pill-arrow" style={{ width: 34, height: 34 }}>
                        <ArrowUpRight size={16} />
                      </span>
                    </div>
                    <div style={{ marginTop: 18 }}>
                      <div style={{ fontSize: '1.08rem', fontWeight: 600, lineHeight: 1.3 }}>
                        {user ? 'Manage Your Active Tokens' : 'Join Our Community'}
                      </div>
                      <p style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.68)', margin: '6px 0 14px', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                        {user
                          ? `Signed in as ${shortUserLabel}. View your verified keys and UPI orders.`
                          : 'Explore freely as a guest, or sign in whenever you wish to subscribe.'}
                      </p>
                      <div style={{ height: 3, background: 'rgba(255,255,255,0.16)', borderRadius: 99 }}>
                        <div style={{ width: '48%', height: '100%', background: '#d8b48e', borderRadius: 99 }} />
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* PUBLIC CATALOG SECTION (Shown on Home, Applications, Services, Saved) */}
            {['home', 'applications', 'services', 'saved'].includes(activeNav) && (
              <section id="ecosystem-catalog" className="animate-in">
                <div className="section-header">
                  <div>
                    <div className="hero-kicker" style={{ marginBottom: 6 }}>OPEN ECOSYSTEM DIRECTORY</div>
                    <h2 className="serif-display" style={{ fontSize: 'clamp(1.85rem, 3vw, 2.45rem)', margin: 0 }}>
                      {activeNav === 'saved'
                        ? 'Saved Favorites'
                        : activeNav === 'applications'
                          ? 'PRISMATIX4 Applications'
                          : activeNav === 'services'
                            ? 'Products & Cloud Services'
                            : 'Available Applications & Services'}
                    </h2>
                  </div>
                  {!user && (
                    <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                      Browsing in <strong>Open Guest Mode</strong> • No sign-in required to explore
                    </div>
                  )}
                </div>

                {loadingServices ? (
                  <div className="card" style={{ textAlign: 'center', padding: 42, color: 'var(--muted)' }}>
                    Loading PRISMATIX4 applications and services...
                  </div>
                ) : catalogServices.length === 0 ? (
                  <div className="card" style={{ textAlign: 'center', padding: 42, color: 'var(--muted)' }}>
                    {activeNav === 'saved'
                      ? 'You have not bookmarked any applications yet. Tap the heart icon on any card to save it.'
                      : 'No matching applications or services found.'}
                  </div>
                ) : (
                  <div className="pin-grid">
                    {catalogServices.map((svc, idx) => {
                      const minPrice = svc.plans.length > 0 ? Math.min(...svc.plans.map((p) => p.price_inr)) : null;
                      const isSaved = savedIds.includes(svc.id);
                      return (
                        <article
                          key={svc.id}
                          className="pin-card animate-in"
                          style={{ animationDelay: `${idx * 65}ms` }}
                        >
                          <div className={`pin-visual pin-visual-${svc.category || 'application'}`}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span className="featured-tag">{svc.category}</span>
                              <button
                                type="button"
                                className={`heart-btn ${isSaved ? 'saved' : ''}`}
                                onClick={() => toggleSaved(svc.id)}
                                aria-label="Save favorite"
                              >
                                <Heart size={15} fill={isSaved ? 'currentColor' : 'none'} />
                              </button>
                            </div>

                            <div style={{ marginTop: 22 }}>
                              <h3 className="serif-display" style={{ margin: '0 0 4px', fontSize: '1.75rem', fontWeight: 500 }}>
                                {svc.name}
                              </h3>
                              <div style={{ fontSize: '0.84rem', color: 'rgba(255,255,255,0.82)' }}>{svc.tagline}</div>
                            </div>
                          </div>

                          <div className="pin-body">
                            <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem', lineHeight: 1.6 }}>
                              {svc.description}
                            </p>

                            {svc.plans.length > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                {svc.plans.map((p) => (
                                  <span key={p.id} className="feature-chip">
                                    {p.billing_cycle === 'annual' ? 'Annual' : 'Monthly'} • ₹{p.price_inr} ({p.duration_days}d)
                                  </span>
                                ))}
                              </div>
                            )}

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 4, flexWrap: 'wrap' }}>
                              {minPrice !== null ? (
                                <div>
                                  <div style={{ fontSize: '0.72rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                                    Starting At
                                  </div>
                                  <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>₹{minPrice}</div>
                                </div>
                              ) : (
                                <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Coming soon</span>
                              )}

                              <button
                                className="cta-pill-btn"
                                disabled={svc.plans.length === 0}
                                onClick={() => handleSelectSubscribe(svc)}
                              >
                                <span>{user ? 'Verify & Subscribe' : 'Sign In to Subscribe'}</span>
                                <span className="cta-pill-arrow">
                                  <ArrowRight size={15} />
                                </span>
                              </button>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                              <a href={`/services/${svc.slug}/privacy`} style={{ color: 'var(--bronze)', fontWeight: 600, textDecoration: 'none' }}>
                                Privacy Policy
                              </a>
                              <a href={`/services/${svc.slug}/delete-account`} style={{ color: 'var(--bronze)', fontWeight: 600, textDecoration: 'none' }}>
                                Account Deletion
                              </a>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* ABOUT VIEW */}
            {activeNav === 'about' && (
              <section className="animate-in" style={{ maxWidth: 960 }}>
                <div className="hero-kicker">OUR PHILOSOPHY</div>
                <h2 className="serif-display" style={{ fontSize: 'clamp(2.2rem, 4vw, 3.1rem)', margin: '0 0 16px' }}>
                  Crafted Software With <span className="bronze-accent">Clarity &amp; Trust</span>
                </h2>
                <p style={{ color: 'var(--muted)', fontSize: '1rem', lineHeight: 1.75, marginBottom: 26 }}>
                  PRISMATIX4 (PX4) builds focused, intelligent applications—starting with SARA AI Personal Assistant—designed around privacy, clean design, and transparent ownership. Every application can be explored openly before you ever create a community account.
                </p>
                <div className="grid-3">
                  <div className="card">
                    <Sparkles size={22} color="#7e5738" />
                    <h3 style={{ margin: '12px 0 6px' }}>Open Exploration</h3>
                    <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem', lineHeight: 1.6 }}>
                      Inspect every product, subscription tier, and privacy commitment without forced login walls.
                    </p>
                  </div>
                  <div className="card">
                    <QrCode size={22} color="#7e5738" />
                    <h3 style={{ margin: '12px 0 6px' }}>5-Min Direct UPI QR</h3>
                    <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem', lineHeight: 1.6 }}>
                      Time-boxed dynamic QR codes pre-filled with exact subscription pricing and UTR verification.
                    </p>
                  </div>
                  <div className="card">
                    <ShieldCheck size={22} color="#7e5738" />
                    <h3 style={{ margin: '12px 0 6px' }}>1-User Bound Tokens</h3>
                    <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem', lineHeight: 1.6 }}>
                      Every issued PX4 token locks exclusively to your verified application credentials.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* COMMUNITY VIEW */}
            {activeNav === 'community' && (
              <section className="animate-in" style={{ maxWidth: 920 }}>
                <div className="hero-kicker">PRISMATIX4 COMMUNITY</div>
                <h2 className="serif-display" style={{ fontSize: 'clamp(2.1rem, 3.8vw, 2.9rem)', margin: '0 0 14px' }}>
                  One Account Across <span className="bronze-accent">Every Release</span>
                </h2>
                <p style={{ color: 'var(--muted)', fontSize: '0.98rem', lineHeight: 1.7, marginBottom: 24 }}>
                  Joining the PRISMATIX4 community lets you verify your app accounts, track UPI activations in real time, and manage all your monthly and annual license tokens in one place.
                </p>

                {!user ? (
                  <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                    <div>
                      <h3 style={{ margin: '0 0 4px' }}>Ready to join PRISMATIX4?</h3>
                      <div style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>Create a free community account or sign in to an existing one.</div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <button className="btn btn-secondary" onClick={() => { setAuthMode('login'); setAuthModalOpen(true); }}>
                        Sign In
                      </button>
                      <button className="cta-pill-btn" onClick={() => { setAuthMode('register'); setAuthModalOpen(true); }}>
                        <span>Create Account</span>
                        <span className="cta-pill-arrow"><ArrowRight size={15} /></span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                      <div>
                        <span className="role-pill">{user.role} member</span>
                        <h3 style={{ margin: '10px 0 4px', fontSize: '1.3rem', overflowWrap: 'anywhere' }}>{user.name}</h3>
                        <div style={{ color: 'var(--muted)', fontSize: '0.9rem', overflowWrap: 'anywhere' }}>{user.email}</div>
                      </div>
                      <button className="btn btn-primary" onClick={() => switchTab('tokens')}>
                        View My Tokens ({activeTokens.length})
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* MY TOKENS & ORDERS VIEW (Signed-in Users) */}
            {activeNav === 'tokens' && user && (
              <section className="animate-in">
                <div className="hero-kicker">SUBSCRIPTION VAULT</div>
                <h2 className="serif-display" style={{ fontSize: 'clamp(2rem, 3.5vw, 2.6rem)', margin: '0 0 20px' }}>
                  My Subscription <span className="bronze-accent">Tokens</span>
                </h2>
                <div className="grid-2" style={{ marginBottom: 32 }}>
                  {myTokens.length === 0 && (
                    <div className="card">You do not have any subscription tokens yet. Explore an application to subscribe.</div>
                  )}
                  {myTokens.map((t) => (
                    <div key={t.id} className="card card-interactive">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong>{t.service_name}</strong>
                        <span className={`status-badge status-${t.status}`}>{t.status}</span>
                      </div>
                      <div style={{ color: 'var(--muted)', fontSize: '0.86rem', marginTop: 6, overflowWrap: 'anywhere' }}>
                        {t.plan_name} • Bound to {t.service_account_email}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          flexWrap: 'wrap',
                          background: 'var(--surface-2)',
                          borderRadius: 14,
                          padding: '10px 14px',
                          margin: '14px 0',
                        }}
                      >
                        <span className="mono" style={{ fontWeight: 700, color: 'var(--charcoal)', wordBreak: 'break-all' }}>{t.token_code}</span>
                        <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.78rem' }} onClick={() => copyToken(t.token_code)}>
                          {copiedCode === t.token_code ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
                        </button>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                        Valid until: <strong>{new Date(t.expires_at).toLocaleString()}</strong>
                      </div>
                    </div>
                  ))}
                </div>

                <h3 className="serif-display" style={{ fontSize: '1.9rem', margin: '0 0 14px' }}>UPI Order History</h3>
                <div className="grid-2">
                  {myOrders.length === 0 && <div className="card">No payment orders yet.</div>}
                  {myOrders.map((o) => (
                    <div key={o.id} className="card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span className="mono">{o.order_ref}</span>
                        <span className={`status-badge status-${o.status}`}>{o.status.replace('_', ' ')}</span>
                      </div>
                      <div style={{ marginTop: 8 }}>
                        <strong>{o.service_name}</strong> — {o.plan_name} (₹{o.amount_inr})
                      </div>
                      {o.utr_number && <div style={{ fontSize: '0.84rem', color: 'var(--muted)', marginTop: 4 }}>UTR: <span className="mono">{o.utr_number}</span></div>}
                      {o.rejection_reason && <div style={{ fontSize: '0.84rem', color: 'var(--danger)', marginTop: 4 }}>Reason: {o.rejection_reason}</div>}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* OWNER CONSOLE VIEW */}
            {activeNav === 'owner' && user?.role === 'owner' && (
              <section className="animate-in">
                <div className="hero-kicker">ADMINISTRATION</div>
                <h2 className="serif-display" style={{ fontSize: 'clamp(2rem, 3.5vw, 2.6rem)', margin: '0 0 18px' }}>
                  PRISMATIX4 <span className="bronze-accent">Owner Console</span>
                </h2>
                <OwnerConsole
                  token={token}
                  services={services}
                  onRefreshServices={() => {
                    loadPublicServices(token);
                    loadPrivateUserData(token);
                  }}
                />
              </section>
            )}
          </div>
        </div>

        {/* COMMUNITY SIGN IN / REGISTER MODAL */}
        {authModalOpen && (
          <div className="modal-backdrop" onClick={() => setAuthModalOpen(false)}>
            <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div className="brand-lockup">
                  <div className="brand-monogram">PX4<span>.</span></div>
                  <div className="brand-wordmark">COMMUNITY</div>
                </div>
                <button className="circle-icon-btn" style={{ width: 36, height: 36 }} onClick={() => setAuthModalOpen(false)}>
                  <X size={16} />
                </button>
              </div>

              <h2 className="serif-display" style={{ fontSize: '2rem', margin: '4px 0 6px' }}>
                {authMode === 'register' ? 'Join Our Community' : 'Welcome Back'}
              </h2>
              <p style={{ color: 'var(--muted)', fontSize: '0.88rem', margin: '0 0 16px' }}>
                {pendingServiceAfterAuth
                  ? `Sign in to verify your ${pendingServiceAfterAuth.name} account and activate a subscription.`
                  : 'Sign in or create an account to manage subscriptions and tokens.'}
              </p>

              <div className="nav-pill-bar" style={{ display: 'flex', width: '100%', marginBottom: 18 }}>
                <button
                  type="button"
                  className={`nav-pill-item ${authMode === 'login' ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => { setAuthMode('login'); setAuthError(''); }}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className={`nav-pill-item ${authMode === 'register' ? 'active' : ''}`}
                  style={{ flex: 1 }}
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
                <button className="cta-pill-btn" style={{ width: '100%', justifyContent: 'space-between' }} disabled={authLoading}>
                  <span>{authLoading ? 'Please wait...' : authMode === 'register' ? 'Create Community Account' : 'Sign In to PRISMATIX4'}</span>
                  <span className="cta-pill-arrow"><ArrowRight size={16} /></span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* HOW IT WORKS WALKTHROUGH MODAL */}
        {guideModalOpen && (
          <div className="modal-backdrop" onClick={() => setGuideModalOpen(false)}>
            <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="role-pill">Activation Guide</span>
                <button className="circle-icon-btn" style={{ width: 36, height: 36 }} onClick={() => setGuideModalOpen(false)}>
                  <X size={16} />
                </button>
              </div>
              <h2 className="serif-display" style={{ fontSize: '2.1rem', margin: '10px 0 14px' }}>
                How PRISMATIX4 <span className="bronze-accent">Activation Works</span>
              </h2>
              <ol style={{ paddingLeft: 20, color: 'var(--muted)', lineHeight: 1.85, fontSize: '0.92rem' }}>
                <li><strong>Explore Openly:</strong> Browse all PRISMATIX4 apps and subscription tiers without signing in.</li>
                <li><strong>Verify App Credentials:</strong> Sign in to the community and verify the exact login you use inside the target app (e.g., SARA).</li>
                <li><strong>5-Minute Dynamic UPI QR:</strong> Scan the generated QR (pre-loaded with PRISMATIX4 receiver VPA &amp; INR amount) and submit your 12-digit UTR.</li>
                <li><strong>1-User Token Activation:</strong> Once approved, copy your <span className="mono">PX4-...</span> token and paste it into the app to unlock Pro until expiry.</li>
              </ol>
              <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} onClick={() => setGuideModalOpen(false)}>
                Got It
              </button>
            </div>
          </div>
        )}

        {/* 3-STEP SUBSCRIPTION & UPI QR MODAL */}
        {selectedService && token && (
          <SubscriptionFlowModal
            service={selectedService}
            token={token}
            onClose={() => setSelectedService(null)}
            onOrderCompleted={() => loadPrivateUserData(token)}
          />
        )}
      </div>
    </>
  );
}
