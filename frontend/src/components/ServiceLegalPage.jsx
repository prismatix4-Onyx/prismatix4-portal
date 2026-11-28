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
    <div className="container" style={{ maxWidth: 820, paddingTop: 40 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div className="brand">
          <div className="brand-badge">P4</div>
          <span>PRISMATIX4</span>
        </div>
        <a href="/" className="btn btn-secondary" style={{ textDecoration: 'none' }}>
          <ArrowLeft size={16} /> Back to Portal
        </a>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {!data && !error && <div className="card">Loading legal document...</div>}

      {data && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <span className="role-pill">{data.service.category}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <a
                href={`/services/${data.service.slug}/privacy`}
                className={`btn ${!isDeletion ? 'btn-primary' : 'btn-secondary'}`}
                style={{ textDecoration: 'none', padding: '6px 12px', fontSize: '0.85rem' }}
              >
                <ShieldCheck size={15} /> Privacy Policy
              </a>
              <a
                href={`/services/${data.service.slug}/delete-account`}
                className={`btn ${isDeletion ? 'btn-primary' : 'btn-secondary'}`}
                style={{ textDecoration: 'none', padding: '6px 12px', fontSize: '0.85rem' }}
              >
                <Trash2 size={15} /> Account Deletion
              </a>
            </div>
          </div>

          <h1 style={{ margin: '16px 0 4px', fontSize: '1.6rem' }}>
            {data.service.name} — {isDeletion ? 'Account & Data Deletion' : 'Privacy Policy'}
          </h1>
          <div style={{ color: 'var(--muted)', fontSize: '0.88rem', marginBottom: 22 }}>
            Published by {data.brand} • Effective Date: {data.effective_date}
          </div>

          {!isDeletion ? (
            <div>
              <p style={{ color: '#cbd5e1', lineHeight: 1.65 }}>{data.service.tagline}</p>
              {data.privacy_sections.map((sec, idx) => (
                <div key={idx} style={{ marginTop: 20 }}>
                  <h2 style={{ fontSize: '1.08rem', marginBottom: 6 }}>{sec.title}</h2>
                  <p style={{ margin: 0, color: '#cbd5e1', lineHeight: 1.65 }}>{sec.body}</p>
                </div>
              ))}
            </div>
          ) : (
            <div>
              <p style={{ color: '#cbd5e1', lineHeight: 1.65 }}>
                Users of <strong>{data.service.name}</strong> can permanently delete their account and all associated data using the steps below:
              </p>
              <ol style={{ paddingLeft: 20, color: '#cbd5e1', lineHeight: 1.8 }}>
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
  );
}
