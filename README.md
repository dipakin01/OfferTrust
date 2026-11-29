# OfferTrust — Transparent & Verified Recruitment Offer Portal

Built for **PromptWars 2026 (Codex Monarch Community Hackathon)**.

OfferTrust solves recruitment offer fraud, altered salary claims, and opaque hiring processes through cryptographic SHA-256 document fingerprinting, consent-gated competing-offer checks, AI-assisted tamper/duplicate detection, and an evidence-backed fraud & blacklist governance workflow.

## Key Features
- **Candidate Portal**: Upload offer letters with client-side OCR metadata extraction & SHA-256 hashing, track lifecycle status (`Offered`, `Accepted`, `Declined`, `Withdrawn`, `Joined`), manage granular HR visibility consent toggles, approve/deny HR compensation requests, and compare offers side by side.
- **HR & Company Portal**: Organization KYB verification registry, issue cryptographically signed official Offer IDs, verify candidate-submitted letters, and run consent-gated competing-offer checks.
- **Offer Verification & Immutable Ledger**: Unique Offer IDs, multi-signal AI fraud & duplicate detector (catches altered CTC figures, duplicate document hashes, free-mail impersonation, and blacklisted entities), and a SHA-256 hash-chained audit trail with live integrity verification.
- **Transparency Analytics**: Verified compensation benchmarks by company and role with strict zero-PII privacy masking.
- **Blacklist & Fraud Governance**: Fraud reporting, evidence-hashed investigation queue before blacklisting, blacklist registry, and appeals/resolution tracking.

## Quick Start
```bash
npm install
npm run dev
```
