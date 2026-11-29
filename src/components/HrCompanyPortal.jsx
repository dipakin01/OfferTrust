import React, { useState } from 'react';
import {
  Building2,
  FilePlus2,
  Search,
  ShieldCheck,
  Lock,
  Send,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import StatusBadge from './StatusBadge';
import { formatLpa } from '../utils/verificationEngine';

export default function HrCompanyPortal({
  currentUser,
  companies,
  candidates,
  offers,
  consentRequests,
  onIssueOffer,
  onUpdateOfferStatus,
  onVerifyOfferIdLookup,
  onRequestConsent,
  onRegisterCompany,
  onSelectOfferForModal,
}) {
  const [subTab, setSubTab] = useState('issue');
  const [lookupQuery, setLookupQuery] = useState('CND-2026-8841');
  const [verifyOfferId, setVerifyOfferId] = useState('OFR-2026-NT9042');
  const [verifyResult, setVerifyResult] = useState(null);

  const activeCompany =
    companies.find((c) => c.id === currentUser.companyId || c.name === currentUser.companyName) || companies[0];

  const [issueForm, setIssueForm] = useState({
    candidateId: 'CND-2026-8841',
    role: 'Backend Platform Engineer',
    location: activeCompany?.hq || 'Bengaluru',
    ctc: '24.00',
    fixedPay: '19.50',
    variablePay: '3.00',
    joiningBonus: '1.50',
    expiryDate: '2026-12-30',
  });

  const [orgForm, setOrgForm] = useState({
    name: '',
    domain: '',
    cin: '',
    sector: '',
    hq: '',
  });

  const companyOffers = offers.filter(
    (o) => o.companyName.toLowerCase() === (activeCompany?.name || '').toLowerCase(),
  );

  // Competing offer lookup (Consent-Gated)
  const matchedCandidate = candidates.find(
    (c) =>
      c.candidateId.toLowerCase() === lookupQuery.trim().toLowerCase() ||
      c.email.toLowerCase() === lookupQuery.trim().toLowerCase(),
  );

  const competingOffers = matchedCandidate
    ? offers.filter(
        (o) =>
          o.candidateId === matchedCandidate.candidateId &&
          o.verificationStatus === 'Verified' &&
          o.candidateStatus !== 'Withdrawn' &&
          o.candidateStatus !== 'Declined',
      )
    : [];

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    const targetCandidate = candidates.find((c) => c.candidateId === issueForm.candidateId) || candidates[0];
    await onIssueOffer({
      candidateId: targetCandidate.candidateId,
      candidateName: targetCandidate.name,
      candidateEmail: targetCandidate.email,
      companyId: activeCompany.id,
      companyName: activeCompany.name,
      hrName: currentUser.name,
      hrEmail: currentUser.email,
      role: issueForm.role.trim(),
      location: issueForm.location.trim(),
      ctc: Number(issueForm.ctc),
      fixedPay: Number(issueForm.fixedPay),
      variablePay: Number(issueForm.variablePay),
      joiningBonus: Number(issueForm.joiningBonus || 0),
      expiryDate: issueForm.expiryDate,
    });
    setSubTab('issued');
  };

  const handleVerifyLookup = (e) => {
    e.preventDefault();
    const res = onVerifyOfferIdLookup(verifyOfferId.trim());
    setVerifyResult(res);
  };

  const handleOrgSubmit = (e) => {
    e.preventDefault();
    if (!orgForm.name.trim() || !orgForm.domain.trim()) return;
    onRegisterCompany(orgForm);
    setOrgForm({ name: '', domain: '', cin: '', sector: '', hq: '' });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>HR & Company Portal</h1>
          <p>
            Issue cryptographically signed official offers, verify candidate-submitted letters, and perform
            consent-gated competing offer checks.
          </p>
        </div>
      </div>

      {/* Active Organization KYB Banner */}
      {activeCompany && (
        <div className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 12,
                  background: '#eff6ff',
                  display: 'grid',
                  placeItems: 'center',
                  color: '#2563eb',
                }}
              >
                <Building2 size={24} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0 }}>{activeCompany.name}</h3>
                  <StatusBadge status={activeCompany.verificationStatus} />
                </div>
                <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: 3 }}>
                  Domain: <span className="mono">{activeCompany.domain}</span> • CIN:{' '}
                  <span className="mono">{activeCompany.cin}</span> • {activeCompany.hq}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.76rem', color: '#64748b' }}>Active Signatory</div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{currentUser.name}</div>
              <div className="mono" style={{ fontSize: '0.76rem', color: '#475569' }}>
                {currentUser.email}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="tabs">
        <button className={`tab-btn ${subTab === 'issue' ? 'active' : ''}`} onClick={() => setSubTab('issue')}>
          Issue Official Offer
        </button>
        <button className={`tab-btn ${subTab === 'check' ? 'active' : ''}`} onClick={() => setSubTab('check')}>
          Check Candidate Competing Offers
        </button>
        <button className={`tab-btn ${subTab === 'verify' ? 'active' : ''}`} onClick={() => setSubTab('verify')}>
          Verify Submitted Letter
        </button>
        <button className={`tab-btn ${subTab === 'issued' ? 'active' : ''}`} onClick={() => setSubTab('issued')}>
          Company Offer Ledger ({companyOffers.length})
        </button>
        <button className={`tab-btn ${subTab === 'org' ? 'active' : ''}`} onClick={() => setSubTab('org')}>
          Organization KYB Registry
        </button>
      </div>

      {subTab === 'issue' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <FilePlus2 size={18} color="#2563eb" />
                Issue Cryptographically Signed Offer Letter
              </h3>
              <p className="card-subtitle">
                Generates a unique Offer ID, computes a SHA-256 document hash, and records it on the immutable
                audit trail.
              </p>
            </div>
          </div>

          {activeCompany?.verificationStatus !== 'Verified' && (
            <div className="alert alert-warning">
              <AlertTriangle size={18} />
              <span>
                Only KYB-verified organizations receive automatic instant verification status. Pending organizations
                will queue for Admin sign-off.
              </span>
            </div>
          )}

          <form onSubmit={handleIssueSubmit} className="form-grid">
            <div className="form-field">
              <label>Select Verified Candidate</label>
              <select
                value={issueForm.candidateId}
                onChange={(e) => setIssueForm({ ...issueForm, candidateId: e.target.value })}
              >
                {candidates.map((c) => (
                  <option key={c.candidateId} value={c.candidateId}>
                    {c.name} ({c.candidateId}) — {c.institution}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Role / Designation *</label>
              <input
                required
                value={issueForm.role}
                onChange={(e) => setIssueForm({ ...issueForm, role: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Work Location</label>
              <input
                value={issueForm.location}
                onChange={(e) => setIssueForm({ ...issueForm, location: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Acceptance Deadline</label>
              <input
                type="date"
                value={issueForm.expiryDate}
                onChange={(e) => setIssueForm({ ...issueForm, expiryDate: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Total CTC (LPA) *</label>
              <input
                required
                type="number"
                step="0.01"
                value={issueForm.ctc}
                onChange={(e) => setIssueForm({ ...issueForm, ctc: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Fixed Base Pay (LPA) *</label>
              <input
                required
                type="number"
                step="0.01"
                value={issueForm.fixedPay}
                onChange={(e) => setIssueForm({ ...issueForm, fixedPay: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Variable Pay (LPA)</label>
              <input
                type="number"
                step="0.01"
                value={issueForm.variablePay}
                onChange={(e) => setIssueForm({ ...issueForm, variablePay: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Joining Bonus (LPA)</label>
              <input
                type="number"
                step="0.01"
                value={issueForm.joiningBonus}
                onChange={(e) => setIssueForm({ ...issueForm, joiningBonus: e.target.value })}
              />
            </div>
            <div className="form-field full">
              <button type="submit" className="btn btn-primary">
                <ShieldCheck size={16} />
                Sign & Issue Official Offer
              </button>
            </div>
          </form>
        </div>
      )}

      {subTab === 'check' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Lock size={18} color="#059669" />
                Consent-Gated Competing Offer Check
              </h3>
              <p className="card-subtitle">
                Check if a candidate holds another verified offer. Compensation details are strictly protected by
                candidate consent.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
            <input
              style={{
                flex: 1,
                minWidth: 240,
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
              }}
              placeholder="Enter Candidate ID (e.g. CND-2026-8841) or Email"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {candidates.map((c) => (
                <button
                  key={c.candidateId}
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setLookupQuery(c.candidateId)}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {!matchedCandidate ? (
            <p style={{ color: '#64748b' }}>No candidate found matching "{lookupQuery}".</p>
          ) : !matchedCandidate.allowOfferExistenceCheck ? (
            <div className="alert alert-warning">
              <Lock size={18} />
              <div>
                <strong>Privacy Lock Enabled by Candidate</strong>
                <div style={{ marginTop: 2 }}>
                  {matchedCandidate.name} ({matchedCandidate.candidateId}) has disabled external competing-offer
                  discovery in their Candidate Portal settings.
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="alert alert-info">
                <ShieldCheck size={18} />
                <div>
                  <strong>
                    {matchedCandidate.name} ({matchedCandidate.candidateId})
                  </strong>{' '}
                  — {matchedCandidate.institution} ({matchedCandidate.degree}) • Holds{' '}
                  <strong>{competingOffers.length}</strong> active verified offer(s).
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {competingOffers.map((offer) => {
                  const alreadyRequested = consentRequests.some(
                    (r) =>
                      r.offerId === offer.id &&
                      r.requestingCompany === activeCompany?.name &&
                      r.status === 'Pending',
                  );
                  return (
                    <div
                      key={offer.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: 10,
                        padding: 15,
                        background: '#ffffff',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 12,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="mono" style={{ fontWeight: 700 }}>
                            {offer.id}
                          </span>
                          <StatusBadge status={offer.verificationStatus} />
                          <StatusBadge status={offer.candidateStatus} />
                        </div>
                        <div style={{ marginTop: 6, fontSize: '0.9rem', fontWeight: 600 }}>
                          {offer.consent.shareExistence
                            ? `${offer.companyName} — ${offer.role}`
                            : 'Verified Employer Offer (Employer Name Protected by Candidate Consent)'}
                        </div>
                        <div style={{ marginTop: 4, fontSize: '0.84rem', color: '#475569' }}>
                          {offer.consent.shareCtc ? (
                            <span className="mono" style={{ color: '#059669', fontWeight: 700 }}>
                              Authorized CTC: {formatLpa(offer.ctc)}
                              {offer.consent.shareBreakdown
                                ? ` (Fixed ${formatLpa(offer.fixedPay)} + Variable ${formatLpa(offer.variablePay)})`
                                : ' (Breakdown Restricted)'}
                            </span>
                          ) : (
                            <span style={{ color: '#b45309', fontWeight: 600 }}>
                              🔒 Compensation Redacted by Candidate Consent
                            </span>
                          )}
                        </div>
                      </div>

                      {!offer.consent.shareCtc && (
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={alreadyRequested}
                          onClick={() => onRequestConsent(offer, activeCompany)}
                        >
                          <Send size={14} />
                          {alreadyRequested ? 'Consent Requested' : 'Request CTC Consent'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'verify' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Search size={18} color="#2563eb" />
                Verify Candidate-Submitted Offer Letter
              </h3>
              <p className="card-subtitle">
                Enter any Offer ID to verify document authenticity, signature hash, and fraud signals.
              </p>
            </div>
          </div>

          <form onSubmit={handleVerifyLookup} style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
            <input
              style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
              placeholder="Enter Offer ID (e.g., OFR-2026-NT9042 or OFR-2026-FP8102)"
              value={verifyOfferId}
              onChange={(e) => setVerifyOfferId(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              Verify Offer ID
            </button>
          </form>

          {verifyResult && (
            <div className="card" style={{ background: '#f8fafc', marginBottom: 0 }}>
              {verifyResult.found ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong className="mono">{verifyResult.offer.id}</strong>
                      <StatusBadge status={verifyResult.offer.verificationStatus} />
                    </div>
                    <div style={{ marginTop: 6, fontWeight: 600 }}>
                      {verifyResult.offer.companyName} — {verifyResult.offer.role}
                    </div>
                    <div className="hash-chip" style={{ marginTop: 6 }}>
                      SHA-256: {verifyResult.offer.documentHash}
                    </div>
                  </div>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => onSelectOfferForModal(verifyResult.offer)}
                  >
                    <Eye size={14} /> Full Forensic Report
                  </button>
                </div>
              ) : (
                <div className="alert alert-danger" style={{ marginBottom: 0 }}>
                  <AlertTriangle size={18} />
                  <span>
                    Offer ID <strong>{verifyOfferId}</strong> does not exist in the OfferTrust ledger. Treat this
                    document as unverified or potentially fabricated.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === 'issued' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Authentic Records Issued by {activeCompany?.name}</h3>
              <p className="card-subtitle">Update offer status or inspect signed verification certificates.</p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Offer ID</th>
                  <th>Candidate</th>
                  <th>Role</th>
                  <th>CTC</th>
                  <th>Verification</th>
                  <th>Offer Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {companyOffers.map((offer) => (
                  <tr key={offer.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {offer.id}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{offer.candidateName}</div>
                      <div className="mono" style={{ fontSize: '0.74rem', color: '#64748b' }}>
                        {offer.candidateId}
                      </div>
                    </td>
                    <td>{offer.role}</td>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {formatLpa(offer.ctc)}
                    </td>
                    <td>
                      <StatusBadge status={offer.verificationStatus} />
                    </td>
                    <td>
                      <select
                        value={offer.candidateStatus}
                        onChange={(e) => onUpdateOfferStatus(offer.id, e.target.value)}
                        style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                      >
                        {['Offered', 'Accepted', 'Declined', 'Withdrawn', 'Joined'].map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button className="btn btn-outline btn-sm" onClick={() => onSelectOfferForModal(offer)}>
                        <Eye size={14} /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'org' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Participating Organizations</h3>
                <p className="card-subtitle">KYB verification status and authorized corporate domains.</p>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {companies.map((c) => (
                <div
                  key={c.id}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    padding: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>{c.name}</div>
                    <div className="mono" style={{ fontSize: '0.76rem', color: '#64748b' }}>
                      {c.domain} • {c.cin}
                    </div>
                  </div>
                  <StatusBadge status={c.verificationStatus} />
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Register Organization for KYB Verification</h3>
                <p className="card-subtitle">Submit corporate domain and CIN for placement admin verification.</p>
              </div>
            </div>
            <form onSubmit={handleOrgSubmit} className="form-grid">
              <div className="form-field">
                <label>Company Legal Name *</label>
                <input
                  required
                  placeholder="e.g., Horizon Robotics Pvt Ltd"
                  value={orgForm.name}
                  onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Corporate Domain *</label>
                <input
                  required
                  placeholder="e.g., horizonrobotics.in"
                  value={orgForm.domain}
                  onChange={(e) => setOrgForm({ ...orgForm, domain: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>CIN / Registration Number</label>
                <input
                  placeholder="U72900KA2025PTC..."
                  value={orgForm.cin}
                  onChange={(e) => setOrgForm({ ...orgForm, cin: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Headquarters City</label>
                <input
                  placeholder="Bengaluru"
                  value={orgForm.hq}
                  onChange={(e) => setOrgForm({ ...orgForm, hq: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <button type="submit" className="btn btn-primary">
                  Submit for Organization Verification
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
