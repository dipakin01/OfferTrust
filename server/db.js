import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = process.env.OFFERTRUST_DB_PATH || path.join(DATA_DIR, 'offertrust.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function sha256(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex');
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  return keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived);
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      candidate_id TEXT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      institution TEXT,
      company_id TEXT,
      company_name TEXT,
      title TEXT,
      verified_profile INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      domain TEXT NOT NULL,
      cin TEXT NOT NULL,
      sector TEXT NOT NULL,
      hq TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      verified_date TEXT,
      hr_signatories_json TEXT NOT NULL,
      offers_issued_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS candidates (
      candidate_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      institution TEXT NOT NULL,
      degree TEXT NOT NULL,
      allow_offer_existence_check INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS offers (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL,
      candidate_name TEXT NOT NULL,
      candidate_email TEXT NOT NULL,
      company_id TEXT NOT NULL,
      company_name TEXT NOT NULL,
      hr_name TEXT NOT NULL,
      hr_email TEXT NOT NULL,
      role TEXT NOT NULL,
      location TEXT NOT NULL,
      ctc REAL NOT NULL,
      fixed_pay REAL NOT NULL,
      variable_pay REAL NOT NULL,
      joining_bonus REAL NOT NULL DEFAULT 0,
      issue_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      candidate_status TEXT NOT NULL,
      source TEXT NOT NULL,
      trust_score INTEGER NOT NULL,
      risk_level TEXT NOT NULL,
      duplicate_of TEXT,
      file_name TEXT NOT NULL,
      document_hash TEXT NOT NULL,
      consent_json TEXT NOT NULL,
      ai_signals_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fraud_cases (
      id TEXT PRIMARY KEY,
      reported_by TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_name TEXT NOT NULL,
      identifier TEXT NOT NULL,
      offer_id TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      evidence_hash TEXT NOT NULL,
      status TEXT NOT NULL,
      decision_reason TEXT NOT NULL,
      decided_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      appeal_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS consent_requests (
      id TEXT PRIMARY KEY,
      offer_id TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      requesting_hr_name TEXT NOT NULL,
      requesting_company TEXT NOT NULL,
      requesting_email TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      target_role TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_ledger (
      block_index INTEGER PRIMARY KEY,
      timestamp TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      block_hash TEXT NOT NULL
    );
  `);
}

export function appendLedgerBlock({ actorName, actorRole, action, targetId, summary }) {
  const last = db
    .prepare('SELECT block_index, block_hash FROM audit_ledger ORDER BY block_index DESC LIMIT 1')
    .get();
  const index = last ? last.block_index + 1 : 0;
  const prevHash = last ? last.block_hash : '0'.repeat(64);
  const timestamp = new Date().toISOString();
  const payload = `${index}|${timestamp}|${actorName}|${actorRole}|${action}|${targetId}|${summary}|${prevHash}`;
  const blockHash = sha256(payload);

  db.prepare(
    `INSERT INTO audit_ledger (block_index, timestamp, actor_name, actor_role, action, target_id, summary, prev_hash, block_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(index, timestamp, actorName, actorRole, action, targetId, summary, prevHash, blockHash);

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

export function addNotification({ targetRole, title, message, type = 'verified' }) {
  const id = `NTF-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO notifications (id, target_role, title, message, timestamp, read, type, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(id, targetRole, title, message, 'Just now', type, now);
}

export function seedDatabaseIfEmpty({ forceReset = false } = {}) {
  initSchema();
  // AI review tables (imported lazily to avoid circular deps)
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS ai_reviews (
        id            TEXT PRIMARY KEY,
        offer_id      TEXT NOT NULL,
        stage         INTEGER NOT NULL,
        status        TEXT NOT NULL,
        confidence    REAL NOT NULL DEFAULT 0,
        shortlist_note TEXT NOT NULL DEFAULT '',
        flags_json    TEXT NOT NULL DEFAULT '[]',
        human_verdict TEXT,
        human_note    TEXT,
        human_actor   TEXT,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS ai_review_stages (
        id         TEXT PRIMARY KEY,
        review_id  TEXT NOT NULL,
        stage      INTEGER NOT NULL,
        name       TEXT NOT NULL,
        status     TEXT NOT NULL,
        detail     TEXT NOT NULL DEFAULT '',
        ran_at     TEXT NOT NULL
      );
    `);
  } catch (_) { /* tables may already exist */ }
  if (forceReset) {
    db.exec(`
      DELETE FROM audit_ledger;
      DELETE FROM notifications;
      DELETE FROM consent_requests;
      DELETE FROM fraud_cases;
      DELETE FROM offers;
      DELETE FROM candidates;
      DELETE FROM companies;
      DELETE FROM users;
    `);
  }

  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount > 0) return;

  const now = new Date().toISOString();
  const demoPassHash = hashPassword('OfferTrust@2026');

  const insertUser = db.prepare(`
    INSERT INTO users (id, candidate_id, name, email, password_hash, role, institution, company_id, company_name, title, verified_profile, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const users = [
    [
      'USR-CND-8841',
      'CND-2026-8841',
      'Aarav Sharma',
      'aarav.sharma@iitb.ac.in',
      demoPassHash,
      'Candidate',
      'IIT Bombay • B.Tech CSE (2026)',
      null,
      null,
      null,
      now,
    ],
    [
      'USR-HR-204',
      null,
      'Priya Nair',
      'priya.nair@novatech.io',
      demoPassHash,
      'HR Professional',
      null,
      'CMP-NOVATECH',
      'NovaTech Systems',
      'Lead Campus Recruiter',
      now,
    ],
    [
      'USR-CMP-301',
      null,
      'Vikram Mehta',
      'vikram.mehta@finpulse.com',
      demoPassHash,
      'Company Admin',
      null,
      'CMP-FINPULSE',
      'FinPulse Corp',
      'VP Talent & People Ops',
      now,
    ],
    [
      'USR-ADM-001',
      null,
      'Dr. Kavita Rao',
      'dean.placements@offertrust.org',
      demoPassHash,
      'Placement Coordinator / Admin',
      'Central Placement Cell & Trust Governance',
      null,
      null,
      'Chief Placement Coordinator & Trust Admin',
      now,
    ],
  ];
  for (const u of users) insertUser.run(...u);

  const insertCompany = db.prepare(`
    INSERT INTO companies (id, name, domain, cin, sector, hq, verification_status, verified_date, hr_signatories_json, offers_issued_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const companies = [
    [
      'CMP-NOVATECH',
      'NovaTech Systems',
      'novatech.io',
      'U72900KA2018PTC114209',
      'Cloud & Distributed Systems',
      'Bengaluru',
      'Verified',
      '2026-09-12',
      JSON.stringify(['priya.nair@novatech.io', 'talent@novatech.io']),
      14,
    ],
    [
      'CMP-FINPULSE',
      'FinPulse Corp',
      'finpulse.com',
      'U65999MH2020PTC341882',
      'FinTech & Payments',
      'Mumbai',
      'Verified',
      '2026-09-18',
      JSON.stringify(['vikram.mehta@finpulse.com', 'careers@finpulse.com']),
      9,
    ],
    [
      'CMP-CLOUDLOOM',
      'CloudLoom AI',
      'cloudloom.ai',
      'U72200DL2023PTC419002',
      'Applied AI Infrastructure',
      'Gurugram',
      'Verified',
      '2026-10-05',
      JSON.stringify(['aditi.sen@cloudloom.ai']),
      6,
    ],
    [
      'CMP-QUANTUMEDGE',
      'QuantumEdge Labs',
      'quantumedge.co',
      'U74999TN2024PTC168421',
      'Semiconductor Tooling',
      'Chennai',
      'Pending Verification',
      null,
      JSON.stringify(['rohit@quantumedge.co']),
      2,
    ],
    [
      'CMP-APEXFAKE',
      'Apex Recruiters',
      'apex-recruiters-hr.biz',
      'UNVERIFIED-9901',
      'Staffing / Consultancy',
      'Unknown',
      'Blacklisted',
      null,
      JSON.stringify(['hr.desk@apex-recruiters-hr.biz']),
      0,
    ],
  ];
  for (const c of companies) insertCompany.run(...c);

  const insertCandidate = db.prepare(`
    INSERT INTO candidates (candidate_id, name, email, institution, degree, allow_offer_existence_check)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const candidates = [
    ['CND-2026-8841', 'Aarav Sharma', 'aarav.sharma@iitb.ac.in', 'IIT Bombay', 'B.Tech CSE', 1],
    ['CND-2026-7719', 'Diya Kulkarni', 'diya.k@nitk.edu.in', 'NITK Surathkal', 'B.Tech IT', 1],
    ['CND-2026-6402', 'Rohan Verma', 'rohan.verma@dtu.ac.in', 'DTU Delhi', 'B.Tech Software Engg', 1],
    ['CND-2026-5190', 'Sneha Iyer', 'sneha.iyer@bits-pilani.ac.in', 'BITS Pilani', 'B.E. CS', 0],
  ];
  for (const cand of candidates) insertCandidate.run(...cand);

  const insertOffer = db.prepare(`
    INSERT INTO offers (
      id, candidate_id, candidate_name, candidate_email, company_id, company_name, hr_name, hr_email,
      role, location, ctc, fixed_pay, variable_pay, joining_bonus, issue_date, expiry_date,
      verification_status, candidate_status, source, trust_score, risk_level, duplicate_of,
      file_name, document_hash, consent_json, ai_signals_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedOffers = [
    {
      id: 'OFR-2026-NT9042',
      candidateId: 'CND-2026-8841',
      candidateName: 'Aarav Sharma',
      candidateEmail: 'aarav.sharma@iitb.ac.in',
      companyId: 'CMP-NOVATECH',
      companyName: 'NovaTech Systems',
      hrName: 'Priya Nair',
      hrEmail: 'priya.nair@novatech.io',
      role: 'Software Development Engineer I',
      location: 'Bengaluru (Hybrid)',
      ctc: 22.5,
      fixedPay: 18.0,
      variablePay: 2.5,
      joiningBonus: 2.0,
      issueDate: '2026-11-12',
      expiryDate: '2026-12-15',
      verificationStatus: 'Verified',
      candidateStatus: 'Offered',
      source: 'HR_ISSUED',
      trustScore: 99,
      riskLevel: 'Low',
      duplicateOf: null,
      fileName: 'NovaTech_SDE1_OFR-2026-NT9042.pdf',
      consent: { shareExistence: true, shareCtc: false, shareBreakdown: false, shareDocument: false },
      aiSignals: [
        { label: 'Blacklist Registry Cross-Check', status: 'pass', detail: 'No fraud flags.' },
        {
          label: 'Cryptographic Issuance Match',
          status: 'pass',
          detail: 'Signed by verified NovaTech HR signatory.',
        },
        { label: 'HR Identity & Domain Verification', status: 'pass', detail: 'Verified domain novatech.io.' },
      ],
    },
    {
      id: 'OFR-2026-CL4418',
      candidateId: 'CND-2026-8841',
      candidateName: 'Aarav Sharma',
      candidateEmail: 'aarav.sharma@iitb.ac.in',
      companyId: 'CMP-CLOUDLOOM',
      companyName: 'CloudLoom AI',
      hrName: 'Aditi Sen',
      hrEmail: 'aditi.sen@cloudloom.ai',
      role: 'ML Systems Engineer',
      location: 'Gurugram',
      ctc: 26.0,
      fixedPay: 21.0,
      variablePay: 3.0,
      joiningBonus: 2.0,
      issueDate: '2026-11-19',
      expiryDate: '2026-12-20',
      verificationStatus: 'Verified',
      candidateStatus: 'Accepted',
      source: 'HR_ISSUED',
      trustScore: 98,
      riskLevel: 'Low',
      duplicateOf: null,
      fileName: 'CloudLoom_MLSystems_OFR-2026-CL4418.pdf',
      consent: { shareExistence: true, shareCtc: true, shareBreakdown: true, shareDocument: false },
      aiSignals: [
        { label: 'Blacklist Registry Cross-Check', status: 'pass', detail: 'No fraud flags.' },
        { label: 'Cryptographic Issuance Match', status: 'pass', detail: 'Signed by CloudLoom AI HR.' },
      ],
    },
    {
      id: 'OFR-2026-QE1109',
      candidateId: 'CND-2026-8841',
      candidateName: 'Aarav Sharma',
      candidateEmail: 'aarav.sharma@iitb.ac.in',
      companyId: 'CMP-QUANTUMEDGE',
      companyName: 'QuantumEdge Labs',
      hrName: 'Rohit Menon',
      hrEmail: 'rohit@quantumedge.co',
      role: 'Embedded Systems Intern → FTE',
      location: 'Chennai',
      ctc: 15.0,
      fixedPay: 13.0,
      variablePay: 2.0,
      joiningBonus: 0,
      issueDate: '2026-11-25',
      expiryDate: '2026-12-10',
      verificationStatus: 'Pending Verification',
      candidateStatus: 'Offered',
      source: 'CANDIDATE_UPLOADED',
      trustScore: 76,
      riskLevel: 'Medium',
      duplicateOf: null,
      fileName: 'QuantumEdge_Offer_Scan.pdf',
      consent: { shareExistence: true, shareCtc: false, shareBreakdown: false, shareDocument: false },
      aiSignals: [
        {
          label: 'HR Identity & Domain Verification',
          status: 'warn',
          detail: 'QuantumEdge Labs KYB verification is still pending.',
        },
      ],
    },
    {
      id: 'OFR-2026-FP7721',
      candidateId: 'CND-2026-7719',
      candidateName: 'Diya Kulkarni',
      candidateEmail: 'diya.k@nitk.edu.in',
      companyId: 'CMP-FINPULSE',
      companyName: 'FinPulse Corp',
      hrName: 'Vikram Mehta',
      hrEmail: 'vikram.mehta@finpulse.com',
      role: 'Quantitative Product Analyst',
      location: 'Mumbai',
      ctc: 19.5,
      fixedPay: 16.0,
      variablePay: 2.5,
      joiningBonus: 1.0,
      issueDate: '2026-11-10',
      expiryDate: '2026-12-05',
      verificationStatus: 'Verified',
      candidateStatus: 'Joined',
      source: 'HR_ISSUED',
      trustScore: 99,
      riskLevel: 'Low',
      duplicateOf: null,
      fileName: 'FinPulse_QuantAnalyst_OFR-2026-FP7721.pdf',
      consent: { shareExistence: true, shareCtc: true, shareBreakdown: false, shareDocument: false },
      aiSignals: [{ label: 'Cryptographic Issuance Match', status: 'pass', detail: 'Official FinPulse record.' }],
    },
    {
      id: 'OFR-2026-FP8102',
      candidateId: 'CND-2026-6402',
      candidateName: 'Rohan Verma',
      candidateEmail: 'rohan.verma@dtu.ac.in',
      companyId: 'CMP-FINPULSE',
      companyName: 'FinPulse Corp',
      hrName: 'Vikram Mehta',
      hrEmail: 'vikram.mehta@finpulse.com',
      role: 'Backend Platform Engineer',
      location: 'Mumbai',
      ctc: 16.5,
      fixedPay: 14.0,
      variablePay: 2.5,
      joiningBonus: 0,
      issueDate: '2026-11-08',
      expiryDate: '2026-11-22',
      verificationStatus: 'Rejected',
      candidateStatus: 'Declined',
      source: 'CANDIDATE_UPLOADED',
      trustScore: 28,
      riskLevel: 'Critical',
      duplicateOf: null,
      fileName: 'FinPulse_Edited_28LPA.pdf',
      consent: { shareExistence: true, shareCtc: false, shareBreakdown: false, shareDocument: false },
      aiSignals: [
        {
          label: 'Cryptographic Issuance Match',
          status: 'fail',
          detail: 'TAMPER DETECTED: Submitted PDF altered CTC from ₹16.50 LPA to ₹28.00 LPA.',
        },
      ],
    },
    {
      id: 'OFR-2026-NT5510',
      candidateId: 'CND-2026-5190',
      candidateName: 'Sneha Iyer',
      candidateEmail: 'sneha.iyer@bits-pilani.ac.in',
      companyId: 'CMP-NOVATECH',
      companyName: 'NovaTech Systems',
      hrName: 'Priya Nair',
      hrEmail: 'priya.nair@novatech.io',
      role: 'Frontend Platform Engineer',
      location: 'Bengaluru',
      ctc: 18.0,
      fixedPay: 15.0,
      variablePay: 2.0,
      joiningBonus: 1.0,
      issueDate: '2026-10-02',
      expiryDate: '2026-11-01',
      verificationStatus: 'Expired',
      candidateStatus: 'Declined',
      source: 'HR_ISSUED',
      trustScore: 91,
      riskLevel: 'Low',
      duplicateOf: null,
      fileName: 'NovaTech_Frontend_OFR-2026-NT5510.pdf',
      consent: { shareExistence: false, shareCtc: false, shareBreakdown: false, shareDocument: false },
      aiSignals: [
        { label: 'Offer Validity Window', status: 'warn', detail: 'Acceptance deadline expired 2026-11-01.' },
      ],
    },
  ];

  for (const o of seedOffers) {
    const docHash = sha256(`${o.id}|${o.candidateId}|${o.companyName}|${o.ctc}|${o.fixedPay}`);
    insertOffer.run(
      o.id,
      o.candidateId,
      o.candidateName,
      o.candidateEmail,
      o.companyId,
      o.companyName,
      o.hrName,
      o.hrEmail,
      o.role,
      o.location,
      o.ctc,
      o.fixedPay,
      o.variablePay,
      o.joiningBonus,
      o.issueDate,
      o.expiryDate,
      o.verificationStatus,
      o.candidateStatus,
      o.source,
      o.trustScore,
      o.riskLevel,
      o.duplicateOf,
      o.fileName,
      docHash,
      JSON.stringify(o.consent),
      JSON.stringify(o.aiSignals),
      now,
    );
  }

  const insertFraud = db.prepare(`
    INSERT INTO fraud_cases (
      id, reported_by, entity_type, entity_name, identifier, offer_id, category, description,
      evidence_hash, status, decision_reason, decided_by, created_at, updated_at, appeal_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedFrauds = [
    [
      'FRD-2026-019',
      'Priya Nair (NovaTech Systems)',
      'Company',
      'Apex Recruiters',
      'apex-recruiters-hr.biz',
      'OFR-2026-FAKE11',
      'Fake Company / Impersonation',
      'Issued fabricated placement offers requesting refundable security deposits using forged NovaTech partner branding.',
      'c8f92e41a31b04e67281c3a5d90f81e24e31a9091a774bb9d8e201f3a6c11402',
      'Blacklisted',
      'Verified domain impersonation and payment-solicitation fraud across 3 student submissions.',
      'Dr. Kavita Rao',
      '2026-11-18T10:20:00Z',
      '2026-11-20T15:40:00Z',
      JSON.stringify({ submitted: false, explanation: '', counterEvidence: '', status: null, resolutionNote: '' }),
    ],
    [
      'FRD-2026-024',
      'Vikram Mehta (FinPulse Corp)',
      'Candidate',
      'Rohan Verma',
      'CND-2026-6402',
      'OFR-2026-FP8102',
      'Altered CTC Figure',
      'Uploaded offer letter claiming ₹28.00 LPA CTC while FinPulse official signed ledger record shows ₹16.50 LPA.',
      '7a19d4f288c1e504a3b7c82e91f0a6d4b31c55e8029914d12f8a71b005e2d811',
      'Under Investigation',
      'Awaiting candidate clarification on PDF modification metadata mismatch.',
      'Dr. Kavita Rao',
      '2026-11-26T09:15:00Z',
      '2026-11-27T11:05:00Z',
      JSON.stringify({
        submitted: true,
        explanation: 'I accidentally uploaded an internal recruiter negotiation draft instead of the final signed PDF.',
        counterEvidence: 'Email thread timestamped 2026-11-24 attached for review.',
        status: 'Pending Review',
        resolutionNote: '',
      }),
    ],
    [
      'FRD-2026-027',
      'Automated AI Fraud Detector',
      'HR Professional',
      'Karan Malhotra (External)',
      'karan.hr.offers@gmail.com',
      'OFR-2026-KM4401',
      'Forged Offer Letter',
      'Offer letter issued from free Gmail domain impersonating CloudLoom AI without corporate DKIM or KYB record.',
      'e2b47c9018f22a7b451c6a99d31e88b004d23c1a67e551f08a229b4e31d76c09',
      'Blacklisted',
      'Confirmed unauthorized individual using public webmail to issue spoofed offers.',
      'Dr. Kavita Rao',
      '2026-11-22T14:00:00Z',
      '2026-11-23T17:10:00Z',
      JSON.stringify({ submitted: false, explanation: '', counterEvidence: '', status: null, resolutionNote: '' }),
    ],
  ];
  for (const f of seedFrauds) insertFraud.run(...f);

  db.prepare(
    `INSERT INTO consent_requests (id, offer_id, candidate_id, requesting_hr_name, requesting_company, requesting_email, reason, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    'REQ-901',
    'OFR-2026-NT9042',
    'CND-2026-8841',
    'Vikram Mehta',
    'FinPulse Corp',
    'vikram.mehta@finpulse.com',
    'Verify competing compensation package for final round counter-offer approval.',
    'Pending',
    '2026-11-28T16:30:00Z',
  );

  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, target_role, title, message, timestamp, read, type, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, ?)
  `);
  insertNotif.run(
    'NTF-1',
    'Candidate',
    'Offer Verified Cryptographically',
    'NovaTech Systems confirmed your SDE-1 offer (OFR-2026-NT9042) with SHA-256 signature.',
    '2 hours ago',
    'verified',
    now,
  );
  insertNotif.run(
    'NTF-2',
    'Candidate',
    'Consent Request from FinPulse Corp',
    'Vikram Mehta requested authorized access to view your verified CTC breakdown.',
    '45 mins ago',
    'consent',
    now,
  );
  insertNotif.run(
    'NTF-3',
    'HR Professional',
    'Tamper Alert Caught on Candidate Submission',
    'AI Fraud Detector flagged offer OFR-2026-FP8102 for mismatched CTC.',
    '1 hour ago',
    'alert',
    now,
  );
  insertNotif.run(
    'NTF-4',
    'Placement Coordinator / Admin',
    'Appeal Submitted on Case FRD-2026-024',
    'Rohan Verma submitted an appeal explanation for investigation case FRD-2026-024.',
    '30 mins ago',
    'appeal',
    now,
  );

  const seedEvents = [
    {
      actorName: 'System Genesis',
      actorRole: 'Protocol',
      action: 'LEDGER_GENESIS',
      targetId: 'OFFERTRUST-MAINNET',
      summary: 'Initialized OfferTrust SQLite + SHA-256 immutable verification ledger.',
    },
    {
      actorName: 'Priya Nair',
      actorRole: 'HR Professional',
      action: 'OFFER_ISSUED',
      targetId: 'OFR-2026-NT9042',
      summary: 'Issued official signed SDE-1 offer (₹22.50 LPA) to Candidate CND-2026-8841.',
    },
    {
      actorName: 'Aditi Sen',
      actorRole: 'HR Professional',
      action: 'OFFER_ISSUED',
      targetId: 'OFR-2026-CL4418',
      summary: 'Issued official signed ML Systems Engineer offer (₹26.00 LPA) to CND-2026-8841.',
    },
    {
      actorName: 'Dr. Kavita Rao',
      actorRole: 'Placement Coordinator / Admin',
      action: 'ENTITY_BLACKLISTED',
      targetId: 'FRD-2026-019',
      summary: 'Blacklisted Apex Recruiters after verifying impersonation and fee-fraud evidence.',
    },
    {
      actorName: 'AI Fraud Engine',
      actorRole: 'Verification System',
      action: 'TAMPER_DETECTED',
      targetId: 'OFR-2026-FP8102',
      summary: 'Rejected tampered offer submission (CTC mismatch against FinPulse registry).',
    },
  ];
  for (const ev of seedEvents) appendLedgerBlock(ev);
}

export function getBootstrapData() {
  const users = db
    .prepare(
      'SELECT id, candidate_id AS candidateId, name, email, role, institution, company_id AS companyId, company_name AS companyName, title, verified_profile AS verifiedProfile FROM users ORDER BY created_at ASC',
    )
    .all()
    .map((u) => ({ ...u, verifiedProfile: Boolean(u.verifiedProfile) }));

  const companies = db
    .prepare('SELECT * FROM companies ORDER BY name ASC')
    .all()
    .map((c) => ({
      id: c.id,
      name: c.name,
      domain: c.domain,
      cin: c.cin,
      sector: c.sector,
      hq: c.hq,
      verificationStatus: c.verification_status,
      verifiedDate: c.verified_date,
      hrSignatories: JSON.parse(c.hr_signatories_json),
      offersIssuedCount: c.offers_issued_count,
    }));

  const candidates = db
    .prepare('SELECT * FROM candidates ORDER BY name ASC')
    .all()
    .map((c) => ({
      candidateId: c.candidate_id,
      name: c.name,
      email: c.email,
      institution: c.institution,
      degree: c.degree,
      allowOfferExistenceCheck: Boolean(c.allow_offer_existence_check),
    }));

  const offers = db
    .prepare('SELECT * FROM offers ORDER BY created_at DESC, id ASC')
    .all()
    .map((o) => ({
      id: o.id,
      candidateId: o.candidate_id,
      candidateName: o.candidate_name,
      candidateEmail: o.candidate_email,
      companyId: o.company_id,
      companyName: o.company_name,
      hrName: o.hr_name,
      hrEmail: o.hr_email,
      role: o.role,
      location: o.location,
      ctc: o.ctc,
      fixedPay: o.fixed_pay,
      variablePay: o.variable_pay,
      joiningBonus: o.joining_bonus,
      issueDate: o.issue_date,
      expiryDate: o.expiry_date,
      verificationStatus: o.verification_status,
      candidateStatus: o.candidate_status,
      source: o.source,
      trustScore: o.trust_score,
      riskLevel: o.risk_level,
      duplicateOf: o.duplicate_of,
      fileName: o.file_name,
      documentHash: o.document_hash,
      consent: JSON.parse(o.consent_json),
      aiSignals: JSON.parse(o.ai_signals_json),
    }));

  const fraudCases = db
    .prepare('SELECT * FROM fraud_cases ORDER BY created_at DESC')
    .all()
    .map((f) => ({
      id: f.id,
      reportedBy: f.reported_by,
      entityType: f.entity_type,
      entityName: f.entity_name,
      identifier: f.identifier,
      offerId: f.offer_id,
      category: f.category,
      description: f.description,
      evidenceHash: f.evidence_hash,
      status: f.status,
      decisionReason: f.decision_reason,
      decidedBy: f.decided_by,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
      appeal: JSON.parse(f.appeal_json),
    }));

  const consentRequests = db
    .prepare('SELECT * FROM consent_requests ORDER BY created_at DESC')
    .all()
    .map((r) => ({
      id: r.id,
      offerId: r.offer_id,
      candidateId: r.candidate_id,
      requestingHrName: r.requesting_hr_name,
      requestingCompany: r.requesting_company,
      requestingEmail: r.requesting_email,
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at,
    }));

  const notifications = db
    .prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 40')
    .all()
    .map((n) => ({
      id: n.id,
      targetRole: n.target_role,
      title: n.title,
      message: n.message,
      timestamp: n.timestamp,
      read: Boolean(n.read),
      type: n.type,
    }));

  const ledger = db
    .prepare('SELECT * FROM audit_ledger ORDER BY block_index ASC')
    .all()
    .map((b) => ({
      index: b.block_index,
      timestamp: b.timestamp,
      actorName: b.actor_name,
      actorRole: b.actor_role,
      action: b.action,
      targetId: b.target_id,
      summary: b.summary,
      prevHash: b.prev_hash,
      blockHash: b.block_hash,
    }));

  // AI reviews (may not exist on first boot before schema migration)
  let aiReviews = [];
  try {
    aiReviews = db
      .prepare('SELECT * FROM ai_reviews ORDER BY created_at DESC')
      .all()
      .map((r) => {
        const stages = db
          .prepare('SELECT * FROM ai_review_stages WHERE review_id=? ORDER BY stage ASC')
          .all(r.id);
        return {
          id: r.id,
          offerId: r.offer_id,
          stage: r.stage,
          status: r.status,
          confidence: r.confidence,
          shortlistNote: r.shortlist_note,
          flags: JSON.parse(r.flags_json || '[]'),
          humanVerdict: r.human_verdict,
          humanNote: r.human_note,
          humanActor: r.human_actor,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          stages,
        };
      });
  } catch (_) { /* table not yet created */ }

  return {
    dbEngine: 'SQLite (node:sqlite)',
    dbPath: DB_PATH,
    users,
    companies,
    candidates,
    offers,
    fraudCases,
    consentRequests,
    notifications,
    ledger,
    aiReviews,
  };
}
