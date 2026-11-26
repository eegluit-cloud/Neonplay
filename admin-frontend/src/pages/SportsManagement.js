import React, { useState, useEffect, useCallback } from 'react';
import {
  getSportsList, createSport, updateSportEntry, deleteSportEntry,
  getLeaguesList, createLeagueEntry, updateLeagueEntry, deleteLeagueEntry,
  getTeamsList, createTeamEntry,
  getMatchesList, getMatchDetail, createMatchEntry, updateMatchEntry, deleteMatchEntry,
  settleMatchEntry, voidMatchEntry,
  createMarketEntry, updateMarketEntry, deleteMarketEntry,
  createOddEntry, updateOddEntry, deleteOddEntry,
  getSportsBets, overrideSettleSportsBet
} from '../services/api';

import { useTranslation } from 'react-i18next';
const slugify = (s) => (s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

const StatusBadge = ({ status }) => {
  const tone = {
    active: 'success', inactive: 'danger',
    upcoming: 'info', live: 'success', finished: 'secondary', cancelled: 'danger', postponed: 'warning',
    pending: 'warning', won: 'success', lost: 'danger', void: 'secondary', cashout: 'info'
  }[status] || 'secondary';
  return <span className={`badge badge-${tone}`}>{status}</span>;
};

const SportsManagement = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('matches');
  const [error, setError] = useState(null);

  const [sports, setSports] = useState([]);
  const [leagues, setLeagues] = useState([]);
  const [teams, setTeams] = useState([]);

  const loadCoreData = useCallback(async () => {
    try {
      const [s, l, tm] = await Promise.all([getSportsList(), getLeaguesList(), getTeamsList()]);
      setSports(s.sports || []);
      setLeagues(l.leagues || []);
      setTeams(tm.teams || []);
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToLoadSportsData'));
    }
  }, []);

  useEffect(() => { loadCoreData(); }, [loadCoreData]);

  return (
    <div>
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: '20px' }}>{error}</div>
      )}

      <div className="tabs-container">
        <div className="tabs">
          {['matches', 'sports', 'leagues', 'teams', 'bets'].map(tab => (
            <button
              key={tab}
              className={`tab ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'sports' && (
        <SportsTab sports={sports} onChange={loadCoreData} setError={setError} />
      )}
      {activeTab === 'leagues' && (
        <LeaguesTab leagues={leagues} sports={sports} onChange={loadCoreData} setError={setError} />
      )}
      {activeTab === 'teams' && (
        <TeamsTab teams={teams} sports={sports} onChange={loadCoreData} setError={setError} />
      )}
      {activeTab === 'matches' && (
        <MatchesTab sports={sports} leagues={leagues} teams={teams} setError={setError} />
      )}
      {activeTab === 'bets' && (
        <BetsTab setError={setError} />
      )}
    </div>
  );
};

// ============================================
// SPORTS TAB
// ============================================

const SportsTab = ({ sports, onChange, setError }) => {
  const { t } = useTranslation();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', slug: '', iconKey: '', sortOrder: 0, status: 'active' });

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', slug: '', iconKey: '', sortOrder: 0, status: 'active' });
    setShowModal(true);
  };
  const openEdit = (sport) => {
    setEditing(sport);
    setForm({ name: sport.name, slug: sport.slug, iconKey: sport.iconKey || '', sortOrder: sport.sortOrder, status: sport.status });
    setShowModal(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await updateSportEntry(editing.id, form);
      } else {
        await createSport(form);
      }
      setShowModal(false);
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToSaveSport'));
    }
  };

  const toggleStatus = async (sport) => {
    try {
      await updateSportEntry(sport.id, { status: sport.status === 'active' ? 'inactive' : 'active' });
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToUpdateSport'));
    }
  };

  const remove = async (sport) => {
    if (!window.confirm(`Delete "${sport.name}"? This only works if it has no leagues/teams/matches.`)) return;
    try {
      await deleteSportEntry(sport.id);
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToDeleteSport'));
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">{t('sportsManagement.sports')}</h3>
        <button className="btn btn-primary" onClick={openCreate}>{t('sportsManagement.addSport')}</button>
      </div>
      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>{t('sportsManagement.name')}</th><th>{t('sportsManagement.slug')}</th><th>{t('sportsManagement.iconKey')}</th><th>{t('sportsManagement.leagues')}</th><th>{t('sportsManagement.matches')}</th><th>{t('sportsManagement.status')}</th><th>{t('sportsManagement.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {sports.map(s => (
              <tr key={s.id}>
                <td style={{ fontWeight: 500 }}>{s.name}</td>
                <td style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}>{s.slug}</td>
                <td>{s.iconKey || '—'}</td>
                <td>{s.leagueCount}</td>
                <td>{s.matchCount}</td>
                <td><StatusBadge status={s.status} /></td>
                <td>
                  <div className="table-actions">
                    <button className="btn btn-sm btn-secondary" onClick={() => openEdit(s)}>{t('sportsManagement.edit')}</button>
                    <button className={`btn btn-sm ${s.status === 'active' ? 'btn-danger' : 'btn-success'}`} onClick={() => toggleStatus(s)}>
                      {s.status === 'active' ? t('sportsManagement.disable') : t('sportsManagement.enable')}
                    </button>
                    <button className="btn btn-sm btn-danger" onClick={() => remove(s)}>{t('sportsManagement.delete')}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{editing ? t('sportsManagement.editSport') : t('sportsManagement.addSport2')}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={submit}>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.name')}</label>
                <input className="form-input" required value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value, slug: editing ? form.slug : slugify(e.target.value) })} />
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.slug')}</label>
                <input className="form-input" required value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} disabled={!!editing} />
              </div>
              <div className="grid grid-2 gap-2">
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.iconKey')}</label>
                  <input className="form-input" value={form.iconKey} onChange={e => setForm({ ...form, iconKey: e.target.value })} placeholder={t('sportsManagement.eGSoccer')} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.sortOrder')}</label>
                  <input type="number" className="form-input" value={form.sortOrder} onChange={e => setForm({ ...form, sortOrder: parseInt(e.target.value) || 0 })} />
                </div>
              </div>
              {editing && (
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.status')}</label>
                  <select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                    <option value="active">{t('sportsManagement.active')}</option>
                    <option value="inactive">{t('sportsManagement.disabled')}</option>
                  </select>
                </div>
              )}
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>{t('sportsManagement.cancel')}</button>
                <button type="submit" className="btn btn-primary">{editing ? t('sportsManagement.saveChanges') : t('sportsManagement.create')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================
// LEAGUES TAB
// ============================================

const LeaguesTab = ({ leagues, sports, onChange, setError }) => {
  const { t } = useTranslation();
  const [sportFilter, setSportFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ sportId: '', name: '', slug: '', country: '', sortOrder: 0, status: 'active' });

  const filtered = sportFilter ? leagues.filter(l => l.sportId === sportFilter) : leagues;

  const openCreate = () => {
    setEditing(null);
    setForm({ sportId: sports[0]?.id || '', name: '', slug: '', country: '', sortOrder: 0, status: 'active' });
    setShowModal(true);
  };
  const openEdit = (league) => {
    setEditing(league);
    setForm({ sportId: league.sportId, name: league.name, slug: league.slug, country: league.country || '', sortOrder: league.sortOrder, status: league.status });
    setShowModal(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editing) await updateLeagueEntry(editing.id, form);
      else await createLeagueEntry(form);
      setShowModal(false);
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToSaveLeague'));
    }
  };

  const remove = async (league) => {
    if (!window.confirm(`Delete "${league.name}"?`)) return;
    try {
      await deleteLeagueEntry(league.id);
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToDeleteLeague'));
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">{t('sportsManagement.leagues')}</h3>
        <button className="btn btn-primary" onClick={openCreate}>{t('sportsManagement.addLeague')}</button>
      </div>
      <div className="filters-bar">
        <select className="form-select" value={sportFilter} onChange={e => setSportFilter(e.target.value)}>
          <option value="">{t('sportsManagement.allSports')}</option>
          {sports.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="table-container">
        <table className="table">
          <thead><tr><th>{t('sportsManagement.name')}</th><th>{t('sportsManagement.sport')}</th><th>{t('sportsManagement.country')}</th><th>{t('sportsManagement.matches')}</th><th>{t('sportsManagement.status')}</th><th>{t('sportsManagement.actions')}</th></tr></thead>
          <tbody>
            {filtered.map(l => (
              <tr key={l.id}>
                <td style={{ fontWeight: 500 }}>{l.name}</td>
                <td>{l.sportName}</td>
                <td>{l.country || '—'}</td>
                <td>{l.matchCount}</td>
                <td><StatusBadge status={l.status} /></td>
                <td>
                  <div className="table-actions">
                    <button className="btn btn-sm btn-secondary" onClick={() => openEdit(l)}>{t('sportsManagement.edit')}</button>
                    <button className="btn btn-sm btn-danger" onClick={() => remove(l)}>{t('sportsManagement.delete')}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{editing ? t('sportsManagement.editLeague') : t('sportsManagement.addLeague2')}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={submit}>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.sport')}</label>
                <select className="form-select" required value={form.sportId} onChange={e => setForm({ ...form, sportId: e.target.value })} disabled={!!editing}>
                  {sports.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.name')}</label>
                <input className="form-input" required value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value, slug: editing ? form.slug : slugify(e.target.value) })} />
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.slug')}</label>
                <input className="form-input" required value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} disabled={!!editing} />
              </div>
              <div className="grid grid-2 gap-2">
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.country')}</label>
                  <input className="form-input" value={form.country} onChange={e => setForm({ ...form, country: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.sortOrder')}</label>
                  <input type="number" className="form-input" value={form.sortOrder} onChange={e => setForm({ ...form, sortOrder: parseInt(e.target.value) || 0 })} />
                </div>
              </div>
              {editing && (
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.status')}</label>
                  <select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                    <option value="active">{t('sportsManagement.active')}</option>
                    <option value="inactive">{t('sportsManagement.disabled')}</option>
                  </select>
                </div>
              )}
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>{t('sportsManagement.cancel')}</button>
                <button type="submit" className="btn btn-primary">{editing ? t('sportsManagement.saveChanges') : t('sportsManagement.create')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================
// TEAMS TAB
// ============================================

const TeamsTab = ({ teams, sports, onChange, setError }) => {
  const { t } = useTranslation();
  const [sportFilter, setSportFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ sportId: '', name: '', shortName: '', slug: '', country: '' });

  const filtered = teams.filter(t => {
    if (sportFilter && t.sportId !== sportFilter) return false;
    if (search && !t.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const openCreate = () => {
    setForm({ sportId: sports[0]?.id || '', name: '', shortName: '', slug: '', country: '' });
    setShowModal(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      await createTeamEntry(form);
      setShowModal(false);
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToSaveTeam'));
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">{t('sportsManagement.teams')}</h3>
        <button className="btn btn-primary" onClick={openCreate}>{t('sportsManagement.addTeam')}</button>
      </div>
      <div className="filters-bar">
        <input className="form-input" style={{ maxWidth: '250px' }} placeholder={t('sportsManagement.searchTeams')} value={search} onChange={e => setSearch(e.target.value)} />
        <select className="form-select" value={sportFilter} onChange={e => setSportFilter(e.target.value)}>
          <option value="">{t('sportsManagement.allSports')}</option>
          {sports.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="table-container">
        <table className="table">
          <thead><tr><th>{t('sportsManagement.name')}</th><th>{t('sportsManagement.shortName')}</th><th>{t('sportsManagement.sport')}</th><th>{t('sportsManagement.country')}</th></tr></thead>
          <tbody>
            {filtered.slice(0, 100).map(t => (
              <tr key={t.id}>
                <td style={{ fontWeight: 500 }}>{t.name}</td>
                <td>{t.shortName || '—'}</td>
                <td>{t.sportName}</td>
                <td>{t.country || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length > 100 && (
        <div style={{ padding: '15px', textAlign: 'center', color: 'var(--gray)' }}>
          {t('sportsManagement.showing100Of')}{' '}{filtered.length}{' '}{t('sportsManagement.teamsUseSearchToNarrow')}
        </div>
      )}

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{t('sportsManagement.addTeam2')}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>×</button>
            </div>
            <form onSubmit={submit}>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.sport')}</label>
                <select className="form-select" required value={form.sportId} onChange={e => setForm({ ...form, sportId: e.target.value })}>
                  {sports.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.name')}</label>
                <input className="form-input" required value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value, slug: slugify(e.target.value) })} />
              </div>
              <div className="grid grid-2 gap-2">
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.shortName')}</label>
                  <input className="form-input" value={form.shortName} onChange={e => setForm({ ...form, shortName: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.country')}</label>
                  <input className="form-input" value={form.country} onChange={e => setForm({ ...form, country: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.slug')}</label>
                <input className="form-input" required value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>{t('sportsManagement.cancel')}</button>
                <button type="submit" className="btn btn-primary">{t('sportsManagement.create')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================
// MATCHES TAB
// ============================================

const MatchesTab = ({ sports, leagues, teams, setError }) => {
  const { t } = useTranslation();
  const [matches, setMatches] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({ sportId: '', leagueId: '', status: '', search: '' });
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({ sportId: '', leagueId: '', homeTeamId: '', awayTeamId: '', scheduledAt: '', isFeatured: false });
  const [selectedMatchId, setSelectedMatchId] = useState(null);

  const loadMatches = useCallback(async () => {
    try {
      const params = { page: pagination.page, limit: 20 };
      if (filters.sportId) params.sportId = filters.sportId;
      if (filters.leagueId) params.leagueId = filters.leagueId;
      if (filters.status) params.status = filters.status;
      if (filters.search) params.search = filters.search;
      const res = await getMatchesList(params);
      setMatches(res.matches || []);
      setPagination(p => ({ ...p, pages: res.pagination?.pages || 1, total: res.pagination?.total || 0 }));
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToLoadMatches'));
    }
  }, [pagination.page, filters]);

  useEffect(() => { loadMatches(); }, [loadMatches]);

  const openCreate = () => {
    setCreateForm({ sportId: sports[0]?.id || '', leagueId: '', homeTeamId: '', awayTeamId: '', scheduledAt: '', isFeatured: false });
    setShowCreateModal(true);
  };

  const submitCreate = async (e) => {
    e.preventDefault();
    try {
      await createMatchEntry(createForm);
      setShowCreateModal(false);
      loadMatches();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToCreateMatch'));
    }
  };

  const leaguesForSport = (sportId) => leagues.filter(l => l.sportId === sportId);
  const teamsForSport = (sportId) => teams.filter(t => t.sportId === sportId);

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">{t('sportsManagement.matches2')}{pagination.total})</h3>
        <button className="btn btn-primary" onClick={openCreate}>{t('sportsManagement.addMatch')}</button>
      </div>

      <div className="filters-bar">
        <input className="form-input" style={{ maxWidth: '220px' }} placeholder={t('sportsManagement.searchTeam')} value={filters.search}
          onChange={e => { setFilters({ ...filters, search: e.target.value }); setPagination(p => ({ ...p, page: 1 })); }} />
        <select className="form-select" value={filters.sportId}
          onChange={e => { setFilters({ ...filters, sportId: e.target.value, leagueId: '' }); setPagination(p => ({ ...p, page: 1 })); }}>
          <option value="">{t('sportsManagement.allSports')}</option>
          {sports.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select className="form-select" value={filters.leagueId}
          onChange={e => { setFilters({ ...filters, leagueId: e.target.value }); setPagination(p => ({ ...p, page: 1 })); }}>
          <option value="">{t('sportsManagement.allLeagues')}</option>
          {(filters.sportId ? leaguesForSport(filters.sportId) : leagues).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <select className="form-select" value={filters.status}
          onChange={e => { setFilters({ ...filters, status: e.target.value }); setPagination(p => ({ ...p, page: 1 })); }}>
          <option value="">{t('sportsManagement.allStatuses')}</option>
          <option value="upcoming">{t('sportsManagement.upcoming')}</option>
          <option value="live">{t('sportsManagement.live')}</option>
          <option value="finished">{t('sportsManagement.finished')}</option>
          <option value="cancelled">{t('sportsManagement.cancelled')}</option>
          <option value="postponed">{t('sportsManagement.postponed')}</option>
        </select>
      </div>

      <div className="table-container">
        <table className="table">
          <thead><tr><th>{t('sportsManagement.match')}</th><th>{t('sportsManagement.league')}</th><th>{t('sportsManagement.scheduled')}</th><th>{t('sportsManagement.status')}</th><th>{t('sportsManagement.score')}</th><th>{t('sportsManagement.pendingBets')}</th><th>{t('sportsManagement.actions')}</th></tr></thead>
          <tbody>
            {matches.map(m => (
              <tr key={m.id}>
                <td style={{ fontWeight: 500 }}>{m.homeTeam.name} vs {m.awayTeam.name}</td>
                <td>{m.leagueName}</td>
                <td style={{ fontSize: '0.85rem' }}>{new Date(m.scheduledAt).toLocaleString()}</td>
                <td><StatusBadge status={m.status} /></td>
                <td>{m.homeScore !== null ? `${m.homeScore} - ${m.awayScore}` : '—'}</td>
                <td>{m.betSelectionCount}</td>
                <td>
                  <button className="btn btn-sm btn-secondary" onClick={() => setSelectedMatchId(m.id)}>{t('sportsManagement.manage')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagination.pages > 1 && (
        <div className="pagination mt-2">
          <button disabled={pagination.page === 1} onClick={() => setPagination(p => ({ ...p, page: p.page - 1 }))}>{t('sportsManagement.previous')}</button>
          <span style={{ padding: '8px 14px', color: 'var(--gray)' }}>{t('sportsManagement.page')}{' '}{pagination.page} of {pagination.pages}</span>
          <button disabled={pagination.page === pagination.pages} onClick={() => setPagination(p => ({ ...p, page: p.page + 1 }))}>{t('sportsManagement.next')}</button>
        </div>
      )}

      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{t('sportsManagement.addMatch2')}</h3>
              <button className="modal-close" onClick={() => setShowCreateModal(false)}>×</button>
            </div>
            <form onSubmit={submitCreate}>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.sport')}</label>
                <select className="form-select" required value={createForm.sportId}
                  onChange={e => setCreateForm({ ...createForm, sportId: e.target.value, leagueId: '', homeTeamId: '', awayTeamId: '' })}>
                  {sports.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.league')}</label>
                <select className="form-select" required value={createForm.leagueId} onChange={e => setCreateForm({ ...createForm, leagueId: e.target.value })}>
                  <option value="">{t('sportsManagement.selectLeague')}</option>
                  {leaguesForSport(createForm.sportId).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <div className="grid grid-2 gap-2">
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.homeTeam')}</label>
                  <select className="form-select" required value={createForm.homeTeamId} onChange={e => setCreateForm({ ...createForm, homeTeamId: e.target.value })}>
                    <option value="">{t('sportsManagement.select')}</option>
                    {teamsForSport(createForm.sportId).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.awayTeam')}</label>
                  <select className="form-select" required value={createForm.awayTeamId} onChange={e => setCreateForm({ ...createForm, awayTeamId: e.target.value })}>
                    <option value="">{t('sportsManagement.select')}</option>
                    {teamsForSport(createForm.sportId).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.scheduledAt')}</label>
                <input type="datetime-local" className="form-input" required value={createForm.scheduledAt}
                  onChange={e => setCreateForm({ ...createForm, scheduledAt: e.target.value })} />
              </div>
              <div className="form-group">
                <label>
                  <input type="checkbox" checked={createForm.isFeatured} onChange={e => setCreateForm({ ...createForm, isFeatured: e.target.checked })} />
                  {' '}{t('sportsManagement.featuredOnHomepage')}
                </label>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreateModal(false)}>{t('sportsManagement.cancel')}</button>
                <button type="submit" className="btn btn-primary">{t('sportsManagement.create')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedMatchId && (
        <MatchDetailModal
          matchId={selectedMatchId}
          onClose={() => setSelectedMatchId(null)}
          onChange={loadMatches}
          setError={setError}
        />
      )}
    </div>
  );
};

const MARKET_TYPES = ['1x2', 'over_under', 'btts', 'draw_no_bet', 'team_total_home', 'team_total_away', 'double_chance', 'handicap', 'correct_score', 'odd_even'];

const MatchDetailModal = ({ matchId, onClose, onChange, setError }) => {
  const { t } = useTranslation();
  const [match, setMatch] = useState(null);
  const [showMarketForm, setShowMarketForm] = useState(false);
  const [marketForm, setMarketForm] = useState({ type: '1x2', name: 'Match Winner', line: '', odds: [{ selection: 'home', value: '' }, { selection: 'draw', value: '' }, { selection: 'away', value: '' }] });
  const [settleForm, setSettleForm] = useState({ homeScore: 0, awayScore: 0, result: 'home' });

  const load = useCallback(async () => {
    try {
      const res = await getMatchDetail(matchId);
      setMatch(res.match);
      setSettleForm({
        homeScore: res.match.homeScore ?? 0,
        awayScore: res.match.awayScore ?? 0,
        result: res.match.result || 'home'
      });
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToLoadMatch'));
    }
  }, [matchId]);

  useEffect(() => { load(); }, [load]);

  if (!match) return null;

  const updateField = async (data) => {
    try {
      await updateMatchEntry(matchId, data);
      load();
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToUpdateMatch'));
    }
  };

  const submitMarket = async (e) => {
    e.preventDefault();
    try {
      await createMarketEntry(matchId, {
        type: marketForm.type,
        name: marketForm.name,
        line: marketForm.line || null,
        odds: marketForm.odds.filter(o => o.value !== '').map(o => ({ selection: o.selection, value: parseFloat(o.value) }))
      });
      setShowMarketForm(false);
      load();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToAddMarket'));
    }
  };

  const toggleMarketSuspend = async (market) => {
    try {
      await updateMarketEntry(market.id, { isSuspended: !market.isSuspended });
      load();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToUpdateMarket'));
    }
  };

  const removeMarket = async (market) => {
    if (!window.confirm(`Delete market "${market.name}"?`)) return;
    try {
      await deleteMarketEntry(market.id);
      load();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToDeleteMarket'));
    }
  };

  const updateOddValue = async (odd, value) => {
    try {
      await updateOddEntry(odd.id, { value: parseFloat(value) });
      load();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToUpdateOdd'));
    }
  };

  const removeOdd = async (odd) => {
    try {
      await deleteOddEntry(odd.id);
      load();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToDeleteOdd'));
    }
  };

  const doSettle = async (e) => {
    e.preventDefault();
    if (!window.confirm(`Settle this match as ${settleForm.homeScore}-${settleForm.awayScore} (${settleForm.result})? This will resolve all pending bets and cannot be undone.`)) return;
    try {
      await settleMatchEntry(matchId, settleForm);
      load();
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToSettleMatch'));
    }
  };

  const doVoid = async () => {
    if (!window.confirm(t('sportsManagement.voidThisMatchAllPending'))) return;
    try {
      await voidMatchEntry(matchId);
      load();
      onChange();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToVoidMatch'));
    }
  };

  const doDelete = async () => {
    if (!window.confirm(t('sportsManagement.deleteThisMatchPermanently'))) return;
    try {
      await deleteMatchEntry(matchId);
      onChange();
      onClose();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToDeleteMatch'));
    }
  };

  const isSettleable = match.status !== 'finished' && match.status !== 'cancelled';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: '760px', width: '92%' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">{match.homeTeam.name} vs {match.awayTeam.name}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <div style={{ padding: '0 20px 20px', maxHeight: '75vh', overflowY: 'auto' }}>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap' }}>
            <StatusBadge status={match.status} />
            <span style={{ color: 'var(--gray)', fontSize: '0.85rem' }}>{match.leagueName} · {new Date(match.scheduledAt).toLocaleString()}</span>
            {match.pendingSelections > 0 && <span className="badge badge-warning">{match.pendingSelections}{' '}{t('sportsManagement.pendingBetSelectionS')}</span>}
          </div>

          <div className="grid grid-2 gap-2" style={{ marginBottom: '16px' }}>
            <div className="form-group">
              <label className="form-label">{t('sportsManagement.status')}</label>
              <select className="form-select" value={match.status} onChange={e => updateField({ status: e.target.value })}>
                <option value="upcoming">{t('sportsManagement.upcoming')}</option>
                <option value="live">{t('sportsManagement.live')}</option>
                <option value="finished">{t('sportsManagement.finished')}</option>
                <option value="cancelled">{t('sportsManagement.cancelled')}</option>
                <option value="postponed">{t('sportsManagement.postponed')}</option>
              </select>
            </div>
            <div className="form-group">
              <label>
                <input type="checkbox" checked={match.isFeatured} onChange={e => updateField({ isFeatured: e.target.checked })} />
                {' '}{t('sportsManagement.featuredOnHomepage')}
              </label>
            </div>
          </div>

          <h4 style={{ marginBottom: '10px' }}>{t('sportsManagement.marketsAndOdds')}</h4>
          {match.markets.length === 0 && <p style={{ color: 'var(--gray)' }}>{t('sportsManagement.noMarketsYet')}</p>}
          {match.markets.map(mk => (
            <div key={mk.id} className="card" style={{ marginBottom: '10px', padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div>
                  <strong>{mk.name}</strong>{' '}
                  <span style={{ color: 'var(--gray)', fontSize: '0.8rem' }}>({mk.type}{mk.line !== null ? `, line ${mk.line}` : ''})</span>
                  {mk.isSuspended && <span className="badge badge-warning" style={{ marginLeft: '8px' }}>{t('sportsManagement.suspended')}</span>}
                </div>
                <div className="table-actions">
                  <button className="btn btn-sm btn-secondary" onClick={() => toggleMarketSuspend(mk)}>
                    {mk.isSuspended ? t('sportsManagement.unsuspend') : t('sportsManagement.suspend')}
                  </button>
                  <button className="btn btn-sm btn-danger" onClick={() => removeMarket(mk)}>{t('sportsManagement.delete')}</button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {mk.odds.map(o => (
                  <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'var(--light)', padding: '6px 10px', borderRadius: '6px' }}>
                    <span style={{ fontSize: '0.8rem', color: 'var(--gray)' }}>{o.selection}</span>
                    <input
                      type="number" step="0.01" defaultValue={o.value}
                      style={{ width: '70px' }}
                      className="form-input"
                      onBlur={e => e.target.value !== String(o.value) && updateOddValue(o, e.target.value)}
                    />
                    <button onClick={() => removeOdd(o)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)' }}>×</button>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {!showMarketForm ? (
            <button className="btn btn-sm btn-secondary" onClick={() => setShowMarketForm(true)}>{t('sportsManagement.addMarket')}</button>
          ) : (
            <form onSubmit={submitMarket} className="card" style={{ padding: '12px', marginTop: '8px' }}>
              <div className="grid grid-2 gap-2">
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.type')}</label>
                  <select className="form-select" value={marketForm.type} onChange={e => setMarketForm({ ...marketForm, type: e.target.value })}>
                    {MARKET_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.name')}</label>
                  <input className="form-input" value={marketForm.name} onChange={e => setMarketForm({ ...marketForm, name: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.lineOptionalForOverUnder')}</label>
                <input type="number" step="0.25" className="form-input" value={marketForm.line} onChange={e => setMarketForm({ ...marketForm, line: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.oddsSelectionValue')}</label>
                {marketForm.odds.map((o, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: '8px', marginBottom: '6px' }}>
                    <input className="form-input" style={{ flex: 1 }} placeholder={t('sportsManagement.selectionEGHome')}
                      value={o.selection}
                      onChange={e => { const next = [...marketForm.odds]; next[idx] = { ...next[idx], selection: e.target.value }; setMarketForm({ ...marketForm, odds: next }); }} />
                    <input type="number" step="0.01" className="form-input" style={{ width: '110px' }} placeholder={t('sportsManagement.oddsValue')}
                      value={o.value}
                      onChange={e => { const next = [...marketForm.odds]; next[idx] = { ...next[idx], value: e.target.value }; setMarketForm({ ...marketForm, odds: next }); }} />
                  </div>
                ))}
                <button type="button" className="btn btn-sm btn-secondary"
                  onClick={() => setMarketForm({ ...marketForm, odds: [...marketForm.odds, { selection: '', value: '' }] })}>
                  {t('sportsManagement.addSelection')}
                </button>
              </div>
              <div className="modal-footer" style={{ padding: 0, marginTop: '10px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowMarketForm(false)}>{t('sportsManagement.cancel')}</button>
                <button type="submit" className="btn btn-primary">{t('sportsManagement.createMarket')}</button>
              </div>
            </form>
          )}

          <hr style={{ margin: '20px 0', border: 'none', borderTop: '1px solid var(--border)' }} />

          <h4 style={{ marginBottom: '10px' }}>{t('sportsManagement.settlement')}</h4>
          {isSettleable ? (
            <form onSubmit={doSettle} className="card" style={{ padding: '12px' }}>
              <div className="grid grid-2 gap-2">
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.homeScore')}</label>
                  <input type="number" min="0" className="form-input" value={settleForm.homeScore}
                    onChange={e => setSettleForm({ ...settleForm, homeScore: parseInt(e.target.value) || 0 })} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.awayScore')}</label>
                  <input type="number" min="0" className="form-input" value={settleForm.awayScore}
                    onChange={e => setSettleForm({ ...settleForm, awayScore: parseInt(e.target.value) || 0 })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.result')}</label>
                <select className="form-select" value={settleForm.result} onChange={e => setSettleForm({ ...settleForm, result: e.target.value })}>
                  <option value="home">{t('sportsManagement.homeWin')}</option>
                  <option value="draw">{t('sportsManagement.draw')}</option>
                  <option value="away">{t('sportsManagement.awayWin')}</option>
                </select>
              </div>
              <div className="table-actions">
                <button type="submit" className="btn btn-success">{t('sportsManagement.settleMatchAndResolveBets')}</button>
                <button type="button" className="btn btn-danger" onClick={doVoid}>{t('sportsManagement.voidMatchRefundBets')}</button>
              </div>
            </form>
          ) : (
            <p style={{ color: 'var(--gray)' }}>{t('sportsManagement.matchIsAlready')}{' '}{match.status}.</p>
          )}

          <div style={{ marginTop: '16px', textAlign: 'right' }}>
            <button className="btn btn-sm btn-danger" onClick={doDelete}>{t('sportsManagement.deleteMatch')}</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================
// BETS TAB
// ============================================

const BetsTab = ({ setError }) => {
  const { t } = useTranslation();
  const [bets, setBets] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({ status: '', search: '' });
  const [overrideId, setOverrideId] = useState(null);
  const [overrideForm, setOverrideForm] = useState({ status: 'won', actualWin: '' });

  const load = useCallback(async () => {
    try {
      const params = { page: pagination.page, limit: 20 };
      if (filters.status) params.status = filters.status;
      if (filters.search) params.search = filters.search;
      const res = await getSportsBets(params);
      setBets(res.bets || []);
      setPagination(p => ({ ...p, pages: res.pagination?.pages || 1, total: res.pagination?.total || 0 }));
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToLoadBets'));
    }
  }, [pagination.page, filters]);

  useEffect(() => { load(); }, [load]);

  const submitOverride = async (e) => {
    e.preventDefault();
    try {
      await overrideSettleSportsBet(overrideId, {
        status: overrideForm.status,
        ...(overrideForm.actualWin !== '' ? { actualWin: parseFloat(overrideForm.actualWin) } : {})
      });
      setOverrideId(null);
      load();
    } catch (err) {
      setError(err.message || t('sportsManagement.failedToSettleBet'));
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">{t('sportsManagement.bets')}{pagination.total})</h3>
      </div>
      <div className="filters-bar">
        <input className="form-input" style={{ maxWidth: '250px' }} placeholder={t('sportsManagement.searchByPlayerEmailUsername')} value={filters.search}
          onChange={e => { setFilters({ ...filters, search: e.target.value }); setPagination(p => ({ ...p, page: 1 })); }} />
        <select className="form-select" value={filters.status}
          onChange={e => { setFilters({ ...filters, status: e.target.value }); setPagination(p => ({ ...p, page: 1 })); }}>
          <option value="">{t('sportsManagement.allStatuses')}</option>
          <option value="pending">{t('sportsManagement.pending')}</option>
          <option value="won">{t('sportsManagement.won')}</option>
          <option value="lost">{t('sportsManagement.lost')}</option>
          <option value="void">{t('sportsManagement.void')}</option>
          <option value="cashout">{t('sportsManagement.cashout')}</option>
        </select>
      </div>
      <div className="table-container">
        <table className="table">
          <thead><tr><th>{t('sportsManagement.player')}</th><th>{t('sportsManagement.selections')}</th><th>{t('sportsManagement.stake')}</th><th>{t('sportsManagement.odds')}</th><th>{t('sportsManagement.win')}</th><th>{t('sportsManagement.status')}</th><th>{t('sportsManagement.placed')}</th><th>{t('sportsManagement.actions')}</th></tr></thead>
          <tbody>
            {bets.map(b => (
              <tr key={b.id}>
                <td>{b.user?.email || b.user?.username}</td>
                <td style={{ fontSize: '0.85rem' }}>
                  {b.selections.map(s => <div key={s.id}>{s.matchLabel} — {s.selection} <StatusBadge status={s.status} /></div>)}
                </td>
                <td>{b.currency} {b.stake}</td>
                <td>{b.totalOdds}</td>
                <td>{b.actualWin !== null ? `${b.currency} ${b.actualWin}` : `pot. ${b.potentialWin}`}</td>
                <td><StatusBadge status={b.status} /></td>
                <td style={{ fontSize: '0.8rem' }}>{new Date(b.placedAt).toLocaleString()}</td>
                <td>
                  {b.status === 'pending' && (
                    <button className="btn btn-sm btn-secondary" onClick={() => { setOverrideId(b.id); setOverrideForm({ status: 'won', actualWin: '' }); }}>
                      {t('sportsManagement.overrideSettle')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagination.pages > 1 && (
        <div className="pagination mt-2">
          <button disabled={pagination.page === 1} onClick={() => setPagination(p => ({ ...p, page: p.page - 1 }))}>{t('sportsManagement.previous')}</button>
          <span style={{ padding: '8px 14px', color: 'var(--gray)' }}>{t('sportsManagement.page')}{' '}{pagination.page} of {pagination.pages}</span>
          <button disabled={pagination.page === pagination.pages} onClick={() => setPagination(p => ({ ...p, page: p.page + 1 }))}>{t('sportsManagement.next')}</button>
        </div>
      )}

      {overrideId && (
        <div className="modal-overlay" onClick={() => setOverrideId(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{t('sportsManagement.manuallySettleBet')}</h3>
              <button className="modal-close" onClick={() => setOverrideId(null)}>×</button>
            </div>
            <form onSubmit={submitOverride}>
              <div className="alert alert-warning" style={{ margin: '0 20px 15px' }}>
                {t('sportsManagement.useThisOnlyForDisputes')}
              </div>
              <div className="form-group">
                <label className="form-label">{t('sportsManagement.outcome')}</label>
                <select className="form-select" value={overrideForm.status} onChange={e => setOverrideForm({ ...overrideForm, status: e.target.value })}>
                  <option value="won">{t('sportsManagement.won')}</option>
                  <option value="lost">{t('sportsManagement.lost')}</option>
                  <option value="void">{t('sportsManagement.voidRefundStake')}</option>
                </select>
              </div>
              {overrideForm.status === 'won' && (
                <div className="form-group">
                  <label className="form-label">{t('sportsManagement.actualWinAmountLeaveBlank')}</label>
                  <input type="number" step="0.01" className="form-input" value={overrideForm.actualWin}
                    onChange={e => setOverrideForm({ ...overrideForm, actualWin: e.target.value })} />
                </div>
              )}
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setOverrideId(null)}>{t('sportsManagement.cancel')}</button>
                <button type="submit" className="btn btn-primary">{t('sportsManagement.confirmSettlement')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SportsManagement;
