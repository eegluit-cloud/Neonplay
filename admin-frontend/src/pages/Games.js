import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getGames, getCategories, getProviders, getAggregators,
  updateGame, updateCategory, updateProvider, updateAggregator,
  createCategory, deleteCategory
} from '../services/api';

const Games = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('games');
  const [games, setGames] = useState([]);
  const [categories, setCategories] = useState([]);
  const [aggregators, setAggregators] = useState([]);
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({ search: '', providerId: '', categoryId: '', status: '' });
  const [showModal, setShowModal] = useState(null);

  useEffect(() => {
    loadCategories();
    loadAggregators();
    loadProviders();
  }, []);

  useEffect(() => {
    if (activeTab === 'games') loadGames();
  }, [activeTab, pagination.page, filters]);

  const loadCategories = async () => {
    try {
      const response = await getCategories();
      setCategories(response.categories || []);
    } catch (err) {
      console.error('Failed to load categories:', err);
      setError(t('games.failedToLoadCategories'));
    }
  };

  const loadAggregators = async () => {
    try {
      const response = await getAggregators();
      setAggregators(response.aggregators || []);
    } catch (err) {
      console.error('Failed to load aggregators:', err);
      setError(t('games.failedToLoadAggregators'));
    }
  };

  const loadProviders = async () => {
    try {
      const response = await getProviders();
      setProviders(response.providers || []);
    } catch (err) {
      console.error('Failed to load providers:', err);
      setError(t('games.failedToLoadProviders'));
    }
  };

  const loadGames = async () => {
    try {
      setLoading(true);
      setError(null);

      const params = {
        page: pagination.page,
        limit: 30,
      };

      if (filters.search) params.search = filters.search;
      if (filters.providerId) params.providerId = filters.providerId;
      if (filters.categoryId) params.categoryId = filters.categoryId;
      if (filters.status) params.status = filters.status;

      const response = await getGames(params);
      setGames(response.games || []);

      // Backend returns pagination nested in response.pagination
      const paginationData = response.pagination || {};
      setPagination({
        page: paginationData.page || 1,
        pages: paginationData.pages || 1,
        total: paginationData.total || 0
      });
      setLoading(false);
    } catch (err) {
      console.error('Failed to load games:', err);
      setError(t('games.failedToLoadGames'));
      setGames([]);
      setLoading(false);
    }
  };

  const handleUpdateCategory = async (categoryId, data) => {
    try {
      await updateCategory(categoryId, data);
      setCategories(categories.map(c => c.id === categoryId ? { ...c, ...data } : c));
    } catch (err) {
      console.error('Failed to update category:', err);
      setError(t('games.failedToUpdateCategory'));
    }
  };

  const handleUpdateAggregator = async (aggregatorId, data) => {
    try {
      await updateAggregator(aggregatorId, data);
      setAggregators(aggregators.map(a => a.id === aggregatorId ? { ...a, ...data } : a));
    } catch (err) {
      console.error('Failed to update aggregator:', err);
      setError(t('games.failedToUpdateAggregator'));
    }
  };

  const handleUpdateProvider = async (providerId, data) => {
    try {
      await updateProvider(providerId, data);
      setProviders(providers.map(p => p.id === providerId ? { ...p, ...data } : p));
    } catch (err) {
      console.error('Failed to update provider:', err);
      setError(t('games.failedToUpdateProvider'));
    }
  };

  const handleUpdateGame = async (gameId, data) => {
    try {
      await updateGame(gameId, data);
      setGames(games.map(g => g.id === gameId ? { ...g, ...data } : g));
    } catch (err) {
      console.error('Failed to update game:', err);
      setError(t('games.failedToUpdateGame'));
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const categoryData = {
      name: formData.get('name'),
      slug: formData.get('slug'),
      icon: formData.get('icon') || '🎮',
      type: 'custom',
      status: 'active'
    };

    try {
      const response = await createCategory(categoryData);
      setCategories([...categories, response.category]);
      setShowModal(null);
      alert(t('games.categoryCreatedSuccessfully'));
    } catch (err) {
      console.error('Failed to create category:', err);
      alert('Failed to create category: ' + (err.message || t('games.unknownError')));
    }
  };

  return (
    <div>
      {/* Error Message */}
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: '20px' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/>
            <line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="tabs">
        <button className={`tab ${activeTab === 'games' ? 'active' : ''}`} onClick={() => setActiveTab('games')}>{t('layout.games')}</button>
        <button className={`tab ${activeTab === 'categories' ? 'active' : ''}`} onClick={() => setActiveTab('categories')}>{t('games.categories')}</button>
        <button className={`tab ${activeTab === 'providers' ? 'active' : ''}`} onClick={() => setActiveTab('providers')}>{t('games.providers')}</button>
        <button className={`tab ${activeTab === 'aggregators' ? 'active' : ''}`} onClick={() => setActiveTab('aggregators')}>{t('games.aggregators')}</button>
      </div>

      {/* Games Tab */}
      {activeTab === 'games' && (
        <div>
          <div className="card mb-2">
            <div className="form-inline">
              <input
                type="text"
                className="form-input"
                placeholder={t('games.searchGames')}
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                style={{ flex: 2 }}
              />
              <select
                className="form-select"
                value={filters.providerId}
                onChange={(e) => setFilters({ ...filters, providerId: e.target.value })}
              >
                <option value="">{t('games.allProviders')}</option>
                {providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select
                className="form-select"
                value={filters.categoryId}
                onChange={(e) => setFilters({ ...filters, categoryId: e.target.value })}
              >
                <option value="">{t('games.allCategories')}</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select
                className="form-select"
                value={filters.status}
                onChange={(e) => setFilters({ ...filters, status: e.target.value })}
              >
                <option value="">{t('games.allStatus')}</option>
                <option value="active">{t('common.active')}</option>
                <option value="disabled">{t('common.disabled')}</option>
              </select>
            </div>
          </div>

          <div className="card">
            {loading ? (
              <div className="loading"><div className="spinner"></div></div>
            ) : (
              <div className="table-container">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('games.game')}</th>
                      <th>{t('games.provider')}</th>
                      <th>{t('games.rtp')}</th>
                      <th>{t('common.status')}</th>
                      <th>{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {games.map(game => (
                      <tr key={game.id}>
                        <td>
                          <div style={{ fontWeight: '500' }}>{game.name}</div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--gray)' }}>
                            {game.categories?.map(c => c.name).join(', ')}
                          </div>
                        </td>
                        <td>{game.providerName}</td>
                        <td>{game.rtp}%</td>
                        <td>
                          <span className={`badge badge-${game.status === 'active' ? 'success' : 'danger'}`}>{game.status}</span>
                        </td>
                        <td>
                          <button
                            onClick={() => handleUpdateGame(game.id, { status: game.status === 'active' ? 'disabled' : 'active' })}
                            className={`btn btn-sm ${game.status === 'active' ? 'btn-danger' : 'btn-success'}`}
                          >
                            {game.status === 'active' ? t('common.disable') : t('common.enable')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pagination.pages > 1 && (
              <div className="pagination mt-2">
                <button disabled={pagination.page === 1} onClick={() => setPagination({ ...pagination, page: pagination.page - 1 })}>{t('games.previous')}</button>
                <span style={{ padding: '8px 14px', color: 'var(--gray)' }}>{t('games.page')}{' '}{pagination.page} of {pagination.pages}</span>
                <button disabled={pagination.page === pagination.pages} onClick={() => setPagination({ ...pagination, page: pagination.page + 1 })}>{t('games.next')}</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Categories Tab */}
      {activeTab === 'categories' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('games.categories')}</h3>
            <button className="btn btn-primary" onClick={() => setShowModal('category')}>{t('games.addCategory')}</button>
          </div>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('common.order')}</th>
                  <th>{t('games.categories')}</th>
                  <th>{t('common.type')}</th>
                  <th>{t('common.games')}</th>
                  <th>{t('common.status')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {categories.map(cat => (
                  <tr key={cat.id}>
                    <td>{cat.sortOrder}</td>
                    <td>{cat.icon} {cat.name}</td>
                    <td><span className={`badge badge-${cat.type === 'system' ? 'info' : 'primary'}`}>{cat.type}</span></td>
                    <td>{cat.gameCount}</td>
                    <td><span className={`badge badge-${cat.status === 'active' ? 'success' : 'danger'}`}>{cat.status}</span></td>
                    <td>
                      <button
                        onClick={() => handleUpdateCategory(cat.id, { status: cat.status === 'active' ? 'disabled' : 'active' })}
                        className={`btn btn-sm ${cat.status === 'active' ? 'btn-danger' : 'btn-success'}`}
                        disabled={cat.type === 'system'}
                      >
                        {cat.status === 'active' ? t('games.disable') : t('games.enable')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Providers Tab */}
      {activeTab === 'providers' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('games.providers')}</h3>
          </div>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('games.provider')}</th>
                  <th>{t('games.aggregator')}</th>
                  <th>{t('games.commission')}</th>
                  <th>{t('common.games')}</th>
                  <th>{t('common.status')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {providers.map(prov => (
                  <tr key={prov.id}>
                    <td>{prov.name}</td>
                    <td>{prov.aggregatorName}</td>
                    <td>{prov.commissionRate}%</td>
                    <td>{prov.gameCount}</td>
                    <td><span className={`badge badge-${prov.status === 'active' ? 'success' : 'danger'}`}>{prov.status}</span></td>
                    <td>
                      <button
                        onClick={() => handleUpdateProvider(prov.id, { status: prov.status === 'active' ? 'disabled' : 'active' })}
                        className={`btn btn-sm ${prov.status === 'active' ? 'btn-danger' : 'btn-success'}`}
                      >
                        {prov.status === 'active' ? t('games.disable') : t('games.enable')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Aggregators Tab */}
      {activeTab === 'aggregators' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('games.aggregators')}</h3>
          </div>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('games.aggregator')}</th>
                  <th>{t('games.providerCount')}</th>
                  <th>{t('games.gameCount')}</th>
                  <th>{t('games.status')}</th>
                  <th>{t('games.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {aggregators.map(agg => (
                  <tr key={agg.id}>
                    <td>{agg.name}</td>
                    <td>{agg.providerCount}</td>
                    <td>{agg.gameCount}</td>
                    <td><span className={`badge badge-${agg.status === 'active' ? 'success' : 'danger'}`}>{agg.status}</span></td>
                    <td>
                      <button
                        onClick={() => handleUpdateAggregator(agg.id, { status: agg.status === 'active' ? 'disabled' : 'active' })}
                        className={`btn btn-sm ${agg.status === 'active' ? 'btn-danger' : 'btn-success'}`}
                      >
                        {agg.status === 'active' ? t('games.disable') : t('games.enable')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Category Modal */}
      {showModal === 'category' && (
        <div className="modal-overlay" onClick={() => setShowModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{t('games.addCategory')}</h3>
              <button className="modal-close" onClick={() => setShowModal(null)}>×</button>
            </div>
            <form onSubmit={handleCreateCategory}>
              <div className="form-group">
                <label className="form-label">{t('common.name')}</label>
                <input type="text" name="name" className="form-input" required />
              </div>
              <div className="form-group">
                <label className="form-label">{t('common.slug')}</label>
                <input type="text" name="slug" className="form-input" pattern="[a-z0-9-]+" required />
              </div>
              <div className="form-group">
                <label className="form-label">{t('games.categoryIcon')}</label>
                <input type="text" name="icon" className="form-input" />
              </div>
              <div className="form-group">
                <label className="form-label">{t('common.description')}</label>
                <textarea name="description" className="form-input" rows="3" />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(null)}>{t('common.cancel')}</button>
                <button type="submit" className="btn btn-primary">{t('common.create')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Games;
