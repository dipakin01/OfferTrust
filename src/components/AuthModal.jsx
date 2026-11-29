import React, { useState } from 'react';
import { X, Shield, UserPlus, LogIn } from 'lucide-react';
import { ROLES } from '../data/seedData';

export default function AuthModal({ isOpen, onClose, users, onSelectUser, onRegisterUser }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(ROLES.CANDIDATE);
  const [orgOrInst, setOrgOrInst] = useState('');

  if (!isOpen) return null;

  const handleRegister = (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    onRegisterUser({ name: name.trim(), email: email.trim(), role, orgOrInst: orgOrInst.trim() });
    setName('');
    setEmail('');
    setOrgOrInst('');
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Shield size={19} color="#2563eb" />
              Role-Based Access & Account Portal
            </h2>
            <p className="card-subtitle">
              Sign in as a verified stakeholder or register a new Candidate / HR account.
            </p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="tabs">
          <button
            className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => setMode('login')}
          >
            <LogIn size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
            Sign In (Verified Personas)
          </button>
          <button
            className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
            onClick={() => setMode('register')}
          >
            <UserPlus size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
            Register New Account
          </button>
        </div>

        {mode === 'login' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {users.map((u) => (
              <div
                key={u.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 14px',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  background: '#f8fafc',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{u.name}</div>
                  <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                    {u.role} • {u.email}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                    {u.companyName || u.institution || u.title}
                    {u.candidateId ? ` • ID: ${u.candidateId}` : ''}
                  </div>
                </div>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    onSelectUser(u.id);
                    onClose();
                  }}
                >
                  Sign In
                </button>
              </div>
            ))}
          </div>
        ) : (
          <form onSubmit={handleRegister} className="form-grid">
            <div className="form-field">
              <label>Full Name</label>
              <input
                required
                placeholder="e.g., Meera Krishnan"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label>Role</label>
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value={ROLES.CANDIDATE}>{ROLES.CANDIDATE}</option>
                <option value={ROLES.HR}>{ROLES.HR}</option>
                <option value={ROLES.COMPANY_ADMIN}>{ROLES.COMPANY_ADMIN}</option>
                <option value={ROLES.ADMIN}>{ROLES.ADMIN}</option>
              </select>
            </div>
            <div className="form-field">
              <label>Official / University Email</label>
              <input
                type="email"
                required
                placeholder="meera@institute.edu.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label>{role === ROLES.CANDIDATE ? 'University & Degree' : 'Organization Name'}</label>
              <input
                placeholder={role === ROLES.CANDIDATE ? 'NIT Trichy • B.Tech ECE' : 'NovaTech Systems'}
                value={orgOrInst}
                onChange={(e) => setOrgOrInst(e.target.value)}
              />
            </div>
            <div className="form-field full" style={{ marginTop: 6 }}>
              <button type="submit" className="btn btn-primary">
                <UserPlus size={16} />
                Create Account & Enter Portal
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
