import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { createBonus, uploadImage, getSegments } from '../services/api';

const hint = { fontSize: '0.72rem', color: 'var(--gray)', marginTop: '3px', lineHeight: '1.4' };

const BonusCreate = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: '', code: '', type: 'deposit',
    amount: '', percentage: '',
    bonusValueType: 'fixed',
    wageringReq: '30',
    minDeposit: '', maxBonusCap: '',
    isAutoCredit: false, isStackable: false,
    expiryDays: '30',
    userSegment: 'all',
    countryRestrictions: '',
    description: '', terms: '', imageUrl: '',
    segmentId: '',
  });
  const [segments, setSegments] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getSegments({ active: 'true', limit: 200 }).then(r => setSegments(r.segments || [])).catch(() => {});
  }, []);

  const set = (key, val) => setFormData(f => ({ ...f, [key]: val }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const r = await createBonus({
        name: formData.name,
        code: formData.code,
        type: formData.type,
        amount: formData.amount ? parseFloat(formData.amount) : 0,
        percentage: formData.percentage ? parseInt(formData.percentage) : 0,
        bonusValueType: formData.bonusValueType,
        wageringReq: parseInt(formData.wageringReq) || 1,
        minDeposit: formData.minDeposit ? parseFloat(formData.minDeposit) : 0,
        maxBonusCap: formData.maxBonusCap ? parseFloat(formData.maxBonusCap) : null,
        isAutoCredit: formData.isAutoCredit,
        isStackable: formData.isStackable,
        expiryDays: formData.expiryDays ? parseInt(formData.expiryDays) : null,
        userSegment: formData.userSegment !== 'all' ? formData.userSegment : null,
        segmentId: formData.segmentId || null,
        countryRestrictions: formData.countryRestrictions
          ? formData.countryRestrictions.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
          : [],
        description: formData.description,
        terms: formData.terms,
        imageUrl: formData.imageUrl,
      });
      if (r.bonusId) {
        navigate(`/bonuses/${r.bonusId}`);
      } else {
        navigate('/bonuses');
      }
    } catch (err) {
      alert('Failed to create bonus: ' + (err.message || t('bonusCreate.unknownError')));
      setSubmitting(false);
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const r = await uploadImage(file);
      set('imageUrl', r.imageUrl);
    } catch { alert(t('bonusCreate.failedToUploadImage')); }
  };

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '24px' }}>
        <button className="btn btn-secondary" onClick={() => navigate('/bonuses')}>{t('bonuses.backToBonuses')}</button>
        <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: '700' }}>{t('bonuses.createBonus')}</h2>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">{t('bonuses.bonusDetails')}</h3>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--gray)' }}>
            {t('bonusCreate.afterCreatingYouLlBe')}
          </p>
        </div>

        <form onSubmit={handleSubmit}>

          <div className="grid grid-2 gap-2">
            <div className="form-group">
              <label className="form-label">{t('bonuses.nameLabel')} *</label>
              <input type="text" className="form-input" value={formData.name}
                onChange={e => set('name', e.target.value)} required placeholder={t('bonusCreate.eGWelcomeDepositBonus')} />
              <div style={hint}>{t('bonusCreate.internalNameShownInThe')}</div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('bonuses.codeOptional')}</label>
              <input type="text" className="form-input" value={formData.code}
                onChange={e => set('code', e.target.value.toUpperCase())} placeholder={t('bonusCreate.eGWelcome50')} />
              <div style={hint}>{t('bonusCreate.playersEnterThisPromoCode')}</div>
            </div>
          </div>

          <div className="grid grid-2 gap-2">
            <div className="form-group">
              <label className="form-label">{t('bonuses.typeLabel')} *</label>
              <select className="form-select" value={formData.type} onChange={e => set('type', e.target.value)}>
                <option value="deposit">{t('bonusCreate.depositBonusTriggeredOnDeposit')}</option>
                <option value="joining">{t('bonusCreate.joiningWelcomeGivenOnRegistration')}</option>
                <option value="birthday">{t('bonusCreate.birthdayBonusGivenOnPlayer')}</option>
                <option value="reload">{t('bonusCreate.reloadBonusForReturningDepositors')}</option>
                <option value="losing">{t('bonusCreate.cashbackLosingRefundOnNet')}</option>
                <option value="custom">{t('bonusCreate.customManuallyAssigned')}</option>
              </select>
              <div style={hint}>{t('bonusCreate.determinesWhenAndHowThe')}</div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('bonuses.bonusValueType')}</label>
              <select className="form-select" value={formData.bonusValueType} onChange={e => set('bonusValueType', e.target.value)}>
                <option value="fixed">{t('bonusCreate.fixedAmountPlayerAlwaysGets')}</option>
                <option value="percentage">{t('bonusCreate.percentagePlayerGetsOfTheir')}</option>
              </select>
              <div style={hint}>{t('bonusCreate.fixedGivesAFlatAmount')}</div>
            </div>
          </div>

          <div className="grid grid-3 gap-2">
            <div className="form-group">
              <label className="form-label">{t('bonuses.fixedAmountUsdc')}</label>
              <input type="number" step="0.01" min="0" className="form-input" value={formData.amount}
                onChange={e => set('amount', e.target.value)} placeholder="e.g. 50" />
              <div style={hint}>{t('bonusCreate.flatBonusCreditedToThe')}</div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('bonuses.percentageBonus')}</label>
              <input type="number" step="1" min="0" max="1000" className="form-input" value={formData.percentage}
                onChange={e => set('percentage', e.target.value)} placeholder="e.g. 100" />
              <div style={hint}>{t('bonusCreate.n100100MatchPlayerDeposits')}</div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('bonuses.maxBonusCapLabel')}</label>
              <input type="number" step="0.01" min="0" className="form-input" value={formData.maxBonusCap}
                onChange={e => set('maxBonusCap', e.target.value)} placeholder={t('bonusCreate.noCap')} />
              <div style={hint}>{t('bonusCreate.limitsTheMaximumBonusA')}</div>
            </div>
          </div>

          <div className="grid grid-3 gap-2">
            <div className="form-group">
              <label className="form-label">{t('bonuses.wageringRequirement')} *</label>
              <input type="number" step="1" min="0" className="form-input" value={formData.wageringReq}
                onChange={e => set('wageringReq', e.target.value)} required />
              <div style={hint}>{t('bonusCreate.playerMustWagerThisMany')}</div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('bonuses.minDeposit')}</label>
              <input type="number" step="0.01" min="0" className="form-input" value={formData.minDeposit}
                onChange={e => set('minDeposit', e.target.value)} placeholder={t('bonusCreate.noMinimum')} />
              <div style={hint}>{t('bonusCreate.playerSDepositMustBe')}</div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('bonuses.expiryDays')}</label>
              <input type="number" step="1" min="1" className="form-input" value={formData.expiryDays}
                onChange={e => set('expiryDays', e.target.value)} placeholder={t('bonusCreate.neverExpires')} />
              <div style={hint}>{t('bonusCreate.bonusExpiresThisManyDays')}</div>
            </div>
          </div>

          <div className="grid grid-2 gap-2">
            <div className="form-group">
              <label className="form-label">{t('bonuses.targetSegment')}</label>
              <select className="form-select" value={formData.segmentId} onChange={e => set('segmentId', e.target.value)}>
                <option value="">{t('bonuses.allPlayersNoSegment')}</option>
                {segments.map(s => (
                  <option key={s.id} value={s.id}>{s.name}{s.comment ? ` — ${s.comment}` : ''}</option>
                ))}
              </select>
              <div style={hint}>
                {t('bonusCreate.restrictThisBonusToPlayers')}{' '}
                <span
                  style={{ color: 'var(--primary)', cursor: 'pointer', textDecoration: 'underline' }}
                  onClick={() => window.open(`${process.env.PUBLIC_URL || ''}/segments/new`, '_blank')}
                >
                  {t('bonusCreate.createASegment')}
                </span>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('bonuses.countryRestrictions')}</label>
              <input type="text" className="form-input" value={formData.countryRestrictions}
                onChange={e => set('countryRestrictions', e.target.value)} placeholder={t('bonusCreate.eGUsGbCa')} />
              <div style={hint}>{t('bonusCreate.commaSeparatedIsoCountryCodes')}</div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '32px', margin: '4px 0 20px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
              <input type="checkbox" checked={formData.isAutoCredit} onChange={e => set('isAutoCredit', e.target.checked)} />
              <div>
                <strong>{t('bonuses.autoCredit')}</strong>
                <div style={hint}>{t('bonusCreate.automaticallyCreditTheBonusWhen')}</div>
              </div>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
              <input type="checkbox" checked={formData.isStackable} onChange={e => set('isStackable', e.target.checked)} />
              <div>
                <strong>{t('bonuses.stackable')}</strong>
                <div style={hint}>{t('bonusCreate.allowThisBonusToBe')}</div>
              </div>
            </label>
          </div>

          <div className="grid grid-2 gap-2">
            <div className="form-group">
              <label className="form-label">{t('bonuses.descriptionLabel')}</label>
              <textarea className="form-input" rows="3" value={formData.description}
                onChange={e => set('description', e.target.value)} placeholder={t('bonusCreate.shortSummaryShownToPlayers')} />
              <div style={hint}>{t('bonusCreate.shownToPlayersInThe')}</div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('bonuses.terms')}</label>
              <textarea className="form-input" rows="3" value={formData.terms}
                onChange={e => set('terms', e.target.value)} placeholder={t('bonusCreate.fullTAndCText')} />
              <div style={hint}>{t('bonusCreate.fullLegalTermsForThis')}</div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">{t('bonuses.promotionImage')}</label>
            <input type="file" className="form-input" accept="image/*" onChange={handleImageUpload} />
            <div style={hint}>{t('bonusCreate.bannerImageShownOnThe')}</div>
            {formData.imageUrl && (
              <img
                src={formData.imageUrl.startsWith('http') ? formData.imageUrl : `http://localhost:8002${formData.imageUrl}`}
                alt={t('bonusCreate.preview')}
                style={{ marginTop: '10px', maxWidth: '320px', maxHeight: '160px', borderRadius: '8px', objectFit: 'contain' }}
              />
            )}
          </div>

          <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', paddingTop: '16px', borderTop: '1px solid #e5e7eb', marginTop: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/bonuses')}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ minWidth: '200px' }}>
              {submitting ? t('bonuses.creating') : t('bonuses.createBonusBtn')}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};

export default BonusCreate;
