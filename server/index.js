import http from 'node:http';
import { URL } from 'node:url';
import {
  addNotification,
  appendLedgerBlock,
  db,
  getBootstrapData,
  hashPassword,
  seedDatabaseIfEmpty,
  sha256,
  verifyPassword,
} from './db.js';
import {
  runAiPipeline,
  getAiReviewForOffer,
  getAllPendingHumanReviews,
  submitHumanVerdict,
} from './aiAgent.js';

const PORT = Number(process.env.PORT || 4000);

seedDatabaseIfEmpty();

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function formatLpaServer(v) {
  return `₹${Number(v || 0).toFixed(2)} LPA`;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      const counts = {
        users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
        offers: db.prepare('SELECT COUNT(*) AS c FROM offers').get().c,
        companies: db.prepare('SELECT COUNT(*) AS c FROM companies').get().c,
        fraudCases: db.prepare('SELECT COUNT(*) AS c FROM fraud_cases').get().c,
        ledgerBlocks: db.prepare('SELECT COUNT(*) AS c FROM audit_ledger').get().c,
      };
      return sendJson(res, 200, { ok: true, engine: 'SQLite (node:sqlite)', counts });
    }

    if (req.method === 'GET' && pathname === '/api/bootstrap') {
      return sendJson(res, 200, getBootstrapData());
    }

    if (req.method === 'POST' && pathname === '/api/reset') {
      seedDatabaseIfEmpty({ forceReset: true });
      return sendJson(res, 200, getBootstrapData());
    }

    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const { name, email, password, role, orgOrInst } = await readBody(req);
      if (!name || !email || !role) {
        return sendJson(res, 400, { error: 'Name, email, and role are required.' });
      }
      const normalizedEmail = email.trim().toLowerCase();
      const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(normalizedEmail);
      if (existing) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
      }

      const id = `USR-${Date.now().toString().slice(-6)}`;
      const candidateId =
        role === 'Candidate' ? `CND-2026-${Math.floor(1000 + Math.random() * 8999)}` : null;
      const now = new Date().toISOString();
      const passHash = hashPassword(password || 'OfferTrust@2026');

      let matchedCompanyId = null;
      let companyName = null;
      if (role !== 'Candidate') {
        const cmp = db
          .prepare('SELECT id, name FROM companies WHERE LOWER(name) = ? LIMIT 1')
          .get((orgOrInst || '').trim().toLowerCase());
        matchedCompanyId = cmp?.id || 'CMP-NOVATECH';
        companyName = cmp?.name || orgOrInst?.trim() || 'NovaTech Systems';
      }

      db.prepare(
        `INSERT INTO users (id, candidate_id, name, email, password_hash, role, institution, company_id, company_name, title, verified_profile, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      ).run(
        id,
        candidateId,
        name.trim(),
        normalizedEmail,
        passHash,
        role,
        role === 'Candidate' ? orgOrInst?.trim() || 'Registered University' : null,
        matchedCompanyId,
        companyName,
        role,
        now,
      );

      if (role === 'Candidate') {
        db.prepare(
          `INSERT INTO candidates (candidate_id, name, email, institution, degree, allow_offer_existence_check)
           VALUES (?, ?, ?, ?, ?, 1)`,
        ).run(candidateId, name.trim(), normalizedEmail, orgOrInst?.trim() || 'Registered University', 'Candidate');
      }

      appendLedgerBlock({
        actorName: name.trim(),
        actorRole: role,
        action: 'USER_REGISTERED',
        targetId: candidateId || id,
        summary: `Registered new ${role} account (${normalizedEmail}) in SQLite database.`,
      });

      return sendJson(res, 201, { userId: id, state: getBootstrapData() });
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const { email, password } = await readBody(req);
      const userRow = db
        .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
        .get((email || '').trim().toLowerCase());
      if (!userRow) {
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }
      if (!verifyPassword(password || '', userRow.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }
      return sendJson(res, 200, { userId: userRow.id, state: getBootstrapData() });
    }

    if (req.method === 'POST' && pathname === '/api/offers/upload') {
      const { offer, actorName, actorRole } = await readBody(req);
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO offers (
          id, candidate_id, candidate_name, candidate_email, company_id, company_name, hr_name, hr_email,
          role, location, ctc, fixed_pay, variable_pay, joining_bonus, issue_date, expiry_date,
          verification_status, candidate_status, source, trust_score, risk_level, duplicate_of,
          file_name, document_hash, consent_json, ai_signals_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        offer.id,
        offer.candidateId,
        offer.candidateName,
        offer.candidateEmail,
        offer.companyId,
        offer.companyName,
        offer.hrName,
        offer.hrEmail || '',
        offer.role,
        offer.location,
        Number(offer.ctc),
        Number(offer.fixedPay),
        Number(offer.variablePay),
        Number(offer.joiningBonus || 0),
        offer.issueDate,
        offer.expiryDate,
        offer.verificationStatus,
        offer.candidateStatus,
        'CANDIDATE_UPLOADED',
        offer.trustScore,
        offer.riskLevel,
        offer.duplicateOf || null,
        offer.fileName,
        offer.documentHash,
        JSON.stringify(offer.consent),
        JSON.stringify(offer.aiSignals),
        now,
      );

      // ── AI Agent 3-Stage Pipeline ───────────────────────────────────────────
      const bootstrapForAi = getBootstrapData();
      const aiResult = runAiPipeline(offer, {
        companies: bootstrapForAi.companies.map((c) => ({
          ...c,
          hrSignatoriesJson: JSON.stringify(c.hrSignatories || []),
        })),
        blacklist: bootstrapForAi.fraudCases,
      });

      // Map AI verdict to verification status override
      let finalVerifStatus = offer.verificationStatus;
      if (aiResult.verdict === 'reject') {
        finalVerifStatus = 'Rejected';
        db.prepare(`UPDATE offers SET verification_status='Rejected' WHERE id=?`).run(offer.id);
      } else if (aiResult.verdict === 'pass' && finalVerifStatus !== 'Rejected') {
        finalVerifStatus = 'Verified';
        db.prepare(`UPDATE offers SET verification_status='Verified' WHERE id=?`).run(offer.id);
      } else if (aiResult.verdict === 'flag') {
        finalVerifStatus = 'Pending Review';
        db.prepare(`UPDATE offers SET verification_status='Pending Review' WHERE id=?`).run(offer.id);
      }

      appendLedgerBlock({
        actorName: 'OfferTrust AI Agent',
        actorRole: 'AI System',
        action: aiResult.verdict === 'reject'
          ? 'AI_AUTO_REJECTED'
          : aiResult.verdict === 'pass'
          ? 'AI_AUTO_VERIFIED'
          : 'AI_SHORTLISTED_FOR_HUMAN',
        targetId: offer.id,
        summary: `AI pipeline (Stage ${aiResult.stage}) — Score: ${aiResult.score}/100 — Verdict: ${aiResult.verdict.toUpperCase()}. Flags: ${aiResult.flags.length}.`,
      });

      appendLedgerBlock({
        actorName,
        actorRole,
        action:
          finalVerifStatus === 'Rejected' ? 'FRAUD_OR_DUPLICATE_BLOCKED' : 'OFFER_LETTER_UPLOADED',
        targetId: offer.id,
        summary: `Candidate uploaded ${offer.companyName} letter (${formatLpaServer(offer.ctc)}) → AI Status: ${finalVerifStatus} (Trust ${offer.trustScore}/100).`,
      });

      const notifTitle = aiResult.verdict === 'reject'
        ? `🚫 AI Rejected: Offer ${offer.id}`
        : aiResult.verdict === 'flag'
        ? `⚠️ AI Shortlisted for Review: Offer ${offer.id}`
        : `✅ AI Auto-Verified: Offer ${offer.id}`;

      addNotification({
        targetRole: 'Placement Coordinator / Admin',
        title: notifTitle,
        message: `${offer.companyName} • AI Score ${aiResult.score}/100 • Stage ${aiResult.stage} • ${aiResult.flags.length} flag(s).`,
        type: aiResult.verdict === 'reject' ? 'alert' : aiResult.verdict === 'flag' ? 'alert' : 'verified',
      });

      if (aiResult.verdict === 'flag') {
        addNotification({
          targetRole: 'Placement Coordinator / Admin',
          title: `📋 Human Review Required: ${offer.id}`,
          message: `AI Agent could not auto-decide. Please review the shortlisted offer in the AI Review Queue.`,
          type: 'alert',
        });
      }

      return sendJson(res, 201, getBootstrapData());
    }

    if (req.method === 'POST' && pathname === '/api/offers/issue') {
      const { offer, actorName, actorRole } = await readBody(req);
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO offers (
          id, candidate_id, candidate_name, candidate_email, company_id, company_name, hr_name, hr_email,
          role, location, ctc, fixed_pay, variable_pay, joining_bonus, issue_date, expiry_date,
          verification_status, candidate_status, source, trust_score, risk_level, duplicate_of,
          file_name, document_hash, consent_json, ai_signals_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        offer.id,
        offer.candidateId,
        offer.candidateName,
        offer.candidateEmail,
        offer.companyId,
        offer.companyName,
        offer.hrName,
        offer.hrEmail,
        offer.role,
        offer.location,
        Number(offer.ctc),
        Number(offer.fixedPay),
        Number(offer.variablePay),
        Number(offer.joiningBonus || 0),
        offer.issueDate,
        offer.expiryDate,
        offer.verificationStatus,
        offer.candidateStatus,
        'HR_ISSUED',
        offer.trustScore,
        offer.riskLevel,
        null,
        offer.fileName,
        offer.documentHash,
        JSON.stringify(offer.consent),
        JSON.stringify(offer.aiSignals),
        now,
      );

      db.prepare('UPDATE companies SET offers_issued_count = offers_issued_count + 1 WHERE id = ?').run(
        offer.companyId,
      );

      appendLedgerBlock({
        actorName,
        actorRole,
        action: 'OFFER_ISSUED',
        targetId: offer.id,
        summary: `Issued signed official offer ${offer.id} for ${offer.role} (${formatLpaServer(offer.ctc)}) to ${offer.candidateId}.`,
      });

      addNotification({
        targetRole: 'Candidate',
        title: `New Verified Offer from ${offer.companyName}`,
        message: `You received official offer ${offer.id} for ${offer.role} (${formatLpaServer(offer.ctc)}).`,
        type: 'verified',
      });

      return sendJson(res, 201, getBootstrapData());
    }

    const offerStatusMatch = pathname.match(/^\/api\/offers\/([^/]+)\/status$/);
    if (req.method === 'PATCH' && offerStatusMatch) {
      const offerId = decodeURIComponent(offerStatusMatch[1]);
      const { newStatus, actorName, actorRole } = await readBody(req);
      db.prepare('UPDATE offers SET candidate_status = ? WHERE id = ?').run(newStatus, offerId);
      appendLedgerBlock({
        actorName,
        actorRole,
        action: 'OFFER_STATUS_CHANGED',
        targetId: offerId,
        summary: `Updated offer lifecycle status to "${newStatus}".`,
      });
      addNotification({
        targetRole: 'HR Professional',
        title: `Offer ${offerId} marked ${newStatus}`,
        message: `${actorName} updated status of ${offerId} to ${newStatus}.`,
        type: 'verified',
      });
      return sendJson(res, 200, getBootstrapData());
    }

    const offerVerifMatch = pathname.match(/^\/api\/offers\/([^/]+)\/verification$/);
    if (req.method === 'PATCH' && offerVerifMatch) {
      const offerId = decodeURIComponent(offerVerifMatch[1]);
      const { newStatus, actorName, actorRole } = await readBody(req);
      db.prepare('UPDATE offers SET verification_status = ? WHERE id = ?').run(newStatus, offerId);
      appendLedgerBlock({
        actorName,
        actorRole,
        action: `VERIFICATION_${newStatus.toUpperCase().replace(/\s+/g, '_')}`,
        targetId: offerId,
        summary: `Set offer ${offerId} verification status to "${newStatus}".`,
      });
      addNotification({
        targetRole: 'Candidate',
        title: `Offer ${offerId} ${newStatus}`,
        message: `Verification status updated to ${newStatus} by ${actorName}.`,
        type: newStatus === 'Verified' ? 'verified' : 'alert',
      });
      return sendJson(res, 200, getBootstrapData());
    }

    const offerConsentMatch = pathname.match(/^\/api\/offers\/([^/]+)\/consent$/);
    if (req.method === 'PATCH' && offerConsentMatch) {
      const offerId = decodeURIComponent(offerConsentMatch[1]);
      const { field, value, actorName, actorRole } = await readBody(req);
      const row = db.prepare('SELECT consent_json FROM offers WHERE id = ?').get(offerId);
      if (row) {
        const consent = { ...JSON.parse(row.consent_json), [field]: Boolean(value) };
        db.prepare('UPDATE offers SET consent_json = ? WHERE id = ?').run(JSON.stringify(consent), offerId);
        appendLedgerBlock({
          actorName,
          actorRole,
          action: 'OFFER_CONSENT_UPDATED',
          targetId: offerId,
          summary: `Candidate updated "${field}" consent to ${Boolean(value)}.`,
        });
      }
      return sendJson(res, 200, getBootstrapData());
    }

    const candGlobalConsentMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/global-consent$/);
    if (req.method === 'PATCH' && candGlobalConsentMatch) {
      const candidateId = decodeURIComponent(candGlobalConsentMatch[1]);
      const { actorName, actorRole } = await readBody(req);
      const cand = db
        .prepare('SELECT allow_offer_existence_check FROM candidates WHERE candidate_id = ?')
        .get(candidateId);
      if (cand) {
        const nextVal = cand.allow_offer_existence_check ? 0 : 1;
        db.prepare('UPDATE candidates SET allow_offer_existence_check = ? WHERE candidate_id = ?').run(
          nextVal,
          candidateId,
        );
        appendLedgerBlock({
          actorName,
          actorRole,
          action: 'GLOBAL_CONSENT_UPDATED',
          targetId: candidateId,
          summary: `Set competing-offer discovery consent to ${nextVal ? 'ENABLED' : 'DISABLED'}.`,
        });
      }
      return sendJson(res, 200, getBootstrapData());
    }

    if (req.method === 'POST' && pathname === '/api/consent-requests') {
      const { offerId, candidateId, requestingHrName, requestingCompany, requestingEmail, reason, actorName, actorRole } =
        await readBody(req);
      const id = `REQ-${Math.floor(100 + Math.random() * 899)}-${Date.now().toString().slice(-3)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO consent_requests (id, offer_id, candidate_id, requesting_hr_name, requesting_company, requesting_email, reason, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?)`,
      ).run(id, offerId, candidateId, requestingHrName, requestingCompany, requestingEmail, reason, now);

      appendLedgerBlock({
        actorName,
        actorRole,
        action: 'CONSENT_REQUESTED',
        targetId: offerId,
        summary: `${requestingCompany} requested CTC visibility consent for ${offerId}.`,
      });
      addNotification({
        targetRole: 'Candidate',
        title: `Consent Request from ${requestingCompany}`,
        message: `${actorName} requested access to view CTC for ${offerId}.`,
        type: 'consent',
      });
      return sendJson(res, 201, getBootstrapData());
    }

    const consentResMatch = pathname.match(/^\/api\/consent-requests\/([^/]+)$/);
    if (req.method === 'PATCH' && consentResMatch) {
      const reqId = decodeURIComponent(consentResMatch[1]);
      const { decision, actorName, actorRole } = await readBody(req);
      const targetReq = db.prepare('SELECT * FROM consent_requests WHERE id = ?').get(reqId);
      if (targetReq) {
        db.prepare('UPDATE consent_requests SET status = ? WHERE id = ?').run(decision, reqId);
        if (decision === 'Approved') {
          const offerRow = db.prepare('SELECT consent_json FROM offers WHERE id = ?').get(targetReq.offer_id);
          if (offerRow) {
            const consent = { ...JSON.parse(offerRow.consent_json), shareExistence: true, shareCtc: true };
            db.prepare('UPDATE offers SET consent_json = ? WHERE id = ?').run(
              JSON.stringify(consent),
              targetReq.offer_id,
            );
          }
        }
        appendLedgerBlock({
          actorName,
          actorRole,
          action: `CONSENT_${decision.toUpperCase()}`,
          targetId: targetReq.offer_id,
          summary: `Candidate ${decision.toLowerCase()} HR compensation consent request ${reqId}.`,
        });
        addNotification({
          targetRole: 'HR Professional',
          title: `Consent Request ${decision}`,
          message: `${actorName} ${decision.toLowerCase()} your CTC visibility request for ${targetReq.offer_id}.`,
          type: 'consent',
        });
      }
      return sendJson(res, 200, getBootstrapData());
    }

    if (req.method === 'POST' && pathname === '/api/companies') {
      const { name, domain, cin, sector, hq, actorName, actorRole, actorEmail } = await readBody(req);
      const id = `CMP-${Date.now().toString().slice(-5)}`;
      db.prepare(
        `INSERT INTO companies (id, name, domain, cin, sector, hq, verification_status, verified_date, hr_signatories_json, offers_issued_count)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending Verification', NULL, ?, 0)`,
      ).run(
        id,
        name.trim(),
        domain.trim().toLowerCase(),
        cin?.trim() || 'PENDING-KYB',
        sector?.trim() || 'Technology',
        hq?.trim() || 'India',
        JSON.stringify([actorEmail]),
      );
      appendLedgerBlock({
        actorName,
        actorRole,
        action: 'ORG_KYB_SUBMITTED',
        targetId: id,
        summary: `Submitted ${name.trim()} (${domain.trim()}) for KYB organization verification.`,
      });
      return sendJson(res, 201, getBootstrapData());
    }

    const cmpApproveMatch = pathname.match(/^\/api\/companies\/([^/]+)\/approve$/);
    if (req.method === 'PATCH' && cmpApproveMatch) {
      const companyId = decodeURIComponent(cmpApproveMatch[1]);
      const { actorName, actorRole } = await readBody(req);
      db.prepare('UPDATE companies SET verification_status = ?, verified_date = ? WHERE id = ?').run(
        'Verified',
        new Date().toISOString().slice(0, 10),
        companyId,
      );
      appendLedgerBlock({
        actorName,
        actorRole,
        action: 'ORG_KYB_APPROVED',
        targetId: companyId,
        summary: `Approved KYB verification for organization ${companyId}.`,
      });
      return sendJson(res, 200, getBootstrapData());
    }

    if (req.method === 'POST' && pathname === '/api/fraud-cases') {
      const { entityType, entityName, identifier, offerId, category, description, actorName, actorRole } =
        await readBody(req);
      const id = `FRD-2026-${Math.floor(100 + Math.random() * 899)}`;
      const now = new Date().toISOString();
      const evidenceHash = sha256(`${entityName}|${offerId}|${description}|${now}`);
      db.prepare(
        `INSERT INTO fraud_cases (
          id, reported_by, entity_type, entity_name, identifier, offer_id, category, description,
          evidence_hash, status, decision_reason, decided_by, created_at, updated_at, appeal_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, 'Pending Review', ?, ?, ?)`,
      ).run(
        id,
        `${actorName} (${actorRole})`,
        entityType,
        entityName.trim(),
        (identifier || '').trim(),
        (offerId || '').trim(),
        category,
        description.trim(),
        evidenceHash,
        'Queued for Placement Governance investigation prior to blacklisting.',
        now,
        now,
        JSON.stringify({ submitted: false, explanation: '', counterEvidence: '', status: null, resolutionNote: '' }),
      );
      appendLedgerBlock({
        actorName,
        actorRole,
        action: 'FRAUD_REPORT_FILED',
        targetId: id,
        summary: `Filed fraud report against ${entityName.trim()} (${category}).`,
      });
      addNotification({
        targetRole: 'Placement Coordinator / Admin',
        title: `New Fraud Report ${id}`,
        message: `${entityName.trim()} reported for ${category}.`,
        type: 'alert',
      });
      return sendJson(res, 201, getBootstrapData());
    }

    const fraudStatusMatch = pathname.match(/^\/api\/fraud-cases\/([^/]+)\/status$/);
    if (req.method === 'PATCH' && fraudStatusMatch) {
      const caseId = decodeURIComponent(fraudStatusMatch[1]);
      const { newStatus, reason, actorName, actorRole } = await readBody(req);
      const fc = db.prepare('SELECT * FROM fraud_cases WHERE id = ?').get(caseId);
      if (fc) {
        db.prepare(
          'UPDATE fraud_cases SET status = ?, decision_reason = ?, decided_by = ?, updated_at = ? WHERE id = ?',
        ).run(newStatus, reason, actorName, new Date().toISOString(), caseId);

        if (newStatus === 'Blacklisted' && fc.entity_type === 'Company') {
          db.prepare('UPDATE companies SET verification_status = ? WHERE LOWER(name) = ?').run(
            'Blacklisted',
            fc.entity_name.toLowerCase(),
          );
        }
        appendLedgerBlock({
          actorName,
          actorRole,
          action: `FRAUD_CASE_${newStatus.toUpperCase().replace(/\s+/g, '_')}`,
          targetId: caseId,
          summary: `${caseId} (${fc.entity_name}) moved to ${newStatus}: ${reason}`,
        });
      }
      return sendJson(res, 200, getBootstrapData());
    }

    const appealMatch = pathname.match(/^\/api\/fraud-cases\/([^/]+)\/appeal$/);
    if (req.method === 'POST' && appealMatch) {
      const caseId = decodeURIComponent(appealMatch[1]);
      const { explanation, counterEvidence, actorName, actorRole } = await readBody(req);
      const appeal = {
        submitted: true,
        explanation,
        counterEvidence,
        status: 'Pending Review',
        resolutionNote: '',
      };
      db.prepare('UPDATE fraud_cases SET appeal_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(appeal),
        new Date().toISOString(),
        caseId,
      );
      appendLedgerBlock({
        actorName,
        actorRole,
        action: 'APPEAL_SUBMITTED',
        targetId: caseId,
        summary: `Submitted formal appeal & explanation on fraud case ${caseId}.`,
      });
      addNotification({
        targetRole: 'Placement Coordinator / Admin',
        title: `Appeal Submitted on ${caseId}`,
        message: `Review explanation and counter-evidence for ${caseId}.`,
        type: 'appeal',
      });
      return sendJson(res, 200, getBootstrapData());
    }

    if (req.method === 'PATCH' && appealMatch) {
      const caseId = decodeURIComponent(appealMatch[1]);
      const { approved, note, actorName, actorRole } = await readBody(req);
      const fc = db.prepare('SELECT appeal_json FROM fraud_cases WHERE id = ?').get(caseId);
      if (fc) {
        const appeal = {
          ...JSON.parse(fc.appeal_json),
          status: approved ? 'Appeal Approved — Reinstated' : 'Appeal Rejected',
          resolutionNote: note,
        };
        db.prepare(
          'UPDATE fraud_cases SET status = ?, decision_reason = ?, decided_by = ?, appeal_json = ?, updated_at = ? WHERE id = ?',
        ).run(
          approved ? 'Dismissed' : 'Blacklisted',
          note,
          actorName,
          JSON.stringify(appeal),
          new Date().toISOString(),
          caseId,
        );
        appendLedgerBlock({
          actorName,
          actorRole,
          action: approved ? 'APPEAL_APPROVED' : 'APPEAL_REJECTED',
          targetId: caseId,
          summary: `Appeal on ${caseId} ${approved ? 'approved (reinstated)' : 'rejected'}: ${note}`,
        });
      }
      return sendJson(res, 200, getBootstrapData());
    }

    if (req.method === 'POST' && pathname === '/api/notifications/mark-read') {
      db.prepare('UPDATE notifications SET read = 1').run();
      return sendJson(res, 200, getBootstrapData());
    }

    // ── AI Agent API routes ────────────────────────────────────────────────────

    // GET  /api/ai/reviews            → all AI reviews
    if (req.method === 'GET' && pathname === '/api/ai/reviews') {
      const all = getAllPendingHumanReviews();
      return sendJson(res, 200, { reviews: all });
    }

    // GET  /api/ai/reviews/:offerId   → review for a specific offer
    const aiReviewMatch = pathname.match(/^\/api\/ai\/reviews\/([^/]+)$/);
    if (req.method === 'GET' && aiReviewMatch) {
      const offerId = decodeURIComponent(aiReviewMatch[1]);
      const review = getAiReviewForOffer(offerId);
      if (!review) return sendJson(res, 404, { error: 'No AI review found for this offer.' });
      return sendJson(res, 200, { review });
    }

    // POST /api/ai/reviews/:reviewId/verdict  → human submits verdict on Stage 3
    const aiVerdictMatch = pathname.match(/^\/api\/ai\/reviews\/([^/]+)\/verdict$/);
    if (req.method === 'POST' && aiVerdictMatch) {
      const reviewId = decodeURIComponent(aiVerdictMatch[1]);
      const { verdict, note, actor, offerId } = await readBody(req);

      if (!verdict || !['approved', 'rejected'].includes(verdict)) {
        return sendJson(res, 400, { error: 'verdict must be "approved" or "rejected".' });
      }

      const updated = submitHumanVerdict(reviewId, { verdict, note, actor });

      // Update the offer verification status based on human decision
      if (offerId) {
        const newStatus = verdict === 'approved' ? 'Verified' : 'Rejected';
        db.prepare('UPDATE offers SET verification_status=? WHERE id=?').run(newStatus, offerId);

        appendLedgerBlock({
          actorName: actor || 'Admin',
          actorRole: 'Placement Coordinator / Admin',
          action: verdict === 'approved' ? 'HUMAN_APPROVED_AI_REVIEW' : 'HUMAN_REJECTED_AI_REVIEW',
          targetId: offerId,
          summary: `Human coordinator ${verdict === 'approved' ? 'approved' : 'rejected'} offer ${offerId} after AI shortlisted it for review. Note: ${note || 'None'}.`,
        });

        addNotification({
          targetRole: 'Candidate',
          title: verdict === 'approved' ? `✅ Offer ${offerId} Verified by Coordinator` : `❌ Offer ${offerId} Rejected by Coordinator`,
          message: verdict === 'approved'
            ? `Your offer was reviewed by a human coordinator and approved.`
            : `Your offer was reviewed and rejected after AI flagged it. Reason: ${note || 'Policy violation.'}`,
          type: verdict === 'approved' ? 'verified' : 'alert',
        });
      }

      return sendJson(res, 200, { review: updated, state: getBootstrapData() });
    }

    // POST /api/ai/rerun/:offerId  → re-run AI pipeline on existing offer
    const aiRerunMatch = pathname.match(/^\/api\/ai\/rerun\/([^/]+)$/);
    if (req.method === 'POST' && aiRerunMatch) {
      const offerId = decodeURIComponent(aiRerunMatch[1]);
      const offerRow = db.prepare('SELECT * FROM offers WHERE id=?').get(offerId);
      if (!offerRow) return sendJson(res, 404, { error: 'Offer not found.' });

      const bootstrapForAi = getBootstrapData();
      const offerForAi = {
        id: offerRow.id,
        candidateId: offerRow.candidate_id,
        candidateName: offerRow.candidate_name,
        companyName: offerRow.company_name,
        hrEmail: offerRow.hr_email,
        ctc: offerRow.ctc,
        fixedPay: offerRow.fixed_pay,
        variablePay: offerRow.variable_pay,
        joiningBonus: offerRow.joining_bonus,
        documentHash: offerRow.document_hash,
        expiryDate: offerRow.expiry_date,
        role: offerRow.role,
      };

      const aiResult = runAiPipeline(offerForAi, {
        companies: bootstrapForAi.companies.map((c) => ({
          ...c,
          hrSignatoriesJson: JSON.stringify(c.hrSignatories || []),
        })),
        blacklist: bootstrapForAi.fraudCases,
      });

      appendLedgerBlock({
        actorName: 'OfferTrust AI Agent',
        actorRole: 'AI System',
        action: 'AI_PIPELINE_RERUN',
        targetId: offerId,
        summary: `AI pipeline re-run — Stage ${aiResult.stage} — Score ${aiResult.score}/100 — Verdict: ${aiResult.verdict}.`,
      });

      return sendJson(res, 200, { aiResult, state: getBootstrapData() });
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error('API Error:', err);
    sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`OfferTrust SQLite API listening on http://127.0.0.1:${PORT}`);
});
