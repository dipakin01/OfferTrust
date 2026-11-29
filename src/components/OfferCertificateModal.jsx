import React from 'react';
import { X, ShieldCheck, Download, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { formatLpa } from '../utils/verificationEngine';

export default function OfferCertificateModal({ offer, onClose, hidePii = false }) {
  if (!offer) return null;

  const handleDownloadProof = () => {
    const proofPayload = {
      platform: 'OfferTrust Cryptographic Offer Verification Certificate',
      offerId: offer.id,
      company: offer.companyName,
      role: offer.role,
      candidateId: offer.candidateId,
      verificationStatus: offer.verificationStatus,
      candidateStatus: offer.candidateStatus,
      compensationLpa: hidePii
        ? 'REDACTED_BY_PRIVACY_POLICY'
        : {
            ctc: offer.ctc,
            fixedPay: offer.fixedPay,
            variablePay: offer.variablePay,
            joiningBonus: offer.joiningBonus,
          },
      documentSha256: offer.documentHash,
      trustScore: offer.trustScore,
      issuedAt: offer.issueDate,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(proofPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${offer.id}_verification_certificate.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-header" style={{ marginBottom: 14 }}>
          <div>
            <h2 className="card-title">
              <ShieldCheck size={20} color="#059669" />
              Cryptographic Offer Certificate & Diagnostics
            </h2>
            <p className="card-subtitle mono">{offer.id}</p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div className="certificate-box" style={{ marginBottom: 18 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 14,
            }}
          >
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                OfferTrust Verified Record
              </div>
              <h3 style={{ margin: '2px 0 4px', fontSize: '1.2rem' }}>{offer.companyName}</h3>
              <div style={{ color: '#334155', fontWeight: 600 }}>{offer.role}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
              <StatusBadge status={offer.verificationStatus} />
              <StatusBadge status={offer.candidateStatus} />
            </div>
          </div>

          <div className="grid-2" style={{ gap: 12, marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Candidate</div>
              <div style={{ fontWeight: 600 }}>
                {hidePii ? `Candidate (${offer.candidateId})` : `${offer.candidateName} (${offer.candidateId})`}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Authorized Signatory</div>
              <div style={{ fontWeight: 600 }}>
                {offer.hrName} ({offer.hrEmail || 'Unverified'})
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Issue / Expiry</div>
              <div className="mono" style={{ fontSize: '0.84rem' }}>
                {offer.issueDate || '—'} → {offer.expiryDate || '—'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Compensation (CTC / Fixed / Var)</div>
              <div className="mono" style={{ fontWeight: 700, color: '#0f172a' }}>
                {hidePii
                  ? 'Protected by Consent'
                  : `${formatLpa(offer.ctc)} (${formatLpa(offer.fixedPay)} + ${formatLpa(offer.variablePay)})`}
              </div>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.74rem', fontWeight: 600, color: '#64748b', marginBottom: 4 }}>
              Document SHA-256 Fingerprint
            </div>
            <div className="hash-chip">{offer.documentHash}</div>
          </div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 10,
            }}
          >
            <h4 style={{ margin: 0, fontSize: '0.92rem' }}>AI Fraud & Authenticity Signals</h4>
            <span className="mono" style={{ fontWeight: 700, fontSize: '0.88rem' }}>
              Trust Score: {offer.trustScore}/100 ({offer.riskLevel} Risk)
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(offer.aiSignals || []).map((sig, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.83rem',
                }}
              >
                {sig.status === 'pass' && <CheckCircle2 size={16} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />}
                {sig.status === 'warn' && <AlertTriangle size={16} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />}
                {sig.status === 'fail' && <XCircle size={16} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} />}
                <div>
                  <div style={{ fontWeight: 600 }}>{sig.label}</div>
                  <div style={{ color: '#475569' }}>{sig.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button className="btn btn-outline" onClick={handleDownloadProof}>
            <Download size={15} />
            Download Proof Certificate (.json)
          </button>
          <button className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
