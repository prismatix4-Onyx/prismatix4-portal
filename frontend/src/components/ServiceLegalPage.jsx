import React, { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest } from '../api';

export default function ServiceLegalPage({ slug, docType }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest(`/api/public/services/${encodeURIComponent(slug)}/legal`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [slug]);

  const isDeletion = docType === 'delete-account';

  return (
    <div className="portal-stage">
      <div className="container" style={{ maxWidth: 860 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <div className="brand-lockup" onClick={() => { window.location.href = '/'; }}>
            <div className="brand-monogram">PX4<span>.</span></div>
            <div className="brand-wordmark">PRISMATIX4</div>
          </div>
          <a href="/" className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            <ArrowLeft size={16} /> Back to Portal
          </a>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {!data && !error && <div className="card">Loading legal document...</div>}

        {data && (
          <div className="card animate-in">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <span className="role-pill">{data.service.category}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <a
                  href={`/services/${data.service.slug}/privacy`}
                  className={`btn ${!isDeletion ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ textDecoration: 'none', padding: '7px 14px', fontSize: '0.82rem' }}
                >
                  <ShieldCheck size={15} /> Privacy Policy
                </a>
                <a
                  href={`/services/${data.service.slug}/delete-account`}
                  className={`btn ${isDeletion ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ textDecoration: 'none', padding: '7px 14px', fontSize: '0.82rem' }}
                >
                  <Trash2 size={15} /> Account Deletion
                </a>
              </div>
            </div>

            <h1 className="serif-display" style={{ margin: '18px 0 4px', fontSize: '2.4rem' }}>
              {data.service.name} — <span className="bronze-accent">{isDeletion ? 'Account & Data Deletion' : 'Privacy Policy'}</span>
            </h1>
            <div style={{ color: 'var(--muted)', fontSize: '0.86rem', marginBottom: 22 }}>
              Published by {data.brand} • Effective Date: {data.effective_date}
            </div>

            {!isDeletion ? (
              <div>
                <p style={{ color: 'var(--muted)', lineHeight: 1.7 }}>{data.service.tagline}</p>
                {data.privacy_sections.map((sec, idx) => (
                  <div key={idx} style={{ marginTop: 20 }}>
                    <h2 style={{ fontSize: '1.05rem', marginBottom: 6 }}>{sec.title}</h2>
                    <p style={{ margin: 0, color: 'var(--muted)', lineHeight: 1.7 }}>{sec.body}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div>
                <p style={{ color: 'var(--muted)', lineHeight: 1.7 }}>
                  Users of <strong>{data.service.name}</strong> can permanently delete their account and all associated data using the steps below:
                </p>
                <ol style={{ paddingLeft: 20, color: 'var(--text)', lineHeight: 1.85 }}>
                  {data.deletion_steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
                <div className="alert alert-info" style={{ marginTop: 18 }}>
                  If you have already uninstalled the app, you may reinstall it, sign in, and use the in-app deletion option above, or contact PRISMATIX4 support via the developer email listed on Google Play.
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
