import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
const sandbox = (Deno.env.get("PESAPAL_ENV") || "sandbox") !== "production";
const base = sandbox ? "https://cybqa.pesapal.com/pesapalv3" : "https://pay.pesapal.com/v3";
const key = Deno.env.get("PESAPAL_CONSUMER_KEY") || "";
const secret = Deno.env.get("PESAPAL_CONSUMER_SECRET") || "";
const ipnId = Deno.env.get("PESAPAL_IPN_ID") || "";
const custodyApproved = Deno.env.get("PESAPAL_CUSTODY_APPROVED") === "true";

async function token() {
  if (!key || !secret) throw new Error("Pesapal credentials are not configured on the server.");
  const r = await fetch(base + "/api/Auth/RequestToken", {
    method: "POST", headers: { "Accept": "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ consumer_key: key, consumer_secret: secret })
  });
  const d = await r.json();
  if (!r.ok || !d.token) throw new Error("Pesapal authentication failed: " + (d.message || r.status));
  return d.token as string;
}
async function verifyPayment(trackingId: string) {
  const bearer = await token();
  const r = await fetch(base + "/api/Transactions/GetTransactionStatus?orderTrackingId=" + encodeURIComponent(trackingId), {
    headers: { "Accept": "application/json", "Content-Type": "application/json", "Authorization": "Bearer " + bearer }
  });
  const d = await r.json();
  if (!r.ok) throw new Error("Could not verify Pesapal transaction status.");
  return d;
}
async function reconcile(trackingId: string, merchantRef: string) {
  const { data: payment, error } = await admin.from("payment_transactions").select("*")
    .eq("merchant_reference", merchantRef).eq("order_tracking_id", trackingId).maybeSingle();
  if (error || !payment) throw new Error("Payment reference was not found.");
  const status = await verifyPayment(trackingId);
  const description = String(status.payment_status_description || status.status || "").toUpperCase();
  const amount = Number(status.amount);
  const currency = String(status.currency || "").toUpperCase();
  if (description === "COMPLETED" && amount === payment.amount && currency === "KES") {
    const patch: Record<string, unknown> = {
      provider_status: "completed",
      provider_status_code: Number.isFinite(Number(status.status_code)) ? Number(status.status_code) : null,
      confirmation_code: status.confirmation_code || null,
      provider_payment_method: status.payment_method || null,
      raw_status: status,
      verified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (custodyApproved) patch.custody_status = "partner_confirmed";
    const { error: updateError } = await admin.from("payment_transactions").update(patch).eq("id", payment.id);
    if (updateError) throw updateError;
    if (custodyApproved) {
      const { data: milestone } = await admin.from("milestones").select("id,project_id,amount,status").eq("id", payment.milestone_id).single();
      if (milestone && milestone.amount === payment.amount && milestone.status === "unpaid") {
        const { data: project } = await admin.from("projects").select("fundi_id").eq("id", payment.project_id).single();
        const { error: ledgerError } = await admin.from("ledger").insert({
          milestone_id: payment.milestone_id, project_id: payment.project_id, fundi_id: project?.fundi_id || null,
          type: "secured_in", gross: payment.amount, fee: 0, net: payment.amount, payout_status: "pending"
        });
        if (ledgerError && !String(ledgerError.message).includes("duplicate")) throw ledgerError;
        await admin.from("milestones").update({ status: "secured", updated_at: new Date().toISOString() }).eq("id", payment.milestone_id).eq("status", "unpaid");
      }
    }
    return { status: "completed", custody_confirmed: custodyApproved };
  }
  const normalized = description === "FAILED" || description === "INVALID" || description === "REVERSED" ? description.toLowerCase() : "pending";
  await admin.from("payment_transactions").update({
    provider_status: normalized, raw_status: status, updated_at: new Date().toISOString()
  }).eq("id", payment.id);
  return { status: normalized, custody_confirmed: false };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = new URL(req.url);
    if (req.method === "GET" && url.searchParams.get("callback") === "1" && url.searchParams.has("OrderTrackingId")) {
      const tracking = url.searchParams.get("OrderTrackingId")!;
      const reference = url.searchParams.get("OrderMerchantReference") || "";
      const result = await reconcile(tracking, reference);
      const { data: paymentRow } = await admin.from("payment_transactions").select("project_id")
        .eq("merchant_reference", reference).eq("order_tracking_id", tracking).maybeSingle();
      const origin = (Deno.env.get("APP_ORIGIN") || "https://kazi-safi-pi.vercel.app").replace(/\/$/, "");
      const destination = origin + "/#/payment-result?status=" + encodeURIComponent(result.status)
        + "&custody=" + (result.custody_confirmed ? "confirmed" : "not_confirmed")
        + (paymentRow?.project_id ? "&project=" + encodeURIComponent(paymentRow.project_id) : "");
      return Response.redirect(destination, 302);
    }
    if (req.method === "GET" || req.method === "POST") {
      const params = req.method === "GET" ? url.searchParams : new URLSearchParams(await req.text());
      const tracking = params.get("OrderTrackingId") || params.get("orderTrackingId") || params.get("pesapal_transaction_tracking_id");
      const reference = params.get("OrderMerchantReference") || params.get("orderMerchantReference") || params.get("pesapal_merchant_reference");
      if (tracking && reference) {
        const result = await reconcile(tracking, reference);
        return json({ orderNotificationType: "IPNCHANGE", orderTrackingId: tracking, orderMerchantReference: reference, status: 200, payment: result });
      }
      return json({ error: "Unsupported notification" }, 400);
    }
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const body = await req.json();
    if (body.action === "status") {
      const tracking = String(body.orderTrackingId || "");
      const reference = String(body.merchantReference || "");
      if (!tracking || !reference) return json({ error: "Missing payment reference" }, 400);
      return json(await reconcile(tracking, reference));
    }
    if (!["create-order", "register-ipn"].includes(body.action)) return json({ error: "Unknown action" }, 400);
    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Sign in before continuing." }, 401);
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: "Bearer " + jwt } }, auth: { persistSession: false } });
    const { data: userData, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !userData.user) return json({ error: "Your session has expired. Sign in again." }, 401);

    if (!key || !secret) return json({ error: "Pesapal sandbox credentials are not configured yet." }, 503);

    if (body.action === "register-ipn") {
      const { data: actor } = await admin.from("profiles").select("role").eq("id", userData.user.id).maybeSingle();
      if (!actor || actor.role !== "admin") return json({ error: "Only an administrator can register the payment notification URL." }, 403);
      const bearer = await token();
      const ipnUrl = Deno.env.get("PESAPAL_IPN_URL") || supabaseUrl + "/functions/v1/pesapal-payments";
      const response = await fetch(base + "/api/URLSetup/RegisterIPN", {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json", "Authorization": "Bearer " + bearer },
        body: JSON.stringify({ url: ipnUrl, ipn_notification_type: "GET" })
      });
      const result = await response.json();
      if (!response.ok || !result.ipn_id) return json({ error: result.message || "Pesapal could not register the notification URL." }, 502);
      const { error: saveError } = await admin.from("app_settings").upsert(
        { key: "pesapal_ipn_id", value: String(result.ipn_id) }, { onConflict: "key" }
      );
      if (saveError) throw saveError;
      return json({ registered: true, url: ipnUrl, ipnId: result.ipn_id });
    }

    const { data: ipnSetting } = await admin.from("app_settings").select("value").eq("key", "pesapal_ipn_id").maybeSingle();
    const activeIpnId = ipnId || ipnSetting?.value || "";
    if (!activeIpnId) return json({ error: "Pesapal notification URL has not been registered. Ask an administrator to register it first." }, 503);

    const { data: sandboxSetting } = await admin.from("app_settings").select("value").eq("key", "pesapal_sandbox_enabled").maybeSingle();
    const { data: paymentsSetting } = await admin.from("app_settings").select("value").eq("key", "payments_enabled").maybeSingle();
    if (sandbox && sandboxSetting?.value !== "true") {
      return json({ error: "Sandbox checkout is disabled for this beta. An administrator must explicitly enable sandbox testing." }, 403);
    }
    if (!sandbox && (paymentsSetting?.value !== "true" || !custodyApproved)) {
      return json({ error: "Live payments are disabled until Kazi Safi's payment and safeguarded-custody arrangements are formally approved." }, 403);
    }

    const milestoneId = String(body.milestoneId || "");
    const { data: milestone, error: milestoneError } = await admin.from("milestones").select("id,project_id,idx,amount,status").eq("id", milestoneId).single();
    if (milestoneError || !milestone) return json({ error: "Milestone not found." }, 404);
    const { data: project, error: projectError } = await admin.from("projects").select("id,client_id,fundi_id,title").eq("id", milestone.project_id).single();
    if (projectError || !project || project.client_id !== userData.user.id) return json({ error: "You can only pay for your own project." }, 403);
    if (milestone.status !== "unpaid") return json({ error: "This milestone is not awaiting payment." }, 409);
    const { data: earlier } = await admin.from("milestones").select("id").eq("project_id", milestone.project_id).lt("idx", milestone.idx).neq("status", "released").limit(1);
    if (earlier?.length) return json({ error: "Please complete the earlier milestone first." }, 409);
    const ref = "KS-" + crypto.randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase();
    const { data: profile } = await admin.from("profiles").select("full_name").eq("id", userData.user.id).single();
    const { data: privateInfo } = await admin.from("user_private").select("phone").eq("id", userData.user.id).maybeSingle();
    const callback = (Deno.env.get("PAYMENT_CALLBACK_URL") || supabaseUrl + "/functions/v1/pesapal-payments?callback=1");
    const { data: inserted, error: insertError } = await admin.from("payment_transactions").insert({
      project_id: project.id, milestone_id: milestone.id, client_id: userData.user.id,
      amount: milestone.amount, merchant_reference: ref, provider_status: "initiated"
    }).select().single();
    if (insertError) throw insertError;
    const bearer = await token();
    const order = {
      id: ref, currency: "KES", amount: milestone.amount,
      description: "Kazi Safi - " + String(project.title || "Project milestone").slice(0, 80),
      callback_url: callback, notification_id: activeIpnId,
      billing_address: {
        email_address: userData.user.email || "customer@kazisafi.co.ke",
        phone_number: privateInfo?.phone || null,
        country_code: "KE", first_name: String(profile?.full_name || "Kazi Safi Client").split(" ")[0],
        last_name: String(profile?.full_name || "").split(" ").slice(1).join(" ") || "Client",
        line_1: "Kenya", city: "Nairobi", state: "Nairobi", postal_code: "00100"
      }
    };
    const response = await fetch(base + "/api/Transactions/SubmitOrderRequest", {
      method: "POST", headers: { "Accept": "application/json", "Content-Type": "application/json", "Authorization": "Bearer " + bearer },
      body: JSON.stringify(order)
    });
    const result = await response.json();
    if (!response.ok || !result.redirect_url || !result.order_tracking_id) {
      await admin.from("payment_transactions").update({ provider_status: "request_failed", raw_status: result }).eq("id", inserted.id);
      return json({ error: result.message || "Pesapal could not create the checkout request." }, 502);
    }
    await admin.from("payment_transactions").update({
      order_tracking_id: result.order_tracking_id, payment_url: result.redirect_url,
      provider_status: "pending", raw_status: result, updated_at: new Date().toISOString()
    }).eq("id", inserted.id);
    return json({ redirectUrl: result.redirect_url, orderTrackingId: result.order_tracking_id, merchantReference: ref });
  } catch (error) {
    console.error("Pesapal integration error", error);
    return json({ error: error instanceof Error ? error.message : "Payment request failed." }, 500);
  }
});