import React, { useState } from 'react';
import { BarChart3, Shield, TrendingUp, Lock } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { formatLpa } from '../utils/verificationEngine';

export default function TransparencyDashboard({ offers, companies, fraudCases }) {
  const [companyFilter, setCompanyFilter] = useState('All');

  // Strict privacy: Only aggregate & anonymized data (never candidate names/emails)
  const verifiedOffers = offers.filter((o) => o.verificationStatus === 'Verified');
  const visibleOffers = verifiedOffers.filter((o) =>
    companyFilter === 'All' ? true : o.companyName === companyFilter,
  );

  // Aggregate by company + role
  const grouped = {};
  for (const offer of visibleOffers) {
    const key = `${offer.companyName}__${offer.role}`;
    if (!grouped[key]) {
      grouped[key] = {
        companyName: offer.companyName,
        role: offer.role,
        count: 0,
        ctcs: [],
        fixeds: [],
        variables: [],
        acceptedOrJoined: 0,
      };
    }
    grouped[key].count += 1;
    grouped[key].ctcs.push(offer.ctc);
    grouped[key].fixeds.push(offer.fixedPay);
    grouped[key].variables.push(offer.variablePay);
    if (offer.candidateStatus === 'Accepted' || offer.candidateStatus === 'Joined') {
      grouped[key].acceptedOrJoined += 1;
    }
  }

  const benchmarkRows = Object.values(grouped).map((g) => {
    const avgCtc = g.ctcs.reduce((a, b) => a + b, 0) / g.ctcs.length;
    const avgFixed = g.fixeds.reduce((a, b) => a + b, 0) / g.fixeds.length;
    const avgVar = g.variables.reduce((a, b) => a + b, 0) / g.variables.length;
    return { ...g, avgCtc, avgFixed, avgVar };
  });

  const maxCtc = Math.max(30, ...benchmarkRows.map((r) => r.avgCtc));

  const verifiedCompaniesCount = companies.filter((c) => c.verificationStatus === 'Verified').length;
  const rejectedCount = offers.filter((o) => o.verificationStatus === 'Rejected').length;
  const avgVerifiedCtc = verifiedOffers.length
    ? verifiedOffers.reduce((s, o) => s + o.ctc, 0) / verifiedOffers.length
    : 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Transparency & Placement Analytics</h1>
          <p>
            Verified compensation benchmarks by company and role. Confidential candidate PII is masked by design.
          </p>
        </div>
        <span className="badge badge-emerald">
          <Lock size={13} /> Zero-PII Public Privacy Active
        </span>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Verified Offers</span>
            <Shield size={18} color="#059669" />
          </div>
          <div className="kpi-value num-tabular">{verifiedOffers.length}</div>
          <div className="kpi-meta">Cryptographically confirmed on ledger</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Median / Avg Verified CTC</span>
            <TrendingUp size={18} color="#2563eb" />
          </div>
          <div className="kpi-value num-tabular">{formatLpa(avgVerifiedCtc)}</div>
          <div className="kpi-meta">Across {verifiedCompaniesCount} KYB-verified employers</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Fraud / Tampering Caught</span>
            <BarChart3 size={18} color="#dc2626" />
          </div>
          <div className="kpi-value num-tabular">{rejectedCount + fraudCases.length}</div>
          <div className="kpi-meta">Rejected letters & active fraud cases</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Acceptance / Join Rate</span>
            <Shield size={18} color="#7c3aed" />
          </div>
          <div className="kpi-value num-tabular">
            {verifiedOffers.length
              ? `${Math.round(
                  (verifiedOffers.filter((o) => ['Accepted', 'Joined'].includes(o.candidateStatus)).length /
                    verifiedOffers.length) *
                    100,
                )}%`
              : '0%'}
          </div>
          <div className="kpi-meta">Confirmed candidate status updates</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <BarChart3 size={18} color="#2563eb" />
              Verified Compensation Benchmarks by Company & Role
            </h3>
            <p className="card-subtitle">
              Fixed Base (blue) vs Variable (emerald) breakdown across verified participating recruiters.
            </p>
          </div>
          <select
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            style={{ padding: '7px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
          >
            <option value="All">All Participating Companies</option>
            {companies
              .filter((c) => c.verificationStatus === 'Verified')
              .map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {benchmarkRows.map((row) => {
            const fixedW = (row.avgFixed / maxCtc) * 100;
            const varW = (row.avgVar / maxCtc) * 100;
            return (
              <div
                key={`${row.companyName}-${row.role}`}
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
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 700 }}>{row.companyName}</span>
                    <span style={{ color: '#64748b' }}> • {row.role}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="badge badge-slate">{row.count} verified offer(s)</span>
                    <span className="mono" style={{ fontWeight: 800 }}>
                      {formatLpa(row.avgCtc)}
                    </span>
                  </div>
                </div>
                <div className="bar-track" style={{ height: 14 }}>
                  <div className="bar-fixed" style={{ width: `${fixedW}%` }} />
                  <div className="bar-variable" style={{ width: `${varW}%` }} />
                </div>
                <div style={{ display: 'flex', gap: 16, fontSize: '0.76rem', color: '#475569', marginTop: 6 }}>
                  <span>● Fixed Avg: {formatLpa(row.avgFixed)}</span>
                  <span>● Variable Avg: {formatLpa(row.avgVar)}</span>
                  <span>Accepted / Joined: {row.acceptedOrJoined}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Placement Coordinator Anonymized Audit Feed</h3>
            <p className="card-subtitle">
              All candidate names and personal identifiers are anonymized in public transparency tables.
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Anonymized Candidate</th>
                <th>Company</th>
                <th>Role</th>
                <th>Verified CTC</th>
                <th>Verification</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {visibleOffers.map((o) => (
                <tr key={o.id}>
                  <td className="mono">Candidate #{o.candidateId.slice(-4)}</td>
                  <td style={{ fontWeight: 600 }}>{o.companyName}</td>
                  <td>{o.role}</td>
                  <td className="mono" style={{ fontWeight: 700 }}>
                    {formatLpa(o.ctc)}
                  </td>
                  <td>
                    <StatusBadge status={o.verificationStatus} />
                  </td>
                  <td>
                    <StatusBadge status={o.candidateStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
