import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  LayoutDashboard,
  GraduationCap,
  Building2,
  Link2,
  BarChart3,
  ShieldAlert,
  Bell,
  RotateCcw,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Bot,
} from 'lucide-react';
import logoSvg from './assets/logo.svg';
import { DEMO_USERS, ROLES, buildInitialSeedState } from './data/seedData';
import {
  analyzeOfferFraudAndDuplicates,
  computeSha256,
  createAuditBlock,
  formatLpa,
  generateOfferId,
} from './utils/verificationEngine';
import CandidatePortal from './components/CandidatePortal';
import HrCompanyPortal from './components/HrCompanyPortal';
import VerificationLedgerView from './components/VerificationLedgerView';
import TransparencyDashboard from './components/TransparencyDashboard';
import BlacklistFraudView from './components/BlacklistFraudView';
import OfferCertificateModal from './components/OfferCertificateModal';
import AuthModal from './components/AuthModal';
import StatusBadge from './components/StatusBadge';
import AiAgentReviewPanel from './components/AiAgentReviewPanel';

const STORAGE_KEY = 'offertrust_portal_state_v1';

export default function App() {
  const [state, setState] = useState(null);
  const [users, setUsers] = useState(DEMO_USERS);
  const [activeUserId, setActiveUserId] = useState(DEMO_USERS[0].id);
  const [activeNav, setActiveNav] = useState('overview');
  const [selectedOfferModal, setSelectedOfferModal] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    let mounted = true;
    async function hydrate() {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.offers && parsed?.ledger && mounted) {
            setState(parsed);
            return;
          }
        }
      } catch {
        // Ignore storage read errors and fall back to seed
      }
      const seeded = await buildInitialSeedState();
      if (mounted) {
        setState(seeded);
      }
    }
    hydrate();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (state) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore quota issues
      }
    }
  }, [state]);

  const showToast = (message, tone = 'success') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  if (!state) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', color: '#334155' }}>
        <div style={{ textAlign: 'center' }}>
          <ShieldCheck size={36} color="#2563eb" />
          <p style={{ fontWeight: 600, marginTop: 8 }}>Initializing OfferTrust Cryptographic Ledger…</p>
        </div>
      </div>
    );
  }

  const currentUser = users.find((u) => u.id === activeUserId) || users[0];
  const unreadNotifs = state.notifications.filter(
    (n) => !n.read && (!n.targetRole || n.targetRole === currentUser.role || currentUser.role === ROLES.ADMIN),
  );

  const handleResetDemo = async () => {
    const fresh = await buildInitialSeedState();
    setState(fresh);
    setUsers(DEMO_USERS);
    setActiveUserId(DEMO_USERS[0].id);
    localStorage.removeItem(STORAGE_KEY);
    showToast('Demo ledger & seed data reset cleanly.', 'info');
  };

  const handleRoleSwitch = (userId) => {
    setActiveUserId(userId);
    const chosen = users.find((u) => u.id === userId);
    if (chosen?.role === ROLES.CANDIDATE) setActiveNav('candidate');
    else if (chosen?.role === ROLES.HR || chosen?.role === ROLES.COMPANY_ADMIN) setActiveNav('hr');
    else setActiveNav('overview');
    showToast(`Signed in as ${chosen?.name} (${chosen?.role})`, 'info');
  };

  const handleRegisterUser = ({ name, email, role, orgOrInst }) => {
    const id = `USR-${Date.now().toString().slice(-5)}`;
    const newCandidateId = role === ROLES.CANDIDATE ? `CND-2026-${Math.floor(1000 + Math.random() * 8999)}` : undefined;
    const newUser = {
      id,
      candidateId: newCandidateId,
      name,
      email,
      role,
      institution: role === ROLES.CANDIDATE ? orgOrInst || 'Registered University' : undefined,
      companyName: role !== ROLES.CANDIDATE ? orgOrInst || 'NovaTech Systems' : undefined,
      companyId: role !== ROLES.CANDIDATE ? 'CMP-NOVATECH' : undefined,
      verifiedProfile: true,
    };

    setUsers((prev) => [...prev, newUser]);
    if (role === ROLES.CANDIDATE) {
      setState((prev) => ({
        ...prev,
        candidates: [
          ...prev.candidates,
          {
            candidateId: newCandidateId,
            name,
            email,
            institution: newUser.institution,
            degree: 'Registered Candidate',
            allowOfferExistenceCheck: true,
          },
        ],
      }));
    }
    setActiveUserId(id);
    showToast(`Welcome ${name}! Account created with ${role} access.`);
  };

  const pushAuditAndNotify = (draftState, blockMeta, notifMeta) => {
    return createAuditBlock(draftState.ledger, blockMeta).then((block) => ({
      ...draftState,
      ledger: [...draftState.ledger, block],
      notifications: notifMeta
        ? [
            {
              id: `NTF-${Date.now()}`,
              timestamp: 'Just now',
              read: false,
              ...notifMeta,
            },
            ...draftState.notifications,
          ]
        : draftState.notifications,
    }));
  };

  const handleToggleGlobalConsent = async (candidateId) => {
    let updatedAllow = true;
    const nextCandidates = state.candidates.map((c) => {
      if (c.candidateId === candidateId) {
        updatedAllow = !c.allowOfferExistenceCheck;
        return { ...c, allowOfferExistenceCheck: updatedAllow };
      }
      return c;
    });

    const next = await pushAuditAndNotify(
      { ...state, candidates: nextCandidates },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'GLOBAL_CONSENT_UPDATED',
        targetId: candidateId,
        summary: `Set competing-offer discovery consent to ${updatedAllow ? 'ENABLED' : 'DISABLED'}.`,
      },
    );
    setState(next);
    showToast(`Competing-offer discovery ${updatedAllow ? 'enabled' : 'locked'}.`, 'info');
  };

  const handleUpdateOfferConsent = async (offerId, field, value) => {
    const nextOffers = state.offers.map((o) =>
      o.id === offerId ? { ...o, consent: { ...o.consent, [field]: value } } : o,
    );
    const next = await pushAuditAndNotify(
      { ...state, offers: nextOffers },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'OFFER_CONSENT_UPDATED',
        targetId: offerId,
        summary: `Candidate updated "${field}" consent to ${value}.`,
      },
    );
    setState(next);
    showToast('Consent permission saved & logged on audit chain.');
  };

  const handleUpdateOfferStatus = async (offerId, newStatus) => {
    const nextOffers = state.offers.map((o) =>
      o.id === offerId ? { ...o, candidateStatus: newStatus } : o,
    );
    const next = await pushAuditAndNotify(
      { ...state, offers: nextOffers },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'OFFER_STATUS_CHANGED',
        targetId: offerId,
        summary: `Updated offer lifecycle status to "${newStatus}".`,
      },
      {
        targetRole: ROLES.HR,
        title: `Offer ${offerId} marked ${newStatus}`,
        message: `${currentUser.name} updated status of ${offerId} to ${newStatus}.`,
        type: 'verified',
      },
    );
    setState(next);
    showToast(`Offer ${offerId} status updated to ${newStatus}.`);
  };

  const handleUploadOffer = async (payload) => {
    const assignedId = payload.offerId || generateOfferId();
    const docHash =
      payload.documentHash ||
      (await computeSha256(
        `${assignedId}|${payload.candidateId}|${payload.companyName}|${payload.ctc}|${Date.now()}`,
      ));

    const analysis = analyzeOfferFraudAndDuplicates(
      { ...payload, id: assignedId, documentHash: docHash, source: 'CANDIDATE_UPLOADED' },
      state.offers,
      state.companies,
      state.fraudCases,
    );

    const newOffer = {
      id: assignedId === payload.offerId && state.offers.some((o) => o.id === assignedId)
        ? `${assignedId}-SUB-${Math.floor(10 + Math.random() * 89)}`
        : assignedId,
      candidateId: payload.candidateId,
      candidateName: payload.candidateName,
      candidateEmail: payload.candidateEmail,
      companyId: 'CMP-EXTERNAL',
      companyName: payload.companyName,
      hrName: payload.hrEmail ? payload.hrEmail.split('@')[0] : 'External HR',
      hrEmail: payload.hrEmail,
      role: payload.role,
      location: payload.location,
      ctc: payload.ctc,
      fixedPay: payload.fixedPay,
      variablePay: payload.variablePay,
      joiningBonus: payload.joiningBonus,
      issueDate: payload.issueDate,
      expiryDate: payload.expiryDate,
      verificationStatus: analysis.recommendedStatus,
      candidateStatus: 'Offered',
      source: 'CANDIDATE_UPLOADED',
      trustScore: analysis.trustScore,
      riskLevel: analysis.riskLevel,
      duplicateOf: analysis.duplicateOf,
      fileName: payload.fileName,
      documentHash: docHash,
      consent: {
        shareExistence: true,
        shareCtc: false,
        shareBreakdown: false,
        shareDocument: false,
      },
      aiSignals: analysis.signals,
    };

    const next = await pushAuditAndNotify(
      { ...state, offers: [newOffer, ...state.offers] },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action:
          analysis.recommendedStatus === 'Rejected'
            ? 'FRAUD_OR_DUPLICATE_BLOCKED'
            : 'OFFER_LETTER_UPLOADED',
        targetId: newOffer.id,
        summary: `Candidate uploaded ${newOffer.companyName} letter (${formatLpa(newOffer.ctc)}) → Status: ${analysis.recommendedStatus} (Trust ${analysis.trustScore}/100).`,
      },
      {
        targetRole: ROLES.ADMIN,
        title:
          analysis.recommendedStatus === 'Rejected'
            ? `Alert: Offer ${newOffer.id} Flagged & Rejected`
            : `Offer ${newOffer.id} Queued for Verification`,
        message: `${newOffer.companyName} • Trust Score ${analysis.trustScore}/100 (${analysis.riskLevel} Risk).`,
        type: analysis.recommendedStatus === 'Rejected' ? 'alert' : 'verified',
      },
    );

    setState(next);
    showToast(
      analysis.recommendedStatus === 'Rejected'
        ? `AI Fraud Detector rejected ${newOffer.id} (Trust Score: ${analysis.trustScore}/100)!`
        : `Offer ${newOffer.id} scanned (Trust Score: ${analysis.trustScore}/100) — ${analysis.recommendedStatus}.`,
      analysis.recommendedStatus === 'Rejected' ? 'danger' : 'success',
    );
  };

  const handleIssueOfficialOffer = async (payload) => {
    const newId = generateOfferId();
    const docHash = await computeSha256(
      `${newId}|${payload.candidateId}|${payload.companyName}|${payload.ctc}|${payload.fixedPay}`,
    );
    const companyObj = state.companies.find((c) => c.id === payload.companyId);
    const isVerifiedOrg = companyObj?.verificationStatus === 'Verified';

    const newOffer = {
      id: newId,
      ...payload,
      issueDate: new Date().toISOString().slice(0, 10),
      verificationStatus: isVerifiedOrg ? 'Verified' : 'Pending Verification',
      candidateStatus: 'Offered',
      source: 'HR_ISSUED',
      trustScore: isVerifiedOrg ? 99 : 80,
      riskLevel: isVerifiedOrg ? 'Low' : 'Medium',
      duplicateOf: null,
      fileName: `${payload.companyName.replace(/\s+/g, '_')}_${newId}.pdf`,
      documentHash: docHash,
      consent: {
        shareExistence: true,
        shareCtc: false,
        shareBreakdown: false,
        shareDocument: false,
      },
      aiSignals: [
        {
          label: 'Cryptographic Issuance Match',
          status: 'pass',
          detail: `Signed directly by ${payload.hrName} (${payload.hrEmail}).`,
        },
        {
          label: 'Organization KYB Check',
          status: isVerifiedOrg ? 'pass' : 'warn',
          detail: isVerifiedOrg
            ? `${payload.companyName} is KYB-verified.`
            : `${payload.companyName} is pending KYB approval.`,
        },
      ],
    };

    const next = await pushAuditAndNotify(
      { ...state, offers: [newOffer, ...state.offers] },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'OFFER_ISSUED',
        targetId: newId,
        summary: `Issued signed official offer ${newId} for ${payload.role} (${formatLpa(payload.ctc)}) to ${payload.candidateId}.`,
      },
      {
        targetRole: ROLES.CANDIDATE,
        title: `New Verified Offer from ${payload.companyName}`,
        message: `You received official offer ${newId} for ${payload.role} (${formatLpa(payload.ctc)}).`,
        type: 'verified',
      },
    );
    setState(next);
    showToast(`Official Offer ${newId} signed and issued to ${payload.candidateName}!`);
  };

  const handleRequestConsent = async (offer, activeCompany) => {
    const req = {
      id: `REQ-${Math.floor(100 + Math.random() * 899)}`,
      offerId: offer.id,
      candidateId: offer.candidateId,
      requestingHrName: currentUser.name,
      requestingCompany: activeCompany?.name || currentUser.companyName || 'Recruiting Org',
      requestingEmail: currentUser.email,
      reason: `Authorized request to verify compensation structure on competing offer ${offer.id}.`,
      status: 'Pending',
      createdAt: new Date().toISOString(),
    };

    const next = await pushAuditAndNotify(
      { ...state, consentRequests: [req, ...state.consentRequests] },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'CONSENT_REQUESTED',
        targetId: offer.id,
        summary: `${req.requestingCompany} requested CTC visibility consent for ${offer.id}.`,
      },
      {
        targetRole: ROLES.CANDIDATE,
        title: `Consent Request from ${req.requestingCompany}`,
        message: `${currentUser.name} requested access to view CTC for ${offer.id}.`,
        type: 'consent',
      },
    );
    setState(next);
    showToast(`Consent request sent to candidate for ${offer.id}.`, 'info');
  };

  const handleResolveConsentRequest = async (reqId, decision) => {
    const targetReq = state.consentRequests.find((r) => r.id === reqId);
    const nextRequests = state.consentRequests.map((r) =>
      r.id === reqId ? { ...r, status: decision } : r,
    );
    const nextOffers =
      decision === 'Approved' && targetReq
        ? state.offers.map((o) =>
            o.id === targetReq.offerId
              ? { ...o, consent: { ...o.consent, shareExistence: true, shareCtc: true } }
              : o,
          )
        : state.offers;

    const next = await pushAuditAndNotify(
      { ...state, consentRequests: nextRequests, offers: nextOffers },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: `CONSENT_${decision.toUpperCase()}`,
        targetId: targetReq?.offerId || reqId,
        summary: `Candidate ${decision.toLowerCase()} HR compensation consent request ${reqId}.`,
      },
      {
        targetRole: ROLES.HR,
        title: `Consent Request ${decision}`,
        message: `${currentUser.name} ${decision.toLowerCase()} your CTC visibility request for ${targetReq?.offerId}.`,
        type: 'consent',
      },
    );
    setState(next);
    showToast(`Consent request ${decision.toLowerCase()}.`);
  };

  const handleUpdateVerificationStatus = async (offerId, newStatus) => {
    const nextOffers = state.offers.map((o) =>
      o.id === offerId ? { ...o, verificationStatus: newStatus } : o,
    );
    const next = await pushAuditAndNotify(
      { ...state, offers: nextOffers },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: `VERIFICATION_${newStatus.toUpperCase().replace(/\s+/g, '_')}`,
        targetId: offerId,
        summary: `Set offer ${offerId} verification status to "${newStatus}".`,
      },
      {
        targetRole: ROLES.CANDIDATE,
        title: `Offer ${offerId} ${newStatus}`,
        message: `Verification status updated to ${newStatus} by ${currentUser.name}.`,
        type: newStatus === 'Verified' ? 'verified' : 'alert',
      },
    );
    setState(next);
    showToast(`Offer ${offerId} marked ${newStatus}.`);
  };

  const handleRegisterCompany = async (orgForm) => {
    const newCmp = {
      id: `CMP-${Date.now().toString().slice(-4)}`,
      name: orgForm.name.trim(),
      domain: orgForm.domain.trim().toLowerCase(),
      cin: orgForm.cin.trim() || 'PENDING-KYB',
      sector: orgForm.sector.trim() || 'Technology',
      hq: orgForm.hq.trim() || 'India',
      verificationStatus: 'Pending Verification',
      verifiedDate: null,
      hrSignatories: [currentUser.email],
      offersIssuedCount: 0,
    };
    const next = await pushAuditAndNotify(
      { ...state, companies: [...state.companies, newCmp] },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'ORG_KYB_SUBMITTED',
        targetId: newCmp.id,
        summary: `Submitted ${newCmp.name} (${newCmp.domain}) for KYB organization verification.`,
      },
    );
    setState(next);
    showToast(`${newCmp.name} submitted for Admin KYB verification.`);
  };

  const handleApproveCompany = async (companyId) => {
    const nextCompanies = state.companies.map((c) =>
      c.id === companyId
        ? { ...c, verificationStatus: 'Verified', verifiedDate: new Date().toISOString().slice(0, 10) }
        : c,
    );
    const next = await pushAuditAndNotify(
      { ...state, companies: nextCompanies },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'ORG_KYB_APPROVED',
        targetId: companyId,
        summary: `Approved KYB verification for organization ${companyId}.`,
      },
    );
    setState(next);
    showToast(`Organization ${companyId} is now KYB Verified!`);
  };

  const handleSubmitFraudReport = async (reportForm) => {
    const evidenceHash = await computeSha256(
      `${reportForm.entityName}|${reportForm.offerId}|${reportForm.description}|${Date.now()}`,
    );
    const newCase = {
      id: `FRD-2026-${Math.floor(100 + Math.random() * 899)}`,
      reportedBy: `${currentUser.name} (${currentUser.role})`,
      entityType: reportForm.entityType,
      entityName: reportForm.entityName.trim(),
      identifier: reportForm.identifier.trim(),
      offerId: reportForm.offerId.trim(),
      category: reportForm.category,
      description: reportForm.description.trim(),
      evidenceHash,
      status: 'Submitted',
      decisionReason: 'Queued for Placement Governance investigation prior to blacklisting.',
      decidedBy: 'Pending Review',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      appeal: {
        submitted: false,
        explanation: '',
        counterEvidence: '',
        status: null,
        resolutionNote: '',
      },
    };
    const next = await pushAuditAndNotify(
      { ...state, fraudCases: [newCase, ...state.fraudCases] },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'FRAUD_REPORT_FILED',
        targetId: newCase.id,
        summary: `Filed fraud report against ${newCase.entityName} (${newCase.category}).`,
      },
      {
        targetRole: ROLES.ADMIN,
        title: `New Fraud Report ${newCase.id}`,
        message: `${newCase.entityName} reported for ${newCase.category}.`,
        type: 'alert',
      },
    );
    setState(next);
    showToast(`Fraud report ${newCase.id} filed and evidence hashed.`);
  };

  const handleUpdateFraudStatus = async (caseId, newStatus, reason) => {
    const targetCase = state.fraudCases.find((c) => c.id === caseId);
    const nextCases = state.fraudCases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            status: newStatus,
            decisionReason: reason,
            decidedBy: currentUser.name,
            updatedAt: new Date().toISOString(),
          }
        : c,
    );

    const nextCompanies =
      newStatus === 'Blacklisted' && targetCase?.entityType === 'Company'
        ? state.companies.map((cmp) =>
            cmp.name.toLowerCase() === targetCase.entityName.toLowerCase()
              ? { ...cmp, verificationStatus: 'Blacklisted' }
              : cmp,
          )
        : state.companies;

    const next = await pushAuditAndNotify(
      { ...state, fraudCases: nextCases, companies: nextCompanies },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: `FRAUD_CASE_${newStatus.toUpperCase().replace(/\s+/g, '_')}`,
        targetId: caseId,
        summary: `${caseId} (${targetCase?.entityName}) moved to ${newStatus}: ${reason}`,
      },
    );
    setState(next);
    showToast(`Case ${caseId} updated to ${newStatus}.`);
  };

  const handleSubmitAppeal = async (caseId, explanation, counterEvidence) => {
    const nextCases = state.fraudCases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            appeal: {
              submitted: true,
              explanation,
              counterEvidence,
              status: 'Pending Review',
              resolutionNote: '',
            },
          }
        : c,
    );
    const next = await pushAuditAndNotify(
      { ...state, fraudCases: nextCases },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: 'APPEAL_SUBMITTED',
        targetId: caseId,
        summary: `Submitted formal appeal & explanation on fraud case ${caseId}.`,
      },
      {
        targetRole: ROLES.ADMIN,
        title: `Appeal Submitted on ${caseId}`,
        message: `Review explanation and counter-evidence for ${caseId}.`,
        type: 'appeal',
      },
    );
    setState(next);
    showToast(`Appeal submitted for ${caseId}.`);
  };

  const handleResolveAppeal = async (caseId, approved, note) => {
    const nextCases = state.fraudCases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            status: approved ? 'Dismissed' : 'Blacklisted',
            decisionReason: note,
            decidedBy: currentUser.name,
            appeal: {
              ...c.appeal,
              status: approved ? 'Appeal Approved — Reinstated' : 'Appeal Rejected',
              resolutionNote: note,
            },
          }
        : c,
    );
    const next = await pushAuditAndNotify(
      { ...state, fraudCases: nextCases },
      {
        actorName: currentUser.name,
        actorRole: currentUser.role,
        action: approved ? 'APPEAL_APPROVED' : 'APPEAL_REJECTED',
        targetId: caseId,
        summary: `Appeal on ${caseId} ${approved ? 'approved (reinstated)' : 'rejected'}: ${note}`,
      },
    );
    setState(next);
    showToast(`Appeal on ${caseId} ${approved ? 'approved' : 'rejected'}.`);
  };

  const handleVerifyOfferLookup = (offerId) => {
    const found = state.offers.find((o) => o.id.toLowerCase() === offerId.toLowerCase());
    return found ? { found: true, offer: found } : { found: false };
  };

  const navItems = [
    { id: 'overview', label: 'Trust Overview', icon: LayoutDashboard },
    {
      id: 'candidate',
      label: 'Candidate Portal',
      icon: GraduationCap,
      count: state.offers.filter((o) => o.candidateId === (currentUser.candidateId || 'CND-2026-8841')).length,
    },
    {
      id: 'hr',
      label: 'HR & Company Portal',
      icon: Building2,
      count: state.companies.filter((c) => c.verificationStatus === 'Verified').length,
    },
    {
      id: 'verification',
      label: 'Verification & Ledger',
      icon: Link2,
      count: state.offers.filter((o) => o.verificationStatus === 'Pending Verification').length,
    },
    { id: 'transparency', label: 'Transparency Analytics', icon: BarChart3 },
    {
      id: 'fraud',
      label: 'Blacklist & Fraud',
      icon: ShieldAlert,
      count: state.fraudCases.filter((c) => c.status === 'Blacklisted').length,
    },
    {
      id: 'ai_agent',
      label: 'AI Agent Reviews',
      icon: Bot,
      count: (state.aiReviews || []).filter((r) => r.status === 'flag').length,
      highlight: (state.aiReviews || []).filter((r) => r.status === 'flag').length > 0,
    },
  ];

  const verifiedCount = state.offers.filter((o) => o.verificationStatus === 'Verified').length;
  const pendingCount = state.offers.filter((o) => o.verificationStatus === 'Pending Verification').length;
  const rejectedCount = state.offers.filter((o) => o.verificationStatus === 'Rejected').length;
  const blacklistedCount = state.fraudCases.filter((f) => f.status === 'Blacklisted').length;

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand-group">
          <img src={logoSvg} alt="OfferTrust Logo" className="brand-logo" />
          <div>
            <div className="brand-title">
              OfferTrust
              <span
                style={{
                  fontSize: '0.68rem',
                  background: 'rgba(16, 185, 129, 0.2)',
                  color: '#34d399',
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontWeight: 700,
                }}
              >
                SHA-256 VERIFIED
              </span>
            </div>
            <span className="brand-sub">Transparent & Verified Recruitment Offer Portal</span>
          </div>
        </div>

        <div className="topbar-right">
          <div className="role-switcher">
            <label htmlFor="role-select">Persona</label>
            <select
              id="role-select"
              value={activeUserId}
              onChange={(e) => handleRoleSwitch(e.target.value)}
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>

          <button className="icon-btn" onClick={() => setAuthModalOpen(true)}>
            <KeyRound size={15} />
            <span>Sign In / Register</span>
          </button>

          <button
            className="icon-btn"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label="Notifications"
          >
            <Bell size={16} />
            {unreadNotifs.length > 0 && <span className="notif-dot">{unreadNotifs.length}</span>}
          </button>

          <button className="icon-btn" onClick={handleResetDemo} title="Reset Demo Data">
            <RotateCcw size={15} />
          </button>
        </div>

        {notifOpen && (
          <div className="notif-popover">
            <div
              style={{
                padding: '12px 14px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <strong style={{ fontSize: '0.88rem' }}>Notifications</strong>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  setState((prev) => ({
                    ...prev,
                    notifications: prev.notifications.map((n) => ({ ...n, read: true })),
                  }))
                }
              >
                Mark all read
              </button>
            </div>
            <div style={{ maxHeight: 320, overflowY: 'auto' }}>
              {state.notifications.slice(0, 8).map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: '10px 14px',
                    borderBottom: '1px solid #f1f5f9',
                    background: n.read ? '#ffffff' : '#eff6ff',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>{n.title}</div>
                  <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: 2 }}>{n.message}</div>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 4 }}>{n.timestamp}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Main Workspace */}
      <div className="workspace-body">
        <aside className="sidebar">
          <div>
            <div className="nav-section-label">OfferTrust Modules</div>
            <nav className="nav-list">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    className={`nav-item ${activeNav === item.id ? 'active' : ''}`}
                    onClick={() => setActiveNav(item.id)}
                    style={item.highlight ? { borderLeft: '3px solid #f59e0b', paddingLeft: 9 } : undefined}
                  >
                    <span className="nav-item-left">
                      <Icon size={17} color={item.highlight ? '#d97706' : undefined} />
                      <span style={item.highlight ? { color: '#92400e', fontWeight: 700 } : undefined}>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span
                        className="nav-count"
                        style={item.highlight && item.count > 0 ? { background: '#f59e0b', color: '#fff' } : undefined}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="sidebar-profile-card">
            <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b' }}>
              Active Session
            </div>
            <div style={{ fontWeight: 700, fontSize: '0.92rem', marginTop: 4 }}>{currentUser.name}</div>
            <div style={{ marginTop: 4 }}>
              <StatusBadge status="Verified" label={currentUser.role} />
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 6, wordBreak: 'break-all' }}>
              {currentUser.email}
            </div>
          </div>
        </aside>

        <main className="main-content">
          {toast && (
            <div
              className={`alert ${
                toast.tone === 'danger'
                  ? 'alert-danger'
                  : toast.tone === 'info'
                    ? 'alert-info'
                    : 'alert-success'
              }`}
            >
              {toast.tone === 'danger' ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
              <span style={{ fontWeight: 600 }}>{toast.message}</span>
            </div>
          )}

          {activeNav === 'overview' && (
            <div>
              <div className="page-header">
                <div>
                  <h1>Welcome back, {currentUser.name}</h1>
                  <p>
                    Signed in as <strong>{currentUser.role}</strong> • Real-time cryptographic verification,
                    consent-first compensation sharing, and recruitment fraud protection.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" onClick={() => setActiveNav('candidate')}>
                    Open Candidate Portal <ArrowRight size={15} />
                  </button>
                  <button className="btn btn-outline" onClick={() => setActiveNav('hr')}>
                    Open HR Portal <ArrowRight size={15} />
                  </button>
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-top">
                    <span className="kpi-label">Verified Offers</span>
                    <ShieldCheck size={18} color="#059669" />
                  </div>
                  <div className="kpi-value num-tabular">{verifiedCount}</div>
                  <div className="kpi-meta">{pendingCount} pending verification</div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span className="kpi-label">Fraud / Tamper Blocked</span>
                    <ShieldAlert size={18} color="#dc2626" />
                  </div>
                  <div className="kpi-value num-tabular">{rejectedCount}</div>
                  <div className="kpi-meta">{blacklistedCount} entities actively blacklisted</div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span className="kpi-label">Verified Employers</span>
                    <Building2 size={18} color="#2563eb" />
                  </div>
                  <div className="kpi-value num-tabular">
                    {state.companies.filter((c) => c.verificationStatus === 'Verified').length}
                  </div>
                  <div className="kpi-meta">KYB-verified corporate domains</div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span className="kpi-label">Immutable Audit Blocks</span>
                    <Link2 size={18} color="#7c3aed" />
                  </div>
                  <div className="kpi-value num-tabular">{state.ledger.length}</div>
                  <div className="kpi-meta">SHA-256 hash-chained events</div>
                </div>
              </div>

              <div className="grid-2">
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h3 className="card-title">Complete Verification Workflow</h3>
                      <p className="card-subtitle">Explore every pillar of the OfferTrust ecosystem</p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[
                      {
                        title: '1. Candidate Upload & Consent Controls',
                        desc: 'Upload offer letters with OCR extraction and toggle exact CTC visibility per HR request.',
                        tab: 'candidate',
                      },
                      {
                        title: '2. HR Issuance & Competing Offer Gate',
                        desc: 'Issue signed Offer IDs and check competing offers strictly gated by candidate consent.',
                        tab: 'hr',
                      },
                      {
                        title: '3. AI Fraud, Duplicate & Ledger Verification',
                        desc: 'Catch altered CTC PDFs, duplicate hashes, and verify SHA-256 chain integrity.',
                        tab: 'verification',
                      },
                      {
                        title: '4. Evidence-Backed Blacklist & Appeals',
                        desc: 'Investigate fake recruiters or altered offers, blacklist with records, and resolve appeals.',
                        tab: 'fraud',
                      },
                    ].map((item) => (
                      <div
                        key={item.tab}
                        style={{
                          border: '1px solid #e2e8f0',
                          borderRadius: 10,
                          padding: 13,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 12,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{item.title}</div>
                          <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: 2 }}>{item.desc}</div>
                        </div>
                        <button className="btn btn-outline btn-sm" onClick={() => setActiveNav(item.tab)}>
                          Open
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="card">
                  <div className="card-header">
                    <div>
                      <h3 className="card-title">Recent Verification & Governance Events</h3>
                      <p className="card-subtitle">Live feed from the SHA-256 audit ledger</p>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => setActiveNav('verification')}>
                      View Full Chain
                    </button>
                  </div>
                  {[...state.ledger]
                    .reverse()
                    .slice(0, 5)
                    .map((b) => (
                      <div key={b.blockHash} className="ledger-item" style={{ padding: '10px 12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                          <strong>{b.action}</strong>
                          <span className="mono" style={{ color: '#64748b' }}>
                            #{b.index}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.8rem', color: '#334155', marginTop: 3 }}>{b.summary}</div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {activeNav === 'candidate' && (
            <CandidatePortal
              currentUser={currentUser}
              offers={state.offers}
              candidateProfile={state.candidates.find(
                (c) => c.candidateId === (currentUser.candidateId || 'CND-2026-8841'),
              )}
              consentRequests={state.consentRequests}
              onToggleGlobalConsent={handleToggleGlobalConsent}
              onUpdateOfferConsent={handleUpdateOfferConsent}
              onUpdateCandidateStatus={handleUpdateOfferStatus}
              onUploadOffer={handleUploadOffer}
              onResolveConsentRequest={handleResolveConsentRequest}
              onSelectOfferForModal={setSelectedOfferModal}
            />
          )}

          {activeNav === 'hr' && (
            <HrCompanyPortal
              currentUser={currentUser}
              companies={state.companies}
              candidates={state.candidates}
              offers={state.offers}
              consentRequests={state.consentRequests}
              onIssueOffer={handleIssueOfficialOffer}
              onUpdateOfferStatus={handleUpdateOfferStatus}
              onVerifyOfferIdLookup={handleVerifyOfferLookup}
              onRequestConsent={handleRequestConsent}
              onRegisterCompany={handleRegisterCompany}
              onSelectOfferForModal={setSelectedOfferModal}
            />
          )}

          {activeNav === 'verification' && (
            <VerificationLedgerView
              currentUser={currentUser}
              offers={state.offers}
              companies={state.companies}
              ledger={state.ledger}
              onUpdateVerificationStatus={handleUpdateVerificationStatus}
              onApproveCompany={handleApproveCompany}
              onSelectOfferForModal={setSelectedOfferModal}
            />
          )}

          {activeNav === 'transparency' && (
            <TransparencyDashboard
              offers={state.offers}
              companies={state.companies}
              fraudCases={state.fraudCases}
            />
          )}

          {activeNav === 'fraud' && (
            <BlacklistFraudView
              currentUser={currentUser}
              fraudCases={state.fraudCases}
              onSubmitFraudReport={handleSubmitFraudReport}
              onUpdateFraudStatus={handleUpdateFraudStatus}
              onSubmitAppeal={handleSubmitAppeal}
              onResolveAppeal={handleResolveAppeal}
            />
          )}

          {activeNav === 'ai_agent' && (
            <AiAgentReviewPanel
              state={state}
              currentUser={currentUser}
              onStateChange={(newState) => setState(newState)}
            />
          )}
        </main>
      </div>

      <OfferCertificateModal
        offer={selectedOfferModal}
        onClose={() => setSelectedOfferModal(null)}
        hidePii={false}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        users={users}
        onSelectUser={handleRoleSwitch}
        onRegisterUser={handleRegisterUser}
      />
    </div>
  );
}
