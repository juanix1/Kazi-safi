import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { Project, Milestone, PaymentTransaction } from "../models/Marketplace.js";

const router = Router();
const env = (key) => process.env[key] || "";
const isLive = () => env("MPESA_ENV") === "production";
const apiBase = () => isLive() ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke";
const digits = value => String(value || "").replace(/\D/g, "");
function normalizePhone(value) {
  let phone = digits(value);
  if (phone.startsWith("0")) phone = "254" + phone.slice(1);
  if (phone.startsWith("7") || phone.startsWith("1")) phone = "254" + phone;
  if (!/^254[17]\d{8}$/.test(phone)) throw new Error("Enter a valid Kenyan Safaricom number.");
  return phone;
}
function timestamp() {
  const d = new Date();
  return d.getFullYear().toString() + String(d.getMonth()+1).padStart(2,"0") + String(d.getDate()).padStart(2,"0") +
    String(d.getHours()).padStart(2,"0") + String(d.getMinutes()).padStart(2,"0") + String(d.getSeconds()).padStart(2,"0");
}
function password(ts) {
  const shortcode = env("MPESA_SHORTCODE"), passkey = env("MPESA_PASSKEY");
  if (!shortcode || !passkey) throw new Error("Safaricom shortcode or passkey is not configured.");
  return Buffer.from(shortcode + passkey + ts).toString("base64");
}
async function accessToken() {
  const key = env("MPESA_CONSUMER_KEY"), secret = env("MPESA_CONSUMER_SECRET");
  if (!key || !secret) throw new Error("Safaricom Daraja credentials are not configured.");
  const auth = Buffer.from(key + ":" + secret).toString("base64");
  const response = await fetch(apiBase() + "/oauth/v1/generate?grant_type=client_credentials", { headers: { Authorization: "Basic " + auth } });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("Could not authenticate with Safaricom Daraja.");
  return data.access_token;
}
async function querySafaricom(checkoutRequestId) {
  const ts = timestamp(), token = await accessToken();
  const response = await fetch(apiBase() + "/mpesa/stkpushquery/v1/query", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: env("MPESA_SHORTCODE"), Password: password(ts), Timestamp: ts,
      CheckoutRequestID: checkoutRequestId
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.errorMessage || "Safaricom payment status could not be checked.");
  return data;
}
function callbackItems(callback) {
  const items = callback?.Body?.stkCallback?.CallbackMetadata?.Item || [];
  return Object.fromEntries(items.map(item => [item.Name, item.Value]));
}
async function reconcile(checkoutRequestId, callback = null) {
  const tx = await PaymentTransaction.findOne({ checkoutRequestId, provider: "mpesa" });
  if (!tx) throw new Error("Payment record was not found.");
  if (callback) { tx.rawCallback = callback; await tx.save(); }
  const query = await querySafaricom(checkoutRequestId);
  if (query.ResultCode === undefined || query.ResultCode === null) return { status: "pending", custodyConfirmed: false };
  const resultCode = Number(query.ResultCode);
  if (resultCode !== 0) {
    tx.status = resultCode === 1032 ? "cancelled" : "failed";
    tx.resultCode = String(resultCode);
    tx.resultDescription = String(query.ResultDesc || query.ResultDescription || "Payment was not completed.");
    tx.rawCallback = callback || query;
    await tx.save();
    return { status: tx.status, custodyConfirmed: false };
  }
  const meta = callbackItems(callback);
  const receipt = String(meta.MpesaReceiptNumber || "");
  const paidAmount = Number(meta.Amount);
  const paidPhone = meta.PhoneNumber ? String(meta.PhoneNumber) : "";
  if (!receipt || paidAmount !== Number(tx.amount) || !paidPhone || normalizePhone(paidPhone) !== normalizePhone(tx.mpesaPhoneNumber)) {
    throw new Error("Safaricom confirmation did not match the recorded amount and phone. Payment remains under review.");
  }
  const duplicate = await PaymentTransaction.findOne({ receiptNumber: receipt, _id: { $ne: tx._id } });
  if (duplicate) throw new Error("This M-Pesa receipt has already been used.");
  tx.status = "succeeded";
  tx.resultCode = "0";
  tx.resultDescription = String(query.ResultDesc || "Payment verified by Safaricom.");
  tx.receiptNumber = receipt;
  tx.verifiedAt = new Date();
  tx.rawCallback = callback || query;
  await tx.save();

  const custodyEnabled = isLive() && env("MPESA_LIVE_PAYMENTS_ENABLED") === "true" && env("MPESA_CUSTODY_APPROVED") === "true";
  if (custodyEnabled) {
    const milestone = await Milestone.findOne({ _id: tx.milestone, project: tx.project });
    if (!milestone || Number(milestone.amount) !== Number(tx.amount)) throw new Error("Payment does not match the project milestone.");
    if (milestone.status === "unpaid") {
      milestone.status = "secured";
      await milestone.save();
    }
  }
  return { status: "succeeded", custodyConfirmed: custodyEnabled };
}

router.post("/mpesa/initiate", requireAuth, requireRole("client"), async (req, res, next) => {
  try {
    const live = isLive();
    if (live && (env("MPESA_LIVE_PAYMENTS_ENABLED") !== "true" || env("MPESA_CUSTODY_APPROVED") !== "true")) {
      return res.status(403).json({ success: false, message: "Live M-Pesa collections are disabled until safeguarded custody and compliance approval are complete." });
    }
    if (!live && env("MPESA_SANDBOX_ENABLED") !== "true") {
      return res.status(403).json({ success: false, message: "M-Pesa sandbox checkout has not been enabled." });
    }
    const milestone = await Milestone.findById(req.body.milestoneId);
    if (!milestone || milestone.status !== "unpaid") return res.status(409).json({ success: false, message: "This milestone is not awaiting payment." });
    const project = await Project.findById(milestone.project).populate("fundi", "_id");
    if (!project || project.client.toString() !== req.user._id.toString()) return res.status(403).json({ success: false, message: "You can only pay for your own project." });
    const earlier = await Milestone.findOne({ project: project._id, sequence: { $lt: milestone.sequence }, status: { $ne: "released" } });
    if (earlier) return res.status(409).json({ success: false, message: "Please complete the earlier milestone first." });
    const phone = normalizePhone(req.body.phone);
    const transaction = await PaymentTransaction.create({
      project: project._id, milestone: milestone._id, client: req.user._id, fundi: project.fundi?._id || project.fundi,
      amount: milestone.amount, provider: "mpesa", mpesaPhoneNumber: phone, status: "initiated"
    });
    const ts = timestamp(), token = await accessToken(), shortcode = env("MPESA_SHORTCODE");
    const callbackUrl = env("MPESA_CALLBACK_URL");
    if (!callbackUrl || !/^https:\/\//.test(callbackUrl)) throw new Error("MPESA_CALLBACK_URL must be a public HTTPS endpoint.");
    const response = await fetch(apiBase() + "/mpesa/stkpush/v1/processrequest", {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        BusinessShortCode: shortcode, Password: password(ts), Timestamp: ts,
        TransactionType: env("MPESA_TRANSACTION_TYPE") || "CustomerPayBillOnline",
        Amount: Math.round(milestone.amount), PartyA: phone, PartyB: shortcode, PhoneNumber: phone,
        CallBackURL: callbackUrl, AccountReference: "KS" + transaction._id.toString().slice(-12).toUpperCase(),
        TransactionDesc: ("Kazi Safi " + project.title).slice(0, 20)
      })
    });
    const result = await response.json();
    if (!response.ok || !result.CheckoutRequestID) {
      transaction.status = "failed";
      transaction.resultDescription = String(result.errorMessage || result.ResponseDescription || "Safaricom could not start the M-Pesa request.");
      transaction.rawCallback = result; await transaction.save();
      return res.status(502).json({ success: false, message: transaction.resultDescription });
    }
    transaction.checkoutRequestId = result.CheckoutRequestID;
    transaction.merchantRequestId = result.MerchantRequestID || "";
    transaction.status = "pending";
    await transaction.save();
    res.status(201).json({ success: true, checkoutRequestId: result.CheckoutRequestID, customerMessage: result.CustomerMessage || "Check your phone for the M-Pesa prompt." });
  } catch (error) { next(error); }
});

router.post("/mpesa/check-status", requireAuth, requireRole("client"), async (req, res, next) => {
  try {
    const checkoutRequestId = String(req.body.checkoutRequestId || "");
    const tx = await PaymentTransaction.findOne({ checkoutRequestId, client: req.user._id, provider: "mpesa" });
    if (!tx) return res.status(404).json({ success: false, message: "Payment record not found." });
    if (tx.status === "succeeded") {
      const custodyConfirmed = isLive() && env("MPESA_LIVE_PAYMENTS_ENABLED") === "true" && env("MPESA_CUSTODY_APPROVED") === "true";
      return res.json({ success: true, status: "succeeded", custodyConfirmed });
    }
    const result = await querySafaricom(checkoutRequestId);
    if (result.ResultCode === undefined || result.ResultCode === null) return res.json({ success: true, status: "pending", custodyConfirmed: false });
    if (Number(result.ResultCode) === 0 && tx.rawCallback) {
      const reconciled = await reconcile(checkoutRequestId, tx.rawCallback);
      return res.json({ success: true, status: reconciled.status, custodyConfirmed: reconciled.custodyConfirmed });
    }
    if (Number(result.ResultCode) !== 0) {
      tx.status = Number(result.ResultCode) === 1032 ? "cancelled" : "failed";
      tx.resultCode = String(result.ResultCode); tx.resultDescription = String(result.ResultDesc || "");
      await tx.save();
      return res.json({ success: true, status: tx.status, custodyConfirmed: false });
    }
    return res.json({ success: true, status: "pending", message: "Safaricom confirmed success; waiting for the verified callback receipt.", custodyConfirmed: false });
  } catch (error) { next(error); }
});

router.post("/mpesa/callback", async (req, res, next) => {
  try {
    const callback = req.body;
    const checkoutRequestId = String(callback?.Body?.stkCallback?.CheckoutRequestID || "");
    if (!checkoutRequestId) return res.status(400).json({ ResultCode: 1, ResultDesc: "Missing checkout request ID." });
    const result = await reconcile(checkoutRequestId, callback);
    res.json({ ResultCode: 0, ResultDesc: result.status === "succeeded" ? "Payment verified." : "Callback accepted; payment pending." });
  } catch (error) {
    console.error("M-Pesa callback reconciliation failed:", error.message);
    next(error);
  }
});

export default router;
