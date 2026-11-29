import React, { useState } from 'react';
import {
  Upload,
  FileText,
  Lock,
  ShieldCheck,
  Sparkles,
  Check,
  X,
  Eye,
  Scale,
  UserCheck,
} from 'lucide-react';
import StatusBadge from './StatusBadge';
import { formatLpa, hashFileBytes, parseOfferDocument } from '../utils/verificationEngine';

const CANDIDATE_STATUSES = ['Offered', 'Accepted', 'Declined', 'Withdrawn', 'Joined'];

export default function CandidatePortal({
  currentUser,
  offers,
  candidateProfile,
  consentRequests,
  onToggleGlobalConsent,
  onUpdateOfferConsent,
  onUpdateCandidateStatus,
  onUploadOffer,
  onResolveConsentRequest,
  onSelectOfferForModal,
}) {
  const [subTab, setSubTab] = useState('offers');
  const [ocrResult, setOcrResult] = useState(null);
  const [fileHash, setFileHash] = useState('');
  const [fileName, setFileName] = useState('');
  const [form, setForm] = useState({
    offerId: '',
    companyName: '',
    role: '',
    location: '',
    ctc: '',
    fixedPay: '',
    variablePay: '',
    joiningBonus: '0',
    hrEmail: '',
    issueDate: '2026-11-29',
    expiryDate: '2026-12-25',
  });

  const candidateId = currentUser.candidateId || 'CND-2026-8841';
  const myOffers = offers.filter((o) => o.candidateId === candidateId);
  const myRequests = consentRequests.filter((r) => r.candidateId === candidateId);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const hash = await hashFileBytes(file);
    setFileHash(hash);

    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseOfferDocument(file.name, raw);
      setOcrResult(parsed);
      setForm((prev) => ({
        ...prev,
        offerId: parsed.extracted.offerId || prev.offerId,
        companyName: parsed.extracted.companyName || prev.companyName,
        role: parsed.extracted.role || prev.role,
        location: parsed.extracted.location || prev.location,
        ctc: parsed.extracted.ctc !== '' ? String(parsed.extracted.ctc) : prev.ctc,
        fixedPay: parsed.extracted.fixedPay !== '' ? String(parsed.extracted.fixedPay) : prev.fixedPay,
        variablePay:
          parsed.extracted.variablePay !== '' ? String(parsed.extracted.variablePay) : prev.variablePay,
        joiningBonus:
          parsed.extracted.joiningBonus !== '' ? String(parsed.extracted.joiningBonus) : prev.joiningBonus,
        hrEmail: parsed.extracted.hrEmail || prev.hrEmail,
        issueDate: parsed.extracted.issueDate || prev.issueDate,
        expiryDate: parsed.extracted.expiryDate || prev.expiryDate,
      }));
    };
    reader.readAsText(file);
  };

  const loadSampleLetter = async (kind) => {
    let sampleText = '';
    let sampleName = '';
    if (kind === 'genuine') {
      sampleName = 'FinPulse_PlatformSDE_Offer.txt';
      sampleText = [
        'Offer ID: OFR-2026-FP9921',
        'Company: FinPulse Corp',
        'Role: Product Security Engineer',
        'Location: Mumbai',
        'Total CTC: 21.00 LPA',
        'Fixed Pay: 17.50 LPA',
        'Variable Pay: 2.50 LPA',
        'Joining Bonus: 1.00 LPA',
        'Issued By: vikram.mehta@finpulse.com',
        'Issue Date: 2026-11-28',
        'Valid Until: 2026-12-28',
      ].join('\n');
    } else if (kind === 'tampered') {
      sampleName = 'NovaTech_Altered_38LPA.pdf';
      sampleText = [
        'Offer ID: OFR-2026-NT9042',
        'Company: NovaTech Systems',
        'Role: Software Development Engineer I',
        'Location: Bengaluru',
        'Total CTC: 38.00 LPA',
        'Fixed Pay: 32.00 LPA',
        'Variable Pay: 6.00 LPA',
        'Issued By: priya.nair@novatech.io',
        'Issue Date: 2026-11-12',
      ].join('\n');
    } else {
      sampleName = 'CloudLoom_Duplicate_Upload.txt';
      sampleText = [
        'Company: CloudLoom AI',
        'Role: ML Systems Engineer',
        'Location: Gurugram',
        'Total CTC: 26.00 LPA',
        'Fixed Pay: 21.00 LPA',
        'Variable Pay: 3.00 LPA',
        'Issued By: aditi.sen@cloudloom.ai',
        'Issue Date: 2026-11-19',
      ].join('\n');
    }

    const parsed = parseOfferDocument(sampleName, sampleText);
    setFileName(sampleName);
    setOcrResult(parsed);
    // Compute deterministic hash for sample text
    const blob = new Blob([sampleText], { type: 'text/plain' });
    const h = await hashFileBytes(blob);
    setFileHash(h);
    setForm({
      offerId: parsed.extracted.offerId || '',
      companyName: parsed.extracted.companyName || '',
      role: parsed.extracted.role || '',
      location: parsed.extracted.location || 'Bengaluru',
      ctc: String(parsed.extracted.ctc || ''),
      fixedPay: String(parsed.extracted.fixedPay || ''),
      variablePay: String(parsed.extracted.variablePay || ''),
      joiningBonus: String(parsed.extracted.joiningBonus || '0'),
      hrEmail: parsed.extracted.hrEmail || '',
      issueDate: parsed.extracted.issueDate || '2026-11-28',
      expiryDate: parsed.extracted.expiryDate || '2026-12-28',
    });
  };

  const handleSubmitUpload = async (e) => {
    e.preventDefault();
    if (!form.companyName.trim() || !form.role.trim() || !form.ctc) return;
    await onUploadOffer({
      candidateId,
      candidateName: currentUser.name,
      candidateEmail: currentUser.email,
      offerId: form.offerId.trim(),
      companyName: form.companyName.trim(),
      role: form.role.trim(),
      location: form.location.trim() || 'Remote / India',
      ctc: Number(form.ctc),
      fixedPay: Number(form.fixedPay || form.ctc * 0.8),
      variablePay: Number(form.variablePay || 0),
      joiningBonus: Number(form.joiningBonus || 0),
      hrEmail: form.hrEmail.trim(),
      issueDate: form.issueDate,
      expiryDate: form.expiryDate,
      fileName: fileName || `${form.companyName.replace(/\s+/g, '_')}_Offer.pdf`,
      documentHash: fileHash,
    });
    setSubTab('offers');
    setOcrResult(null);
    setFileName('');
    setFileHash('');
    setForm({
      offerId: '',
      companyName: '',
      role: '',
      location: '',
      ctc: '',
      fixedPay: '',
      variablePay: '',
      joiningBonus: '0',
      hrEmail: '',
      issueDate: '2026-11-29',
      expiryDate: '2026-12-25',
    });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Candidate Portal</h1>
          <p>
            Manage your verified offers, control granular HR privacy consent, upload offer letters for AI & OCR
            verification, and compare compensation.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => setSubTab('upload')}>
            <Upload size={16} />
            Upload Offer Letter
          </button>
          <button className="btn btn-outline" onClick={() => setSubTab('compare')}>
            <Scale size={16} />
            Compare Offers
          </button>
        </div>
      </div>

      {/* Candidate Identity & Global Consent Card */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{currentUser.name}</h3>
              <span className="badge badge-emerald">
                <UserCheck size={13} /> Verified Candidate
              </span>
              <span className="hash-chip">{candidateId}</span>
            </div>
            <div style={{ fontSize: '0.84rem', color: '#475569', marginTop: 4 }}>
              {currentUser.institution || 'Registered Candidate'} • {currentUser.email}
            </div>
          </div>

          <div className="toggle-row" style={{ minWidth: 320 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                Allow HR Competing-Offer Discovery
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Lets verified HR check if you hold another offer (CTC stays gated per offer)
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={candidateProfile?.allowOfferExistenceCheck ?? true}
                onChange={() => onToggleGlobalConsent(candidateId)}
              />
              <span className="slider" />
            </label>
          </div>
        </div>
      </div>

      <div className="tabs">
        <button className={`tab-btn ${subTab === 'offers' ? 'active' : ''}`} onClick={() => setSubTab('offers')}>
          My Offers ({myOffers.length})
        </button>
        <button className={`tab-btn ${subTab === 'upload' ? 'active' : ''}`} onClick={() => setSubTab('upload')}>
          Upload & OCR Scan
        </button>
        <button className={`tab-btn ${subTab === 'consent' ? 'active' : ''}`} onClick={() => setSubTab('consent')}>
          HR Consent & Requests ({myRequests.filter((r) => r.status === 'Pending').length} pending)
        </button>
        <button className={`tab-btn ${subTab === 'compare' ? 'active' : ''}`} onClick={() => setSubTab('compare')}>
          Compensation Comparison
        </button>
      </div>

      {subTab === 'offers' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <FileText size={18} color="#2563eb" />
                Verified & Submitted Offers
              </h3>
              <p className="card-subtitle">
                Track offer lifecycle statuses and control exact fields visible to external HR recruiters.
              </p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Offer ID & Company</th>
                  <th>Role & Location</th>
                  <th>Compensation (LPA)</th>
                  <th>Verification</th>
                  <th>Candidate Status</th>
                  <th>HR Visibility</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {myOffers.map((offer) => (
                  <tr key={offer.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{offer.companyName}</div>
                      <div className="mono" style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {offer.id}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{offer.role}</div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{offer.location}</div>
                    </td>
                    <td className="num-tabular">
                      <div style={{ fontWeight: 700 }}>{formatLpa(offer.ctc)}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        Fixed {formatLpa(offer.fixedPay)} • Var {formatLpa(offer.variablePay)}
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={offer.verificationStatus} />
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>
                        Trust: <strong>{offer.trustScore}/100</strong>
                      </div>
                    </td>
                    <td>
                      <select
                        value={offer.candidateStatus}
                        onChange={(e) => onUpdateCandidateStatus(offer.id, e.target.value)}
                        style={{
                          padding: '5px 8px',
                          borderRadius: 6,
                          border: '1px solid #cbd5e1',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                        }}
                      >
                        {CANDIDATE_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.76rem', display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <span>{offer.consent.shareExistence ? '✓ Existence Visible' : '✕ Hidden'}</span>
                        <span>{offer.consent.shareCtc ? '✓ CTC Shared' : '🔒 CTC Redacted'}</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => onSelectOfferForModal(offer)}
                        >
                          <Eye size={14} /> Certificate
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {myOffers.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
                      No offers linked to {candidateId} yet. Upload an offer letter to verify it!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'upload' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <Sparkles size={18} color="#7c3aed" />
                  OCR & Cryptographic Letter Upload
                </h3>
                <p className="card-subtitle">
                  Upload any offer letter (.pdf, .txt, .png, .jpg) to extract salary metadata and run AI fraud checks.
                </p>
              </div>
            </div>

            <label className="dropzone" style={{ display: 'block', cursor: 'pointer', marginBottom: 14 }}>
              <input
                type="file"
                accept=".pdf,.txt,.png,.jpg,.jpeg,.md"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <Upload size={26} color="#2563eb" style={{ marginBottom: 6 }} />
              <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                {fileName ? `Loaded: ${fileName}` : 'Click to choose an Offer Letter file'}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>
                Client-side SHA-256 hashing & OCR metadata extraction
              </div>
            </label>

            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#64748b', marginBottom: 6 }}>
                Quick Hackathon Test Scenarios:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => loadSampleLetter('genuine')}>
                  Sample Genuine Offer
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => loadSampleLetter('tampered')}>
                  Sample Tampered CTC (+₹15.5L Fake)
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => loadSampleLetter('duplicate')}>
                  Sample Duplicate Offer
                </button>
              </div>
            </div>

            {ocrResult && (
              <div className="alert alert-info" style={{ marginBottom: 0 }}>
                <Sparkles size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ width: '100%' }}>
                  <div style={{ fontWeight: 700 }}>
                    {ocrResult.method} • {ocrResult.confidence}% Extraction Confidence
                  </div>
                  {fileHash && (
                    <div className="hash-chip" style={{ marginTop: 6 }}>
                      SHA-256: {fileHash}
                    </div>
                  )}
                  <pre
                    style={{
                      margin: '8px 0 0',
                      fontSize: '0.74rem',
                      background: 'rgba(255,255,255,0.75)',
                      padding: 8,
                      borderRadius: 6,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {ocrResult.rawSnippet}
                  </pre>
                </div>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Verify & Submit Extracted Details</h3>
                <p className="card-subtitle">
                  Confirm extracted values before running duplicate & tamper detection.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitUpload} className="form-grid">
              <div className="form-field">
                <label>Offer ID (if printed on letter)</label>
                <input
                  placeholder="e.g., OFR-2026-NT9042"
                  value={form.offerId}
                  onChange={(e) => setForm({ ...form, offerId: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Company Name *</label>
                <input
                  required
                  placeholder="e.g., FinPulse Corp"
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Role / Designation *</label>
                <input
                  required
                  placeholder="e.g., Software Development Engineer"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>HR Signatory Email</label>
                <input
                  type="email"
                  placeholder="recruiter@company.com"
                  value={form.hrEmail}
                  onChange={(e) => setForm({ ...form, hrEmail: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Total CTC (LPA) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={form.ctc}
                  onChange={(e) => setForm({ ...form, ctc: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Fixed Pay (LPA)</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.fixedPay}
                  onChange={(e) => setForm({ ...form, fixedPay: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Variable Pay (LPA)</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.variablePay}
                  onChange={(e) => setForm({ ...form, variablePay: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Joining Bonus (LPA)</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.joiningBonus}
                  onChange={(e) => setForm({ ...form, joiningBonus: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Issue Date</label>
                <input
                  type="date"
                  value={form.issueDate}
                  onChange={(e) => setForm({ ...form, issueDate: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Acceptance Deadline</label>
                <input
                  type="date"
                  value={form.expiryDate}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                />
              </div>
              <div className="form-field full" style={{ marginTop: 4 }}>
                <button type="submit" className="btn btn-primary">
                  <ShieldCheck size={16} />
                  Run AI Verification & Submit Offer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {subTab === 'consent' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <Lock size={18} color="#059669" />
                  Per-Offer HR Visibility Controls
                </h3>
                <p className="card-subtitle">
                  Decide exactly what external HR teams can inspect for each offer.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {myOffers.map((offer) => (
                <div
                  key={offer.id}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    padding: 14,
                    background: '#ffffff',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>{offer.companyName}</div>
                      <div className="mono" style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {offer.id} • {offer.role}
                      </div>
                    </div>
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {formatLpa(offer.ctc)}
                    </span>
                  </div>

                  <div className="grid-2" style={{ gap: 8 }}>
                    {[
                      ['shareExistence', 'Show Offer Existence'],
                      ['shareCtc', 'Share Total CTC'],
                      ['shareBreakdown', 'Share Fixed / Variable'],
                      ['shareDocument', 'Allow Letter Preview'],
                    ].map(([field, label]) => (
                      <div key={field} className="toggle-row" style={{ padding: '7px 10px' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{label}</span>
                        <label className="switch">
                          <input
                            type="checkbox"
                            checked={offer.consent[field]}
                            onChange={(e) => onUpdateOfferConsent(offer.id, field, e.target.checked)}
                          />
                          <span className="slider" />
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Authorized HR Access Requests</h3>
                <p className="card-subtitle">
                  Verified recruiters requesting consent to view your competing compensation.
                </p>
              </div>
            </div>

            {myRequests.length === 0 ? (
              <p style={{ color: '#64748b', fontSize: '0.88rem' }}>No HR consent requests at this time.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {myRequests.map((req) => (
                  <div
                    key={req.id}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: 14,
                      background: '#f8fafc',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ fontWeight: 700 }}>
                        {req.requestingHrName} • {req.requestingCompany}
                      </div>
                      <StatusBadge status={req.status} />
                    </div>
                    <div className="mono" style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                      Target Offer: {req.offerId} • {req.requestingEmail}
                    </div>
                    <p style={{ fontSize: '0.84rem', color: '#334155', margin: '8px 0 10px' }}>{req.reason}</p>

                    {req.status === 'Pending' && (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          className="btn btn-emerald btn-sm"
                          onClick={() => onResolveConsentRequest(req.id, 'Approved')}
                        >
                          <Check size={14} /> Grant CTC Consent
                        </button>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => onResolveConsentRequest(req.id, 'Denied')}
                        >
                          <X size={14} /> Deny Request
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'compare' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Scale size={18} color="#2563eb" />
                Side-by-Side Compensation Comparison
              </h3>
              <p className="card-subtitle">
                Compare Fixed Base, Variable Pay, Joining Bonus, and estimated monthly fixed gross across your offers.
              </p>
            </div>
          </div>

          <div className="grid-3">
            {myOffers
              .filter((o) => o.verificationStatus !== 'Rejected')
              .map((offer) => {
                const fixedPct = Math.round((offer.fixedPay / offer.ctc) * 100);
                const varPct = Math.round((offer.variablePay / offer.ctc) * 100);
                const bonusPct = Math.max(0, 100 - fixedPct - varPct);
                const monthlyFixed = Math.round((offer.fixedPay * 100000) / 12);

                return (
                  <div
                    key={offer.id}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 12,
                      padding: 16,
                      background: '#ffffff',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '1rem' }}>{offer.companyName}</div>
                        <div style={{ fontSize: '0.82rem', color: '#475569' }}>{offer.role}</div>
                      </div>
                      <StatusBadge status={offer.verificationStatus} />
                    </div>

                    <div style={{ margin: '14px 0 8px' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: 800 }} className="num-tabular">
                        {formatLpa(offer.ctc)}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        Est. Monthly Fixed Gross: <strong>₹{monthlyFixed.toLocaleString('en-IN')}</strong>
                      </div>
                    </div>

                    <div className="bar-track" style={{ marginBottom: 10 }}>
                      <div className="bar-fixed" style={{ width: `${fixedPct}%` }} title={`Fixed ${fixedPct}%`} />
                      <div
                        className="bar-variable"
                        style={{ width: `${varPct}%` }}
                        title={`Variable ${varPct}%`}
                      />
                      <div className="bar-bonus" style={{ width: `${bonusPct}%` }} title={`Bonus ${bonusPct}%`} />
                    </div>

                    <div style={{ fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#2563eb', fontWeight: 600 }}>● Fixed Base</span>
                        <span className="mono">{formatLpa(offer.fixedPay)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#059669', fontWeight: 600 }}>● Variable Pay</span>
                        <span className="mono">{formatLpa(offer.variablePay)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#7c3aed', fontWeight: 600 }}>● Joining Bonus</span>
                        <span className="mono">{formatLpa(offer.joiningBonus || 0)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
