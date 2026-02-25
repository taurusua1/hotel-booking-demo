import { useEffect, useState } from 'react';

const API_BASE = "http://localhost:8787"; // will be updated when deployed

function App() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE}/health`)
      .then((res) => res.json())
      .then((data) => setHealth(data))
      .catch((err) => setHealth({ error: err.message }));
  }, []);

  return (
    <div>
      <h1>Hotel Booking Demo</h1>
      <p>API health: {health ? JSON.stringify(health) : 'loading...'}</p>
    </div>
  );
}

const [cc, setCc] = useState({
  name: "",
  cardNumber: "4242 4242 4242 4242",
  exp: "12/29",
  cvc: "123"
});

const [authState, setAuthState] = useState({
  state: "idle",
  message: "",
  data: null
});

async function twoStepCheckout() {
  setRedeemStatus({ state: "idle", message: "", data: null });
  setAuthState({ state: "loading", message: "Authorizing payment…", data: null });

  try {
    // 1) Authorize Gift Card up to total (partial allowed)
    const gcAuthResp = await fetch(`${API_BASE}/api/giftcards/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: giftCard.code.trim(),
        pin: giftCard.pin.trim(),
        currency: "USD",
        amount: pricing.total,
        reservationId
      })
    });
    const gcAuth = await gcAuthResp.json();
    if (!gcAuthResp.ok || !gcAuth.approved) {
      setAuthState({ state: "error", message: `Gift card authorization failed: ${gcAuth.reason || "NOT_APPROVED"}`, data: gcAuth });
      return;
    }

    // 2) If remainder due, authorize credit card
    let ccAuth = null;
    if (gcAuth.remainingAmountDue > 0.00001) {
      const ccAuthResp = await fetch(`${API_BASE}/api/cards/authorize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservationId,
          currency: "USD",
          amount: gcAuth.remainingAmountDue,
          cardNumber: cc.cardNumber,
          exp: cc.exp,
          cvc: cc.cvc,
          name: cc.name
        })
      });
      ccAuth = await ccAuthResp.json();
      if (!ccAuthResp.ok || !ccAuth.approved) {
        setAuthState({
          state: "error",
          message: `Credit card authorization failed: ${ccAuth.reason || "DECLINED"} (gift card hold remains in demo)`,
          data: { gcAuth, ccAuth }
        });
        return;
      }
    }

    setAuthState({
      state: "success",
      message: ccAuth
        ? `Authorized gift card (${money(gcAuth.amountApproved)}) + credit card (${money(ccAuth.amountApproved)}). Ready to capture.`
        : `Authorized gift card for the full amount (${money(gcAuth.amountApproved)}). Ready to capture.`,
      data: { gcAuth, ccAuth }
    });

    // 3) CAPTURE (in real life you might capture only after reservation confirmed)
    function Step3({
  giftCard,
  setGiftCard,
  validateGiftCard,
  gcStatus,
  authState,
  redeemStatus,
  total,
  reservationId,
  cc,
  setCc,
  twoStepCheckout
}) {
  return (
    <div>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>3) Payment (two-step)</h2>
      <p style={{ marginTop: 6, opacity: 0.85, lineHeight: 1.55 }}>
        We’ll <b>authorize</b> the gift card first (partial allowed), then authorize a mock credit card for any remaining
        balance. If both authorizations succeed, we <b>capture</b> and complete the payment.
      </p>

      <div style={{ marginTop: 12, padding: 14, borderRadius: 18, border: "1px solid rgba(255,255,255,.12)", background: "rgba(0,0,0,.18)" }}>
        <div style={{ fontWeight: 900, marginBottom: 10 }}>Gift card</div>

        <div style={{ display: "grid", gridTemplateColumns: "1.2fr .8fr", gap: 12 }}>
          <Field label="Gift card number">
            <input
              placeholder="ROSEWOOD-3333-4444"
              value={giftCard.code}
              onChange={(e) => setGiftCard((g) => ({ ...g, code: e.target.value }))}
              style={inputStyle}
            />
          </Field>
          <Field label="PIN (if required)">
            <input
              placeholder="7777"
              value={giftCard.pin}
              onChange={(e) => setGiftCard((g) => ({ ...g, pin: e.target.value }))}
              style={inputStyle}
            />
          </Field>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
          <button onClick={validateGiftCard} style={primaryButtonStyle(false)}>
            Validate
          </button>
          <div style={{ marginLeft: "auto", opacity: 0.75, fontSize: 12, alignSelf: "center" }}>
            Reservation:{" "}
            <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" }}>
              {reservationId}
            </span>
          </div>
        </div>

        <div style={{ marginTop: 12 }}>
          <StatusRow status={gcStatus} />
        </div>
      </div>

      <div style={{ marginTop: 12, padding: 14, borderRadius: 18, border: "1px solid rgba(255,255,255,.12)", background: "rgba(0,0,0,.18)" }}>
        <div style={{ fontWeight: 900, marginBottom: 10 }}>Credit card (mock, used only if gift card is insufficient)</div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Name on card">
            <input
              placeholder="Alex Johnson"
              value={cc.name}
              onChange={(e) => setCc((c) => ({ ...c, name: e.target.value }))}
              style={inputStyle}
            />
          </Field>
          <Field label="Card number (approved: 4242 4242 4242 4242)">
            <input
              value={cc.cardNumber}
              onChange={(e) => setCc((c) => ({ ...c, cardNumber: e.target.value }))}
              style={inputStyle}
            />
          </Field>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
          <Field label="Exp (MM/YY)">
            <input value={cc.exp} onChange={(e) => setCc((c) => ({ ...c, exp: e.target.value }))} style={inputStyle} />
          </Field>
          <Field label="CVC">
            <input value={cc.cvc} onChange={(e) => setCc((c) => ({ ...c, cvc: e.target.value }))} style={inputStyle} />
          </Field>
        </div>

        <div style={{ opacity: 0.75, fontSize: 12, marginTop: 10, lineHeight: 1.45 }}>
          Mock rule: cards starting with <b>4</b> or ending with <b>4242</b> authorize successfully. Others are declined.
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
        <button
          onClick={twoStepCheckout}
          disabled={gcStatus.state !== "success" || authState.state === "loading" || redeemStatus.state === "loading"}
          style={primaryButtonStyle(gcStatus.state !== "success" || authState.state === "loading" || redeemStatus.state === "loading")}
        >
          Authorize & Capture ({money(total)})
        </button>
      </div>

      <div style={{ marginTop: 12 }}>
        <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 8, opacity: 0.9 }}>Authorization status</div>
        <StatusRow status={authState} />
        <div style={{ height: 10 }} />
        <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 8, opacity: 0.9 }}>Capture result</div>
        <StatusRow status={redeemStatus} />
      </div>

      <div
        style={{
          marginTop: 14,
          padding: 14,
          borderRadius: 18,
          border: "1px solid rgba(255,255,255,.12)",
          background: "rgba(0,0,0,.18)",
          opacity: 0.9,
          lineHeight: 1.55,
          fontSize: 13
        }}
      >
        <div style={{ fontWeight: 900, marginBottom: 6 }}>Test gift cards</div>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li><b>BARCELO-1111-2222</b> PIN <b>1234</b> • Balance $300</li>
          <li><b>ROSEWOOD-3333-4444</b> PIN <b>7777</b> • Balance $850</li>
          <li><b>AMAN-5555-6666</b> PIN <b>0000</b> • Balance $1500</li>
        </ul>
      </div>
    </div>
  );
}

    // capture gift card
    const gcCapResp = await fetch(`${API_BASE}/api/giftcards/capture`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authId: gcAuth.authId })
    });
    const gcCap = await gcCapResp.json();
    if (!gcCapResp.ok || !gcCap.captured) {
      setRedeemStatus({ state: "error", message: `Gift card capture failed: ${gcCap.reason || "NOT_CAPTURED"}`, data: { gcAuth, ccAuth, gcCap } });
      return;
    }

    // capture cc if present
    let ccCap = null;
    if (ccAuth?.authId) {
      const ccCapResp = await fetch(`${API_BASE}/api/cards/capture`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ authId: ccAuth.authId })
      });
      ccCap = await ccCapResp.json();
      if (!ccCapResp.ok || !ccCap.captured) {
        setRedeemStatus({ state: "error", message: `Credit card capture failed: ${ccCap.reason || "NOT_CAPTURED"}`, data: { gcAuth, ccAuth, gcCap, ccCap } });
        return;
      }
    }

    setRedeemStatus({
      state: "success",
      message: ccCap
        ? `Captured ${money(gcCap.amountCaptured)} (gift card) + ${money(ccCap.amountCaptured)} (card •••• ${ccCap.last4}). Reservation paid.`
        : `Captured ${money(gcCap.amountCaptured)} (gift card). Reservation paid.`,
      data: { gcAuth, ccAuth, gcCap, ccCap }
    });
  } catch (e) {
    setAuthState({ state: "error", message: "Checkout failed (API unreachable?).", data: null });
  }
}

export default App;
