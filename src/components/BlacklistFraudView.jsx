import React, { useState } from 'react';
import { ShieldAlert, Flag, Ban, MessageSquareWarning, CheckCircle2, Gavel } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { ROLES } from '../data/seedData';

export default function BlacklistFraudView({
  currentUser,
  fraudCases,
  onSubmitFraudReport,
  onUpdateFraudStatus,
  onSubmitAppeal,
  onResolveAppeal,
}) {
  const [subTab, setSubTab] = useState('cases');
  const [reportForm, setReportForm] = useState({
    entityType: 'Company',
    entityName: '',
    identifier: '',
    offerId: '',
    category: 'Forged Offer Letter',
    description: '',
  });
  const [appealTargetId, setAppealTargetId] = useState('');
  const [appealExplanation, setAppealExplanation] = useState('');
  const [appealEvidence, setAppealEvidence] = useState('');

  const isAdmin = currentUser.role === ROLES.ADMIN;
  const blacklisted = fraudCases.filter((c) => c.status === 'Blacklisted');

  const handleReportSubmit = async (e) => {
    e.preventDefault();
    if (!reportForm.entityName.trim() || !reportForm.description.trim()) return;
    await onSubmitFraudReport(reportForm);
    setReportForm({
      entityType: 'Company',
      entityName: '',
      identifier: '',
      offerId: '',
      category: 'Forged Offer Letter',
      description: '',
    });
    setSubTab('cases');
  };

  const handleAppealSubmit = async (e) => {
    e.preventDefault();
    if (!appealTargetId || !appealExplanation.trim()) return;
    await onSubmitAppeal(appealTargetId, appealExplanation.trim(), appealEvidence.trim());
    setAppealTargetId('');
    setAppealExplanation('');
    setAppealEvidence('');
    setSubTab('appeals');
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Blacklist & Fraud Governance</h1>
          <p>
            Report suspected fake offers, conduct evidence-backed investigations before blacklisting, and manage
            transparent appeals and decisions.
          </p>
        </div>
        <button className="btn btn-danger" onClick={() => setSubTab('report')}>
          <Flag size={16} />
          Report Fraud / Fake Offer
        </button>
      </div>

      <div className="tabs">
        <button className={`tab-btn ${subTab === 'cases' ? 'active' : ''}`} onClick={() => setSubTab('cases')}>
          Investigation Queue ({fraudCases.length})
        </button>
        <button
          className={`tab-btn ${subTab === 'blacklist' ? 'active' : ''}`}
          onClick={() => setSubTab('blacklist')}
        >
          Active Blacklist Registry ({blacklisted.length})
        </button>
        <button className={`tab-btn ${subTab === 'appeals' ? 'active' : ''}`} onClick={() => setSubTab('appeals')}>
          Appeals & Decision Records
        </button>
        <button className={`tab-btn ${subTab === 'report' ? 'active' : ''}`} onClick={() => setSubTab('report')}>
          Submit Fraud Report
        </button>
      </div>

      {subTab === 'cases' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {fraudCases.map((fc) => (
            <div key={fc.id} className="card" style={{ marginBottom: 0 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: 12,
                  marginBottom: 10,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {fc.id}
                    </span>
                    <span className="badge badge-slate">{fc.entityType}</span>
                    <strong style={{ fontSize: '1rem' }}>{fc.entityName}</strong>
                    <StatusBadge status={fc.status} />
                  </div>
                  <div className="mono" style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 4 }}>
                    Identifier: {fc.identifier || 'N/A'} • Offer Ref: {fc.offerId || 'N/A'} • Category:{' '}
                    {fc.category}
                  </div>
                </div>
                <div style={{ fontSize: '0.76rem', color: '#64748b' }}>Reported by {fc.reportedBy}</div>
              </div>

              <p style={{ margin: '0 0 10px', fontSize: '0.88rem', color: '#1e293b' }}>{fc.description}</p>

              <div className="hash-chip" style={{ marginBottom: 12 }}>
                Verified Evidence SHA-256: {fc.evidenceHash}
              </div>

              {fc.decisionReason && (
                <div className="alert alert-info" style={{ marginBottom: 12 }}>
                  <Gavel size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Decision Record ({fc.decidedBy || 'Governance'}):</strong> {fc.decisionReason}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {isAdmin && fc.status === 'Submitted' && (
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      onUpdateFraudStatus(
                        fc.id,
                        'Under Investigation',
                        'Assigned to Placement Governance Panel for forensic verification.',
                      )
                    }
                  >
                    Start Investigation
                  </button>
                )}
                {isAdmin && fc.status === 'Under Investigation' && (
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      onUpdateFraudStatus(
                        fc.id,
                        'Evidence Verified',
                        'Forensic hash and issuer records confirmed policy violation.',
                      )
                    }
                  >
                    Mark Evidence Verified
                  </button>
                )}
                {isAdmin && fc.status !== 'Blacklisted' && fc.status !== 'Dismissed' && (
                  <>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() =>
                        onUpdateFraudStatus(
                          fc.id,
                          'Blacklisted',
                          'Blacklisted following verified fraud evidence review.',
                        )
                      }
                    >
                      <Ban size={14} /> Finalize Blacklist
                    </button>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() =>
                        onUpdateFraudStatus(
                          fc.id,
                          'Dismissed',
                          'Insufficient evidence of intentional fraud; case dismissed.',
                        )
                      }
                    >
                      Dismiss Case
                    </button>
                  </>
                )}
                {(fc.status === 'Blacklisted' || fc.status === 'Under Investigation') &&
                  !fc.appeal?.submitted && (
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setAppealTargetId(fc.id);
                        setSubTab('appeals');
                      }}
                    >
                      <MessageSquareWarning size={14} /> File Appeal / Explanation
                    </button>
                  )}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'blacklist' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Ban size={18} color="#dc2626" />
                Verified Fraud Blacklist Registry
              </h3>
              <p className="card-subtitle">
                Any offer submitted by or referencing a blacklisted entity is automatically blocked by the AI
                Verification Engine.
              </p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Case ID</th>
                  <th>Entity & Type</th>
                  <th>Identifier / Domain</th>
                  <th>Decision Reason</th>
                  <th>Approving Admin</th>
                </tr>
              </thead>
              <tbody>
                {blacklisted.map((b) => (
                  <tr key={b.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {b.id}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{b.entityName}</div>
                      <span className="badge badge-rose">{b.entityType}</span>
                    </td>
                    <td className="mono">{b.identifier}</td>
                    <td style={{ maxWidth: 340, fontSize: '0.84rem' }}>{b.decisionReason}</td>
                    <td style={{ fontSize: '0.84rem' }}>{b.decidedBy}</td>
                  </tr>
                ))}
                {blacklisted.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                      No active blacklisted entities.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'appeals' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Active Appeals & Resolutions</h3>
                <p className="card-subtitle">
                  Flagged stakeholders can submit explanations; Placement Admins log formal appeal decisions.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {fraudCases
                .filter((fc) => fc.appeal?.submitted)
                .map((fc) => (
                  <div
                    key={fc.id}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: 14,
                      background: '#f8fafc',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong className="mono">
                        {fc.id} — {fc.entityName}
                      </strong>
                      <StatusBadge status={fc.appeal.status} />
                    </div>
                    <p style={{ fontSize: '0.85rem', margin: '8px 0 4px' }}>
                      <strong>Explanation:</strong> {fc.appeal.explanation}
                    </p>
                    {fc.appeal.counterEvidence && (
                      <p style={{ fontSize: '0.8rem', color: '#475569', margin: '0 0 8px' }}>
                        <strong>Counter-Evidence:</strong> {fc.appeal.counterEvidence}
                      </p>
                    )}
                    {fc.appeal.resolutionNote && (
                      <p style={{ fontSize: '0.8rem', color: '#065f46', margin: '0 0 8px' }}>
                        <strong>Resolution Record:</strong> {fc.appeal.resolutionNote}
                      </p>
                    )}

                    {isAdmin && fc.appeal.status === 'Pending Review' && (
                      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                        <button
                          className="btn btn-emerald btn-sm"
                          onClick={() =>
                            onResolveAppeal(
                              fc.id,
                              true,
                              'Verified counter-evidence email timestamps; entity reinstated.',
                            )
                          }
                        >
                          <CheckCircle2 size={14} /> Approve Appeal & Reinstate
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() =>
                            onResolveAppeal(
                              fc.id,
                              false,
                              'Counter-evidence did not resolve hash discrepancy; blacklist upheld.',
                            )
                          }
                        >
                          Reject Appeal
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Submit an Appeal or Explanation</h3>
                <p className="card-subtitle">
                  Provide context and supporting evidence for any flagged or blacklisted record.
                </p>
              </div>
            </div>

            <form onSubmit={handleAppealSubmit} className="form-grid">
              <div className="form-field full">
                <label>Select Case ID</label>
                <select value={appealTargetId} onChange={(e) => setAppealTargetId(e.target.value)} required>
                  <option value="">-- Choose a flagged case --</option>
                  {fraudCases
                    .filter((fc) => fc.status !== 'Dismissed')
                    .map((fc) => (
                      <option key={fc.id} value={fc.id}>
                        {fc.id} — {fc.entityName} ({fc.status})
                      </option>
                    ))}
                </select>
              </div>
              <div className="form-field full">
                <label>Formal Explanation *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Explain the discrepancy or provide context..."
                  value={appealExplanation}
                  onChange={(e) => setAppealExplanation(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <label>Counter-Evidence Reference / Email Hash</label>
                <input
                  placeholder="e.g., Official HR email thread / signed corrigendum PDF"
                  value={appealEvidence}
                  onChange={(e) => setAppealEvidence(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <button type="submit" className="btn btn-primary">
                  Submit Appeal for Admin Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {subTab === 'report' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <ShieldAlert size={18} color="#dc2626" />
                Report Suspected Fake or Misleading Offer
              </h3>
              <p className="card-subtitle">
                Submissions enter Investigation Review before any blacklisting action is taken.
              </p>
            </div>
          </div>

          <form onSubmit={handleReportSubmit} className="form-grid">
            <div className="form-field">
              <label>Entity Type</label>
              <select
                value={reportForm.entityType}
                onChange={(e) => setReportForm({ ...reportForm, entityType: e.target.value })}
              >
                <option value="Company">Company</option>
                <option value="HR Professional">HR Professional</option>
                <option value="Candidate">Candidate</option>
              </select>
            </div>
            <div className="form-field">
              <label>Fraud Category</label>
              <select
                value={reportForm.category}
                onChange={(e) => setReportForm({ ...reportForm, category: e.target.value })}
              >
                <option value="Forged Offer Letter">Forged Offer Letter</option>
                <option value="Altered CTC Figure">Altered CTC Figure</option>
                <option value="Fake Company / Impersonation">Fake Company / Impersonation</option>
                <option value="Duplicate Offer Abuse">Duplicate Offer Abuse</option>
              </select>
            </div>
            <div className="form-field">
              <label>Entity Name *</label>
              <input
                required
                placeholder="Name of Company, HR, or Candidate"
                value={reportForm.entityName}
                onChange={(e) => setReportForm({ ...reportForm, entityName: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Identifier (Email / Domain / Candidate ID)</label>
              <input
                placeholder="e.g., hr@fake-domain.biz or CND-2026-..."
                value={reportForm.identifier}
                onChange={(e) => setReportForm({ ...reportForm, identifier: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Related Offer ID (if applicable)</label>
              <input
                placeholder="OFR-2026-..."
                value={reportForm.offerId}
                onChange={(e) => setReportForm({ ...reportForm, offerId: e.target.value })}
              />
            </div>
            <div className="form-field full">
              <label>Detailed Evidence & Description *</label>
              <textarea
                rows={4}
                required
                placeholder="Describe the discrepancy, forged signatures, or misleading claims..."
                value={reportForm.description}
                onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })}
              />
            </div>
            <div className="form-field full">
              <button type="submit" className="btn btn-danger">
                <Flag size={16} />
                Submit Fraud Report & Hash Evidence
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
