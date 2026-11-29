import React from 'react';
import {
  CheckCircle2,
  Clock,
  XCircle,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Ban,
} from 'lucide-react';

const VARIANT_MAP = {
  Verified: { cls: 'badge-emerald', icon: CheckCircle2 },
  'Pending Verification': { cls: 'badge-amber', icon: Clock },
  Rejected: { cls: 'badge-rose', icon: XCircle },
  Expired: { cls: 'badge-slate', icon: Clock },
  Offered: { cls: 'badge-blue', icon: Clock },
  Accepted: { cls: 'badge-emerald', icon: CheckCircle2 },
  Joined: { cls: 'badge-violet', icon: ShieldCheck },
  Declined: { cls: 'badge-slate', icon: XCircle },
  Withdrawn: { cls: 'badge-rose', icon: Ban },
  Low: { cls: 'badge-emerald', icon: ShieldCheck },
  Medium: { cls: 'badge-amber', icon: AlertTriangle },
  High: { cls: 'badge-rose', icon: ShieldAlert },
  Critical: { cls: 'badge-rose', icon: ShieldAlert },
  Submitted: { cls: 'badge-blue', icon: Clock },
  'Under Investigation': { cls: 'badge-amber', icon: AlertTriangle },
  'Evidence Verified': { cls: 'badge-violet', icon: ShieldCheck },
  Blacklisted: { cls: 'badge-rose', icon: Ban },
  Dismissed: { cls: 'badge-slate', icon: XCircle },
  Approved: { cls: 'badge-emerald', icon: CheckCircle2 },
  Pending: { cls: 'badge-amber', icon: Clock },
  Denied: { cls: 'badge-rose', icon: XCircle },
  'Pending Review': { cls: 'badge-amber', icon: Clock },
  'Appeal Approved — Reinstated': { cls: 'badge-emerald', icon: CheckCircle2 },
  'Appeal Rejected': { cls: 'badge-rose', icon: XCircle },
};

export default function StatusBadge({ status, label }) {
  const cfg = VARIANT_MAP[status] || { cls: 'badge-slate', icon: Clock };
  const Icon = cfg.icon;
  return (
    <span className={`badge ${cfg.cls}`}>
      <Icon size={13} />
      <span>{label || status}</span>
    </span>
  );
}
