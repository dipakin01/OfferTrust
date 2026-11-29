/**
 * AiAgentReviewPanel.jsx
 *
 * Shows the 3-stage AI pipeline status for an offer or the full human-review queue.
 * Used in both the Admin dashboard and inside the OfferCertificateModal.
 */

import React, { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  User,
  RefreshCw,
  Layers,
  Zap,
  Eye,
  Send,
  FileText,
} from 'lucide-react';

const API_BASE = 'http://127.0.0.1:4000';

// ─────────────────────────────────────────────────────────────────────────────
// Colour / icon helpers
// ─────────────────────────────────────────────────────────────────────────────
const STAGE_ICONS = [null, Zap, Bot, User];
const STAGE_LABELS = ['', 'Stage 1 · Automated Fast-Check', 'Stage 2 · AI Deep Shortlist', 'Stage 3 · Human Review Queue'];

function statusColor(status) {
  if (!status) return '#94a3b8';
  const s = status.toLowerCase();
  if (s === 'pass' || s === 'approved') return '#16a34a';
  if (s === 'reject' || s === 'rejected') return '#dc2626';
  if (s === 'flag') return '#d97706';
  if (s === 'running' || s === 'pending') return '#2563eb';
  if (s === 'skipped') return '#94a3b8';
  if (s === 'human_reviewed') return '#7c3aed';
  return '#64748b';
}

function statusIcon(status) {
  const s = (status || '').toLowerCase();
  if (s === 'pass' || s === 'approved') return <CheckCircle2 size={14} color="#16a34a" />;
  if (s === 'reject' || s === 'rejected') return <XCircle size={14} color="#dc2626" />;
  if (s === 'flag') return <AlertTriangle size={14} color="#d97706" />;
  if (s === 'skipped') return <span style={{ fontSize: 12, color: '#94a3b8' }}>—</span>;
  if (s === 'human_reviewed') return <User size={14} color="#7c3aed" />;
  return <Clock size={14} color="#2563eb" />;
}

function severityColor(sev) {
  if (sev === 'critical') return '#dc2626';
  if (sev === 'high') return '#ea580c';
  if (sev === 'medium') return '#d97706';
  return '#2563eb';
}

// ─────────────────────────────────────────────────────────────────────────────
// Single stage row
// ─────────────────────────────────────────────────────────────────────────────
function StageRow({ stage, isLast }) {
  const [open, setOpen] = useState(false);
  const Icon = STAGE_ICONS[stage.stage] || Bot;
  const color = statusColor(stage.status);

  return (
    <div style={{ display: 'flex', gap: 12, position: 'relative' }}>
      {/* Timeline spine */}
      {!isLast && (
        <div style={{ position: 'absolute', left: 15, top: 32, bottom: -12, width: 2, background: '#e2e8f0' }} />
      )}

      {/* Circle */}
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: '50%',
          background: color + '20',
          border: `2px solid ${color}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          marginTop: 4,
        }}
      >
        <Icon size={14} color={color} />
      </div>

      {/* Content */}
      <div style={{ flex: 1, paddingBottom: 16 }}>
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}
          onClick={() => setOpen((o) => !o)}
        >
          <span style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>
            {STAGE_LABELS[stage.stage] || `Stage ${stage.stage}`}
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: '1px 7px',
              borderRadius: 20,
              background: color + '18',
              color,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {stage.status}
          </span>
          {open ? <ChevronDown size={12} color="#94a3b8" /> : <ChevronRight size={12} color="#94a3b8" />}
        </div>
        <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
          {new Date(stage.ran_at).toLocaleString()}
        </div>
        {open && (
          <div
            style={{
              marginTop: 8,
              padding: '8px 12px',
              background: '#f8fafc',
              borderRadius: 8,
              fontSize: 12,
              color: '#475569',
              borderLeft: `3px solid ${color}`,
            }}
          >
            {stage.detail || 'No details recorded.'}
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Flag list
// ─────────────────────────────────────────────────────────────────────────────
function FlagList({ flags }) {
  if (!flags || flags.length === 0) return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#16a34a' }}>
      <CheckCircle2 size={14} color="#16a34a" /> No flags raised — all checks passed.
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {flags.map((f, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'flex-start',
            padding: '7px 10px',
            background: severityColor(f.severity) + '0d',
            borderRadius: 7,
            border: `1px solid ${severityColor(f.severity)}30`,
          }}
        >
          <AlertTriangle size={13} color={severityColor(f.severity)} style={{ marginTop: 1, flexShrink: 0 }} />
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, color: severityColor(f.severity), textTransform: 'uppercase' }}>
              [{f.rule}] · {f.severity}
            </span>
            <div style={{ fontSize: 12, color: '#475569', marginTop: 1 }}>{f.detail}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Shortlist note (AI-generated markdown-lite)
// ─────────────────────────────────────────────────────────────────────────────
function ShortlistNote({ note }) {
  const [open, setOpen] = useState(false);
  if (!note) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <button
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 12,
          color: '#2563eb',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
          fontWeight: 600,
        }}
      >
        <FileText size={12} />
        {open ? 'Hide' : 'View'} AI Agent Summary Letter
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
      </button>
      {open && (
        <pre
          style={{
            marginTop: 8,
            padding: 12,
            background: '#0f172a',
            color: '#e2e8f0',
            borderRadius: 8,
            fontSize: 11,
            lineHeight: 1.7,
            overflowX: 'auto',
            whiteSpace: 'pre-wrap',
            fontFamily: 'monospace',
          }}
        >
          {note}
        </pre>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Human verdict form (Stage 3 only)
// ─────────────────────────────────────────────────────────────────────────────
function HumanVerdictForm({ review, currentUser, onDecision }) {
  const [verdict, setVerdict] = useState('approved');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!note.trim()) return alert('Please add a review note.');
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/ai/reviews/${review.id}/verdict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          verdict,
          note,
          actor: currentUser?.name || 'Admin',
          offerId: review.offerId || review.offer_id,
        }),
      });
      const data = await r.json();
      if (data.state) onDecision(data.state);
    } finally {
      setLoading(false);
    }
  };

  if (review.status === 'human_reviewed') {
    return (
      <div
        style={{
          marginTop: 12,
          padding: 12,
          background: review.humanVerdict === 'approved' ? '#f0fdf4' : '#fef2f2',
          borderRadius: 8,
          border: `1px solid ${review.humanVerdict === 'approved' ? '#bbf7d0' : '#fecaca'}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: review.humanVerdict === 'approved' ? '#16a34a' : '#dc2626' }}>
          {review.humanVerdict === 'approved' ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
          Human Decision: {(review.humanVerdict || '').toUpperCase()}
        </div>
        <div style={{ fontSize: 12, color: '#475569', marginTop: 4 }}>By {review.humanActor} — "{review.humanNote}"</div>
      </div>
    );
  }

  return (
    <div style={{ marginTop: 12, padding: 14, background: '#fffbeb', borderRadius: 8, border: '1px solid #fde68a' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#92400e', marginBottom: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
        <User size={14} /> Human Review Required
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        {['approved', 'rejected'].map((v) => (
          <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 13 }}>
            <input
              type="radio"
              name={`verdict-${review.id}`}
              value={v}
              checked={verdict === v}
              onChange={() => setVerdict(v)}
            />
            <span style={{ color: v === 'approved' ? '#16a34a' : '#dc2626', fontWeight: 600, textTransform: 'capitalize' }}>
              {v}
            </span>
          </label>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Add coordinator review note (required)…"
        rows={3}
        style={{
          width: '100%',
          padding: '8px 10px',
          borderRadius: 6,
          border: '1px solid #e2e8f0',
          fontSize: 13,
          resize: 'vertical',
          boxSizing: 'border-box',
          marginBottom: 8,
        }}
      />
      <button
        onClick={submit}
        disabled={loading}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '7px 16px',
          borderRadius: 7,
          border: 'none',
          background: verdict === 'approved' ? '#16a34a' : '#dc2626',
          color: '#fff',
          fontSize: 13,
          fontWeight: 600,
          cursor: loading ? 'not-allowed' : 'pointer',
          opacity: loading ? 0.7 : 1,
        }}
      >
        <Send size={12} />
        {loading ? 'Submitting…' : `Submit ${verdict === 'approved' ? 'Approval' : 'Rejection'}`}
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main component: show review for a single offer
// ─────────────────────────────────────────────────────────────────────────────
export function AiReviewCard({ review, currentUser, canDecide = false, onDecision }) {
  if (!review) return (
    <div style={{ padding: '12px 16px', background: '#f1f5f9', borderRadius: 8, fontSize: 13, color: '#64748b' }}>
      No AI review yet for this offer.
    </div>
  );

  const finalStatus = review.status || review.humanVerdict;
  const scoreColor = review.confidence >= 80 ? '#16a34a' : review.confidence >= 60 ? '#d97706' : '#dc2626';

  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #e2e8f0',
        borderRadius: 12,
        overflow: 'hidden',
        fontSize: 13,
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          background: '#f8fafc',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Bot size={16} color="#2563eb" />
          <span style={{ fontWeight: 700, color: '#1e293b' }}>AI Agent Review</span>
          <span
            style={{
              fontSize: 11,
              padding: '2px 8px',
              borderRadius: 20,
              fontWeight: 700,
              textTransform: 'uppercase',
              background: statusColor(review.status) + '18',
              color: statusColor(review.status),
            }}
          >
            {review.status}
          </span>
        </div>
        <div style={{ fontSize: 12, color: '#64748b' }}>
          Confidence:{' '}
          <span style={{ fontWeight: 700, color: scoreColor }}>{Math.round(review.confidence || 0)}/100</span>
        </div>
      </div>

      {/* Pipeline stages */}
      <div style={{ padding: '16px 16px 4px' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
          <Layers size={10} style={{ marginRight: 4 }} />
          Verification Pipeline
        </div>
        {(review.stages || []).map((s, i) => (
          <StageRow key={s.id || i} stage={s} isLast={i === (review.stages.length - 1)} />
        ))}
      </div>

      {/* Flags */}
      <div style={{ padding: '0 16px 14px' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
          Flags ({(review.flags || []).length})
        </div>
        <FlagList flags={review.flags} />
      </div>

      {/* Shortlist note */}
      <div style={{ padding: '0 16px 14px' }}>
        <ShortlistNote note={review.shortlistNote || review.shortlist_note} />
      </div>

      {/* Human review form */}
      {canDecide && review.status === 'flag' && (
        <div style={{ padding: '0 16px 16px' }}>
          <HumanVerdictForm review={review} currentUser={currentUser} onDecision={onDecision} />
        </div>
      )}
      {canDecide && review.status === 'human_reviewed' && (
        <div style={{ padding: '0 16px 16px' }}>
          <HumanVerdictForm review={review} currentUser={currentUser} onDecision={onDecision} />
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Admin full queue view
// ─────────────────────────────────────────────────────────────────────────────
export default function AiAgentReviewPanel({ state, currentUser, onStateChange }) {
  const aiReviews = state?.aiReviews || [];
  const offers = state?.offers || [];
  const [filter, setFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [rerunLoading, setRerunLoading] = useState(null);

  // Link reviews to offers
  const enrichedReviews = aiReviews.map((r) => ({
    ...r,
    offer: offers.find((o) => o.id === r.offerId),
  }));

  const filtered =
    filter === 'all'
      ? enrichedReviews
      : enrichedReviews.filter((r) => r.status === filter);

  const counts = {
    all: enrichedReviews.length,
    pass: enrichedReviews.filter((r) => r.status === 'pass').length,
    flag: enrichedReviews.filter((r) => r.status === 'flag').length,
    reject: enrichedReviews.filter((r) => r.status === 'reject').length,
    human_reviewed: enrichedReviews.filter((r) => r.status === 'human_reviewed').length,
  };

  const rerunPipeline = async (offerId) => {
    setRerunLoading(offerId);
    try {
      const r = await fetch(`${API_BASE}/api/ai/rerun/${offerId}`, { method: 'POST' });
      const data = await r.json();
      if (data.state) onStateChange(data.state);
    } finally {
      setRerunLoading(null);
    }
  };

  const tabs = [
    { key: 'all', label: 'All', color: '#64748b' },
    { key: 'pass', label: '✅ Auto-Approved', color: '#16a34a' },
    { key: 'flag', label: '⚠️ Needs Human', color: '#d97706' },
    { key: 'reject', label: '❌ Auto-Rejected', color: '#dc2626' },
    { key: 'human_reviewed', label: '🧑‍⚖️ Human Decided', color: '#7c3aed' },
  ];

  return (
    <div>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          marginBottom: 20,
          padding: '14px 18px',
          background: 'linear-gradient(135deg, #1e3a5f 0%, #1e40af 100%)',
          borderRadius: 12,
          color: '#fff',
        }}
      >
        <Bot size={22} />
        <div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>AI Agent Verification Center</div>
          <div style={{ fontSize: 12, opacity: 0.75 }}>
            3-stage pipeline · Stage 1: Auto-check · Stage 2: AI deep analysis · Stage 3: Human review
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 16 }}>
          {[
            { label: 'Total', val: counts.all, color: '#93c5fd' },
            { label: 'Human Queue', val: counts.flag, color: '#fcd34d' },
            { label: 'Auto-Approved', val: counts.pass, color: '#6ee7b7' },
            { label: 'Rejected', val: counts.reject, color: '#fca5a5' },
          ].map(({ label, val, color }) => (
            <div key={label} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 20, fontWeight: 800, color }}>{val}</div>
              <div style={{ fontSize: 10, opacity: 0.75 }}>{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setFilter(t.key)}
            style={{
              padding: '5px 14px',
              borderRadius: 20,
              border: `1.5px solid ${filter === t.key ? t.color : '#e2e8f0'}`,
              background: filter === t.key ? t.color + '15' : '#fff',
              color: filter === t.key ? t.color : '#64748b',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t.label} ({counts[t.key] ?? 0})
          </button>
        ))}
      </div>

      {/* Review list */}
      {filtered.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: 40,
            background: '#f8fafc',
            borderRadius: 12,
            color: '#94a3b8',
            fontSize: 14,
          }}
        >
          <Bot size={32} style={{ marginBottom: 8, opacity: 0.3 }} />
          <div>No AI reviews in this category yet.</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>Upload an offer letter to trigger the pipeline.</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((r) => {
            const isExpanded = expandedId === r.id;
            const offer = r.offer;
            const sc = statusColor(r.status);

            return (
              <div
                key={r.id}
                style={{
                  background: '#fff',
                  border: `1.5px solid ${isExpanded ? '#2563eb' : '#e2e8f0'}`,
                  borderRadius: 10,
                  overflow: 'hidden',
                  transition: 'border-color 0.15s',
                }}
              >
                {/* Row summary */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 14px',
                    cursor: 'pointer',
                    borderLeft: `4px solid ${sc}`,
                  }}
                  onClick={() => setExpandedId(isExpanded ? null : r.id)}
                >
                  {statusIcon(r.status)}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>
                      {offer?.id || r.offerId}
                      {offer && (
                        <span style={{ fontWeight: 400, color: '#64748b', marginLeft: 6 }}>
                          — {offer.companyName} · {offer.role}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 1 }}>
                      Candidate: {offer?.candidateName || '—'} · Stage {r.stage} · Score {Math.round(r.confidence)}/100 · {r.flags?.length || 0} flag(s)
                    </div>
                  </div>

                  <span
                    style={{
                      fontSize: 11,
                      padding: '2px 10px',
                      borderRadius: 20,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      background: sc + '18',
                      color: sc,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {r.status === 'human_reviewed' ? `Human: ${r.humanVerdict}` : r.status}
                  </span>

                  <button
                    title="Re-run AI pipeline"
                    onClick={(e) => { e.stopPropagation(); rerunPipeline(r.offerId); }}
                    disabled={rerunLoading === r.offerId}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: '1px solid #e2e8f0',
                      background: '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11,
                      color: '#64748b',
                    }}
                  >
                    <RefreshCw size={11} style={{ animation: rerunLoading === r.offerId ? 'spin 1s linear infinite' : 'none' }} />
                    Re-run
                  </button>

                  <Eye size={14} color={isExpanded ? '#2563eb' : '#94a3b8'} />
                </div>

                {/* Expanded detail */}
                {isExpanded && (
                  <div style={{ padding: '0 14px 14px', borderTop: '1px solid #f1f5f9' }}>
                    <AiReviewCard
                      review={r}
                      currentUser={currentUser}
                      canDecide={
                        (currentUser?.role === 'Placement Coordinator / Admin') &&
                        (r.status === 'flag' || r.status === 'human_reviewed')
                      }
                      onDecision={onStateChange}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Spin animation */}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
