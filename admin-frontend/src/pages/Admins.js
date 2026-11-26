import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import {
  getAdmins, createAdmin, updateAdmin,
  updateAdminStatus, resetAdminPassword
} from '../services/api';

const Admins = () => {
  const { t } = useTranslation();
  const { admin: currentAdmin } = useAuth();
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(null);
  const [editAdmin, setEditAdmin] = useState(null);
  const [formData, setFormData] = useState({
    email: '', password: '', firstName: '', lastName: '', role: 'support'
  });
  const [error, setError] = useState('');

  useEffect(() => {
    loadAdmins();
  }, []);

  const loadAdmins = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await getAdmins();
      setAdmins(response.admins || []);
      setLoading(false);
    } catch (err) {
      console.error('Failed to load admins:', err);
      setError(t('admins.failedToLoad'));
      setAdmins([]);
      setLoading(false);
    }
  };

  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    setError('');

    try {
      const adminData = {
        email: formData.email,
        password: formData.password,
        firstName: formData.firstName,
        lastName: formData.lastName,
        role: formData.role
      };

      const response = await createAdmin(adminData);
      setAdmins([...admins, response.admin]);
      setShowModal(null);
      resetForm();
      alert(t('admins.adminCreatedSuccessfully'));
    } catch (err) {
      console.error('Failed to create admin:', err);
      setError(err.message || t('admins.failedToCreateAdmin'));
    }
  };

  const handleUpdateAdmin = async (e) => {
    e.preventDefault();
    setError('');

    try {
      const adminData = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        role: formData.role
      };

      await updateAdmin(editAdmin.id, adminData);
      setAdmins(admins.map(a => a.id === editAdmin.id ? { ...a, ...adminData } : a));
      setShowModal(null);
      setEditAdmin(null);
      resetForm();
      alert(t('admins.adminUpdatedSuccessfully'));
    } catch (err) {
      console.error('Failed to update admin:', err);
      setError(err.message || t('admins.failedToUpdateAdmin'));
    }
  };

  const handleStatusChange = async (adminId, status) => {
    if (!window.confirm(`Are you sure you want to ${status === 'disabled' ? 'disable' : 'enable'} this admin?`)) return;

    try {
      await updateAdminStatus(adminId, status);
      setAdmins(admins.map(a => a.id === adminId ? { ...a, status } : a));
    } catch (err) {
      console.error('Failed to update admin status:', err);
      alert('Failed to update admin status: ' + (err.message || t('admins.unknownError')));
    }
  };

  const handleResetPassword = async (adminId) => {
    const newPassword = window.prompt('Enter new password (min 8 characters):');
    if (!newPassword || newPassword.length < 8) {
      alert(t('admins.passwordMustBeAtLeast'));
      return;
    }

    try {
      await resetAdminPassword(adminId, newPassword);
      alert(t('admins.passwordResetSuccessfully'));
    } catch (err) {
      console.error('Failed to reset password:', err);
      alert('Failed to reset password: ' + (err.message || t('admins.unknownError')));
    }
  };

  const resetForm = () => {
    setFormData({ email: '', password: '', firstName: '', lastName: '', role: 'support' });
  };

  const openEditModal = (admin) => {
    setEditAdmin(admin);
    setFormData({
      email: admin.email,
      password: '',
      firstName: admin.firstName || '',
      lastName: admin.lastName || '',
      role: admin.role,
    });
    setShowModal('edit');
  };

  const formatDate = (dateStr) => new Date(dateStr).toLocaleString();

  const getRoleColor = (role) => {
    switch (role) {
      case 'super_admin': return 'danger';
      case 'manager': return 'warning';
      default: return 'info';
    }
  };

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">{t('admins.title')}</h3>
          <button className="btn btn-primary" onClick={() => { resetForm(); setShowModal('create'); }}>
            {t('admins.addAdmin')}
          </button>
        </div>

        {loading ? (
          <div className="loading"><div className="spinner"></div></div>
        ) : (
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('layout.adminUsers')}</th>
                  <th>{t('common.role')}</th>
                  <th>{t('common.status')}</th>
                  <th>{t('common.created')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {admins.map(admin => (
                  <tr key={admin.id}>
                    <td>
                      <div style={{ fontWeight: '500' }}>{admin.firstName} {admin.lastName}</div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--gray)' }}>{admin.email}</div>
                    </td>
                    <td>
                      <span className={`badge badge-${getRoleColor(admin.role)}`}>
                        {admin.role?.replace('_', ' ')}
                      </span>
                    </td>
                    <td>
                      <span className={`badge badge-${admin.status === 'active' ? 'success' : 'danger'}`}>
                        {admin.status}
                      </span>
                    </td>
                    <td>{formatDate(admin.createdAt)}</td>
                    <td>
                      <div className="table-actions">
                        <button onClick={() => openEditModal(admin)} className="btn btn-sm btn-secondary">
                          {t('common.edit')}
                        </button>
                        <button onClick={() => handleResetPassword(admin.id)} className="btn btn-sm btn-warning">
                          {t('admins.resetPassword')}
                        </button>
                        {admin.id !== currentAdmin.id && (
                          <button
                            onClick={() => handleStatusChange(admin.id, admin.status === 'active' ? 'disabled' : 'active')}
                            className={`btn btn-sm ${admin.status === 'active' ? 'btn-danger' : 'btn-success'}`}
                          >
                            {admin.status === 'active' ? t('common.disable') : t('common.enable')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {(showModal === 'create' || showModal === 'edit') && (
        <div className="modal-overlay" onClick={() => { setShowModal(null); setEditAdmin(null); setError(''); }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{showModal === 'create' ? t('admins.addAdmin') : t('admins.editAdmin')}</h3>
              <button className="modal-close" onClick={() => { setShowModal(null); setEditAdmin(null); setError(''); }}>×</button>
            </div>

            {error && <div className="alert alert-error">{error}</div>}

            <form onSubmit={showModal === 'create' ? handleCreateAdmin : handleUpdateAdmin}>
              <div className="grid grid-2 gap-2">
                <div className="form-group">
                  <label className="form-label">{t('admins.firstName')}</label>
                  <input
                    type="text"
                    className="form-input"
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('admins.lastName')}</label>
                  <input
                    type="text"
                    className="form-input"
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                  />
                </div>
              </div>

              {showModal === 'create' && (
                <>
                  <div className="form-group">
                    <label className="form-label">{t('common.email')}</label>
                    <input
                      type="email"
                      className="form-input"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">{t('common.password')}</label>
                    <input
                      type="password"
                      className="form-input"
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      minLength={8}
                      required
                    />
                  </div>
                </>
              )}

              {showModal === 'edit' && (
                <div className="form-group">
                  <label className="form-label">{t('admins.email')}</label>
                  <input
                    type="email"
                    className="form-input"
                    value={formData.email}
                    disabled
                    style={{ opacity: 0.6 }}
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label">{t('common.role')}</label>
                <select
                  className="form-select"
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                >
                  <option value="support">{t('admins.support')}</option>
                  <option value="manager">{t('admins.manager')}</option>
                  <option value="super_admin">{t('admins.superAdmin')}</option>
                </select>
              </div>

              <div style={{ fontSize: '0.85rem', color: 'var(--gray)', marginBottom: '20px' }}>
                <strong>{t('admins.rolePermissions')}:</strong>
                <ul style={{ marginTop: '5px', paddingLeft: '20px' }}>
                  <li><strong>{t('admins.support')}:</strong> {t('admins.supportDesc')}</li>
                  <li><strong>{t('admins.manager')}:</strong> {t('admins.managerDesc')}</li>
                  <li><strong>{t('admins.superAdmin')}:</strong> {t('admins.superAdminDesc')}</li>
                </ul>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => { setShowModal(null); setEditAdmin(null); setError(''); }}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary">
                  {showModal === 'create' ? t('admins.createAdmin') : t('admins.saveChanges')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Admins;
