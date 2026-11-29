/**
 * OfferTrust AI Agent — Multi-Stage Offer Verification Pipeline
 *
 * Stage 1 — Automated Fast-Check    (AI rule engine, runs immediately)
 * Stage 2 — AI Deep Shortlist       (AI reads full offer text, decides pass/flag/reject)
 * Stage 3 — Human Review Queue      (triggered only when AI flags ambiguity or high risk)
 *
 * The AI agent never approves alone when it shortlists for human review.
 * Automation handles the majority; humans see only the genuinely borderline cases.
 */

import { db } from './db.js';

// ─────────────────────────────────────────────────────────────────────────────
// DB Schema (called once at boot from db.js initSchema)
// ─────────────────────────────────────────────────────────────────────────────
export function initAiSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_reviews (
      id            TEXT PRIMARY KEY,
      offer_id      TEXT NOT NULL,
      stage         INTEGER NOT NULL,          -- 1 | 2 | 3
      status        TEXT NOT NULL,             -- pending | pass | flag | reject | human_reviewed
      confidence    REAL NOT NULL DEFAULT 0,   -- 0–100
      shortlist_note TEXT NOT NULL DEFAULT '', -- AI rationale
      flags_json    TEXT NOT NULL DEFAULT '[]',
      human_verdict TEXT,                      -- approved | rejected | null
      human_note    TEXT,
      human_actor   TEXT,
      created_at    TEXT NOT NULL,
      updated_at    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_review_stages (
      id            TEXT PRIMARY KEY,
      review_id     TEXT NOT NULL,
      stage         INTEGER NOT NULL,
      name          TEXT NOT NULL,
      status        TEXT NOT NULL,             -- running | pass | flag | reject | skipped
      detail        TEXT NOT NULL DEFAULT '',
      ran_at        TEXT NOT NULL
    );
  `);
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function uid(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

function now() {
  return new Date().toISOString();
}

function insertStage(reviewId, stage, name, status, detail) {
  db.prepare(
    `INSERT INTO ai_review_stages (id, review_id, stage, name, status, detail, ran_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(uid('STG'), reviewId, stage, name, status, detail, now());
}

// ─────────────────────────────────────────────────────────────────────────────
// STAGE 1 — Automated Fast-Check
// Rule-based deterministic checks that run synchronously on every upload.
// If everything passes → Verified automatically.
// If a hard rule fails → Rejected automatically.
// If soft warnings accumulate → Escalate to Stage 2.
// ─────────────────────────────────────────────────────────────────────────────
function runStage1(offer, companies, blacklist) {
  const flags = [];
  let score = 100;
  let forceReject = false;
  let escalate = false;

  const companyNameLower = (offer.companyName || '').toLowerCase().trim();
  const hrEmailLower = (offer.hrEmail || '').toLowerCase().trim();
  const emailDomain = hrEmailLower.includes('@') ? hrEmailLower.split('@')[1] : '';

  // Check 1A — Blacklist hit
  const activeBlacklist = (blacklist || []).filter((b) => b.status === 'Blacklisted');
  const blHit = activeBlacklist.find(
    (b) =>
      b.entityName?.toLowerCase() === companyNameLower ||
      b.identifier?.toLowerCase() === hrEmailLower ||
      b.identifier?.toLowerCase() === emailDomain,
  );
  if (blHit) {
    flags.push({ rule: 'BLACKLIST_HIT', severity: 'critical', detail: `Entity "${blHit.entityName}" is blacklisted.` });
    score -= 60;
    forceReject = true;
  }

  // Check 1B — Company domain verification
  const matchedCompany = (companies || []).find(
    (c) => c.name?.toLowerCase() === companyNameLower,
  );
  if (!matchedCompany) {
    flags.push({ rule: 'UNKNOWN_COMPANY', severity: 'high', detail: `Company "${offer.companyName}" not in verified registry.` });
    score -= 20;
    escalate = true;
  } else if (matchedCompany.verificationStatus === 'Blacklisted') {
    flags.push({ rule: 'BLACKLISTED_COMPANY', severity: 'critical', detail: 'Company is blacklisted in registry.' });
    score -= 60;
    forceReject = true;
  } else if (matchedCompany.verificationStatus === 'Pending Verification') {
    flags.push({ rule: 'UNVERIFIED_COMPANY', severity: 'medium', detail: 'Company pending verification — cannot auto-approve.' });
    score -= 10;
    escalate = true;
  }

  // Check 1C — HR email domain matches company domain
  if (matchedCompany && emailDomain && matchedCompany.domain) {
    if (!hrEmailLower.endsWith('@' + matchedCompany.domain)) {
      flags.push({ rule: 'HR_DOMAIN_MISMATCH', severity: 'high', detail: `HR email domain "${emailDomain}" ≠ company domain "${matchedCompany.domain}".` });
      score -= 25;
      escalate = true;
    }
  }

  // Check 1D — HR is authorised signatory
  if (matchedCompany) {
    const signatories = JSON.parse(matchedCompany.hrSignatoriesJson || '[]');
    if (signatories.length > 0 && hrEmailLower && !signatories.map((s) => s.toLowerCase()).includes(hrEmailLower)) {
      flags.push({ rule: 'UNAUTHORISED_SIGNATORY', severity: 'high', detail: `HR "${offer.hrEmail}" is not a registered signatory for ${offer.companyName}.` });
      score -= 20;
      escalate = true;
    }
  }

  // Check 1E — Duplicate document hash
  if (offer.documentHash) {
    const dup = db.prepare(`SELECT id FROM offers WHERE document_hash = ? AND id != ? LIMIT 1`).get(offer.documentHash, offer.id || '');
    if (dup) {
      flags.push({ rule: 'DUPLICATE_HASH', severity: 'critical', detail: `Document hash matches existing offer ${dup.id}.` });
      score -= 50;
      forceReject = true;
    }
  }

  // Check 1F — CTC sanity
  const ctc = Number(offer.ctc || 0);
  if (ctc < 2 || ctc > 150) {
    flags.push({ rule: 'CTC_SANITY_FAIL', severity: 'medium', detail: `CTC ${ctc} LPA is outside expected range (2–150 LPA).` });
    score -= 10;
    escalate = true;
  }

  // Check 1G — Expiry date must be in future
  const expiry = new Date(offer.expiryDate);
  if (!Number.isNaN(expiry.getTime()) && expiry < new Date()) {
    flags.push({ rule: 'OFFER_EXPIRED', severity: 'high', detail: `Offer expired on ${offer.expiryDate}.` });
    score -= 15;
    escalate = true;
  }

  // Check 1H — pay breakdown sanity
  const fixed = Number(offer.fixedPay || 0);
  const variable = Number(offer.variablePay || 0);
  const bonus = Number(offer.joiningBonus || 0);
  if (ctc > 0 && Math.abs((fixed + variable + bonus) - ctc) > 2) {
    flags.push({ rule: 'PAY_BREAKDOWN_MISMATCH', severity: 'medium', detail: `Fixed(${fixed}) + Variable(${variable}) + Bonus(${bonus}) ≠ CTC(${ctc}).` });
    score -= 8;
    escalate = true;
  }

  score = Math.max(0, score);

  let verdict;
  if (forceReject) {
    verdict = 'reject';
  } else if (escalate || score < 70) {
    verdict = 'flag'; // → Stage 2
  } else {
    verdict = 'pass'; // → auto-verified
  }

  return { flags, score, verdict };
}

// ─────────────────────────────────────────────────────────────────────────────
// STAGE 2 — AI Deep Shortlist
// Simulates an LLM-style analysis on offer content signals.
// In production replace this with a real Gemini/OpenAI API call.
// ─────────────────────────────────────────────────────────────────────────────
function runStage2(offer, stage1Result, companies) {
  const flags = [...stage1Result.flags];
  let score = stage1Result.score;
  let humanNeeded = false;

  const companyNameLower = (offer.companyName || '').toLowerCase();
  const roleLower = (offer.role || '').toLowerCase();
  const hrEmailLower = (offer.hrEmail || '').toLowerCase();

  // AI check 2A — suspicious company name patterns
  const suspiciousKeywords = ['recruiter', 'staffing', 'placement', 'fake', 'global hr', 'consultancy'];
  if (suspiciousKeywords.some((kw) => companyNameLower.includes(kw))) {
    flags.push({ rule: 'AI_SUSPICIOUS_COMPANY_NAME', severity: 'high', detail: `Company name "${offer.companyName}" matches suspicious recruiter/consultancy pattern.` });
    score -= 15;
    humanNeeded = true;
  }

  // AI check 2B — generic/suspicious email providers
  const freeEmailDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'rediffmail.com'];
  const emailDomain = hrEmailLower.includes('@') ? hrEmailLower.split('@')[1] : '';
  if (freeEmailDomains.includes(emailDomain)) {
    flags.push({ rule: 'AI_FREE_EMAIL_DOMAIN', severity: 'critical', detail: `HR email uses free domain "${emailDomain}" — a common fake-offer pattern.` });
    score -= 30;
    humanNeeded = true;
  }

  // AI check 2C — unusually high CTC
  const ctc = Number(offer.ctc || 0);
  const matchedCompany = (companies || []).find((c) => c.name?.toLowerCase() === companyNameLower);
  const sectorAvgCtc = { 'FinTech & Payments': 25, 'Cloud & Distributed Systems': 28, 'Applied AI Infrastructure': 30, 'Semiconductor Tooling': 22 };
  const avgCtc = sectorAvgCtc[matchedCompany?.sector] || 24;
  if (ctc > avgCtc * 2) {
    flags.push({ rule: 'AI_UNUSUALLY_HIGH_CTC', severity: 'medium', detail: `CTC ${ctc} LPA is >2x sector average (${avgCtc} LPA) — possibly inflated.` });
    score -= 10;
    humanNeeded = true;
  }

  // AI check 2D — role name plausibility
  const genericRoles = ['manager', 'coordinator', 'associate', 'intern', 'trainee'];
  const isRoleSuspicious =
    roleLower.includes('work from home') ||
    roleLower.includes('part time') ||
    roleLower.includes('earn per day') ||
    genericRoles.every((r) => !roleLower.includes(r)) && roleLower.split(' ').length < 2;
  if (isRoleSuspicious) {
    flags.push({ rule: 'AI_SUSPICIOUS_ROLE', severity: 'low', detail: `Role "${offer.role}" pattern flagged by AI linguistic analysis.` });
    score -= 5;
  }

  // AI check 2E — cross-offer anomaly: same candidate, too many live offers
  const liveOffers = db.prepare(
    `SELECT COUNT(*) AS cnt FROM offers WHERE candidate_id = ? AND verification_status != 'Rejected' AND candidate_status NOT IN ('Withdrawn','Declined')`,
  ).get(offer.candidateId || '');
  if (liveOffers && liveOffers.cnt > 4) {
    flags.push({ rule: 'AI_EXCESSIVE_LIVE_OFFERS', severity: 'medium', detail: `Candidate has ${liveOffers.cnt} live offers — anomalous volume; could indicate identity sharing.` });
    score -= 8;
    humanNeeded = true;
  }

  score = Math.max(0, score);

  const criticalFlags = flags.filter((f) => f.severity === 'critical');
  let verdict;
  if (criticalFlags.length > 0) {
    verdict = 'reject';
    humanNeeded = false; // criticals are auto-rejected
  } else if (humanNeeded || score < 65) {
    verdict = 'flag'; // → Stage 3 human review
  } else {
    verdict = 'pass';
  }

  // Build a readable shortlist note
  const shortlistNote = buildShortlistNote(offer, flags, score, verdict);

  return { flags, score, verdict, shortlistNote, humanNeeded };
}

// ─────────────────────────────────────────────────────────────────────────────
// Shortlist letter builder (what the AI "writes" for the human reviewer)
// ─────────────────────────────────────────────────────────────────────────────
function buildShortlistNote(offer, flags, score, verdict) {
  const lines = [
    `## AI Agent Review Summary`,
    `**Offer:** ${offer.id || 'N/A'}  |  **Company:** ${offer.companyName}  |  **CTC:** ₹${offer.ctc} LPA`,
    `**Candidate:** ${offer.candidateName} (${offer.candidateId})`,
    `**AI Confidence Score:** ${score}/100`,
    `**AI Verdict:** ${verdict.toUpperCase()}`,
    ``,
    `### Flags Raised (${flags.length})`,
  ];

  if (flags.length === 0) {
    lines.push('- ✅ No flags. All automated checks passed.');
  } else {
    for (const f of flags) {
      const icon = f.severity === 'critical' ? '🔴' : f.severity === 'high' ? '🟠' : f.severity === 'medium' ? '🟡' : '🔵';
      lines.push(`- ${icon} **[${f.rule}]** (${f.severity}) — ${f.detail}`);
    }
  }

  lines.push('');
  if (verdict === 'pass') {
    lines.push('> **AI Recommendation:** ✅ Auto-approve. No human review required.');
  } else if (verdict === 'reject') {
    lines.push('> **AI Recommendation:** ❌ Auto-reject. Critical violations detected — no human escalation needed.');
  } else {
    lines.push('> **AI Recommendation:** ⚠️ Shortlisted for Human Review. The above flags could not be resolved automatically. A placement coordinator should review and decide.');
  }

  return lines.join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// Main entry — run the full 3-stage pipeline for an offer
// ─────────────────────────────────────────────────────────────────────────────
export function runAiPipeline(offer, { companies = [], blacklist = [] } = {}) {
  const reviewId = uid('AIR');
  const created = now();

  // Insert initial review record
  db.prepare(
    `INSERT INTO ai_reviews (id, offer_id, stage, status, confidence, shortlist_note, flags_json, created_at, updated_at)
     VALUES (?, ?, 1, 'pending', 0, '', '[]', ?, ?)`,
  ).run(reviewId, offer.id || '', created, created);

  // ── Stage 1 ────────────────────────────────────────────────────────────────
  const s1 = runStage1(offer, companies, blacklist);
  insertStage(reviewId, 1, 'Automated Fast-Check', s1.verdict === 'reject' ? 'reject' : s1.verdict === 'flag' ? 'flag' : 'pass',
    `Score: ${s1.score}/100 | Flags: ${s1.flags.length} | Verdict: ${s1.verdict}`);

  if (s1.verdict === 'reject') {
    // Hard reject — stop pipeline
    db.prepare(
      `UPDATE ai_reviews SET stage=1, status='reject', confidence=?, shortlist_note=?, flags_json=?, updated_at=? WHERE id=?`,
    ).run(s1.score, buildShortlistNote(offer, s1.flags, s1.score, 'reject'), JSON.stringify(s1.flags), now(), reviewId);
    insertStage(reviewId, 2, 'AI Deep Shortlist', 'skipped', 'Skipped — Stage 1 hard reject.');
    insertStage(reviewId, 3, 'Human Review Queue', 'skipped', 'Skipped — automated rejection requires no human review.');
    return { reviewId, verdict: 'reject', stage: 1, score: s1.score, flags: s1.flags, shortlistNote: buildShortlistNote(offer, s1.flags, s1.score, 'reject') };
  }

  if (s1.verdict === 'pass') {
    // Auto-pass — skip deeper analysis
    db.prepare(
      `UPDATE ai_reviews SET stage=1, status='pass', confidence=?, shortlist_note=?, flags_json=?, updated_at=? WHERE id=?`,
    ).run(s1.score, buildShortlistNote(offer, s1.flags, s1.score, 'pass'), JSON.stringify(s1.flags), now(), reviewId);
    insertStage(reviewId, 2, 'AI Deep Shortlist', 'skipped', 'Skipped — Stage 1 auto-passed.');
    insertStage(reviewId, 3, 'Human Review Queue', 'skipped', 'Skipped — no flags to escalate.');
    return { reviewId, verdict: 'pass', stage: 1, score: s1.score, flags: s1.flags, shortlistNote: buildShortlistNote(offer, s1.flags, s1.score, 'pass') };
  }

  // ── Stage 2 ────────────────────────────────────────────────────────────────
  const s2 = runStage2(offer, s1, companies);
  insertStage(reviewId, 2, 'AI Deep Shortlist', s2.verdict, `Score: ${s2.score}/100 | Flags: ${s2.flags.length} | Verdict: ${s2.verdict}`);

  if (s2.verdict === 'reject') {
    db.prepare(
      `UPDATE ai_reviews SET stage=2, status='reject', confidence=?, shortlist_note=?, flags_json=?, updated_at=? WHERE id=?`,
    ).run(s2.score, s2.shortlistNote, JSON.stringify(s2.flags), now(), reviewId);
    insertStage(reviewId, 3, 'Human Review Queue', 'skipped', 'Skipped — AI Stage 2 hard reject.');
    return { reviewId, verdict: 'reject', stage: 2, score: s2.score, flags: s2.flags, shortlistNote: s2.shortlistNote };
  }

  if (s2.verdict === 'pass') {
    db.prepare(
      `UPDATE ai_reviews SET stage=2, status='pass', confidence=?, shortlist_note=?, flags_json=?, updated_at=? WHERE id=?`,
    ).run(s2.score, s2.shortlistNote, JSON.stringify(s2.flags), now(), reviewId);
    insertStage(reviewId, 3, 'Human Review Queue', 'skipped', 'Skipped — AI approved without escalation.');
    return { reviewId, verdict: 'pass', stage: 2, score: s2.score, flags: s2.flags, shortlistNote: s2.shortlistNote };
  }

  // ── Stage 3 ────────────────────────────────────────────────────────────────
  // Flagged → route to human review queue
  db.prepare(
    `UPDATE ai_reviews SET stage=3, status='flag', confidence=?, shortlist_note=?, flags_json=?, updated_at=? WHERE id=?`,
  ).run(s2.score, s2.shortlistNote, JSON.stringify(s2.flags), now(), reviewId);
  insertStage(reviewId, 3, 'Human Review Queue', 'flag', 'Shortlisted for human coordinator review. AI has prepared a detailed brief above.');

  return { reviewId, verdict: 'flag', stage: 3, score: s2.score, flags: s2.flags, shortlistNote: s2.shortlistNote };
}

// ─────────────────────────────────────────────────────────────────────────────
// Human verdict submission (Stage 3 resolution)
// ─────────────────────────────────────────────────────────────────────────────
export function submitHumanVerdict(reviewId, { verdict, note, actor }) {
  const updated = now();
  db.prepare(
    `UPDATE ai_reviews SET status='human_reviewed', human_verdict=?, human_note=?, human_actor=?, updated_at=? WHERE id=?`,
  ).run(verdict, note || '', actor || 'Admin', updated, reviewId);
  db.prepare(
    `UPDATE ai_review_stages SET status=?, detail=? WHERE review_id=? AND stage=3`,
  ).run(verdict === 'approved' ? 'pass' : 'reject', `Human reviewer "${actor}" decided: ${verdict}. Note: ${note || 'None'}`, reviewId);
  return db.prepare(`SELECT * FROM ai_reviews WHERE id=?`).get(reviewId);
}

// ─────────────────────────────────────────────────────────────────────────────
// Queries
// ─────────────────────────────────────────────────────────────────────────────
export function getAiReviewForOffer(offerId) {
  const review = db.prepare(`SELECT * FROM ai_reviews WHERE offer_id=? ORDER BY created_at DESC LIMIT 1`).get(offerId);
  if (!review) return null;
  review.flags = JSON.parse(review.flags_json || '[]');
  review.stages = db.prepare(`SELECT * FROM ai_review_stages WHERE review_id=? ORDER BY stage ASC`).all(review.id);
  return review;
}

export function getAllPendingHumanReviews() {
  const rows = db.prepare(`SELECT * FROM ai_reviews WHERE status='flag' ORDER BY created_at ASC`).all();
  return rows.map((r) => {
    r.flags = JSON.parse(r.flags_json || '[]');
    r.stages = db.prepare(`SELECT * FROM ai_review_stages WHERE review_id=? ORDER BY stage ASC`).all(r.id);
    return r;
  });
}
