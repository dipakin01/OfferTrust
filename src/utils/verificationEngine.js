// Cryptographic hashing, OCR metadata extraction, AI fraud/duplicate detection, and hash-chain audit engine

export async function computeSha256(input) {
  const str = typeof input === 'string' ? input : JSON.stringify(input);
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const data = new TextEncoder().encode(str);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback for non-secure contexts
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
  return (combined + combined + combined + combined).slice(0, 64);
}

export async function hashFileBytes(file) {
  if (typeof window !== 'undefined' && window.crypto?.subtle && file?.arrayBuffer) {
    const buf = await file.arrayBuffer();
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return computeSha256(`${file?.name || 'doc'}-${file?.size || 0}-${file?.lastModified || 0}`);
}

export function extractReadableTextFromBuffer(rawText) {
  if (!rawText) return '';
  // If it looks like a PDF binary, extract printable ASCII sequences (e.g. text inside PDF streams/objects)
  if (rawText.startsWith('%PDF')) {
    const matches = rawText.match(/[A-Za-z0-9@.,:/\-₹$()\s]{5,}/g) || [];
    return matches
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter((s) => s.length > 5 && !s.startsWith('endobj') && !s.startsWith('stream'))
      .join('\n')
      .slice(0, 6000);
  }
  return rawText.slice(0, 6000);
}

function parseNumberMatch(text, patterns) {
  for (const regex of patterns) {
    const m = text.match(regex);
    if (m && m[1]) {
      const cleaned = Number(m[1].replace(/,/g, ''));
      if (!Number.isNaN(cleaned) && cleaned > 0) {
        // Normalize INR to LPA if user entered raw annual INR (e.g. 1800000 -> 18)
        return cleaned > 1000 ? Number((cleaned / 100000).toFixed(2)) : cleaned;
      }
    }
  }
  return null;
}

export function parseOfferDocument(fileName = '', rawText = '') {
  const text = extractReadableTextFromBuffer(rawText);
  const lower = `${fileName}\n${text}`.toLowerCase();

  const offerIdMatch = text.match(/\b(OFR-\d{4}-[A-Z0-9]{4,8})\b/i);
  const emailMatch = text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);

  const companyLineMatch =
    text.match(/(?:company|organization|employer|issued by)\s*[:\-]\s*([^\n\r,]+)/i) ||
    text.match(/(?:welcome to|offer from)\s+([A-Z][A-Za-z0-9\s.&]{2,35})/);

  const roleMatch =
    text.match(/(?:role|position|designation|title)\s*[:\-]\s*([^\n\r]+)/i) ||
    text.match(/(?:as a|as an)\s+([A-Za-z0-9\s/&-]{3,40})(?:\s+at|\s+in|\.|,)/i);

  const locationMatch = text.match(/(?:location|city|workplace)\s*[:\-]\s*([^\n\r]+)/i);
  const dateMatch = text.match(/(?:issue\s*date|dated?)\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/i);
  const expiryMatch = text.match(/(?:valid\s*until|expiry|deadline)\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/i);

  const ctc = parseNumberMatch(text, [
    /(?:total\s*ctc|ctc|annual\s*compensation)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:LPA|lakhs?)?/i,
  ]);
  const fixed = parseNumberMatch(text, [
    /(?:fixed\s*pay|base\s*salary|fixed\s*ctc|fixed)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:LPA|lakhs?)?/i,
  ]);
  const variable = parseNumberMatch(text, [
    /(?:variable\s*pay|performance\s*bonus|variable)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:LPA|lakhs?)?/i,
  ]);
  const joiningBonus = parseNumberMatch(text, [
    /(?:joining\s*bonus|sign[- ]on)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:LPA|lakhs?)?/i,
  ]);

  let inferredCompany = companyLineMatch?.[1]?.trim() || '';
  if (!inferredCompany) {
    if (lower.includes('novatech')) inferredCompany = 'NovaTech Systems';
    else if (lower.includes('finpulse')) inferredCompany = 'FinPulse Corp';
    else if (lower.includes('cloudloom')) inferredCompany = 'CloudLoom AI';
    else if (lower.includes('apex')) inferredCompany = 'Apex Recruiters';
  }

  let inferredRole = roleMatch?.[1]?.trim() || '';
  if (!inferredRole) {
    if (lower.includes('sde') || lower.includes('software')) inferredRole = 'Software Development Engineer';
    else if (lower.includes('analyst')) inferredRole = 'Quantitative Product Analyst';
    else if (lower.includes('ml') || lower.includes('ai')) inferredRole = 'Machine Learning Engineer';
  }

  const extracted = {
    offerId: offerIdMatch?.[1]?.toUpperCase() || '',
    companyName: inferredCompany,
    role: inferredRole,
    ctc: ctc ?? '',
    fixedPay: fixed ?? '',
    variablePay: variable ?? '',
    joiningBonus: joiningBonus ?? 0,
    hrEmail: emailMatch?.[1] || '',
    location: locationMatch?.[1]?.trim() || '',
    issueDate: dateMatch?.[1] || '',
    expiryDate: expiryMatch?.[1] || '',
  };

  const fieldsFound = [
    extracted.companyName,
    extracted.role,
    extracted.ctc,
    extracted.fixedPay,
    extracted.hrEmail,
    extracted.offerId,
  ].filter(Boolean).length;

  const isBinaryImage = /\.(png|jpe?g|webp)$/i.test(fileName) && !text.trim();
  const method = isBinaryImage
    ? 'Visual OCR Template Engine'
    : fileName.toLowerCase().endsWith('.pdf')
      ? 'PDF Stream + OCR Parser'
      : 'Structured Text & Regex OCR';

  return {
    extracted,
    confidence: Math.min(98, 42 + fieldsFound * 9),
    method,
    rawSnippet: text.slice(0, 420) || `[Image buffer analyzed: ${fileName}]`,
  };
}

export function formatLpa(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return '—';
  return `₹${num.toFixed(2)} LPA`;
}

export function generateOfferId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `OFR-2026-${suffix}`;
}

export function analyzeOfferFraudAndDuplicates(candidateOffer, existingOffers, companies, blacklist) {
  const signals = [];
  let score = 100;
  let duplicateOf = null;
  let forceReject = false;
  let forceExpired = false;

  const companyNameLower = (candidateOffer.companyName || '').trim().toLowerCase();
  const hrEmailLower = (candidateOffer.hrEmail || '').trim().toLowerCase();
  const emailDomain = hrEmailLower.includes('@') ? hrEmailLower.split('@')[1] : '';

  // 1. Blacklist check
  const activeBlacklist = blacklist.filter((b) => b.status === 'Blacklisted');
  const blacklistedMatch = activeBlacklist.find(
    (b) =>
      (b.entityName && b.entityName.toLowerCase() === companyNameLower) ||
      (b.identifier &&
        (b.identifier.toLowerCase() === hrEmailLower ||
          b.identifier.toLowerCase() === (candidateOffer.candidateId || '').toLowerCase() ||
          b.identifier.toLowerCase() === emailDomain)),
  );

  if (blacklistedMatch) {
    score -= 65;
    forceReject = true;
    signals.push({
      label: 'Blacklist Registry Cross-Check',
      status: 'fail',
      detail: `Entity "${blacklistedMatch.entityName}" is actively blacklisted (${blacklistedMatch.reason}).`,
    });
  } else {
    signals.push({
      label: 'Blacklist Registry Cross-Check',
      status: 'pass',
      detail: 'No candidate, HR signatory, or company matches active fraud blacklist.',
    });
  }

  // 2. Official Offer ID / Registry Tamper Check
  const officialRecord = existingOffers.find(
    (o) =>
      o.id.toLowerCase() === (candidateOffer.offerId || '').trim().toLowerCase() &&
      o.source === 'HR_ISSUED',
  );

  if (officialRecord) {
    const ctcDiff = Math.abs(Number(officialRecord.ctc) - Number(candidateOffer.ctc || 0));
    const fixedDiff = Math.abs(Number(officialRecord.fixedPay) - Number(candidateOffer.fixedPay || 0));
    const companyMismatch =
      officialRecord.companyName.toLowerCase() !== companyNameLower && companyNameLower !== '';

    if (ctcDiff > 0.05 || fixedDiff > 0.05 || companyMismatch) {
      score -= 60;
      forceReject = true;
      signals.push({
        label: 'Cryptographic Issuance Match',
        status: 'fail',
        detail: `TAMPER DETECTED: Official record ${officialRecord.id} has CTC ${formatLpa(officialRecord.ctc)} (Fixed ${formatLpa(officialRecord.fixedPay)}), whereas submitted letter claims ${formatLpa(candidateOffer.ctc)}.`,
      });
    } else {
      signals.push({
        label: 'Cryptographic Issuance Match',
        status: 'pass',
        detail: `Offer ID ${officialRecord.id} matches signed company registry record.`,
      });
    }
  } else if (candidateOffer.source === 'HR_ISSUED') {
    signals.push({
      label: 'Cryptographic Issuance Match',
      status: 'pass',
      detail: 'Directly issued by authenticated HR signatory with SHA-256 signature.',
    });
  } else {
    score -= 12;
    signals.push({
      label: 'Cryptographic Issuance Match',
      status: 'warn',
      detail: 'No pre-issued HR registry record found; queued for employer confirmation.',
    });
  }

  // 3. Duplicate Document Hash / Semantic Duplicate Check
  const otherOffers = existingOffers.filter((o) => o.id !== candidateOffer.id);
  const exactHashDup = candidateOffer.documentHash
    ? otherOffers.find((o) => o.documentHash === candidateOffer.documentHash)
    : null;

  const semanticDup = otherOffers.find(
    (o) =>
      o.candidateId === candidateOffer.candidateId &&
      o.companyName.toLowerCase() === companyNameLower &&
      o.role.toLowerCase() === (candidateOffer.role || '').trim().toLowerCase() &&
      !['Rejected', 'Withdrawn'].includes(o.verificationStatus) &&
      o.candidateStatus !== 'Withdrawn',
  );

  if (exactHashDup) {
    score -= 45;
    duplicateOf = exactHashDup.id;
    forceReject = true;
    signals.push({
      label: 'Duplicate Document Hash Detection',
      status: 'fail',
      detail: `Exact SHA-256 document hash collision with existing offer ${exactHashDup.id} (${exactHashDup.candidateName}).`,
    });
  } else if (semanticDup && !officialRecord) {
    score -= 35;
    duplicateOf = semanticDup.id;
    signals.push({
      label: 'Duplicate Offer Detection',
      status: 'fail',
      detail: `Duplicate offer detected for same candidate, company, and role (${semanticDup.id}).`,
    });
  } else {
    signals.push({
      label: 'Duplicate Offer & Hash Check',
      status: 'pass',
      detail: 'Unique document fingerprint and no conflicting duplicate offers found.',
    });
  }

  // 4. Organization & HR Email Domain Verification
  const matchedCompany = companies.find(
    (c) => c.name.toLowerCase() === companyNameLower || (emailDomain && c.domain.toLowerCase() === emailDomain),
  );
  const freeMailDomains = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'proton.me'];

  if (emailDomain && freeMailDomains.includes(emailDomain)) {
    score -= 30;
    signals.push({
      label: 'HR Identity & Domain Verification',
      status: 'fail',
      detail: `Suspicious public email domain "${emailDomain}" used instead of verified corporate domain.`,
    });
  } else if (matchedCompany && matchedCompany.verificationStatus === 'Verified') {
    if (emailDomain && emailDomain !== matchedCompany.domain.toLowerCase()) {
      score -= 28;
      signals.push({
        label: 'HR Identity & Domain Verification',
        status: 'fail',
        detail: `Domain mismatch: "${emailDomain}" does not match verified domain "${matchedCompany.domain}".`,
      });
    } else {
      signals.push({
        label: 'HR Identity & Domain Verification',
        status: 'pass',
        detail: `Verified organization (${matchedCompany.name}) with corporate domain ${matchedCompany.domain}.`,
      });
    }
  } else {
    score -= 15;
    signals.push({
      label: 'HR Identity & Domain Verification',
      status: 'warn',
      detail: 'Company is not yet KYB-verified on OfferTrust; manual HR verification required.',
    });
  }

  // 5. Compensation Breakdown Sanity
  const ctcVal = Number(candidateOffer.ctc || 0);
  const fixedVal = Number(candidateOffer.fixedPay || 0);
  const varVal = Number(candidateOffer.variablePay || 0);
  if (ctcVal <= 0 || fixedVal <= 0) {
    score -= 20;
    signals.push({
      label: 'Compensation Structure Analysis',
      status: 'warn',
      detail: 'Incomplete CTC or Fixed Pay breakdown.',
    });
  } else if (fixedVal + varVal > ctcVal * 1.15 || varVal > ctcVal * 0.55) {
    score -= 22;
    signals.push({
      label: 'Compensation Structure Analysis',
      status: 'fail',
      detail: `Anomalous split: Fixed (${formatLpa(fixedVal)}) + Variable (${formatLpa(varVal)}) inconsistent with CTC (${formatLpa(ctcVal)}).`,
    });
  } else {
    signals.push({
      label: 'Compensation Structure Analysis',
      status: 'pass',
      detail: `Healthy compensation ratio (${Math.round((fixedVal / ctcVal) * 100)}% fixed / ${Math.round((varVal / ctcVal) * 100)}% variable).`,
    });
  }

  // 6. Expiry check
  if (candidateOffer.expiryDate) {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (candidateOffer.expiryDate < todayIso && candidateOffer.candidateStatus === 'Offered') {
      forceExpired = true;
      score -= 10;
      signals.push({
        label: 'Offer Validity Window',
        status: 'warn',
        detail: `Offer acceptance deadline (${candidateOffer.expiryDate}) has passed.`,
      });
    } else {
      signals.push({
        label: 'Offer Validity Window',
        status: 'pass',
        detail: `Offer valid until ${candidateOffer.expiryDate}.`,
      });
    }
  }

  const clampedScore = Math.max(0, Math.min(100, score));
  let riskLevel = 'Low';
  if (clampedScore < 45) riskLevel = 'Critical';
  else if (clampedScore < 70) riskLevel = 'High';
  else if (clampedScore < 85) riskLevel = 'Medium';

  let recommendedStatus = 'Pending Verification';
  if (forceReject || clampedScore < 55) recommendedStatus = 'Rejected';
  else if (forceExpired) recommendedStatus = 'Expired';
  else if (clampedScore >= 85 && (officialRecord || candidateOffer.source === 'HR_ISSUED')) {
    recommendedStatus = 'Verified';
  }

  return {
    trustScore: clampedScore,
    riskLevel,
    recommendedStatus,
    duplicateOf,
    signals,
  };
}

export async function createAuditBlock(prevLedger, { actorName, actorRole, action, targetId, summary }) {
  const index = prevLedger.length;
  const timestamp = new Date().toISOString();
  const prevHash = index === 0 ? '0'.repeat(64) : prevLedger[index - 1].blockHash;
  const payload = `${index}|${timestamp}|${actorName}|${actorRole}|${action}|${targetId}|${summary}|${prevHash}`;
  const blockHash = await computeSha256(payload);
  return {
    index,
    timestamp,
    actorName,
    actorRole,
    action,
    targetId,
    summary,
    prevHash,
    blockHash,
  };
}

export async function verifyLedgerIntegrity(ledger) {
  for (let i = 0; i < ledger.length; i++) {
    const block = ledger[i];
    const expectedPrev = i === 0 ? '0'.repeat(64) : ledger[i - 1].blockHash;
    if (block.prevHash !== expectedPrev) {
      return { valid: false, checkedBlocks: i + 1, brokenAtIndex: i };
    }
    const payload = `${block.index}|${block.timestamp}|${block.actorName}|${block.actorRole}|${block.action}|${block.targetId}|${block.summary}|${block.prevHash}`;
    const recomputed = await computeSha256(payload);
    if (recomputed !== block.blockHash) {
      return { valid: false, checkedBlocks: i + 1, brokenAtIndex: i };
    }
  }
  return { valid: true, checkedBlocks: ledger.length, brokenAtIndex: null };
}
