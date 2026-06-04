import React, { useState, useEffect } from 'react';

const API_BASE = 'http://localhost:5000/api';

const getTodayStr = () => {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - (offset * 60 * 1000)).toISOString().split('T')[0];
};

export default function App() {
  // Navigation & Views
  const [view, setView] = useState('login');
  
  // Auth state
  const [user, setUser] = useState(null);
  const [token, setToken] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpPurpose, setOtpPurpose] = useState('register');
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');

  // Alerts & Toasts
  const [alert, setAlert] = useState({ type: '', message: '' });
  const [loading, setLoading] = useState(false);

  // Pagination & Filtering for Extinguishers
  const [extinguishers, setExtinguishers] = useState([]);
  const [extPagination, setExtPagination] = useState({ total: 0, page: 1, limit: 5, totalPages: 1 });
  const [extSearch, setExtSearch] = useState('');
  const [extTypeFilter, setExtTypeFilter] = useState('');
  const [extStatusFilter, setExtStatusFilter] = useState('');

  // Pagination & Filtering for Inspections
  const [inspections, setInspections] = useState([]);
  const [inspPagination, setInspPagination] = useState({ total: 0, page: 1, limit: 5, totalPages: 1 });
  const [inspStatusFilter, setInspStatusFilter] = useState('');

  // Report statistics states
  const [reportType, setReportType] = useState('inventory');
  const [inventoryStats, setInventoryStats] = useState(null);
  const [inspectionStats, setInspectionStats] = useState(null);
  const [complianceStats, setComplianceStats] = useState(null);
  const [maintenanceStats, setMaintenanceStats] = useState(null);

  // Admin User List
  const [usersList, setUsersList] = useState([]);

  // Modal Control States
  const [activeModal, setActiveModal] = useState(null);
  const [selectedExtinguisher, setSelectedExtinguisher] = useState(null);

  // Form Field States
  const [extForm, setExtForm] = useState({
    serial_number: '', location: '', type: 'Dry Chemical', size: '5 lb',
    installation_date: '', expiry_date: '', status: 'Active'
  });
  const [inspForm, setInspForm] = useState({ scheduled_date: '', scheduled_time: '', inspector_id: '' });
  const [maintForm, setMaintForm] = useState({ action_taken: '', maintenance_date: '', issues_identified: '', notes: '' });
  const [createUserForm, setCreateUserForm] = useState({ first_name: '', last_name: '', email: '', password: '', role: 'USER' });
  const [assignInspectorId, setAssignInspectorId] = useState('');

  // Password visibility states
  const [showPassword, setShowPassword] = useState({
    login: false,
    register: false,
    resetNew: false,
    resetConfirm: false,
    createUser: false
  });

  const [completeInspForm, setCompleteInspForm] = useState({ inspection_status: 'OK', issues_identified: '', notes: '' });
  const [selectedInspection, setSelectedInspection] = useState(null);

  // Load session from local storage on mount
  useEffect(() => {
    const savedToken = localStorage.getItem('tzw_token');
    const savedUser = localStorage.getItem('tzw_user');
    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(JSON.parse(savedUser));
      setView('dashboard');
    }
  }, []);

  // Alert auto-cleanup
  useEffect(() => {
    if (alert.message) {
      const timer = setTimeout(() => setAlert({ type: '', message: '' }), 5000);
      return () => clearTimeout(timer);
    }
  }, [alert]);

  // Fetch lists based on active view
  useEffect(() => {
    if (!token) return;
    if (view === 'extinguishers') {
      fetchExtinguishers(1);
    } else if (view === 'inspections') {
      fetchInspections(1);
    } else if (view === 'reports') {
      fetchReportStats();
    } else if (view === 'users' && user?.role === 'ADMIN') {
      fetchUsersList();
    } else if (view === 'dashboard') {
      fetchReportStats();
    }
  }, [view, token, extSearch, extTypeFilter, extStatusFilter, inspStatusFilter]);

  // Helper: Show alert banner
  const triggerAlert = (type, message) => {
    setAlert({ type, message });
  };

  // Helper: Request with Authorization header
  const apiRequest = async (endpoint, options = {}) => {
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      ...options.headers
    };
    
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Something went wrong');
      }
      return data;
    } catch (error) {
      triggerAlert('error', error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  // --- API CALLS ---

  const handleLogin = async (e) => {
    e.preventDefault();
    const email = e.target.email.value;
    const password = e.target.password.value;
    
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      
      localStorage.setItem('tzw_token', data.token);
      localStorage.setItem('tzw_user', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
      triggerAlert('success', `Welcome back, ${data.user.first_name}!`);
      setView('dashboard');
    } catch (err) {
      if (err.message.includes('Pending') || err.message.includes('verification')) {
        setOtpEmail(email);
        setOtpPurpose('register');
        setView('verify-otp');
      }
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    const payload = {
      first_name: e.target.first_name.value,
      last_name: e.target.last_name.value,
      email: e.target.email.value,
      password: e.target.password.value,
      role: 'USER'
    };

    try {
      const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setOtpEmail(payload.email);
      setOtpPurpose('register');
      triggerAlert('success', data.message);
      setView('verify-otp');
    } catch (err) {}
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const code = Array.from(e.target.elements)
      .filter(el => el.classList.contains('otp-box'))
      .map(el => el.value)
      .join('');

    if (code.length < 6) {
      triggerAlert('error', 'Please enter all 6 digits.');
      return;
    }

    try {
      const data = await apiRequest('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email: otpEmail, code, purpose: otpPurpose })
      });

      if (otpPurpose === 'register') {
        localStorage.setItem('tzw_token', data.token);
        localStorage.setItem('tzw_user', JSON.stringify(data.user));
        setToken(data.token);
        setUser(data.user);
        triggerAlert('success', 'Email verified and account activated!');
        setView('dashboard');
      } else if (otpPurpose === 'reset') {
        setResetOtp(code);
        setView('reset-password');
      }
    } catch (err) {}
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    const email = e.target.email.value;
    try {
      await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email })
      });
      setOtpEmail(email);
      setResetEmail(email);
      setOtpPurpose('reset');
      triggerAlert('success', 'Recovery OTP sent. Check your email!');
      setView('verify-otp');
    } catch (err) {}
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    const new_password = e.target.new_password.value;
    const confirm = e.target.confirm_password.value;

    if (new_password !== confirm) {
      triggerAlert('error', 'Passwords do not match');
      return;
    }

    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail, code: resetOtp, new_password })
      });
      triggerAlert('success', 'Password reset successful! You can now log in.');
      setView('login');
    } catch (err) {}
  };

  const handleLogout = () => {
    localStorage.removeItem('tzw_token');
    localStorage.removeItem('tzw_user');
    setToken('');
    setUser(null);
    setView('login');
    triggerAlert('success', 'Logged out successfully');
  };

  // Extinguishers CRUD
  const fetchExtinguishers = async (page = 1) => {
    let url = `/extinguishers?page=${page}&limit=${extPagination.limit}`;
    if (extSearch) url += `&search=${encodeURIComponent(extSearch)}`;
    if (extTypeFilter) url += `&type=${encodeURIComponent(extTypeFilter)}`;
    if (extStatusFilter) url += `&status=${encodeURIComponent(extStatusFilter)}`;

    try {
      const data = await apiRequest(url);
      setExtinguishers(data.data);
      setExtPagination(data.pagination);
    } catch (err) {}
  };

  const handleCreateExtinguisher = async (e) => {
    e.preventDefault();
    const today = getTodayStr();
    if (extForm.installation_date > today) {
      triggerAlert('error', 'Installation date cannot be in the future.');
      return;
    }
    if (extForm.expiry_date <= extForm.installation_date) {
      triggerAlert('error', 'Expiry date must be after the installation date.');
      return;
    }
    try {
      await apiRequest('/extinguishers', {
        method: 'POST',
        body: JSON.stringify(extForm)
      });
      triggerAlert('success', 'Fire extinguisher registered successfully');
      setActiveModal(null);
      fetchExtinguishers(1);
    } catch (err) {}
  };

  const handleUpdateExtinguisher = async (e) => {
    e.preventDefault();
    const today = getTodayStr();
    if (extForm.installation_date > today) {
      triggerAlert('error', 'Installation date cannot be in the future.');
      return;
    }
    if (extForm.expiry_date <= extForm.installation_date) {
      triggerAlert('error', 'Expiry date must be after the installation date.');
      return;
    }
    try {
      await apiRequest(`/extinguishers/${selectedExtinguisher.id}`, {
        method: 'PUT',
        body: JSON.stringify(extForm)
      });
      triggerAlert('success', 'Fire extinguisher updated successfully');
      setActiveModal(null);
      fetchExtinguishers(extPagination.page);
    } catch (err) {}
  };

  const handleDeleteExtinguisher = async (id) => {
    if (!window.confirm('Are you sure you want to delete this fire extinguisher?')) return;
    try {
      await apiRequest(`/extinguishers/${id}`, { method: 'DELETE' });
      triggerAlert('success', 'Fire extinguisher deleted successfully');
      fetchExtinguishers(extPagination.page);
    } catch (err) {}
  };

  // Inspections
  const fetchInspections = async (page = 1) => {
    let url = `/extinguishers/inspections/all?page=${page}&limit=${inspPagination.limit}`;
    if (inspStatusFilter) url += `&status=${inspStatusFilter}`;
    
    try {
      const data = await apiRequest(url);
      setInspections(data.data);
      setInspPagination(data.pagination);
    } catch (err) {}
  };

  const handleScheduleInspection = async (e) => {
    e.preventDefault();
    const today = getTodayStr();
    if (inspForm.scheduled_date < today) {
      triggerAlert('error', 'Scheduled date cannot be in the past.');
      return;
    }
    try {
      await apiRequest(`/extinguishers/${selectedExtinguisher.id}/schedule`, {
        method: 'POST',
        body: JSON.stringify(inspForm)
      });
      triggerAlert('success', 'Inspection scheduled successfully');
      setActiveModal(null);
      if (view === 'inspections') fetchInspections(1);
    } catch (err) {}
  };

  const handleCompleteInspection = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/extinguishers/inspections/${selectedInspection.id}/complete`, {
        method: 'POST',
        body: JSON.stringify(completeInspForm)
      });
      triggerAlert('success', 'Inspection completed and summary saved successfully');
      setCompleteInspForm({ inspection_status: 'OK', issues_identified: '', notes: '' });
      setActiveModal(null);
      if (view === 'inspections') fetchInspections(inspPagination.page);
    } catch (err) {}
  };

  const handleLogMaintenance = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/extinguishers/${selectedExtinguisher.id}/maintenance`, {
        method: 'POST',
        body: JSON.stringify(maintForm)
      });
      triggerAlert('success', 'Maintenance logged successfully! Extinguisher is set to Active.');
      setActiveModal(null);
      if (view === 'extinguishers') fetchExtinguishers(extPagination.page);
    } catch (err) {}
  };

  // Report statistics
  const fetchReportStats = async () => {
    try {
      const [inv, insp, comp, maint] = await Promise.all([
        apiRequest('/reports/inventory'),
        apiRequest('/reports/inspections'),
        apiRequest('/reports/compliance'),
        apiRequest('/reports/maintenance')
      ]);
      setInventoryStats(inv);
      setInspectionStats(insp);
      setComplianceStats(comp);
      setMaintenanceStats(maint);
    } catch (err) {}
  };

  // Admin users list
  const fetchUsersList = async () => {
    try {
      const data = await apiRequest('/users');
      setUsersList(data);
    } catch (err) {}
  };

  const handleUpdateUser = async (userId, role, status) => {
    try {
      await apiRequest(`/users/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({ role, status })
      });
      triggerAlert('success', 'User updated successfully');
      fetchUsersList();
    } catch (err) {}
  };

  const handleDeleteUser = async (userId) => {
    if (Number(userId) === Number(user?.id)) {
      triggerAlert('error', 'You cannot delete your own Administrator account');
      return;
    }
    if (!window.confirm('Are you sure you want to delete this user? This will remove all their system credentials and set any assigned inspections or maintenance logs to unassigned.')) return;
    try {
      await apiRequest(`/users/${userId}`, {
        method: 'DELETE'
      });
      triggerAlert('success', 'User account deleted successfully');
      fetchUsersList();
    } catch (err) {}
  };

  const handleAdminCreateUser = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        body: JSON.stringify(createUserForm)
      });
      triggerAlert('success', 'User account created successfully');
      setCreateUserForm({ first_name: '', last_name: '', email: '', password: '', role: 'USER' });
      setActiveModal(null);
      fetchUsersList();
    } catch (err) {}
  };

  const handleAssignExtinguisher = async (e) => {
    e.preventDefault();
    try {
      if (!assignInspectorId) {
        if (selectedExtinguisher.assignment_id) {
          await apiRequest(`/extinguishers/assignments/${selectedExtinguisher.assignment_id}`, {
            method: 'DELETE'
          });
          triggerAlert('success', 'Extinguisher assignment removed');
        } else {
          triggerAlert('info', 'Extinguisher is already unassigned');
        }
      } else {
        await apiRequest('/extinguishers/assignments', {
          method: 'POST',
          body: JSON.stringify({
            extinguisher_id: selectedExtinguisher.id,
            inspector_id: Number(assignInspectorId)
          })
        });
        triggerAlert('success', 'Extinguisher successfully assigned to Inspector');
      }
      setAssignInspectorId('');
      setActiveModal(null);
      fetchExtinguishers(extPagination.page);
    } catch (err) {}
  };

  // Export reports
  const handleExportCSV = async (reportTypeArg) => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/reports/export/csv?report=${reportTypeArg}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tzw_${reportTypeArg}_report.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      triggerAlert('success', 'CSV downloaded successfully');
    } catch (err) {
      triggerAlert('error', 'Failed to export CSV');
    } finally {
      setLoading(false);
    }
  };

  const handleExportPDF = async (reportTypeArg) => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/reports/export/pdf?report=${reportTypeArg}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tzw_${reportTypeArg}_report.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      triggerAlert('success', 'PDF downloaded successfully');
    } catch (err) {
      triggerAlert('error', 'Failed to export PDF');
    } finally {
      setLoading(false);
    }
  };

  // Modal Openers
  const openCreateModal = () => {
    setExtForm({
      serial_number: '', location: '', type: 'Dry Chemical', size: '5 lb',
      installation_date: getTodayStr(),
      expiry_date: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      status: 'Active'
    });
    setSelectedExtinguisher(null);
    setActiveModal('create-ext');
  };

  const openEditModal = (ext) => {
    const expiry = ext.expiry_date.split('T')[0];
    const today = getTodayStr();
    const status = expiry < today ? 'Expired' : ext.status;
    setExtForm({
      serial_number: ext.serial_number,
      location: ext.location,
      type: ext.type,
      size: ext.size,
      installation_date: ext.installation_date.split('T')[0],
      expiry_date: expiry,
      status: status
    });
    setSelectedExtinguisher(ext);
    setActiveModal('edit-ext');
  };

  const openScheduleModal = (ext) => {
    setSelectedExtinguisher(ext);
    setInspForm({
      scheduled_date: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      scheduled_time: '09:00',
      inspector_id: ''
    });
    setActiveModal('schedule-insp');
  };

  const openMaintenanceModal = (ext) => {
    setSelectedExtinguisher(ext);
    setMaintForm({
      action_taken: '',
      maintenance_date: new Date().toISOString().split('T')[0],
      issues_identified: ext.status === 'Expired' ? 'Extinguisher has reached its expiration date.' : '',
      notes: ''
    });
    setActiveModal('log-maint');
  };

  const handleOtpKeyUp = (e, index) => {
    const val = e.target.value;
    if (val.length === 1 && index < 5) {
      e.target.nextSibling.focus();
    } else if (val.length === 0 && index > 0) {
      e.target.previousSibling.focus();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      
      {/* Toast Alert Banner */}
      {alert.message && (
        <div style={{ position: 'fixed', top: '20px', right: '20px', zIndex: 1000, minWidth: '300px' }}>
          <div className={`alert-banner alert-${alert.type}`}>
            <span style={{ fontSize: '1.25rem' }}>{alert.type === 'success' ? '✓' : '⚠'}</span>
            <div>{alert.message}</div>
          </div>
        </div>
      )}

      {/* Navigation Header */}
      {user && (
        <header className="navbar">
          <a href="#" className="nav-brand" onClick={() => setView('dashboard')}>
            <span>🔥</span> TZW LTD Safety
          </a>
          <nav>
            <ul className="nav-links">
              <li>
                <span className={`nav-link ${view === 'dashboard' ? 'active' : ''}`} onClick={() => setView('dashboard')}>
                  Dashboard
                </span>
              </li>
              <li>
                <span className={`nav-link ${view === 'extinguishers' ? 'active' : ''}`} onClick={() => setView('extinguishers')}>
                  Extinguishers
                </span>
              </li>
              <li>
                <span className={`nav-link ${view === 'inspections' ? 'active' : ''}`} onClick={() => setView('inspections')}>
                  Inspections
                </span>
              </li>
              <li>
                <span className={`nav-link ${view === 'reports' ? 'active' : ''}`} onClick={() => setView('reports')}>
                  Reports
                </span>
              </li>
              {user.role === 'ADMIN' && (
                <li>
                  <span className={`nav-link ${view === 'users' ? 'active' : ''}`} onClick={() => setView('users')}>
                    Users
                  </span>
                </li>
              )}
            </ul>
          </nav>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>{user.first_name} {user.last_name}</div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Role: {user.role}</div>
            </div>
            <button className="btn btn-secondary" style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }} onClick={handleLogout}>
              Logout
            </button>
          </div>
        </header>
      )}

      {/* Main View Area */}
      <main style={{ flex: 1, padding: user ? '2rem' : 0 }}>
        
        {/* VIEW: LOGIN */}
        {view === 'login' && (
          <div className="auth-container">
            <div className="glass-panel auth-card">
              <div className="auth-header">
                <span style={{ fontSize: '3rem' }}>🔥</span>
                <h2 style={{ marginTop: '0.5rem' }}>TZW LTD</h2>
                <p>Fire Extinguisher Management System</p>
              </div>
              <form onSubmit={handleLogin}>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input type="email" name="email" className="form-input" placeholder="admin@tzw.com" required />
                </div>
                <div className="form-group">
                  <label className="form-label">Password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword.login ? 'text' : 'password'}
                      name="password"
                      className="form-input"
                      style={{ paddingRight: '2.5rem' }}
                      placeholder="••••••••"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword({ ...showPassword, login: !showPassword.login })}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '1.1rem',
                        color: 'var(--text-secondary)',
                        padding: '5px'
                      }}
                    >
                      {showPassword.login ? '👁️' : '🙈'}
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                  <span className="nav-link" style={{ fontSize: '0.85rem' }} onClick={() => setView('forgot-password')}>
                    Forgot Password?
                  </span>
                </div>
                <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
                  {loading ? <div className="spinner"></div> : 'Login'}
                </button>
              </form>
              <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Don't have an account?{' '}
                <span className="nav-link" style={{ fontWeight: 'bold' }} onClick={() => setView('register')}>
                  Register Now
                </span>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: REGISTER */}
        {view === 'register' && (
          <div className="auth-container">
            <div className="glass-panel auth-card" style={{ maxWidth: '500px' }}>
              <div className="auth-header">
                <h2>Account Registration</h2>
                <p>Create a secure portal login profile</p>
              </div>
              <form onSubmit={handleRegister}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label">First Name</label>
                    <input type="text" name="first_name" className="form-input" required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Last Name</label>
                    <input type="text" name="last_name" className="form-input" required />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input type="email" name="email" className="form-input" required />
                </div>
                <div className="form-group">
                  <label className="form-label">Role Profile</label>
                  <input type="text" className="form-input" value="USER (Facility Staff)" disabled />
                </div>
                <div className="form-group">
                  <label className="form-label">Password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword.register ? 'text' : 'password'}
                      name="password"
                      className="form-input"
                      style={{ paddingRight: '2.5rem' }}
                      placeholder="Min. 6 characters"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword({ ...showPassword, register: !showPassword.register })}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '1.1rem',
                        color: 'var(--text-secondary)',
                        padding: '5px'
                      }}
                    >
                      {showPassword.register ? '👁️' : '🙈'}
                    </button>
                  </div>
                </div>
                <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '1rem' }} disabled={loading}>
                  {loading ? <div className="spinner"></div> : 'Register Account'}
                </button>
              </form>
              <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                Already registered?{' '}
                <span className="nav-link" style={{ fontWeight: 'bold' }} onClick={() => setView('login')}>
                  Login Instead
                </span>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: OTP VERIFICATION */}
        {view === 'verify-otp' && (
          <div className="auth-container">
            <div className="glass-panel auth-card">
              <div className="auth-header">
                <h2>Verify Code</h2>
                <p>We've sent a 6-digit OTP code to <strong style={{ color: 'white' }}>{otpEmail}</strong></p>
              </div>
              <form onSubmit={handleVerifyOtp}>
                <div className="otp-input-container">
                  {[0,1,2,3,4,5].map((i) => (
                    <input
                      key={i}
                      type="text"
                      maxLength={1}
                      className="otp-box"
                      pattern="[0-9]"
                      required
                      onKeyUp={(e) => handleOtpKeyUp(e, i)}
                    />
                  ))}
                </div>
                <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '1rem' }}>
                  Verify & Continue
                </button>
              </form>
              <div style={{ marginTop: '1.5rem', textAlign: 'center' }}>
                <span className="nav-link" onClick={() => setView('login')}>
                  Back to Login
                </span>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: FORGOT PASSWORD */}
        {view === 'forgot-password' && (
          <div className="auth-container">
            <div className="glass-panel auth-card">
              <div className="auth-header">
                <h2>Recover Password</h2>
                <p>Enter your email to receive recovery instructions</p>
              </div>
              <form onSubmit={handleForgotPassword}>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input type="email" name="email" className="form-input" required />
                </div>
                <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '1rem' }}>
                  Request OTP Code
                </button>
              </form>
              <div style={{ marginTop: '1.5rem', textAlign: 'center' }}>
                <span className="nav-link" onClick={() => setView('login')}>
                  Back to Login
                </span>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: RESET PASSWORD */}
        {view === 'reset-password' && (
          <div className="auth-container">
            <div className="glass-panel auth-card">
              <div className="auth-header">
                <h2>Set New Password</h2>
                <p>Complete verification by updating your password credentials</p>
              </div>
              <form onSubmit={handleResetPassword}>
                <div className="form-group">
                  <label className="form-label">New Password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword.resetNew ? 'text' : 'password'}
                      name="new_password"
                      className="form-input"
                      style={{ paddingRight: '2.5rem' }}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword({ ...showPassword, resetNew: !showPassword.resetNew })}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '1.1rem',
                        color: 'var(--text-secondary)',
                        padding: '5px'
                      }}
                    >
                      {showPassword.resetNew ? '👁️' : '🙈'}
                    </button>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Confirm Password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword.resetConfirm ? 'text' : 'password'}
                      name="confirm_password"
                      className="form-input"
                      style={{ paddingRight: '2.5rem' }}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword({ ...showPassword, resetConfirm: !showPassword.resetConfirm })}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '1.1rem',
                        color: 'var(--text-secondary)',
                        padding: '5px'
                      }}
                    >
                      {showPassword.resetConfirm ? '👁️' : '🙈'}
                    </button>
                  </div>
                </div>
                <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '1rem' }}>
                  Update Password
                </button>
              </form>
            </div>
          </div>
        )}

        {/* VIEW: DASHBOARD */}
        {view === 'dashboard' && (
          <div className="animate-fade-in">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
              <div>
                <h2>TZW LTD Operations Control Dashboard</h2>
                <p style={{ color: 'var(--text-secondary)' }}>Welcome, {user.first_name} ({user.role})</p>
              </div>
              <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                System Status: <span style={{ color: 'var(--color-success)', fontWeight: 'bold' }}>● ONLINE</span>
              </div>
            </div>

            {/* Metrics cards grid */}
            <div className="dashboard-grid">
              <div className="glass-panel stat-card">
                <div className="stat-header">
                  <span>Inventory Count</span>
                  <span>📦</span>
                </div>
                <div className="stat-value">{inventoryStats ? inventoryStats.totalCount : '-'}</div>
                <div className="stat-footer">Total registered equipment</div>
              </div>

              <div className="glass-panel stat-card">
                <div className="stat-header">
                  <span>Compliance Rate</span>
                  <span>🛡️</span>
                </div>
                <div className="stat-value" style={{ color: 'var(--color-success)' }}>
                  {complianceStats ? `${complianceStats.complianceRate}%` : '-'}
                </div>
                <div className="stat-footer">Active & in-date status</div>
              </div>

              <div className="glass-panel stat-card">
                <div className="stat-header">
                  <span>Pending Inspections</span>
                  <span>📅</span>
                </div>
                <div className="stat-value" style={{ color: 'var(--color-warning)' }}>
                  {inspectionStats ? inspectionStats.counts.pending : '-'}
                </div>
                <div className="stat-footer">Requires action</div>
              </div>

              <div className="glass-panel stat-card">
                <div className="stat-header">
                  <span>Completed Maintenances</span>
                  <span>🛠️</span>
                </div>
                <div className="stat-value">{maintenanceStats ? maintenanceStats.totalLogs : '-'}</div>
                <div className="stat-footer">Lifetime logged actions</div>
              </div>
            </div>

            {/* Split layout */}
            <div style={{ display: 'grid', gridTemplateColumns: '3fr 2fr', gap: '2.5rem' }}>
              
              {/* Left Column: SVG Graph */}
              <div className="glass-panel">
                <h3 style={{ marginBottom: '1.5rem' }}>Equipment Type Distribution</h3>
                {inventoryStats ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {Object.entries(inventoryStats.byType).map(([type, count]) => {
                      const percentage = Math.round((count / (inventoryStats.totalCount || 1)) * 100);
                      return (
                        <div key={type} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 40px', alignItems: 'center', gap: '1rem' }}>
                          <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{type}</span>
                          <div style={{ height: '10px', background: 'rgba(255,255,255,0.05)', borderRadius: '9999px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${percentage}%`, background: 'linear-gradient(90deg, var(--accent-red), var(--accent-orange))', borderRadius: '9999px' }}></div>
                          </div>
                          <span style={{ fontSize: '0.9rem', fontWeight: 'bold', textAlign: 'right' }}>{count}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p>Loading analytics data...</p>
                )}

                <div style={{ marginTop: '2.5rem', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" onClick={() => setView('reports')}>
                    Open Detailed Analytics
                  </button>
                  <button className="btn btn-secondary" onClick={() => setView('extinguishers')}>
                    Manage Extinguishers
                  </button>
                </div>
              </div>

              {/* Right Column: Recent Activity Logs */}
              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ marginBottom: '1rem' }}>Recent Inspections</h3>
                  {inspectionStats && inspectionStats.recent.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {inspectionStats.recent.map(insp => (
                        <div key={insp.id} style={{ display: 'flex', justifycontent: 'space-between', alignItems: 'center', padding: '0.6rem', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                          <div>
                            <div style={{ fontSize: '0.9rem', fontWeight: 'bold' }}>{insp.serial_number}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{insp.location}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className={`badge badge-${insp.status.toLowerCase()}`}>{insp.status}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>{insp.scheduled_date.split('T')[0]}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No recent inspections logged.</p>
                  )}
                </div>
                <button className="btn btn-secondary" style={{ marginTop: '1rem', width: '100%' }} onClick={() => setView('inspections')}>
                  View All Inspections
                </button>
              </div>

            </div>
          </div>
        )}

        {/* VIEW: EXTINGUISHERS LIST */}
        {view === 'extinguishers' && (
          <div className="animate-fade-in">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
              <div>
                <h2>Fire Extinguisher Inventory</h2>
                <p style={{ color: 'var(--text-secondary)' }}>Log, inspect, and update safety equipment</p>
              </div>
              {user.role === 'ADMIN' && (
                <button className="btn btn-primary" onClick={openCreateModal}>
                  ➕ Register New Extinguisher
                </button>
              )}
            </div>

            {/* Filter Bar */}
            <div className="glass-panel" style={{ padding: '1rem', display: 'flex', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
              <div style={{ flex: 1, minWidth: '200px' }}>
                <input
                  type="text"
                  placeholder="Search by serial number or location..."
                  className="form-input"
                  value={extSearch}
                  onChange={(e) => setExtSearch(e.target.value)}
                />
              </div>
              <div style={{ width: '180px' }}>
                <select className="form-select" value={extTypeFilter} onChange={(e) => setExtTypeFilter(e.target.value)}>
                  <option value="">All Types</option>
                  <option value="Water">Water</option>
                  <option value="CO2">CO₂</option>
                  <option value="Foam">Foam</option>
                  <option value="Dry Chemical">Dry Chemical</option>
                </select>
              </div>
              <div style={{ width: '180px' }}>
                <select className="form-select" value={extStatusFilter} onChange={(e) => setExtStatusFilter(e.target.value)}>
                  <option value="">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Expired">Expired</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            {/* Data Table */}
            <div className="glass-panel" style={{ padding: 0 }}>
              <div className="table-container">
                <table className="glass-table">
                  <thead>
                    <tr>
                      <th>Serial Number</th>
                      <th>Location</th>
                      <th>Type</th>
                      <th>Size</th>
                      <th>Exp. Date</th>
                      <th>Status</th>
                      <th>Assigned Inspector</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {extinguishers.length > 0 ? (
                      extinguishers.map(ext => (
                        <tr key={ext.id}>
                          <td style={{ fontWeight: 'bold', color: 'white' }}>{ext.serial_number}</td>
                          <td>{ext.location}</td>
                          <td>{ext.type}</td>
                          <td>{ext.size}</td>
                          <td style={{ color: ext.status === 'Expired' ? '#f87171' : 'inherit' }}>
                            {ext.expiry_date.split('T')[0]}
                          </td>
                          <td>
                            <span className={`badge badge-${ext.status.toLowerCase()}`}>{ext.status}</span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span style={{ fontSize: '0.9rem' }}>
                                {ext.inspector_first_name ? `${ext.inspector_first_name} ${ext.inspector_last_name}` : <em style={{ color: 'var(--text-muted)' }}>Unassigned</em>}
                              </span>
                              {user.role === 'ADMIN' && (
                                <button
                                  className="btn btn-secondary"
                                  style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', height: 'auto', display: 'inline-flex' }}
                                  onClick={() => {
                                    setSelectedExtinguisher(ext);
                                    setAssignInspectorId(ext.inspector_id || '');
                                    fetchUsersList();
                                    setActiveModal('assign-ext');
                                  }}
                                >
                                  Assign
                                </button>
                              )}
                            </div>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '0.5rem' }}>
                              
                              {/* Schedule Action (User & Admin) */}
                              {['ADMIN', 'USER'].includes(user.role) && (
                                <button className="btn btn-secondary" style={{ padding: '0.4rem 0.75rem', fontSize: '0.75rem' }} onClick={() => openScheduleModal(ext)}>
                                  Schedule
                                </button>
                              )}

                              {/* Maintenance Action (Inspector & Admin) */}
                              {['ADMIN', 'INSPECTOR'].includes(user.role) && (
                                <button className="btn btn-secondary" style={{ padding: '0.4rem 0.75rem', fontSize: '0.75rem' }} onClick={() => openMaintenanceModal(ext)}>
                                  Log Service
                                </button>
                              )}

                              {/* Edit/Delete (Admin) */}
                              {user.role === 'ADMIN' && (
                                <>
                                  <button className="btn btn-secondary" style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem', color: '#60a5fa' }} onClick={() => openEditModal(ext)}>
                                    ✏️
                                  </button>
                                  <button className="btn btn-danger" style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem' }} onClick={() => handleDeleteExtinguisher(ext.id)}>
                                    🗑️
                                  </button>
                                </>
                              )}

                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                          No fire extinguishers found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="pagination-container" style={{ padding: '1rem' }}>
                <div>
                  Showing {extinguishers.length} of {extPagination.total} extinguishers
                </div>
                <div className="pagination-controls">
                  <button
                    className="btn btn-secondary"
                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                    disabled={extPagination.page <= 1}
                    onClick={() => fetchExtinguishers(extPagination.page - 1)}
                  >
                    Previous
                  </button>
                  <button
                    className="btn btn-secondary"
                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                    disabled={extPagination.page >= extPagination.totalPages}
                    onClick={() => fetchExtinguishers(extPagination.page + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: INSPECTIONS LIST */}
        {view === 'inspections' && (
          <div className="animate-fade-in">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
              <div>
                <h2>Scheduled Inspections</h2>
                <p style={{ color: 'var(--text-secondary)' }}>Track and perform upcoming inspections</p>
              </div>
            </div>

            {/* Filter */}
            <div className="glass-panel" style={{ padding: '1rem', display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
              <div style={{ width: '200px' }}>
                <select className="form-select" value={inspStatusFilter} onChange={(e) => setInspStatusFilter(e.target.value)}>
                  <option value="">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                  <option value="Overdue">Overdue</option>
                </select>
              </div>
            </div>

            {/* Table */}
            <div className="glass-panel" style={{ padding: 0 }}>
              <div className="table-container">
                <table className="glass-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Extinguisher Serial</th>
                      <th>Location</th>
                      <th>Scheduled Date</th>
                      <th>Scheduled Time</th>
                      <th>Status</th>
                      <th>Assigned Inspector</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspections.length > 0 ? (
                      inspections.map(insp => (
                        <tr key={insp.id}>
                          <td>#{insp.id}</td>
                          <td style={{ fontWeight: 'bold' }}>{insp.serial_number}</td>
                          <td>{insp.location}</td>
                          <td>{insp.scheduled_date.split('T')[0]}</td>
                          <td>{insp.scheduled_time}</td>
                          <td>
                            <span className={`badge badge-${insp.status.toLowerCase()}`}>{insp.status}</span>
                          </td>
                          <td>
                            {insp.inspector_first_name ? `${insp.inspector_first_name} ${insp.inspector_last_name}` : <em style={{ color: 'var(--text-muted)' }}>Unassigned</em>}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '0.5rem', justifyContent: 'flex-end', width: '100%' }}>
                              {insp.status === 'Pending' && (user.role === 'ADMIN' || (user.role === 'INSPECTOR' && Number(user.id) === Number(insp.inspector_id))) && (
                                <button
                                  className="btn btn-primary"
                                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                                  onClick={() => {
                                    setSelectedInspection(insp);
                                    setCompleteInspForm({ inspection_status: 'OK', issues_identified: '', notes: '' });
                                    setActiveModal('complete-insp');
                                  }}
                                >
                                  Complete
                                </button>
                              )}
                              {insp.status === 'Completed' && insp.inspection_status && (
                                <button
                                  className="btn btn-secondary"
                                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                                  onClick={() => {
                                    setSelectedInspection(insp);
                                    setActiveModal('view-insp-summary');
                                  }}
                                >
                                  View Summary
                                </button>
                              )}
                              {!(insp.status === 'Pending' && (user.role === 'ADMIN' || (user.role === 'INSPECTOR' && Number(user.id) === Number(insp.inspector_id)))) && !(insp.status === 'Completed' && insp.inspection_status) && (
                                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>-</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                          No inspections found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="pagination-container" style={{ padding: '1rem' }}>
                <div>
                  Showing {inspections.length} of {inspPagination.total} inspection schedules
                </div>
                <div className="pagination-controls">
                  <button
                    className="btn btn-secondary"
                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                    disabled={inspPagination.page <= 1}
                    onClick={() => fetchInspections(inspPagination.page - 1)}
                  >
                    Previous
                  </button>
                  <button
                    className="btn btn-secondary"
                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                    disabled={inspPagination.page >= inspPagination.totalPages}
                    onClick={() => fetchInspections(inspPagination.page + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: REPORTS & ANALYTICS */}
        {view === 'reports' && (
          <div className="animate-fade-in">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
              <div>
                <h2>Real-Time Compliance & Reporting</h2>
                <p style={{ color: 'var(--text-secondary)' }}>Export data sheets and view audit dashboards</p>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button className="btn btn-secondary" style={{ background: '#1e293b' }} onClick={() => handleExportCSV(reportType)}>
                  📥 Export CSV
                </button>
                <button className="btn btn-primary" onClick={() => handleExportPDF(reportType)}>
                  📄 Export PDF
                </button>
              </div>
            </div>

            {/* Report Selector Tabs */}
            <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--border-glass)', marginBottom: '2rem' }}>
              {['inventory', 'inspections', 'compliance', 'maintenance'].map(tab => (
                <button
                  key={tab}
                  className={`nav-link ${reportType === tab ? 'active' : ''}`}
                  style={{ background: 'none', border: 'none', padding: '0.75rem 1rem', fontSize: '1rem', fontWeight: 'bold' }}
                  onClick={() => setReportType(tab)}
                >
                  {tab.toUpperCase()} REPORT
                </button>
              ))}
            </div>

            {/* Active Report Panel */}
            <div className="glass-panel" style={{ minHeight: '350px' }}>
              
              {/* Tab Content: INVENTORY */}
              {reportType === 'inventory' && inventoryStats && (
                <div>
                  <h3 style={{ marginBottom: '1.5rem' }}>Inventory Report Summary</h3>
                  <div className="dashboard-grid">
                    <div className="stat-card">
                      <div className="stat-header">Total Extinguishers</div>
                      <div className="stat-value">{inventoryStats.totalCount}</div>
                    </div>
                    {Object.entries(inventoryStats.byType).map(([type, count]) => (
                      <div key={type} className="stat-card">
                        <div className="stat-header">{type} Class</div>
                        <div className="stat-value">{count}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: '2rem' }}>
                    <h4 style={{ marginBottom: '1rem' }}>Extinguisher Status Overview</h4>
                    <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
                      {Object.entries(inventoryStats.byStatus).map(([status, count]) => (
                        <div key={status} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', background: 'rgba(255,255,255,0.03)', padding: '0.75rem 1.25rem', borderRadius: '8px', border: '1px solid var(--border-glass)' }}>
                          <span className={`badge badge-${status.toLowerCase()}`}>{status}</span>
                          <span style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>{count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab Content: INSPECTIONS */}
              {reportType === 'inspections' && inspectionStats && (
                <div>
                  <h3 style={{ marginBottom: '1.5rem' }}>Inspection Schedules Report</h3>
                  <div className="dashboard-grid">
                    <div className="stat-card">
                      <div className="stat-header" style={{ color: 'var(--color-warning)' }}>Pending Inspections</div>
                      <div className="stat-value">{inspectionStats.counts.pending}</div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-header" style={{ color: 'var(--color-success)' }}>Completed Inspections</div>
                      <div className="stat-value">{inspectionStats.counts.completed}</div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-header" style={{ color: 'var(--color-error)' }}>Overdue Inspections</div>
                      <div className="stat-value">{inspectionStats.counts.overdue}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab Content: COMPLIANCE */}
              {reportType === 'compliance' && complianceStats && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '2rem', alignItems: 'center' }}>
                  <div style={{ textAlign: 'center' }}>
                    <h4 style={{ marginBottom: '1rem' }}>Operational Rating</h4>
                    <div style={{ position: 'relative', width: '160px', height: '160px', margin: '0 auto' }}>
                      <svg width="160" height="160" viewBox="0 0 160 160">
                        <circle cx="80" cy="80" r="70" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="12" />
                        <circle
                          cx="80" cy="80" r="70"
                          fill="none"
                          stroke={complianceStats.complianceRate > 80 ? 'var(--color-success)' : 'var(--color-warning)'}
                          strokeWidth="12"
                          strokeDasharray={2 * Math.PI * 70}
                          strokeDashoffset={2 * Math.PI * 70 * (1 - complianceStats.complianceRate / 100)}
                          strokeLinecap="round"
                          transform="rotate(-90 80 80)"
                        />
                      </svg>
                      <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
                        <span style={{ fontSize: '2rem', fontWeight: '800' }}>{complianceStats.complianceRate}%</span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>COMPLIANT</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 style={{ marginBottom: '1.5rem' }}>Compliance Indicators</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      <div style={{ display: 'flex', justifycontent: 'space-between', padding: '0.75rem', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <span>Expired Extinguishers</span>
                        <span style={{ fontWeight: 'bold', color: 'var(--color-error)' }}>{complianceStats.expiredCount}</span>
                      </div>
                      <div style={{ display: 'flex', justifycontent: 'space-between', padding: '0.75rem', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <span>Upcoming Expirations (30 Days)</span>
                        <span style={{ fontWeight: 'bold', color: 'var(--color-warning)' }}>{complianceStats.upcomingExpiryCount}</span>
                      </div>
                      <div style={{ display: 'flex', justifycontent: 'space-between', padding: '0.75rem', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <span>Fully Compliant Units</span>
                        <span style={{ fontWeight: 'bold', color: 'var(--color-success)' }}>{complianceStats.compliantCount}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab Content: MAINTENANCE */}
              {reportType === 'maintenance' && maintenanceStats && (
                <div>
                  <h3 style={{ marginBottom: '1.5rem' }}>Maintenance Summary</h3>
                  <div className="dashboard-grid" style={{ gridTemplateColumns: '1fr 2fr' }}>
                    <div className="stat-card">
                      <div className="stat-header">Total Service Logs</div>
                      <div className="stat-value">{maintenanceStats.totalLogs}</div>
                    </div>
                    <div className="stat-card" style={{ display: 'block' }}>
                      <div className="stat-header" style={{ marginBottom: '1rem' }}>Distribution by Equipment Type</div>
                      <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                        {Object.entries(maintenanceStats.frequencyByType).map(([type, count]) => (
                          <div key={type} style={{ background: 'rgba(255,255,255,0.02)', padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid var(--border-glass)' }}>
                            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{type}:</span>{' '}
                            <strong style={{ color: 'white' }}>{count} logs</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: '2rem' }}>
                    <h4 style={{ marginBottom: '1rem' }}>Recent Logged Maintenance</h4>
                    <div className="table-container">
                      <table className="glass-table">
                        <thead>
                          <tr>
                            <th>Extinguisher</th>
                            <th>Action Taken</th>
                            <th>Date</th>
                            <th>Issues Identified</th>
                            <th>Inspector</th>
                          </tr>
                        </thead>
                        <tbody>
                          {maintenanceStats.recent.map(maint => (
                            <tr key={maint.id}>
                              <td>{maint.serial_number} ({maint.location})</td>
                              <td>{maint.action_taken}</td>
                              <td>{maint.maintenance_date.split('T')[0]}</td>
                              <td>{maint.issues_identified || 'None'}</td>
                              <td>{maint.first_name} {maint.last_name}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

            </div>
          </div>
        )}

        {/* VIEW: ADMIN USER MANAGEMENT */}
        {view === 'users' && user?.role === 'ADMIN' && (
          <div className="animate-fade-in">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
              <h2>System Access & Role Control</h2>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setCreateUserForm({ first_name: '', last_name: '', email: '', password: '', role: 'USER' });
                  setActiveModal('create-user');
                }}
              >
                ➕ Create New User
              </button>
            </div>
            <div className="glass-panel" style={{ padding: 0 }}>
              <div className="table-container">
                <table className="glass-table">
                  <thead>
                    <tr>
                      <th>Full Name</th>
                      <th>Email</th>
                      <th>Registration Date</th>
                      <th>Role</th>
                      <th>Account Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersList.map(u => (
                      <tr key={u.id}>
                        <td style={{ fontWeight: 'bold', color: 'white' }}>{u.first_name} {u.last_name}</td>
                        <td>{u.email}</td>
                        <td>{new Date(u.created_at).toLocaleDateString()}</td>
                        <td>
                          <select
                            className="form-select"
                            style={{ padding: '0.25rem 0.5rem', width: '130px', fontSize: '0.85rem' }}
                            value={u.role}
                            onChange={(e) => handleUpdateUser(u.id, e.target.value, u.status)}
                          >
                            <option value="USER">USER</option>
                            <option value="INSPECTOR">INSPECTOR</option>
                            <option value="ADMIN">ADMIN</option>
                          </select>
                        </td>
                        <td>
                          <span className={`badge ${u.status === 'Active' ? 'badge-active' : u.status === 'Pending' ? 'badge-pending' : 'badge-inactive'}`}>
                            {u.status}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.5rem', alignItems: 'center' }}>
                            {Number(u.id) !== Number(user?.id) ? (
                              <button
                                className={u.status === 'Active' ? 'btn btn-secondary' : 'btn btn-primary'}
                                style={{ padding: '0.4rem 0.75rem', fontSize: '0.75rem' }}
                                onClick={() => handleUpdateUser(u.id, u.role, u.status === 'Active' ? 'Inactive' : 'Active')}
                              >
                                {u.status === 'Active' ? 'Deactivate' : 'Activate'}
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Verified ✓</span>
                            )}
                            {Number(u.id) !== Number(user?.id) && (
                              <button
                                className="btn btn-danger"
                                style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem' }}
                                onClick={() => handleDeleteUser(u.id)}
                                title="Delete User Account"
                              >
                                🗑️
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* --- MODAL FLOWS --- */}
      {activeModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          
          {/* MODAL: REGISTER / EDIT EXTINGUISHER */}
          {(activeModal === 'create-ext' || activeModal === 'edit-ext') && (
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '550px', background: 'var(--bg-secondary)' }}>
              <h3>{activeModal === 'create-ext' ? 'Register New Extinguisher' : 'Update Extinguisher Details'}</h3>
              <form onSubmit={activeModal === 'create-ext' ? handleCreateExtinguisher : handleUpdateExtinguisher} style={{ marginTop: '1.5rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label">Serial Number</label>
                    <input
                      type="text"
                      className="form-input"
                      value={extForm.serial_number}
                      placeholder="e.g. EXT-2026-X12"
                      required
                      onChange={(e) => setExtForm({ ...extForm, serial_number: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Status</label>
                    <select
                      className="form-select"
                      value={extForm.status}
                      onChange={(e) => {
                        const today = getTodayStr();
                        const isExpired = extForm.expiry_date && extForm.expiry_date < today;
                        setExtForm({ ...extForm, status: isExpired ? 'Expired' : e.target.value });
                      }}
                    >
                      <option value="Active" disabled={extForm.expiry_date && extForm.expiry_date < getTodayStr()}>Active</option>
                      <option value="Maintenance" disabled={extForm.expiry_date && extForm.expiry_date < getTodayStr()}>Maintenance</option>
                      <option value="Expired">Expired</option>
                      <option value="Inactive" disabled={extForm.expiry_date && extForm.expiry_date < getTodayStr()}>Inactive</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Location Description</label>
                  <input
                    type="text"
                    className="form-input"
                    value={extForm.location}
                    placeholder="e.g. Server Room 4, Floor 2"
                    required
                    onChange={(e) => setExtForm({ ...extForm, location: e.target.value })}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label">Chemical Agent Type</label>
                    <select
                      className="form-select"
                      value={extForm.type}
                      onChange={(e) => setExtForm({ ...extForm, type: e.target.value })}
                    >
                      <option value="Water">Water</option>
                      <option value="CO2">CO₂</option>
                      <option value="Foam">Foam</option>
                      <option value="Dry Chemical">Dry Chemical</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Cylinder Weight/Size</label>
                    <select
                      className="form-select"
                      value={extForm.size}
                      onChange={(e) => setExtForm({ ...extForm, size: e.target.value })}
                    >
                      <option value="2.5 lb">2.5 lb</option>
                      <option value="5 lb">5 lb</option>
                      <option value="9 lb">9 lb</option>
                      <option value="12 lb">12 lb</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label">Installation Date</label>
                    <input
                      type="date"
                      className="form-input"
                      value={extForm.installation_date}
                      required
                      onChange={(e) => setExtForm({ ...extForm, installation_date: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Expiry Date</label>
                    <input
                      type="date"
                      className="form-input"
                      value={extForm.expiry_date}
                      required
                      onChange={(e) => {
                        const expiry = e.target.value;
                        const today = getTodayStr();
                        const status = expiry && expiry < today ? 'Expired' : (extForm.status === 'Expired' ? 'Active' : extForm.status);
                        setExtForm({ ...extForm, expiry_date: expiry, status });
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    {activeModal === 'create-ext' ? 'Register Unit' : 'Save Details'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* MODAL: SCHEDULE INSPECTION */}
          {activeModal === 'schedule-insp' && (
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '500px', background: 'var(--bg-secondary)' }}>
              <h3>Schedule Inspection</h3>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                Unit: <strong style={{ color: 'white' }}>{selectedExtinguisher.serial_number}</strong> ({selectedExtinguisher.location})
              </p>
              <form onSubmit={handleScheduleInspection} style={{ marginTop: '1.5rem' }}>
                <div className="form-group">
                  <label className="form-label">Scheduled Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={inspForm.scheduled_date}
                    required
                    min={getTodayStr()}
                    onChange={(e) => setInspForm({ ...inspForm, scheduled_date: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Scheduled Time</label>
                  <input
                    type="time"
                    className="form-input"
                    value={inspForm.scheduled_time}
                    required
                    onChange={(e) => setInspForm({ ...inspForm, scheduled_time: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Assign Inspector ID (Optional)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={inspForm.inspector_id}
                    placeholder="Enter user database ID"
                    onChange={(e) => setInspForm({ ...inspForm, inspector_id: e.target.value })}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Confirm Schedule
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* MODAL: LOG MAINTENANCE ACTIVITY */}
          {activeModal === 'log-maint' && (
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '500px', background: 'var(--bg-secondary)' }}>
              <h3>Log Maintenance Report</h3>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                Unit: <strong style={{ color: 'white' }}>{selectedExtinguisher.serial_number}</strong> ({selectedExtinguisher.location})
              </p>
              <form onSubmit={handleLogMaintenance} style={{ marginTop: '1.5rem' }}>
                <div className="form-group">
                  <label className="form-label">Maintenance Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={maintForm.maintenance_date}
                    required
                    onChange={(e) => setMaintForm({ ...maintForm, maintenance_date: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Action Taken</label>
                  <input
                    type="text"
                    className="form-input"
                    value={maintForm.action_taken}
                    placeholder="e.g. Recharged cylinder, replaced pressure gauge"
                    required
                    onChange={(e) => setMaintForm({ ...maintForm, action_taken: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Issues Identified</label>
                  <input
                    type="text"
                    className="form-input"
                    value={maintForm.issues_identified}
                    placeholder="e.g. Defective pressure gauge reading low"
                    onChange={(e) => setMaintForm({ ...maintForm, issues_identified: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Additional Notes & Remarks</label>
                  <textarea
                    className="form-textarea"
                    rows={3}
                    value={maintForm.notes}
                    placeholder="Provide safety observations or schedule recommendations..."
                    onChange={(e) => setMaintForm({ ...maintForm, notes: e.target.value })}
                  ></textarea>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Submit Service Log
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* MODAL: CREATE USER */}
          {activeModal === 'create-user' && (
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '500px', background: 'var(--bg-secondary)' }}>
              <h3>Create New User Account</h3>
              <form onSubmit={handleAdminCreateUser} style={{ marginTop: '1.5rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label">First Name</label>
                    <input
                      type="text"
                      className="form-input"
                      value={createUserForm.first_name}
                      required
                      onChange={(e) => setCreateUserForm({ ...createUserForm, first_name: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Last Name</label>
                    <input
                      type="text"
                      className="form-input"
                      value={createUserForm.last_name}
                      required
                      onChange={(e) => setCreateUserForm({ ...createUserForm, last_name: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input
                    type="email"
                    className="form-input"
                    value={createUserForm.email}
                    required
                    placeholder="e.g. employee@tzw.com"
                    onChange={(e) => setCreateUserForm({ ...createUserForm, email: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword.createUser ? 'text' : 'password'}
                      className="form-input"
                      style={{ paddingRight: '2.5rem' }}
                      value={createUserForm.password}
                      required
                      placeholder="Min. 6 characters"
                      onChange={(e) => setCreateUserForm({ ...createUserForm, password: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword({ ...showPassword, createUser: !showPassword.createUser })}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '1.1rem',
                        color: 'var(--text-secondary)',
                        padding: '5px'
                      }}
                    >
                      {showPassword.createUser ? '👁️' : '🙈'}
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Role</label>
                  <select
                    className="form-select"
                    value={createUserForm.role}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, role: e.target.value })}
                  >
                    <option value="USER">USER</option>
                    <option value="INSPECTOR">INSPECTOR</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Create User
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* MODAL: ASSIGN INSPECTOR */}
          {activeModal === 'assign-ext' && (
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '500px', background: 'var(--bg-secondary)' }}>
              <h3>Assign Inspector</h3>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                Unit: <strong style={{ color: 'white' }}>{selectedExtinguisher.serial_number}</strong> ({selectedExtinguisher.location})
              </p>
              <form onSubmit={handleAssignExtinguisher} style={{ marginTop: '1.5rem' }}>
                <div className="form-group">
                  <label className="form-label">Select Inspector</label>
                  <select
                    className="form-select"
                    value={assignInspectorId}
                    onChange={(e) => setAssignInspectorId(e.target.value)}
                  >
                    <option value="">-- Unassigned --</option>
                    {usersList
                      .filter(u => u.role.toUpperCase() === 'INSPECTOR')
                      .map(u => (
                        <option key={u.id} value={u.id}>
                          {u.first_name} {u.last_name} ({u.email})
                        </option>
                      ))}
                  </select>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Assign Inspector
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* MODAL: COMPLETE INSPECTION */}
          {activeModal === 'complete-insp' && (
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '500px', background: 'var(--bg-secondary)' }}>
              <h3>Submit Inspection Summary</h3>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                Unit: <strong style={{ color: 'white' }}>{selectedInspection.serial_number}</strong> ({selectedInspection.location})
              </p>
              <form onSubmit={handleCompleteInspection} style={{ marginTop: '1.5rem' }}>
                <div className="form-group">
                  <label className="form-label">Inspection Status</label>
                  <select
                    className="form-select"
                    value={completeInspForm.inspection_status}
                    required
                    onChange={(e) => setCompleteInspForm({ ...completeInspForm, inspection_status: e.target.value })}
                  >
                    <option value="OK">OK (Asset is fully functional)</option>
                    <option value="NEEDS_MAINTENANCE">NEEDS MAINTENANCE (Requires service log)</option>
                    <option value="FAULTY">FAULTY (Requires replacement / deactivation)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Issues Identified (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    value={completeInspForm.issues_identified}
                    placeholder="e.g. low pressure gauge, broken nozzle seal"
                    onChange={(e) => setCompleteInspForm({ ...completeInspForm, issues_identified: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Additional Notes & Remarks (Optional)</label>
                  <textarea
                    className="form-textarea"
                    rows={3}
                    value={completeInspForm.notes}
                    placeholder="Provide additional safety observations..."
                    onChange={(e) => setCompleteInspForm({ ...completeInspForm, notes: e.target.value })}
                  ></textarea>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Submit Summary
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* MODAL: VIEW INSPECTION SUMMARY */}
          {activeModal === 'view-insp-summary' && (
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '500px', background: 'var(--bg-secondary)' }}>
              <h3>Inspection Summary Details</h3>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                Unit: <strong style={{ color: 'white' }}>{selectedInspection.serial_number}</strong> ({selectedInspection.location})
              </p>
              <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.75rem' }}>
                  <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Inspection Status:</span>
                  <span className={`badge badge-${selectedInspection.inspection_status === 'OK' ? 'completed' : selectedInspection.inspection_status === 'NEEDS_MAINTENANCE' ? 'maintenance' : 'overdue'}`} style={{ fontSize: '0.9rem', fontWeight: 'bold' }}>
                    {selectedInspection.inspection_status}
                  </span>
                </div>

                <div>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Issues Identified:</span>
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '0.75rem 1rem', borderRadius: '6px', border: '1px solid var(--border-glass)', fontSize: '0.95rem' }}>
                    {selectedInspection.issues_identified || <em style={{ color: 'var(--text-muted)' }}>None reported</em>}
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Notes & Remarks:</span>
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '0.75rem 1rem', borderRadius: '6px', border: '1px solid var(--border-glass)', fontSize: '0.95rem', minHeight: '60px' }}>
                    {selectedInspection.notes || <em style={{ color: 'var(--text-muted)' }}>No notes provided</em>}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
                  <span>Completed Date: {selectedInspection.updated_at ? selectedInspection.updated_at.split('T')[0] : selectedInspection.scheduled_date.split('T')[0]}</span>
                  <span>Inspector: {selectedInspection.inspector_first_name} {selectedInspection.inspector_last_name}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* Footer copyright */}
      <footer style={{ borderTop: '1px solid var(--border-glass)', padding: '1.5rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)', background: 'rgba(8, 12, 20, 0.5)' }}>
        © 2026 TZW LTD. Fire Extinguisher Management System & Safety Auditing. All rights reserved.
      </footer>
    </div>
  );
}
