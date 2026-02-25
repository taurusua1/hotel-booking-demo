import express from "express";
import cors from "cors";
import crypto from "crypto";

const app = express();
app.use(cors());
app.use(express.json());

/**
 * Demo Gift Card vault (in-memory).
 */
const cards = new Map([
  ["BARCELO-1111-2222", { pin: "1234", balance: 300.0, currency: "USD", active: true }],
  ["ROSEWOOD-3333-4444", { pin: "7777", balance: 850.0, currency: "USD", active: true }],
  ["AMAN-5555-6666", { pin: "0000", balance: 1500.0, currency: "USD", active: true }],
  ["EXPIRED-9999-0000", { pin: "1111", balance: 120.0, currency: "USD", active: false }]
]);

/**
 * Holds (authorizations) for Gift Cards and Credit Cards
 * In production: store in DB + idempotency keys + expiry/void logic.
 */
const giftCardAuths = new Map(); // authId -> { code, amount, currency, reservationId, status, createdAt }
const ccAuths = new Map();       // authId -> { amount, currency, reservationId, status, last4, createdAt }

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const id = (prefix) => `${prefix}_${crypto.randomUUID()}`;

function mask(code) {
  if (!code || code.length < 8) return "****";
  return `${code.slice(0, 3)}••••${code.slice(-4)}`;
}

app.get("/health", (req, res) => res.json({ ok: true }));

/**
 * Validate Gift Card
 * POST /api/giftcards/validate
 */
app.post("/api/giftcards/validate", (req, res) => {
  const { code, pin, currency = "USD" } = req.body || {};
  if (!code) return res.status(400).json({ valid: false, reason: "MISSING_CODE" });

  const card = cards.get(code);
  if (!card) return res.json({ valid: false, reason: "NOT_FOUND" });
  if (!card.active) return res.json({ valid: false, reason: "INACTIVE_OR_EXPIRED", maskedCode: mask(code) });
  if (card.currency !== currency) return res.json({ valid: false, reason: "CURRENCY_MISMATCH", maskedCode: mask(code) });

  if (card.pin && String(pin || "") !== String(card.pin)) {
    return res.json({ valid: false, reason: "INVALID_PIN", maskedCode: mask(code) });
  }

  return res.json({
    valid: true,
    maskedCode: mask(code),
    balance: round2(card.balance),
    currency: card.currency
  });
});

/**
 * AUTHORIZE (HOLD) Gift Card
 * POST /api/giftcards/authorize
 * body: { code, pin?, amount, currency?, reservationId }
 *
 * - approves up to balance (partial auth allowed)
 * - does NOT deduct balance yet, only creates a hold record
 */
app.post("/api/giftcards/authorize", (req, res) => {
  const { code, pin, amount, currency = "USD", reservationId } = req.body || {};
  if (!reservationId) return res.status(400).json({ approved: false, reason: "MISSING_RESERVATION_ID" });
  if (!code) return res.status(400).json({ approved: false, reason: "MISSING_CODE" });

  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ approved: false, reason: "INVALID_AMOUNT" });

  const card = cards.get(code);
  if (!card) return res.json({ approved: false, reason: "NOT_FOUND" });
  if (!card.active) return res.json({ approved: false, reason: "INACTIVE_OR_EXPIRED", maskedCode: mask(code) });
  if (card.currency !== currency) return res.json({ approved: false, reason: "CURRENCY_MISMATCH", maskedCode: mask(code) });
  if (card.pin && String(pin || "") !== String(card.pin)) {
    return res.json({ approved: false, reason: "INVALID_PIN", maskedCode: mask(code) });
  }

  const amountApproved = round2(Math.min(card.balance, amt));
  if (amountApproved <= 0) return res.json({ approved: false, reason: "INSUFFICIENT_FUNDS", maskedCode: mask(code) });

  const authId = id("gcauth");
  giftCardAuths.set(authId, {
    authId,
    code,
    amount: amountApproved,
    currency,
    reservationId,
    status: "AUTHORIZED",
    createdAt: Date.now()
  });

  return res.json({
    approved: true,
    authId,
    maskedCode: mask(code),
    currency,
    amountRequested: round2(amt),
    amountApproved,
    // what remains for another tender (credit card)
    remainingAmountDue: round2(Math.max(0, amt - amountApproved))
  });
});

/**
 * CAPTURE Gift Card authorization
 * POST /api/giftcards/capture
 * body: { authId }
 *
 * - deducts balance now
 */
app.post("/api/giftcards/capture", (req, res) => {
  const { authId } = req.body || {};
  if (!authId) return res.status(400).json({ captured: false, reason: "MISSING_AUTH_ID" });

  const auth = giftCardAuths.get(authId);
  if (!auth) return res.json({ captured: false, reason: "AUTH_NOT_FOUND" });
  if (auth.status !== "AUTHORIZED") return res.json({ captured: false, reason: "AUTH_NOT_CAPTURABLE", status: auth.status });

  const card = cards.get(auth.code);
  if (!card) return res.json({ captured: false, reason: "CARD_NOT_FOUND" });

  // In a real system: ensure holds reduce available balance; here we re-check balance at capture time.
  if (card.balance < auth.amount) return res.json({ captured: false, reason: "INSUFFICIENT_FUNDS_AT_CAPTURE" });

  card.balance = round2(card.balance - auth.amount);
  auth.status = "CAPTURED";
  giftCardAuths.set(authId, auth);

  return res.json({
    captured: true,
    authId,
    reservationId: auth.reservationId,
    amountCaptured: round2(auth.amount),
    remainingBalance: round2(card.balance),
    maskedCode: mask(auth.code),
    currency: auth.currency
  });
});

/**
 * Mock Credit Card AUTHORIZE
 * POST /api/cards/authorize
 * body: { amount, currency?, reservationId, cardNumber, exp, cvc, name }
 *
 * Rules:
 * - approve if cardNumber starts with "4" (Visa-like) OR ends with "4242"
 * - decline otherwise
 */
app.post("/api/cards/authorize", (req, res) => {
  const { amount, currency = "USD", reservationId, cardNumber } = req.body || {};
  if (!reservationId) return res.status(400).json({ approved: false, reason: "MISSING_RESERVATION_ID" });

  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ approved: false, reason: "INVALID_AMOUNT" });

  const num = String(cardNumber || "").replace(/\s+/g, "");
  const ok = num.startsWith("4") || num.endsWith("4242");
  if (!ok) return res.json({ approved: false, reason: "DECLINED" });

  const authId = id("ccauth");
  const last4 = num.slice(-4);

  ccAuths.set(authId, {
    authId,
    amount: round2(amt),
    currency,
    reservationId,
    status: "AUTHORIZED",
    last4,
    createdAt: Date.now()
  });

  return res.json({ approved: true, authId, last4, currency, amountApproved: round2(amt) });
});

/**
 * Mock Credit Card CAPTURE
 * POST /api/cards/capture
 * body: { authId }
 */
app.post("/api/cards/capture", (req, res) => {
  const { authId } = req.body || {};
  if (!authId) return res.status(400).json({ captured: false, reason: "MISSING_AUTH_ID" });

  const auth = ccAuths.get(authId);
  if (!auth) return res.json({ captured: false, reason: "AUTH_NOT_FOUND" });
  if (auth.status !== "AUTHORIZED") return res.json({ captured: false, reason: "AUTH_NOT_CAPTURABLE", status: auth.status });

  auth.status = "CAPTURED";
  ccAuths.set(authId, auth);

  return res.json({
    captured: true,
    authId,
    reservationId: auth.reservationId,
    amountCaptured: round2(auth.amount),
    currency: auth.currency,
    last4: auth.last4
  });
});

const PORT = process.env.PORT || 8787;
app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
  console.log("Test gift cards:");
  console.log("  BARCELO-1111-2222 / PIN 1234 (USD $300)");
  console.log("  ROSEWOOD-3333-4444 / PIN 7777 (USD $850)");
  console.log("  AMAN-5555-6666 / PIN 0000 (USD $1500)");
  console.log("Mock credit card:");
  console.log('  Use card "4242 4242 4242 4242" (approved). Any other non-4* card -> declined.');
});