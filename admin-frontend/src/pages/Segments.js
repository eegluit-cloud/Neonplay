import { useTranslation } from 'react-i18next';
import { LITERAL } from '../i18n';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getSegments, deleteSegment } from '../services/api';

const FIELD_LABELS = {
  deposit_amount: 'Deposit Amount',
  deposit_count: 'Deposit Count',
  withdraw_amount: 'Withdraw Amount',
  withdraw_count: 'Withdraw Count',
  wagering_amount: 'Wagering Amount',
  wagering_count: 'Wagering Count',
  win_amount: 'Win Amount',
  players_status: 'Players Status',
  signup: 'Signup',
  age: 'Age',
  gender: 'Gender',
  gross_gaming_revenue: 'Gross Gaming Revenue',
  last_login: 'Last Login',
};

const Segments = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [segments, setSegments] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const r = await getSegments({ limit: 100 });
      setSegments(r.segments || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (seg) => {
    if (seg.bonusCount > 0) {
      alert(`Cannot delete "${seg.name}" — it is linked to ${seg.bonusCount} bonus(es).`);
      return;
    }
    if (!window.confirm(`Delete segment "${seg.name}"?`)) return;
    try {
      await deleteSegment(seg.id);
      load();
    } catch (err) {
      alert(err.message || t('segments.failedToDelete'));
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
        <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: '700' }}>{t('segments.title')}</h2>
        <button className="btn btn-primary" onClick={() => navigate('/segments/new')}>
          {t('segments.createSegment2')}
        </button>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center' }}>
            <div className="spinner" />
          </div>
        ) : segments.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--gray)' }}>
            {t('segments.noSegmentsYetCreateOne')}
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t('segments.name')}</th>
                <th>{t('segments.comment')}</th>
                <th>{t('segments.conditions')}</th>
                <th>{t('segments.bonuses')}</th>
                <th>{t('segments.status')}</th>
                <th>{t('segments.created')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {segments.map(seg => (
                <tr key={seg.id}>
                  <td style={{ fontWeight: 600 }}>{seg.name}</td>
                  <td style={{ color: 'var(--gray)', fontSize: '0.85rem' }}>{seg.comment || '—'}</td>
                  <td>
                    {Array.isArray(seg.conditions) && seg.conditions.map((c, i) => (
                      <span key={i} style={{
                        display: 'inline-block',
                        background: '#e8f0fe', color: '#1a56db',
                        borderRadius: '4px', padding: '2px 7px',
                        fontSize: '0.75rem', marginRight: '4px', marginBottom: '2px'
                      }}>
                        {t(FIELD_LABELS[c.field] || c.field, LITERAL)} {c.operator} {c.value}{c.value2 ? ` — ${c.value2}` : ''}
                      </span>
                    ))}
                  </td>
                  <td>{seg.bonusCount}</td>
                  <td>
                    <span className={`badge badge-${seg.isActive ? 'success' : 'secondary'}`}>
                      {seg.isActive ? t('segments.active') : t('segments.inactive')}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.83rem', color: 'var(--gray)' }}>
                    {new Date(seg.createdAt).toLocaleDateString()}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/segments/${seg.id}`)}>
                        {t('segments.edit')}
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDelete(seg)}>
                        {t('segments.delete')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default Segments;
