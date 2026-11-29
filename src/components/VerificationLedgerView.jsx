import React, { useState } from 'react';
import {
  ShieldCheck,
  Link2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Eye,
  RefreshCw,
} from 'lucide-react';
import StatusBadge from './StatusBadge';
import { formatLpa, verifyLedgerIntegrity } from '../utils/verificationEngine';
import { ROLES } from '../data/seedData';

export default function VerificationLedgerView({
  currentUser,
  offers,
  companies,
  ledger,
  onUpdateVerificationStatus,
  onApproveCompany,
  onSelectOfferForModal,
}) {
  const [subTab, setSubTab] = useState('queue');
  const [statusFilter, setStatusFilter] = useState('All');
  const [integrityReport, setIntegrityReport] = useState(null);

  const canDecide =
    currentUser.role === ROLES.ADMIN ||
    currentUser.role === ROLES.HR ||
    currentUser.role === ROLES.COMPANY_ADMIN;

  const filteredOffers = offers.filter((o) =>
    statusFilter === 'All' ? true : o.verificationStatus === statusFilter,
  );

  const pendingCompanies = companies.filter((c) => c.verificationStatus === 'Pending Verification');

  const handleRunIntegrityCheck = async () => {
    const res = await verifyLedgerIntegrity(ledger);
    setIntegrityReport(res);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Offer Verification & Immutable Ledger</h1>
          <p>
            Inspect AI fraud & duplicate flags, verify pending offers and organizations, and audit the SHA-256
            hash-chained ledger.
          </p>
        </div>
        <button className="btn btn-emerald" onClick={handleRunIntegrityCheck}>
          <RefreshCw size={16} />
          Verify SHA-256 Chain Integrity
        </button>
      </div>

      {integrityReport && (
        <div className={`alert ${integrityReport.valid ? 'alert-success' : 'alert-danger'}`}>
          {integrityReport.valid ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <div>
            {integrityReport.valid ? (
              <span>
                <strong>Cryptographic Integrity Verified:</strong> All{' '}
                <strong>{integrityReport.checkedBlocks}</strong> blocks in the OfferTrust hash chain match
                recomputed SHA-256 digests with zero tampering.
              </span>
            ) : (
              <span>
                <strong>Integrity Broken:</strong> Tamper detected at Block #{integrityReport.brokenAtIndex}.
              </span>
            )}
          </div>
        </div>
      )}

      <div className="tabs">
        <button className={`tab-btn ${subTab === 'queue' ? 'active' : ''}`} onClick={() => setSubTab('queue')}>
          Verification Queue ({offers.length})
        </button>
        <button className={`tab-btn ${subTab === 'kyb' ? 'active' : ''}`} onClick={() => setSubTab('kyb')}>
          Organization KYB ({pendingCompanies.length} pending)
        </button>
        <button className={`tab-btn ${subTab === 'ledger' ? 'active' : ''}`} onClick={() => setSubTab('ledger')}>
          Digital Audit Trail ({ledger.length} blocks)
        </button>
      </div>

      {subTab === 'queue' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <ShieldCheck size={18} color="#2563eb" />
                Offer Authenticity & Duplicate Scanner
              </h3>
              <p className="card-subtitle">
                Every offer includes a unique Offer ID, AI Trust Score, and duplicate-hash scan.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {['All', 'Verified', 'Pending Verification', 'Rejected', 'Expired'].map((st) => (
                <button
                  key={st}
                  className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Offer ID & Source</th>
                  <th>Company & Role</th>
                  <th>CTC</th>
                  <th>AI Trust Score</th>
                  <th>Status</th>
                  <th>Audit Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOffers.map((offer) => (
                  <tr key={offer.id}>
                    <td>
                      <div className="mono" style={{ fontWeight: 700 }}>
                        {offer.id}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {offer.source === 'HR_ISSUED' ? 'HR Signed Issuance' : 'Candidate Upload'}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{offer.companyName}</div>
                      <div style={{ fontSize: '0.78rem', color: '#475569' }}>{offer.role}</div>
                    </td>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {formatLpa(offer.ctc)}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="mono" style={{ fontWeight: 700 }}>
                          {offer.trustScore}/100
                        </span>
                        <StatusBadge status={offer.riskLevel} label={`${offer.riskLevel} Risk`} />
                      </div>
                      {offer.duplicateOf && (
                        <div style={{ fontSize: '0.73rem', color: '#dc2626', marginTop: 3 }}>
                          Duplicate of {offer.duplicateOf}
                        </div>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={offer.verificationStatus} />
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => onSelectOfferForModal(offer)}
                        >
                          <Eye size={14} /> Inspect
                        </button>
                        {canDecide && offer.verificationStatus !== 'Verified' && (
                          <button
                            className="btn btn-emerald btn-sm"
                            onClick={() => onUpdateVerificationStatus(offer.id, 'Verified')}
                          >
                            <CheckCircle2 size={14} /> Verify
                          </button>
                        )}
                        {canDecide && offer.verificationStatus !== 'Rejected' && (
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => onUpdateVerificationStatus(offer.id, 'Rejected')}
                          >
                            <XCircle size={14} /> Reject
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
      )}

      {subTab === 'kyb' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Organization Identity Verification (KYB)</h3>
              <p className="card-subtitle">
                Placement Admins review corporate domain & CIN records before granting verified issuer status.
              </p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Organization</th>
                  <th>Corporate Domain</th>
                  <th>CIN / Reg ID</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{c.name}</div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                        {c.sector} • {c.hq}
                      </div>
                    </td>
                    <td className="mono">{c.domain}</td>
                    <td className="mono">{c.cin}</td>
                    <td>
                      <StatusBadge status={c.verificationStatus} />
                    </td>
                    <td>
                      {c.verificationStatus === 'Pending Verification' && currentUser.role === ROLES.ADMIN ? (
                        <button className="btn btn-emerald btn-sm" onClick={() => onApproveCompany(c.id)}>
                          Approve KYB
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          {c.verificationStatus === 'Pending Verification' ? 'Admin Only' : 'Processed'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'ledger' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Link2 size={18} color="#2563eb" />
                Immutable Digital Audit Trail (Hash Chain)
              </h3>
              <p className="card-subtitle">
                Chronological tamper-evident log where every event links to the previous block's SHA-256 hash.
              </p>
            </div>
          </div>

          {[...ledger].reverse().map((block) => (
            <div key={block.blockHash} className="ledger-item">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="badge badge-blue mono">Block #{block.index}</span>
                  <strong style={{ fontSize: '0.88rem' }}>{block.action}</strong>
                  <span className="mono" style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    → {block.targetId}
                  </span>
                </div>
                <span className="mono" style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  {new Date(block.timestamp).toLocaleString()}
                </span>
              </div>

              <div style={{ fontSize: '0.86rem', color: '#1e293b', marginBottom: 8 }}>{block.summary}</div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: '0.74rem' }}>
                <span style={{ color: '#475569' }}>
                  Actor: <strong>{block.actorName}</strong> ({block.actorRole})
                </span>
                <span className="hash-chip">Hash: {block.blockHash.slice(0, 24)}…</span>
                <span className="hash-chip">Prev: {block.prevHash.slice(0, 16)}…</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
