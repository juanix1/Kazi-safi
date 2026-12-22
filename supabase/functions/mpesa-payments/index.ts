import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("CLIENT_ORIGIN") || "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const env = (key: string) => Deno.env.get(key) || "";
const base = () => env("MPESA_ENV") === "production"
  ? "https://api.safaricom.co.ke"
  : "https://sandbox.safaricom.co.ke";
const digits = (value: string) => value.replace(/\D/g, "");
function normalizePhone(value: string) {
  let n = digits(value);
  if (n.startsWith("0")) n = "254" + n.slice(1);
  if (n.startsWith("7") || n.startsWith("1")) n = "254" + n;
  if (!/^254[17]\d{8}$/.test(n)) throw new Error("Enter a valid Kenyan Safaricom number.");
  return n;
}
function timestamp() {
  const d = new Date();
  return d.getFullYear().toString() +
    String(d.getMonth() + 1).padStart(2, "0") +
    String(d.getDate()).padStart(2, "0") +
    String(d.getHours()).padStart(2, "0") +
    String(d.getMinutes()).padStart(2, "0") +
    String(d.getSeconds()).padStart(2, "0");
}
async function accessToken() {
  const key = env("MPESA_CONSUMER_KEY"), secret = env("MPESA_CONSUMER_SECRET");
  if (!key || !secret) throw new Error("Safaricom Daraja credentials are not configured.");
  const auth = btoa(key + ":" + secret);
  const response = await fetch(base() + "/oauth/v1/generate?grant_type=client_credentials", {
    headers: { Authorization: "Basic " + auth }
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("Could not authenticate with Safaricom Daraja.");
  return data.access_token as string;
}
function password(ts: string) {
  const shortcode = env("MPESA_SHORTCODE"), passkey = env("MPESA_PASSKEY");
  if (!shortcode || !passkey) throw new Error("Safaricom shortcode or passkey is not configured.");
  return btoa(shortcode + passkey + ts);
}
const admin = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false }
});
async function querySafaricom(checkoutRequestId: string) {
  const ts = timestamp(), token = await accessToken();
  const response = await fetch(base() + "/mpesa/stkpushquery/v1/query", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: env("MPESA_SHORTCODE"),
      Password: password(ts),
      Timestamp: ts,
      CheckoutRequestID: checkoutRequestId
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.errorMessage || "Safaricom payment status could not be checked.");
  return data;
}
async function settleVerifiedPayment(db: ReturnType<typeof admin>, checkoutId: string, result: Record<string, unknown>) {
  const { data: tx, error } = await db.from("payment_transactions")
    .select("*").eq("order_tracking_id", checkoutId).eq("provider", "mpesa").maybeSingle();
  if (error || !tx) throw new Error("Payment record was not found.");
  const alreadyCompleted = tx.provider_status === "completed";
  const code = Number(result.ResultCode);
  if (alreadyCompleted && code !== 0) return tx;
  if (code !== 0) {
    await db.from("payment_transactions").update({
      provider_status: code === 1032 ? "cancelled" : "failed",
      provider_status_code: code, raw_status: result, updated_at: new Date().toISOString()
    }).eq("id", tx.id);
    return { ...tx, provider_status: code === 1032 ? "cancelled" : "failed" };
  }

  const receipt = String(result.MpesaReceiptNumber || tx.confirmation_code || ("CHECKOUT-" + checkoutId));
  const { data: existing } = await db.from("payment_transactions")
    .select("id").eq("confirmation_code", receipt).neq("id", tx.id).maybeSingle();
  if (existing) throw new Error("This M-Pesa receipt has already been used.");

  let updated = tx;
  if (!alreadyCompleted) {
    const { data, error: updateError } = await db.from("payment_transactions").update({
      provider_status: "completed", provider_status_code: 0,
      confirmation_code: receipt, provider_payment_method: "M-Pesa",
      raw_status: result, verified_at: new Date().toISOString(), updated_at: new Date().toISOString()
    }).eq("id", tx.id).select().single();
    if (updateError) throw updateError;
    updated = data;
  }

  const custodyApproved = env("MPESA_CUSTODY_APPROVED") === "true";
  const { data: paymentSetting } = await db.from("app_settings").select("value")
    .eq("key", "payments_enabled").maybeSingle();
  if (custodyApproved && paymentSetting?.value === "true") {
    const { data: milestone } = await db.from("milestones").select("id,project_id,amount,status")
      .eq("id", tx.milestone_id).single();
    const { data: project } = await db.from("projects").select("id,fundi_id")
      .eq("id", tx.project_id).single();
    if (!milestone || !project || milestone.amount !== tx.amount) throw new Error("Payment does not match the project milestone.");
    const { data: ledgerEntry } = await db.from("ledger").select("id")
      .eq("milestone_id", milestone.id).eq("type", "secured_in").maybeSingle();
    if (!ledgerEntry) {
      const { error: ledgerError } = await db.from("ledger").insert({
        milestone_id: milestone.id, project_id: project.id, fundi_id: project.fundi_id,
        type: "secured_in", gross: tx.amount, fee: 0, net: tx.amount
      });
      if (ledgerError) throw ledgerError;
    }
    await db.from("milestones").update({ status: "secured", updated_at: new Date().toISOString() })
      .eq("id", milestone.id).eq("status", "unpaid");
  }
  return { ...updated, custody_confirmed: custodyApproved && paymentSetting?.value === "true" };
}
async function verifyAndSettle(db: ReturnType<typeof admin>, checkoutId: string) {
  const result = await querySafaricom(checkoutId);
  if (Number(result.ResultCode) === 0 || result.ResultCode !== undefined) {
    return await settleVerifiedPayment(db, checkoutId, result);
  }
  return { provider_status: "pending" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const db = admin();
  const url = new URL(req.url);

  // Safaricom callback: never trust callback success alone; query Daraja before recording payment.
  if (url.searchParams.get("callback") === "1") {
    try {
      const body = await req.json();
      const callback = body?.Body?.stkCallback;
      const checkoutId = String(callback?.CheckoutRequestID || "");
      if (!checkoutId) return json({ ResultCode: 1, ResultDesc: "Missing checkout request ID" }, 400);
      const callbackItems = callback.CallbackMetadata?.Item || [];
      const receiptItem = callbackItems.find((item: { Name?: string }) => item.Name === "MpesaReceiptNumber");
      const result = await querySafaricom(checkoutId);
      if (result.ResultCode !== undefined) await settleVerifiedPayment(db, checkoutId, { ...result, MpesaReceiptNumber: receiptItem?.Value });
      return json({ ResultCode: 0, ResultDesc: "Accepted" });
    } catch (error) {
      console.error("M-Pesa callback reconciliation failed", error);
      return json({ ResultCode: 1, ResultDesc: "Callback reconciliation failed" }, 500);
    }
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Sign in before continuing." }, 401);
    const userClient = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: "Bearer " + jwt } },
      auth: { persistSession: false }
    });
    const { data: userData, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !userData.user) return json({ error: "Your session has expired. Sign in again." }, 401);

    const body = await req.json();
    if (body.action === "check-status") {
      const checkoutId = String(body.checkoutRequestId || "");
      const { data: tx } = await db.from("payment_transactions").select("id,client_id,provider_status,order_tracking_id")
        .eq("order_tracking_id", checkoutId).eq("provider", "mpesa").maybeSingle();
      if (!tx || tx.client_id !== userData.user.id) return json({ error: "Payment record not found." }, 404);
      if (tx.provider_status === "completed") {\n        const { data: liveSetting } = await db.from("app_settings").select("value").eq("key", "payments_enabled").maybeSingle();\n        return json({ status: "completed", custodyConfirmed: env("MPESA_CUSTODY_APPROVED") === "true" && liveSetting?.value === "true" });\n      }
      const result = await verifyAndSettle(db, checkoutId);
      return json({ status: result.provider_status === "completed" ? "completed" :
        result.provider_status === "failed" || result.provider_status === "cancelled" ? result.provider_status : "pending",
        custodyConfirmed: Boolean(result.custody_confirmed) });
    }

    if (body.action !== "initiate") return json({ error: "Unknown action" }, 400);
    const isLive = env("MPESA_ENV") === "production";
    const { data: sandboxSetting } = await db.from("app_settings").select("value")
      .eq("key", "mpesa_sandbox_enabled").maybeSingle();
    const { data: paymentsSetting } = await db.from("app_settings").select("value")
      .eq("key", "payments_enabled").maybeSingle();
    if (isLive && (paymentsSetting?.value !== "true" || env("MPESA_CUSTODY_APPROVED") !== "true")) {
      return json({ error: "Live M-Pesa collections are disabled until safeguarded-custody and compliance approval is complete." }, 403);
    }
    if (!isLive && sandboxSetting?.value !== "true") {
      return json({ error: "M-Pesa sandbox checkout has not been enabled by an administrator." }, 403);
    }

    const milestoneId = String(body.milestoneId || "");
    const { data: milestone } = await db.from("milestones").select("id,project_id,idx,amount,status")
      .eq("id", milestoneId).maybeSingle();
    if (!milestone || milestone.status !== "unpaid") return json({ error: "This milestone is not awaiting payment." }, 409);
    const { data: project } = await db.from("projects").select("id,client_id,title,fundi_id")
      .eq("id", milestone.project_id).maybeSingle();
    if (!project || project.client_id !== userData.user.id) return json({ error: "You can only pay for your own project." }, 403);
    const { data: earlier } = await db.from("milestones").select("id")
      .eq("project_id", milestone.project_id).lt("idx", milestone.idx).neq("status", "released").limit(1);
    if (earlier?.length) return json({ error: "Please complete the earlier milestone first." }, 409);

    const phone = normalizePhone(String(body.phone || ""));
    const ref = "KS" + crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
    const { data: inserted, error: insertError } = await db.from("payment_transactions").insert({
      project_id: project.id, milestone_id: milestone.id, client_id: userData.user.id,
      amount: milestone.amount, currency: "KES", provider: "mpesa",
      merchant_reference: ref, mpesa_phone_number: phone, provider_status: "initiated"
    }).select().single();
    if (insertError) throw insertError;

    const ts = timestamp(), token = await accessToken(), shortcode = env("MPESA_SHORTCODE");
    const callbackUrl = env("MPESA_CALLBACK_URL") || env("SUPABASE_URL") + "/functions/v1/mpesa-payments?callback=1";
    const response = await fetch(base() + "/mpesa/stkpush/v1/processrequest", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        BusinessShortCode: shortcode, Password: password(ts), Timestamp: ts,
        TransactionType: env("MPESA_TRANSACTION_TYPE") || "CustomerPayBillOnline",
        Amount: Math.round(milestone.amount), PartyA: phone, PartyB: shortcode,
        PhoneNumber: phone, CallBackURL: callbackUrl,
        AccountReference: ref, TransactionDesc: ("Kazi Safi " + project.title).slice(0, 20)
      })
    });
    const result = await response.json();
    if (!response.ok || !result.CheckoutRequestID) {
      await db.from("payment_transactions").update({ provider_status: "request_failed", raw_status: result })
        .eq("id", inserted.id);
      return json({ error: result.errorMessage || result.ResponseDescription || "Safaricom could not start the M-Pesa request." }, 502);
    }
    await db.from("payment_transactions").update({
      order_tracking_id: result.CheckoutRequestID, provider_status: "pending",
      raw_status: result, updated_at: new Date().toISOString()
    }).eq("id", inserted.id);
    return json({ checkoutRequestId: result.CheckoutRequestID, customerMessage: result.CustomerMessage || "Check your phone for the M-Pesa prompt." });
  } catch (error) {
    console.error("M-Pesa integration error", error);
    return json({ error: error instanceof Error ? error.message : "M-Pesa request failed." }, 500);
  }
});
