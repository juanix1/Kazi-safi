/* Fundi Chap Chap: the real app. Talks to Supabase (see backend/schema.sql). */
(function () {
"use strict";

/* ================= basics ================= */
const CFG = window.KS_CONFIG || {};
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ksh = n => "KSh " + Number(Math.round(n || 0)).toLocaleString("en-KE");
const fmtT = ts => new Date(ts).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtD = d => d ? new Date(d + "T00:00:00").toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }) : "";
const initials = n => String(n || "?").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function lsGet(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
let toastT;
function toast(m) { const t = $("toast"); t.textContent = m; t.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = "none", 3500); }

const AREAS = ["Kikuyu", "Kahawa", "Githurai", "Kasarani", "Ruaka", "Ruiru", "Juja", "Thika Road", "Ngong Road", "Karen", "Langata", "Rongai", "Embakasi", "Kitengela", "Syokimau", "Westlands", "Kilimani", "Lavington", "Kileleshwa", "Eastlands", "Mombasa Road", "Limuru Road"];
const CATS = [
  "Beds", "Bedside tables", "Headboards", "Wardrobes", "Walk-in closets", "Chest of drawers",
  "Sofas", "L-shaped sofas", " sofa repair and re-upholstery", "Dining tables", "Dining sets",
  "Coffee tables", "Console tables", "Side tables", "TV stands and wall units", "Bookshelves",
  "Study desks", "Office desks", "Office chairs", "Reception desks", "Cabinets and cupboards",
  "Kitchen cabinets", "Kitchen islands", "Pantry shelves", "Shoe racks", "Display shelves",
  "Outdoor and patio furniture", "Garden benches", "Doors", "Windows", "Wooden partitions",
  "Wood carving and décor", "Furniture repairs", "Furniture polishing and refinishing",
  "Custom furniture", "Other — describe your item"
];
const BASE = {
  "Beds": 25000, "Bedside tables": 6500, "Headboards": 12000, "Wardrobes": 35000,
  "Walk-in closets": 85000, "Chest of drawers": 18000, "Sofas": 45000, "L-shaped sofas": 65000,
  "Sofa repair and re-upholstery": 18000, "Dining tables": 22000, "Dining sets": 55000,
  "Coffee tables": 12000, "Console tables": 14000, "Side tables": 7000, "TV stands and wall units": 24000,
  "Bookshelves": 18000, "Study desks": 16000, "Office desks": 22000, "Office chairs": 9000,
  "Reception desks": 35000, "Cabinets and cupboards": 25000, "Kitchen cabinets": 65000,
  "Kitchen islands": 45000, "Pantry shelves": 14000, "Shoe racks": 9000, "Display shelves": 12000,
  "Outdoor and patio furniture": 25000, "Garden benches": 12000, "Doors": 18000, "Windows": 18000,
  "Wooden partitions": 30000, "Wood carving and décor": 12000, "Furniture repairs": 8000,
  "Furniture polishing and refinishing": 10000, "Custom furniture": 25000
};
const MS_LABEL = { unpaid: "Awaiting payment", secured: "Funds secured", working: "Work in progress", delivered: "Delivered, waiting for client", disputed: "Dispute open", released: "Released", refunded: "Refunded" };

/* ================= language and theme ================= */
const SW = {
  "Home": "Mwanzo", "Fundis": "Mafundi", "Rules": "Sheria", "Log in": "Ingia", "Sign up": "Jisajili", "Log out": "Toka",
  "Post a job": "Weka kazi", "My projects": "Kazi zangu", "My jobs": "Kazi zangu", "Job board": "Kazi zilizopo", "Messages": "Ujumbe", "Profile": "Wasifu", "Admin": "Msimamizi",
  "Hire a skilled furniture fundi without the stress. Chat, pay and approve right here. The money is only released when you say the job is good.": "Ajiri fundi mwenye ujuzi bila wasiwasi. Ongea, lipa na idhinisha hapa hapa. Pesa inatolewa tu wakati wewe unasema kazi ni nzuri.",
  "Post your project": "Weka kazi yako", "Find a fundi": "Tafuta fundi", "Find jobs": "Tafuta kazi", "I'm a fundi": "Mimi ni fundi",
  "How Kazi Safi protects you": "Jinsi Kazi Safi inavyokulinda",
  "Both sides are covered. No more chasing deposits or arguing about finished work.": "Pande zote mbili zinalindwa. Hakuna kufukuzana na malipo.",
  "Agree": "Kubaliana", "Chat in the app and agree the price and what will be delivered.": "Ongeeni kwenye app mkubaliane bei na kazi itakayofanywa.",
  "Pay safely": "Lipa salama", "The client pays into Kazi Safi. The fundi sees 'Funds secured' and starts.": "Mteja analipa Kazi Safi. Fundi anaona 'Pesa zimehifadhiwa' na kuanza.",
  "Work and photos": "Kazi na picha", "The fundi posts progress photos at every milestone.": "Fundi anaweka picha za maendeleo kila hatua.",
  "Client verifies": "Mteja anakagua", "Happy? Approve it. Not happy? Raise a dispute.": "Umeridhika? Idhinisha. Hujaridhika? Fungua mgogoro.",
  "Money released": "Pesa inatolewa", "The fundi is paid. Kazi safi!": "Fundi analipwa. Kazi safi!",
  "Find a fundi you can trust": "Tafuta fundi unayemwamini", "Log in to your account": "Ingia kwenye akaunti yako", "Create your account": "Fungua akaunti",
  "Email": "Barua pepe", "Password": "Nenosiri", "Full name": "Jina kamili", "Your area": "Eneo lako", "Phone number": "Namba ya simu",
  "Post project": "Weka kazi", "Send quote": "Tuma bei", "Hire safely": "Ajiri kwa usalama", "View profile": "Angalia wasifu", "Message": "Ujumbe",
  "Send": "Tuma", "Save": "Hifadhi", "Cancel": "Ghairi", "Verified": "Amethibitishwa",
  "Approve and release money": "Kazi imeisha? Idhinisha na toa pesa", "Raise dispute": "Fungua mgogoro", "Start work": "Anza kazi", "Mark as delivered": "Weka kuwa imewasilishwa",
  "Awaiting payment": "Inasubiri malipo", "Funds secured": "Pesa zimehifadhiwa", "Work in progress": "Kazi inaendelea", "Delivered, waiting for client": "Imewasilishwa, inasubiri mteja",
  "Dispute open": "Mgogoro umefunguliwa", "Released": "Imetolewa", "Refunded": "Imerudishwa", "Completed": "Imekamilika", "Cancelled": "Imeghairiwa", "Open for quotes": "Inapokea bei",
  "Rules and regulations": "Sheria na masharti",
  "Test mode: payments are simulated. No real money is held or moved yet.": "Hali ya majaribio: malipo ni ya kuigiza. Hakuna pesa halisi inayoshikiliwa au kuhamishwa bado."
};
const LANG = {
  en: { name:"English", dir:"ltr" },
  sw: { name:"Kiswahili", dir:"ltr" },
  so: { name:"Somali", dir:"ltr" },
  ar: { name:"العربية", dir:"rtl" },
  am: { name:"አማርኛ", dir:"ltr" }
};
const TRANSLATIONS = {
 sw: SW,
 so: {
  "Home":"Hoyga","Fundis":"Farsamayaqaanno","Rules":"Xeerarka","Log in":"Gal","Sign up":"Isdiiwaangeli","Log out":"Ka bax",
  "Post a job":"Shaqo dheji","My projects":"Mashaariicdayda","My jobs":"Shaqooyinkayga","Job board":"Shaqooyinka","Messages":"Farriimaha","Profile":"Astaanta","Admin":"Maamule",
  "Find a fundi":"Raadi farsamayaqaan","Find jobs":"Raadi shaqooyin","I'm a fundi":"Waxaan ahay farsamayaqaan",
  "Create your account":"Samee akoonkaaga","Log in to your account":"Gal akoonkaaga","Email":" iimayl","Password":"Furaha sirta","Full name":"Magaca oo buuxa","Your area":"Aaggaaga","Phone number":"Lambarka telefoonka",
  "Send":"Dir","Save":"Kaydi","Cancel":"Jooji","Verified":"La xaqiijiyey"
 },
 ar: {
  "Home":"الرئيسية","Fundis":"الحرفيون","Rules":"القواعد","Log in":"تسجيل الدخول","Sign up":"إنشاء حساب","Log out":"تسجيل الخروج",
  "Post a job":"انشر عملاً","My projects":"مشاريعي","My jobs":"أعمالي","Job board":"لوحة الوظائف","Messages":"الرسائل","Profile":"الملف الشخصي","Admin":"الإدارة",
  "Find a fundi":"ابحث عن حرفي","Find jobs":"ابحث عن أعمال","I'm a fundi":"أنا حرفي",
  "Create your account":"أنشئ حسابك","Log in to your account":"سجّل الدخول إلى حسابك","Email":"البريد الإلكتروني","Password":"كلمة المرور","Full name":"الاسم الكامل","Your area":"منطقتك","Phone number":"رقم الهاتف",
  "Send":"إرسال","Save":"حفظ","Cancel":"إلغاء","Verified":"تم التحقق"
 },
 am: {
  "Home":"መነሻ","Fundis":"ባለሙያዎች","Rules":"ደንቦች","Log in":"ግባ","Sign up":"ይመዝገቡ","Log out":"ውጣ",
  "Post a job":"ሥራ ይለጥፉ","My projects":"ፕሮጀክቶቼ","My jobs":"ሥራዎቼ","Job board":"የሥራ ማስታወቂያ","Messages":"መልዕክቶች","Profile":"መገለጫ","Admin":"አስተዳዳሪ",
  "Find a fundi":"ባለሙያ ይፈልጉ","Find jobs":"ሥራ ይፈልጉ","I'm a fundi":"እኔ ባለሙያ ነኝ",
  "Create your account":"መለያዎን ይፍጠሩ","Log in to your account":"ወደ መለያዎ ይግቡ","Email":"ኢሜይል","Password":"የይለፍ ቃል","Full name":"ሙሉ ስም","Your area":"አካባቢዎ","Phone number":"ስልክ ቁጥር",
  "Send":"ላክ","Save":"አስቀምጥ","Cancel":"ሰርዝ","Verified":"ተረጋግጧል"
 }
};
let lang = lsGet("ks_lang", "en");
if (!LANG[lang]) lang = "en";
const t = s => { const translated = window.FCC_I18N && window.FCC_I18N.translate(s, lang); return translated && translated !== s ? translated : (TRANSLATIONS[lang] && TRANSLATIONS[lang][s]) || s; };
let theme = lsGet("ks_theme", (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light");
function applyTheme() { document.documentElement.setAttribute("data-theme", theme); $("themeBtn").textContent = theme === "dark" ? "Light" : "Dark"; }
function applyLangBtn() { document.documentElement.lang = lang; document.documentElement.dir = LANG[lang].dir; const el = $("langSelect"); if (el) el.value = lang; }

/* ================= state ================= */
let sb = null, session = null, me = null, myFundi = null, myAgent = null;
let settings = { demo: false, fee: 7 };
let renderId = 0, keepScroll = false, afterRender = null, pollTimer = null, chan = null;

async function loadSupabaseSdk() {
  if (window.supabase) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load the legacy Supabase SDK."));
    document.head.appendChild(script);
  });
}

const configured = () => CFG.DATA_PROVIDER === "mongodb"
  ? Boolean(CFG.API_BASE_URL)
  : !!(CFG.SUPABASE_URL && /^https:\/\//.test(CFG.SUPABASE_URL) && CFG.SUPABASE_ANON_KEY && !/PASTE/i.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY));
async function db(p) { const r = await p; if (r.error) throw r.error; return r.data; }
async function rpc(name, args) { const r = await sb.rpc(name, args || {}); if (r.error) throw r.error; return r.data; }
const niceErr = e => (e && (e.message || e.error_description)) || String(e);

async function loadMe() {
  if (!session) { me = null; myFundi = null; myAgent = null; return; }
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    const result = await window.KS_API.get("/profile/me");
    const p = result.profile || {};
    me = { ...p, id: p.id, full_name: p.fullName, avatar_path: p.avatarUrl, mpesa_number: p.mpesaPhone };
    myFundi = p.fundi ? { ...p.fundi, specialities: p.fundi.skills || [], years_experience: p.fundi.experienceYears || 0, status: p.fundi.verificationStatus } : null;
    myAgent = p.agent ? { ...p.agent, user_id: p.id, active: Boolean(p.agent.active) } : null; return;
  }
  const p = await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
  me = p.data || null; myFundi = null; myAgent = null;
  if (me && me.role === "fundi") { const f = await sb.from("fundi_profiles").select("*").eq("id", me.id).maybeSingle(); myFundi = f.data || null; }
  if (me) { const a = await sb.from("field_agents").select("*").eq("user_id", me.id).maybeSingle(); myAgent = a.data || null; }
}
async function loadSettings() {
  try {
    const rows = await db(sb.from("app_settings").select("*"));
    rows.forEach(r => { if (r.key === "demo_payments") settings.demo = r.value === "true"; if (r.key === "fee_percent") settings.fee = Number(r.value) || 7; });
  } catch (e) { /* keep defaults (demo mode) */ }
}

/* ================= routing ================= */
function route() {
  const h = location.hash.replace(/^#\/?/, "");
  const [path, qs] = h.split("?");
  const parts = path.split("/").filter(Boolean);
  return { name: parts[0] || "home", id: parts[1] || "", query: new URLSearchParams(qs || "") };
}
const page = inner => '<div class="wrap page">' + inner + "</div>";
function loginPrompt(msg) {
  const next = encodeURIComponent(location.hash.replace(/^#/, "") || "/");
  return page(`<div class="panel"><h2>${t("Log in")}</h2><p class="sub">${esc(msg || "Please log in to continue.")}</p>
    <a class="btn btn-green" href="#/login?next=${next}">${t("Log in")}</a> <a class="btn btn-ghost" href="#/signup">${t("Sign up")}</a></div>`);
}
function noProfile() {
  return page(`<div class="warnbox">Your account is signed in but your profile was not found. Please log out and sign up again, or contact support.</div><a class="btn btn-ghost" href="#/logout">${t("Log out")}</a>`);
}

function navItems() {
  const it = [["#/", t("Home")], ["#/fundis", t("Fundis")]];
  if (!session) { it.push(["#/rules", t("Rules")], ["#/privacy", "Privacy"], ["#/help", "Help Centre"], ["#/login", t("Log in")], ["#/signup", t("Sign up")]); return it; }
  it.push(["#/notifications", "Notifications"]);
  if (me && me.role === "client" && !(myAgent && myAgent.active)) it.push(["#/post", t("Post a job")], ["#/projects", t("My projects")]);
  if (me && me.role === "fundi") it.push(["#/jobs", t("Job board")], ["#/projects", t("My jobs")]);
  if (me && me.role === "admin") it.push(["#/admin", t("Admin")]);
  if (myAgent && myAgent.active) it.push(["#/agent", "Field Agent"]);
  it.push(["#/messages", t("Messages")], ["#/profile", t("Profile")], ["#/rules", t("Rules")], ["#/privacy", "Privacy"], ["#/help", "Help Centre"], ["#/logout", t("Log out")]);
  return it;
}
function updateChrome() {
  const cur = "#/" + (route().name === "home" ? "" : route().name);
  $("nav").innerHTML = navItems().map(([h, l]) => `<a href="${h}" class="${h === cur ? "on" : ""}">${esc(l)}</a>`).join("");
  $("modeBar").innerHTML = (configured() && settings.demo) ? `<div class="wrap"><div class="demo-bar" style="margin:8px 0 0">${t("Test mode: payments are simulated. No real money is held or moved yet.")}</div></div>` : "";
  applyLangBtn();
}
function stopLive() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  if (chan && sb) { try { sb.removeChannel(chan); } catch (e) {} chan = null; }
}

async function render(opts) {
  const myId = ++renderId;
  keepScroll = !!(opts && opts.keep);
  stopLive(); afterRender = null;
  const r = route();
  if (r.name === "logout") {
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) await window.KS_API.post("/auth/logout", {});
    else if (sb) await sb.auth.signOut();
    session = null; me = null; myFundi = null; myAgent = null;
    location.hash = "#/"; return;
  }
  if (session && me && ["client", "fundi"].includes(me.role) && !me.avatar_path && r.name !== "profile") {
    location.hash = "#/profile";
    return;
  }
  updateChrome();
  let html;
  try {
    if (!configured()) html = viewSetup();
    else if (CFG.DATA_PROVIDER !== "mongodb" && !window.supabase) html = page('<div class="warnbox">Could not load the app. Please check your internet connection and refresh.</div>');
    else { const v = VIEWS[r.name] || VIEWS.notfound; html = await v(r); }
  } catch (e) {
    console.error(e);
    html = page(`<div class="warnbox">Something went wrong: ${esc(niceErr(e))}</div><button class="btn btn-green" data-act="reload">Try again</button>`);
  }
  if (myId !== renderId) return;
  $("view").innerHTML = html;
  if (!keepScroll) window.scrollTo(0, 0);
  if (afterRender) afterRender();
}
const refresh = () => render({ keep: true });

/* ================= modal ================= */
function openModal(html) { $("mbody").innerHTML = html; $("modal").classList.add("show"); }
function closeModal() {
  const scanner = window.__ksQrScanner;
  if (scanner) { window.__ksQrScanner = null; scanner.stop().then(() => scanner.clear()).catch(() => {}); }
  window.__ksPendingVisitPin = null;
  $("modal").classList.remove("show"); $("mbody").innerHTML = "";
}
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

/* ================= photos ================= */
function compress(file, max, q) {
  max = max || 1200; q = q || 0.75;
  return new Promise((res, rej) => {
    const rd = new FileReader();
    rd.onerror = () => rej(new Error("Could not read the photo"));
    rd.onload = () => {
      const img = new Image();
      img.onerror = () => rej(new Error("That file is not a photo"));
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(b => b ? res(b) : rej(new Error("Could not process the photo")), "image/jpeg", q);
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}
async function upload(bucket, path, blob, contentType = "image/jpeg", extra = {}) {
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    const form = new FormData(); form.append("file", blob, String(path).split("/").pop() || "upload");
    form.append("bucket", bucket); form.append("key", path);
    Object.entries(extra || {}).forEach(([key, value]) => { if (value !== undefined && value !== null) form.append(key, String(value)); });
    await window.KS_API.post("/files", form); return;
  }
  const r = await sb.storage.from(bucket).upload(path, blob, { contentType, upsert: false });
  if (r.error) throw r.error;
}
const fileUrl = path => window.KS_API.base + "/files?key=" + encodeURIComponent(path);
const pubUrl = path => CFG.DATA_PROVIDER === "mongodb" ? fileUrl(path) : sb.storage.from("portfolio").getPublicUrl(path).data.publicUrl;
const avatarUrl = path => path ? (CFG.DATA_PROVIDER === "mongodb" ? fileUrl(path) : sb.storage.from("avatars").getPublicUrl(path).data.publicUrl) : "";
async function signedMap(paths) {
  const out = {};
  if (!paths.length) return out;
  if (CFG.DATA_PROVIDER === "mongodb") { paths.forEach(path => { out[path] = fileUrl(path); }); return out; }
  const r = await sb.storage.from("progress").createSignedUrls(paths, 3600);
  (r.data || []).forEach(x => { if (x.signedUrl) out[x.path] = x.signedUrl; });
  return out;
}

/* ================= data loaders ================= */
async function loadFundis(includeRejected) {
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    const result = await window.KS_API.get("/fundis?limit=30");
    return (result.fundis || []).map(f => ({
      id: f.id, name: f.fullName || "Fundi", area: (f.serviceAreas || [])[0] || "",
      avatar: f.avatarUrl ? avatarUrl(f.avatarUrl) : "", bio: f.bio || "", specialities: f.skills || [],
      years: f.experienceYears || 0, status: f.verificationStatus,
      verified: f.verificationStatus === "verified", rating: Number(f.averageRating || 0),
      reviews: Number(f.reviewCount || 0), photos: (f.portfolio || []).map((p, i) => ({ id: String(i), path: p.url, url: pubUrl(p.url) }))
    })).filter(f => includeRejected || f.verified);
  }
  const fp = (await db(sb.from("fundi_profiles").select("*"))).filter(f => includeRejected || f.status === "verified");
  if (!fp.length) return [];
  const ids = fp.map(f => f.id);
  const [profs, ratings, photos] = await Promise.all([
    db(sb.from("profiles").select("id,full_name,area,avatar_path").in("id", ids)),
    db(sb.from("fundi_ratings").select("*")),
    db(sb.from("fundi_photos").select("*").in("fundi_id", ids).order("created_at", { ascending: false }))
  ]);
  return fp.map(f => {
    const p = profs.find(x => x.id === f.id) || {}, r = ratings.find(x => x.fundi_id === f.id);
    return {
      id: f.id, name: p.full_name || "Fundi", area: p.area || "", avatar: avatarUrl(p.avatar_path), bio: f.bio || "", specialities: f.specialities || [], years: f.years_experience || 0,
      status: f.status, verified: f.status === "verified", rating: r ? Number(r.avg_rating) : 0, reviews: r ? r.review_count : 0,
      photos: photos.filter(x => x.fundi_id === f.id).map(x => ({ id: x.id, path: x.path, url: pubUrl(x.path), category: x.category }))
    };
  }).sort((a, b) => (b.verified - a.verified) || (b.rating - a.rating));
}
async function namesFor(ids) {
  ids = [...new Set(ids.filter(Boolean))];
  const map = {};
  if (!ids.length) return map;
  const rows = await db(sb.from("profiles").select("id,full_name,area,role,avatar_path").in("id", ids));
  rows.forEach(r => map[r.id] = r);
  return map;
}
const nm = (map, id) => (map[id] && map[id].full_name) || "User";
function personChip(map, id, label) {
  const p = map[id] || {}, name = p.full_name || "User";
  const pic = p.avatar_path ? `<img src="${esc(avatarUrl(p.avatar_path))}" alt="" style="width:28px;height:28px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:5px">` : "";
  return `<span style="display:inline-flex;align-items:center;margin-right:10px">${pic}${label}: ${esc(name)}</span>`;
}

/* Approximate service-area centres for map pins; never use a fundi's home address. */
const AREA_POINTS = {
  "kahawawendani": [-1.184, 36.906], "kahawa": [-1.181, 36.906],
  "ruiru": [-1.145, 36.957], "juja": [-1.101, 37.014], "thika": [-1.039, 37.069],
  "thikaroad": [-1.230, 36.880], "githurai": [-1.206, 36.907], "kasarani": [-1.221, 36.897],
  "ruaka": [-1.204, 36.778], "kikuyu": [-1.245, 36.666], "westlands": [-1.267, 36.805],
  "karen": [-1.319, 36.707], "langata": [-1.337, 36.758], "rongai": [-1.396, 36.746],
  "embakasi": [-1.323, 36.900], "kitengela": [-1.470, 36.960], "syokimau": [-1.360, 36.930],
  "ngongroad": [-1.300, 36.780], "kilimani": [-1.290, 36.785], "lavington": [-1.280, 36.770],
  "kileleshwa": [-1.270, 36.780], "eastlands": [-1.290, 36.880], "mombasaroad": [-1.330, 36.880],
  "limururoad": [-1.250, 36.800]
};
function fundiAreaPoint(area) {
  const key = String(area || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const hit = Object.entries(AREA_POINTS).find(([k]) => key === k || key.includes(k));
  return hit ? hit[1] : null;
}

/* ================= small UI pieces ================= */
function fundiCard(f) {
  const rate = f.reviews ? `<span class="stars">&#9733; ${f.rating.toFixed(1)}</span> (${f.reviews})` : '<span class="meta">New</span>';
  const canHire = !me || me.role === "client";
  return `<div class="fundi">
    <div class="top"><div class="av" style="overflow:hidden">${f.avatar ? `<img src="${esc(f.avatar)}" alt="${esc(f.name)} profile photo" style="width:100%;height:100%;object-fit:cover">` : esc(initials(f.name))}</div><div>
      <h3>${esc(f.name)}</h3>
      <div class="meta">${esc(f.area)}${f.area ? " &middot; " : ""}${rate}</div>
      ${f.verified ? `<div class="ver">&#10003; ${t("Verified")}: ID checked, work reviewed</div>` : '<div class="meta">Verification pending</div>'}
    </div></div>
    ${f.bio ? `<div class="meta">${esc(f.bio.slice(0, 140))}${f.bio.length > 140 ? "..." : ""}</div>` : ""}
    <div class="tags">${f.specialities.map(c => `<span class="tag">${esc(c)}</span>`).join("")}</div>
    ${f.years ? `<div class="meta">${f.years} years experience</div>` : ""}
    ${f.photos.length ? `<div class="pics">${f.photos.slice(0, 4).map(p => `<img src="${esc(p.url)}" alt="Work by ${esc(f.name)}" loading="lazy">`).join("")}</div>` : ""}
    <div class="actions">
      <a class="btn btn-ghost btn-sm" href="#/fundi/${f.id}">${t("View profile")}</a>
      ${canHire ? `<a class="btn btn-green btn-sm" href="${me ? "#/post?fundi=" + f.id : "#/signup?as=client"}">${t("Hire safely")}</a>` : ""}
    </div></div>`;
}
function msBadge(p, ms) {
  if (p.status === "cancelled") return `<span class="badge bad">${t("Cancelled")}</span>`;
  if (p.status === "completed") return `<span class="badge ok">${t("Completed")}</span>`;
  if (p.status === "open") return `<span class="badge">${t("Open for quotes")}</span>`;
  const cur = ms.find(m => m.status !== "released") || ms[ms.length - 1];
  if (!cur) return `<span class="badge">Hired</span>`;
  const bad = cur.status === "disputed";
  return `<span class="badge ${cur.status === "unpaid" ? "" : bad ? "bad" : "ok"}">${t(MS_LABEL[cur.status])}</span>`;
}
function projCard(p, ms, other) {
  const done = ms.filter(m => m.status === "released").length;
  const bar = ms.length ? ms.map(m => `<div class="seg ${m.status === "released" ? "done" : (m.status !== "unpaid" ? "now" : "")}"></div>`).join("") : "";
  return `<a class="proj" href="#/project/${p.id}">
    <h3>${esc(p.title)} <span style="float:right">${msBadge(p, ms)}</span></h3>
    <div class="meta">${esc(p.category)} &middot; ${esc(p.area)} &middot; ${ksh(p.budget)}${p.deadline ? " &middot; Needed by " + fmtD(p.deadline) : ""}${other ? " &middot; " + esc(other) : ""}</div>
    ${bar ? `<div class="bar">${bar}</div><div class="meta">${done} of ${ms.length} milestones released</div>` : ""}
  </a>`;
}

/* ================= views ================= */
const VIEWS = {};

function viewSetup() {
  return page(`<div class="panel"><h2>Setup needed</h2>
    <p class="sub">The app is not connected to its database yet.</p>
    <ol style="padding-left:20px;font-size:14px">
      <li>Create a free project at <b>supabase.com</b> and run <code>backend/schema.sql</code> in its SQL Editor.</li>
      <li>In Supabase open <b>Project Settings &gt; API</b> and copy the <b>Project URL</b> and the <b>anon public</b> key.</li>
      <li>Open <code>config.js</code> (in Termux: <code>nano config.js</code>), paste the two values, save, and refresh this page.</li>
    </ol><p class="note">Full steps are in <code>backend/SETUP.md</code>.</p></div>`);
}

VIEWS.notfound = async () => page('<p class="empty">Page not found. <a href="#/">Go home</a></p>');

VIEWS["payment-result"] = async r => {
  const status = String(r.query.get("status") || "pending").toLowerCase();
  const custody = r.query.get("custody") === "confirmed";
  const project = r.query.get("project");
  let heading = "Payment status is being checked";
  let message = "The payment provider has not yet confirmed the transaction. Please do not make another payment until the status is checked.";
  if (status === "completed" && custody) {
    heading = "Payment confirmed";
    message = "The payment provider confirmed the transaction and the approved custody arrangement is active for this payment.";
  } else if (status === "completed") {
    heading = "Provider reports payment completed";
    message = "The payment provider reports this transaction as completed. Kazi Safi has not confirmed safeguarded custody, so this is not escrow and the fundi must not treat the milestone as secured. Contact Kazi Safi support before taking further payment-related action.";
  } else if (status === "cancelled") {
    heading = "Payment cancelled";
    message = "You cancelled the provider checkout. No successful payment was confirmed.";
  } else if (status === "failed" || status === "invalid" || status === "reversed") {
    heading = "Payment was not completed";
    message = "The provider did not confirm a successful payment. Check your provider message or contact support before trying again.";
  }
  return page(`<div class="panel"><h2>${esc(heading)}</h2><p class="sub">${esc(message)}</p>
    <p class="meta" style="margin-top:12px">Transaction status: <b>${esc(status)}</b></p>
    ${project ? `<a class="btn btn-green" href="#/project/${encodeURIComponent(project)}">Return to project</a>` : '<a class="btn btn-green" href="#/projects">My projects</a>'}
    <a class="btn btn-ghost" href="#/">Home</a></div>`);
};

VIEWS.home = async () => {
  const isFundi = me && me.role === "fundi";
  const c1 = !session ? "#/signup?as=client" : isFundi ? "#/jobs" : "#/post";
  const c1t = isFundi ? t("Find jobs") : t("Post your project");
  const steps = [["Post a job", "Describe the furniture work, location, budget and expected timing."],
    ["Compare quotes", "Review verified fundi profiles, work samples and prices."],
    ["Agree the details", "Use in-app messages to document measurements, materials, finish and delivery expectations."],
    ["Track progress", "For eligible projects, follow agreed work stages, notes and progress photos."],
    ["Independent inspection", "Large projects may receive a Kazi Safi field-agent inspection before a milestone can be cleared."],
    ["Review the work", "Share feedback after a project is completed. Report safety concerns when needed."]];
  return `<div class="hero"><div class="wrap">
      <h1>Kazi safi, <em>pesa salama.</em></h1>
      <p>Find skilled furniture fundis, compare quotes and keep project discussions organised. Kazi Safi is currently in beta; in-app payments and escrow are not available.</p>
      <a class="btn btn-gold" href="${c1}">${c1t}</a>
      <a class="btn btn-line" href="#/fundis">${t("Find a fundi")}</a></div></div>
    <section><div class="wrap"><h2>How Kazi Safi works</h2><p class="sub">Discover fundis, compare their work and keep project updates in one place.</p>
      <div class="steps">${steps.map((x,i)=>`<div class="step"><b class="n">${i+1}</b><h3>${esc(x[0])}</h3><p>${esc(x[1])}</p></div>`).join("")}</div>
      <div class="warnbox" style="margin-top:16px"><b>Beta notice:</b> Payments are disabled. Kazi Safi does not currently collect, hold, refund or pay out money. Do not send money based on a payment screen or claim on this site.</div></div></section>
    ${session ? "" : `<section style="background:var(--bg2)"><div class="wrap"><h2>Are you a carpenter or fundi?</h2>
      <p class="sub">Create a profile, add examples of your work and respond to client quote requests. Payments are not yet available on the platform.</p>
      <a class="btn btn-green" href="#/signup?as=fundi">${t("I'm a fundi")}</a></div></section>`}`;
};

VIEWS.rules = async () => page(`<h2>${t("Rules and regulations")}</h2><p class="sub">Beta platform rules. These are operational terms and must receive Kenyan legal review before commercial launch.</p>
  <div class="panel rules">
    <div class="warnbox"><b>Payments are disabled.</b> Kazi Safi does not currently process M-Pesa, hold customer funds, operate escrow, issue refunds or send fundi payouts. Do not send money through or because of this website.</div>
    <ol>
      <li><b>Account accuracy.</b> Use your own account and provide accurate profile information. Public signup cannot grant admin privileges.</li>
      <li><b>Fundi verification.</b> A verified badge means Kazi Safi reviewed submitted identity documents and work samples. It is not a guarantee of character, safety, skill or future conduct.</li>
      <li><b>Keep agreements clear.</b> Use project messages to record scope, measurements, materials, price and expected dates. Kazi Safi's message history is not a substitute for a signed contract.</li>
      <li><b>Project tracking and inspections.</b> Progress stages and photos record work updates. Large projects may receive a field-agent inspection before a milestone is cleared. Reports are observations, not a warranty, guarantee of quality or substitute for the client checking the work.</li>
      <li><b>Safety and reporting.</b> Stop an unsafe interaction, preserve relevant evidence and submit a report. For immediate danger contact emergency services or the police. Reporting does not guarantee a particular outcome.</li>
      <li><b>Privacy.</b> Identity documents are restricted to the submitting fundi and authorised administrators. We must publish a reviewed privacy notice and retention/deletion process before collecting identity documents at scale.</li>
      <li><b>Reviews.</b> Reviews are limited to participants in completed projects. Do not submit fake, threatening, discriminatory or private personal information.</li>
      <li><b>Prohibited conduct.</b> Impersonation, harassment, fraud, fake work samples, fake reviews, threats and attempts to misuse identity documents may result in account restrictions.</li>
      <li><b>Beta limitations.</b> Kazi Safi is currently a discovery, quote and project-communication beta. Do not treat the platform as a payment intermediary, insurer, security provider or legal adviser.</li>
    </ol>
    <p class="note">These rules are a working draft, not legal advice. A Kenyan lawyer and a data-protection professional must review the final terms and privacy notice before the platform handles real payments or identity checks at scale.</p>
  </div>`);

VIEWS.privacy = async () => page(`<h2>Privacy notice</h2><p class="sub">How Kazi Safi handles personal information during the beta.</p>
  <div class="panel rules">
    <div class="warnbox"><b>Beta privacy notice — legal review pending.</b> This is an interim explanation, not a substitute for a Kenyan privacy-law review. The retention schedule and data-subject request process must be formally approved before the service scales up.</div>
    <h3>Information we collect</h3>
    <ul>
      <li>Account details such as your name, email, phone number, role and service area.</li>
      <li>Fundi profile information, skills, experience, profile photos and work samples.</li>
      <li>Project details, quotes, messages, stage updates, progress photos, field-agent inspection photographs, checklists, findings, reviews and safety reports.</li>
      <li>For fundi verification, legal name, national ID number and images of both sides of the ID document.</li>
      <li>Visit check-in records used for the one-time QR/PIN process.</li>
    </ul>
    <h3 style="margin-top:14px">Why we use it</h3>
    <p>To create and secure accounts, show relevant fundis to clients, manage quotes and projects, verify fundi identity, document field inspections, support safety reports, send notifications and investigate disputes or misuse.</p>
    <h3 style="margin-top:14px">Who can see it</h3>
    <ul>
      <li>Public visitors can see published fundi profile information, work samples and reviews.</li>
      <li>Project participants can see information shared in their project, including agreed updates, messages and field-inspection reports.</li>
      <li>Assigned field agents can see only the projects assigned to them and the inspection evidence they submit. Authorised administrators can review those reports.</li>
      <li>National ID details and ID images are stored in a private bucket and are intended to be accessible only to the submitting fundi and authorised Kazi Safi administrators. They are not part of the public profile.</li>
      <li>Hosting and database providers process information to operate the service. Kazi Safi does not publish ID documents or sell them.</li>
    </ul>
    <h3 style="margin-top:14px">Storage, retention and your choices</h3>
    <p>The database is currently hosted in Supabase's Ireland (eu-west-1) region. This means some information is processed outside Kenya. The beta does not yet publish a fixed retention period for identity documents or an automated deletion schedule. Do not submit an ID document unless you understand this limitation. We must finalise retention, deletion and cross-border transfer arrangements with a Kenyan data-protection adviser before scaling identity verification.</p>
    <p>You may request access to, correction of or deletion of your account information by emailing <a href="mailto:juliasodhisla1@gmail.com">juliasodhisla1@gmail.com</a>. Requests may be limited where records must be retained for a lawful safety, fraud or dispute investigation.</p>
    <h3 style="margin-top:14px">Security and changes</h3>
    <p>We use access controls and private storage for identity documents, but no online service can promise absolute security. We will update this notice when the beta's data practices change. Please do not send passwords or payment-card details in messages or safety reports.</p>
    <p class="note">This interim notice is not legal advice. See <a href="#/rules">Rules and regulations</a>. For commercial launch, the operator must confirm the data controller details, lawful bases, retention periods, processor contracts, cross-border safeguards and statutory rights in a lawyer-reviewed notice.</p>
  </div>`);
 
VIEWS.help = async () => page(`<h2>Help Centre</h2><p class="sub">Practical guidance for using Kazi Safi safely.</p>
  <div class="panel rules"><h3>Finding and choosing a fundi</h3><ol>
    <li>Review the fundi profile photo, verified badge, work samples and available reviews.</li>
    <li>Compare quotes and agree measurements, materials, finish, price and delivery expectations in writing.</li>
    <li>For a home visit, compare the arriving person with the assigned profile photo and use the in-app QR/PIN check-in. Do not share the PIN if anything does not match.</li>
  </ol><h3 style="margin-top:16px">Project updates</h3><ol>
    <li>Large projects can show stages such as frame assembly, sanding, painting and finishing.</li>
    <li>Stage updates and photos are records shared by project participants; they are not GPS tracking or independent verification.</li>
    <li>Use the project chat to record changes to scope and expected dates.</li>
  </ol><h3 style="margin-top:16px">Safety concerns</h3><p>If someone threatens you, impersonates another person, requests money off-platform or behaves unsafely, stop the interaction, keep evidence and report the account from its profile or project page. For immediate danger, move to a safe place and contact local emergency services or the police. Kazi Safi is not an emergency response service.</p>
  <div class="warnbox"><b>Payments are disabled.</b> Kazi Safi does not currently receive real M-Pesa payments, hold funds, process refunds or send payouts. Do not transfer money based on this website. Paid work cannot proceed through a protected in-app payment flow yet.</div>
  <p>Fundi identity documents are private and intended only for the fundi and authorised administrators. A verified badge is not a guarantee of safety, character or workmanship.</p>
  <p class="note">See <a href="#/rules">Rules and regulations</a>. This guidance is not legal advice.</p></div>`);
 
/* ---------- auth ---------- */
VIEWS.login = async r => {
  if (session) { location.hash = "#/"; return ""; }
  return page(`<div class="panel" style="max-width:440px;margin:0 auto"><h2>${t("Log in to your account")}</h2>
    <form data-form="login" data-next="${esc(r.query.get("next") || "")}">
      <label for="em">${t("Email")}</label><input id="em" name="email" type="email" required autocomplete="email">
      <label for="pw">${t("Password")}</label><input id="pw" name="password" type="password" required autocomplete="current-password">
      <div style="margin-top:14px"><button class="btn btn-green" type="submit">${t("Log in")}</button></div>
    </form>
    <p class="note"><a href="#/forgot">Forgot your password?</a></p>
    <p class="note">New here? <a href="#/signup">${t("Sign up")}</a></p></div>`);
};
VIEWS.forgot = async () => page(`<div class="panel" style="max-width:440px;margin:0 auto"><h2>Reset your password</h2>
  <p class="sub">We will email you a link to choose a new password.</p>
  <form data-form="forgot"><label for="em">${t("Email")}</label><input id="em" name="email" type="email" required>
  <div style="margin-top:14px"><button class="btn btn-green" type="submit">Send link</button></div></form></div>`);
VIEWS.reset = async r => {
  const token = r.query.get("token") || "";
  if (CFG.DATA_PROVIDER === "mongodb" && !token) return page('<div class="warnbox">This reset link is missing or invalid. Request a new password reset email.</div><a href="#/forgot">Request a new link</a>');
  if (CFG.DATA_PROVIDER !== "mongodb" && !session) return loginPrompt("Open the link from your email to reset your password.");
  return page(`<div class="panel" style="max-width:440px;margin:0 auto"><h2>Choose a new password</h2>
  <form data-form="reset"><input type="hidden" name="token" value="${esc(token)}"><label for="pw">New password (at least 10 characters)</label><input id="pw" name="password" type="password" minlength="10" required autocomplete="new-password">
  <div style="margin-top:14px"><button class="btn btn-green" type="submit">${t("Save")}</button></div></form></div>`);
};
VIEWS.signup = async r => {
  if (session) { location.hash = "#/"; return ""; }
  const as = r.query.get("as") === "fundi" ? "fundi" : "client";
  return page(`<div class="panel" style="max-width:560px;margin:0 auto"><h2>${t("Create your account")}</h2>
    <div class="chips" style="margin-top:10px">
      <button type="button" class="chip ${as === "client" ? "on" : ""}" data-act="signupTab" data-role="client">I need furniture made</button>
      <button type="button" class="chip ${as === "fundi" ? "on" : ""}" data-act="signupTab" data-role="fundi">${t("I'm a fundi")}</button></div>
    <form data-form="signup"><input type="hidden" name="role" id="roleIn" value="${as}">
      <label for="fn">${t("Full name")}</label><input id="fn" name="full_name" required minlength="2" autocomplete="name">
      <label for="em">${t("Email")}</label><input id="em" name="email" type="email" required autocomplete="email">
      <label for="pw">${t("Password")} (at least 10 characters)</label><input id="pw" name="password" type="password" minlength="10" required autocomplete="new-password">
      <div class="row"><div><label for="ph">${t("Phone number")} (M-Pesa)</label><input id="ph" name="phone" inputmode="tel" placeholder="07XX XXX XXX" required></div>
      <div><label for="ar">${t("Your area")}</label><input id="ar" name="area" list="areas" required placeholder="e.g. Kikuyu"></div></div>
      <datalist id="areas">${AREAS.map(a => `<option value="${a}">`).join("")}</datalist>
      <div id="fundiBlock" class="${as === "fundi" ? "" : "hidden"}">
        <label>What do you make?</label><div class="checks">${CATS.map(c => `<label><input type="checkbox" name="spec" value="${c}"> ${c}</label>`).join("")}</div>
        <div class="row"><div><label for="yr">Years of experience</label><input id="yr" name="years" type="number" min="0" max="60" value="3"></div>
        <div><label for="mp">M-Pesa number for payouts</label><input id="mp" name="mpesa" inputmode="tel" placeholder="Same as phone if empty"></div></div>
        <label for="bio">About your work</label><textarea id="bio" name="bio" placeholder="e.g. 8 years making beds and wardrobes in solid cypress and mvule"></textarea>
        <p class="note">After signing up you can add photos of your past work. Your profile is shown as "Verification pending" until Kazi Safi checks your ID and work.</p>
      </div>
      <label class="agree"><input type="checkbox" name="agree" required><span>I agree to the <a href="#/rules" target="_blank">rules and regulations</a> and have read the <a href="#/privacy" target="_blank">privacy notice</a>. I understand that money paid outside Kazi Safi is not protected and Kazi Safi is not accountable for it.</span></label>
      <div style="margin-top:14px"><button class="btn btn-green" type="submit">${t("Sign up")}</button></div>
    </form><p class="note">Already have an account? <a href="#/login">${t("Log in")}</a></p></div>`);
};

/* ---------- fundis ---------- */
VIEWS.fundis = async () => {
  const list = await loadFundis(false);
  let filter = "All", search = "", sort = "recommended", map = null, markerLayer = null;
  const draw = () => {
    const q = search.trim().toLowerCase();
    let shown = list.filter(f => (filter === "All" || f.specialities.includes(filter)) &&
      (!q || f.name.toLowerCase().includes(q) || f.area.toLowerCase().includes(q) || f.specialities.some(x => x.toLowerCase().includes(q))));
    if (sort === "rating") shown = shown.slice().sort((a,b) => b.rating - a.rating || b.reviews - a.reviews);
    if (sort === "experience") shown = shown.slice().sort((a,b) => b.years - a.years || b.rating - a.rating);
    if (sort === "reviews") shown = shown.slice().sort((a,b) => b.reviews - a.reviews || b.rating - a.rating);
    $("fundiGrid").innerHTML = shown.length ? shown.map(fundiCard).join("") : '<p class="empty">No verified fundis match those filters. Try another name, area or category.</p>';
    $("chips").querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c.dataset.c === filter));
    if (map && markerLayer) {
      markerLayer.clearLayers();
      let count = 0;
      shown.forEach(f => {
        const point = fundiAreaPoint(f.area);
        if (!point) return;
        count++;
        const popup = '<b>' + esc(f.name) + '</b><br>' + esc(f.area) +
          '<br><a href="#/fundi/' + f.id + '">View verified profile</a>';
        L.marker(point, { title: f.name }).bindPopup(popup).addTo(markerLayer);
      });
      $("mapCount").textContent = count + " mapped fundi" + (count === 1 ? "" : "s");
      $("mapCount").textContent += count < shown.length ? " · Some service areas are not mapped yet" : "";
    }
  };
  afterRender = () => {
    $("chips").onclick = e => { const c = e.target.closest(".chip"); if (c) { filter = c.dataset.c; draw(); } };
    $("fundiSearch").addEventListener("input", e => { search = e.target.value; draw(); });
    $("fundiSort").addEventListener("change", e => { sort = e.target.value; draw(); });
    if (window.L && $("fundiMap")) {
      map = L.map("fundiMap").setView([-1.22, 36.88], 10);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(map);
      markerLayer = L.layerGroup().addTo(map);
      setTimeout(() => map.invalidateSize(), 100);
    } else {
      $("mapCount").textContent = "Map could not load. Please refresh while connected to the internet.";
    }
    draw();
  };
  return page(`<h2>${t("Find a fundi you can trust")}</h2><p class="sub">Every fundi is checked by Kazi Safi before getting the Verified badge.</p>
    <div class="map-panel"><b>Nearby verified fundis</b><p class="map-note">Pins show approximate service areas, not personal home addresses. Tap a pin to view the fundi's profile.</p><div id="fundiMap" role="application" aria-label="Map of verified fundis"></div><p class="map-note" id="mapCount" aria-live="polite">Loading map...</p></div>
    <div class="row" style="margin:14px 0"><div><label for="fundiSearch">Search by fundi name, service area or skill</label><input id="fundiSearch" type="search" placeholder="e.g. Ruiru, sofas, John"></div><div><label for="fundiSort">Sort fundis</label><select id="fundiSort"><option value="recommended">Recommended</option><option value="rating">Highest rated</option><option value="reviews">Most reviews</option><option value="experience">Most experience</option></select></div></div>
    <div class="chips" id="chips">${["All", ...CATS].map(c => `<button class="chip" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>
    <div class="grid" id="fundiGrid"></div>`);
};

VIEWS.fundi = async r => {
  if (!(CFG.DATA_PROVIDER === "mongodb" ? /^[a-f0-9]{24}$/i.test(r.id) : UUID.test(r.id))) return VIEWS.notfound();
  const all = await loadFundis(false);
  const f = all.find(x => x.id === r.id);
  if (!f) return page('<p class="empty">Fundi not found.</p>');
  const revs = CFG.DATA_PROVIDER === "mongodb" ? ((await window.KS_API.get("/fundis/" + f.id + "/reviews")).reviews || []) : await db(sb.from("reviews").select("rating,body,created_at").eq("fundi_id", f.id).order("created_at", { ascending: false }).limit(20));
  const canHire = !me || me.role === "client";
  return page(`<a class="meta" href="#/fundis">&larr; All fundis</a>
    <div class="panel" style="margin-top:10px"><div class="top"><div class="av" style="overflow:hidden">${f.avatar ? `<img src="${esc(f.avatar)}" alt="${esc(f.name)} profile photo" style="width:100%;height:100%;object-fit:cover">` : esc(initials(f.name))}</div><div><h2 style="margin:0">${esc(f.name)}</h2>
      <div class="meta">${esc(f.area)} &middot; ${f.reviews ? `<span class="stars">&#9733; ${f.rating.toFixed(1)}</span> (${f.reviews} reviews)` : "No reviews yet"}</div>
      ${f.verified ? `<div class="ver">&#10003; ${t("Verified")}: ID checked, work reviewed</div>` : '<div class="meta">Verification pending</div>'}</div></div>
      ${f.bio ? `<p style="margin-top:12px">${esc(f.bio)}</p>` : ""}
      <div class="tags" style="margin-top:10px">${f.specialities.map(c => `<span class="tag">${esc(c)}</span>`).join("")}</div>
      ${f.years ? `<p class="meta" style="margin-top:8px">${f.years} years experience</p>` : ""}
      <div class="actions" style="margin-top:14px">
        ${canHire ? `<a class="btn btn-green" href="${me ? "#/post?fundi=" + f.id : "#/signup?as=client"}">${t("Hire safely")}</a>` : ""}
        ${session && me && me.id !== f.id && CFG.DATA_PROVIDER !== "mongodb" ? `<a class="btn btn-ghost" href="#/chat/${f.id}">${t("Message")}</a><button class="btn btn-ghost" type="button" data-act="openSafetyReport" data-user="${f.id}">Report safety concern</button>` : session && CFG.DATA_PROVIDER === "mongodb" ? '<span class="note">Start a project to open a secure project chat.</span>' : ""}</div></div>
    <h3 style="margin:18px 0 8px">Past work</h3>
    ${f.photos.length ? `<div class="pgrid">${f.photos.map(p => `<img src="${esc(p.url)}" alt="Work by ${esc(f.name)}" data-act="bigpic" data-src="${esc(p.url)}" style="cursor:zoom-in" loading="lazy">`).join("")}</div>` : '<p class="meta">No photos yet.</p>'}
    <h3 style="margin:18px 0 8px">Reviews</h3>
    ${revs.length ? revs.map(v => `<div class="rv"><span class="stars">${"&#9733;".repeat(v.rating)}</span> ${esc(v.body || "")}<div class="meta">Verified client &middot; ${fmtT(v.created_at)}</div></div>`).join("") : '<p class="meta">No reviews yet. Reviews come only from clients of completed, paid projects.</p>'}`);
};

/* ---------- post a job ---------- */
VIEWS.post = async r => {
  if (!session) return loginPrompt("Log in or sign up as a client to post a job.");
  if (!me) return noProfile();
  if (me.role !== "client") return page('<div class="warnbox">Only clients can post jobs. Fundis can find work on the <a href="#/jobs">Job board</a>.</div>');
  const fundis = await loadFundis(false);
  const pre = (CFG.DATA_PROVIDER === "mongodb" ? /^[a-f0-9]{24}$/i.test(r.query.get("fundi") || "") : UUID.test(r.query.get("fundi") || "")) ? r.query.get("fundi") : "";
  const pf = fundis.find(f => f.id === pre);
  const today = new Date().toISOString().slice(0, 10);
  afterRender = () => estimate();
  return page(`<h2>${t("Post a job")}</h2><p class="sub">Tell us what you need built. Pick a fundi, or let verified fundis send you quotes. Payment is split into 3 milestones.</p>
    ${!me.avatar_path ? '<div class="warnbox">Before posting your first project, add a clear profile photograph so fundis can recognise the client they are working with. <a href="#/profile">Upload your photo in My Profile</a>.</div>' : ""}
    <div class="panel"><form data-form="post">
      <label for="title">What do you need?</label><input id="title" name="title" required minlength="3" maxlength="140" placeholder="e.g. 6x6 bed with headboard and 2 side tables">
      <div class="row"><div><label for="cat">Type of work or item</label><input id="cat" name="category" list="jobCategories" required maxlength="80" value="${esc(pf && pf.specialities[0] ? pf.specialities[0] : "")}" placeholder="Choose a suggestion or type your own (e.g. dining table)"><datalist id="jobCategories">${CATS.map(c => `<option value="${esc(c)}">`).join("")}</datalist><p class="note">You can select a suggestion or type any item you need. Your own category is welcome.</p></div>
      <div><label for="fsel">Who should build it?</label>${CFG.DATA_PROVIDER === "mongodb" ? '<select id="fsel" name="fundi"><option value="">Let verified fundis send me quotes</option></select><p class="note">For a fair and auditable project, fundis submit a quote before you choose who to hire.</p>' : '<select id="fsel" name="fundi"><option value="">Let fundis send me quotes (recommended)</option>' + fundis.map(f => '<option value="' + f.id + '" ' + (f.id === pre ? "selected" : "") + '>' + esc(f.name) + ' (' + esc(f.area) + ')</option>').join("") + '</select>'}</div></div>
      <div class="row"><div><label for="area">${t("Your area")}</label><input id="area" name="area" list="areas" required value="${esc(me.area || "")}"></div>
      <div><label for="budget">Budget (KSh)</label><input id="budget" name="budget" type="number" min="1000" step="500" required placeholder="e.g. 45000"></div></div>
      <datalist id="areas">${AREAS.map(a => `<option value="${a}">`).join("")}</datalist>
      <label for="deadline">Needed by</label><input id="deadline" name="deadline" type="date" min="${today}" required>
      <label for="trackingLevel">Project tracking</label><select id="trackingLevel" name="tracking_level">
        <option value="simple">Simple — small repairs and quick jobs</option>
        <option value="standard" selected>Standard — a few milestones and progress photos</option>
        <option value="large">Large — custom construction stages and photo evidence</option>
      </select><p class="note">For large projects, your fundi will propose a step-by-step work plan for you to review before starting.</p>
      <label for="details">More details (wood type, size, finish)</label><textarea id="details" name="details" placeholder="e.g. Mahogany, dark finish, delivery to 3rd floor"></textarea>
      <label for="projectPhotos">Photos of the job (optional)</label>
      <input id="projectPhotos" name="project_photos" type="file" accept="image/jpeg,image/png,image/webp" multiple>
      <p class="note">Choose up to 6 photos from your gallery. JPG, PNG or WebP; maximum 12 MB each. Photos help fundis understand the work and prepare accurate quotes.</p>
      <div id="projectPhotoPreview" class="pics" style="margin-top:8px"></div>
      <details style="margin-top:14px"><summary style="cursor:pointer;font-weight:600">Not sure of the budget? Cost estimator</summary>
        <div class="row" style="margin-top:8px"><div><label>Size</label><select id="eSize" data-change="est"><option value="0.8">Small</option><option value="1" selected>Standard</option><option value="1.35">Large</option></select></div>
        <div><label>Wood</label><select id="eWood" data-change="est"><option value="0.85">Pine</option><option value="1" selected>Cypress</option><option value="1.25">Mvule</option><option value="1.5">Mahogany</option></select></div></div>
        <div class="row"><div><label>Finish</label><select id="eFin" data-change="est"><option value="1">Basic varnish</option><option value="1.2" selected>Premium polish</option></select></div><div></div></div>
        <p class="note">Rough range for the chosen type of work: <b id="eOut"></b> <button type="button" class="btn btn-ghost btn-sm" data-act="useEst">Use this budget</button></p></details>
      <div class="safe-bar" style="margin-top:14px">${CFG.DATA_PROVIDER === "mongodb" ? "Milestones are tracked in 30% / 40% / 30% stages. M-Pesa collections and payouts are currently disabled until safeguarded custody is approved. Do not send money outside the verified app flow." : "Your money is only paid in 3 milestones (30% / 40% / 30%) and each one is released only after you approve. Money paid outside the app is not protected."}</div>
      <div style="margin-top:8px"><button class="btn btn-green" type="submit">${t("Post project")}</button></div>
    </form></div>`);
};
function estimate() {
  const cat = $("cat"), out = $("eOut"); if (!cat || !out) return null;
  const b = (BASE[cat.value] || 25000) * parseFloat($("eSize").value) * parseFloat($("eWood").value) * parseFloat($("eFin").value);
  const lo = Math.round(b * 0.85 / 500) * 500, hi = Math.round(b * 1.15 / 500) * 500;
  out.textContent = ksh(lo) + " to " + ksh(hi);
  return Math.round(b / 500) * 500;
}

/* ---------- job board (fundis) ---------- */
VIEWS.jobs = async r => {
  if (!session) return loginPrompt("Log in as a fundi to see open jobs.");
  if (!me) return noProfile();
  if (me.role !== "fundi" || !myFundi || myFundi.status !== "verified") return page('<div class="warnbox">The job board is available only to verified fundis. Complete your profile and wait for Kazi Safi verification.</div>');
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    const [jr, qr] = await Promise.all([window.KS_API.get("/projects?limit=30"), window.KS_API.get("/projects/quotes/mine")]);
    const jobs = jr.projects || [], quotes = qr.quotes || [];
    let filter = "All";
    const draw = () => {
      const shown = jobs.filter(j => filter === "All" || j.category === filter);
      $("jobGrid").innerHTML = shown.map(j => {
        const q = quotes.find(x => x.projectId === j.id);
        return '<div class="proj"><h3>' + esc(j.title) + '</h3><div class="meta">' + esc(j.category || "") + ' · ' + esc(j.location) + ' · Budget ' + ksh(j.budget) + '</div><p>' + esc(j.description) + '</p><button class="btn btn-green btn-sm" data-act="quote" data-pid="' + j.id + '" data-budget="' + j.budget + '" data-title="' + esc(j.title) + '" data-price="' + (q ? q.amount : "") + '" data-msg="' + esc(q ? q.message : "") + '">' + (q ? "Change quote" : "Send quote") + '</button></div>';
      }).join("") || '<p class="empty">No open jobs right now.</p>';
      $("chips").querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c.dataset.c === filter));
    };
    afterRender = () => { $("chips").onclick = e => { const c=e.target.closest(".chip"); if(c){filter=c.dataset.c;draw();} }; draw(); };
    const cats = ["All", ...new Set(jobs.map(j => j.category).filter(Boolean))];
    return page('<h2>Job board</h2><p class="sub">Open jobs from clients. Send your best price.</p><div class="chips" id="chips">' + cats.map(c => '<button class="chip" data-c="' + esc(c) + '">' + esc(c) + '</button>').join("") + '</div><div id="jobGrid"></div>');
  }
  const [jobs, mine] = await Promise.all([
    db(sb.from("projects").select("*").eq("status", "open").order("created_at", { ascending: false }).limit(100)),
    db(sb.from("bids").select("*").eq("fundi_id", me.id))
  ]);
  const jobIds = jobs.map(j => j.id);
  const jobPhotos = jobIds.length ? await db(sb.from("project_photos").select("project_id,path").in("project_id", jobIds)) : [];
  const photoPaths = jobPhotos.map(x => x.path);
  const photoLinks = {};
  if (photoPaths.length) {
    const signed = await sb.storage.from("project-photos").createSignedUrls(photoPaths, 3600);
    (signed.data || []).forEach(x => { if (x.signedUrl) photoLinks[x.path] = x.signedUrl; });
  }
  const photosByProject = {};
  jobPhotos.forEach(x => { (photosByProject[x.project_id] ||= []).push(photoLinks[x.path]); });
  const open = jobs.filter(j => j.client_id !== me.id);
  let filter = "All";
  const draw = () => {
    const shown = open.filter(j => filter === "All" || j.category === filter);
    $("jobGrid").innerHTML = shown.length ? shown.map(j => {
      const b = mine.find(x => x.project_id === j.id);
      return `<div class="proj"><h3>${esc(j.title)}</h3>
        <div class="meta">${esc(j.category)} &middot; ${esc(j.area)} &middot; Budget ${ksh(j.budget)}${j.deadline ? " &middot; Needed by " + fmtD(j.deadline) : ""}</div>
        ${j.details ? `<p style="margin-top:6px;font-size:14px">${esc(j.details)}</p>` : ""}
        ${(photosByProject[j.id] || []).filter(Boolean).length ? `<div class="pics" style="margin-top:8px">${photosByProject[j.id].filter(Boolean).map(url => `<img src="${esc(url)}" alt="Client project photo" data-act="bigpic" data-src="${esc(url)}" style="cursor:zoom-in">`).join("")}</div>` : ""}
        <div class="actions" style="margin-top:10px">
          ${b ? `<span class="badge ${b.status === "accepted" ? "ok" : ""}">Your quote: ${ksh(b.price)} (${esc(b.status)})</span>` : ""}
          <button class="btn btn-green btn-sm" data-act="quote" data-pid="${j.id}" data-budget="${j.budget}" data-title="${esc(j.title)}" data-price="${b ? b.price : ""}" data-msg="${b ? esc(b.message || "") : ""}">${b ? "Change quote" : t("Send quote")}</button>
          <a class="btn btn-ghost btn-sm" href="#/chat/${j.client_id}?p=${j.id}">Ask a question</a></div></div>`;
    }).join("") : '<p class="empty">No open jobs in this category right now. Check back soon.</p>';
    $("chips").querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c.dataset.c === filter));
  };
  afterRender = () => { $("chips").onclick = e => { const c = e.target.closest(".chip"); if (c) { filter = c.dataset.c; draw(); } }; draw(); };
  const warn = (myFundi && myFundi.status === "pending") ? '<div class="safe-bar">Your profile is waiting for verification. You can already send quotes. Add photos of your past work in your <a href="#/profile">profile</a> to win more jobs.</div>' : "";
  return page(`<h2>${t("Job board")}</h2><p class="sub">Open jobs from clients. Send your best price.</p>${warn}
    <div class="chips" id="chips">${["All", ...CATS, ...[...new Set(open.map(j => j.category).filter(c => c && !CATS.includes(c)))].sort()].map(c => `<button class="chip" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div><div id="jobGrid"></div>`);
};

/* ---------- my projects ---------- */
VIEWS.projects = async () => {
  if (!session) return loginPrompt();
  if (!me) return noProfile();
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    const result = await window.KS_API.get("/projects/mine");
    const projs = result.projects || [];
    return page('<h2>' + (me.role === "client" ? t("My projects") : t("My jobs")) + '</h2><div class="actions" style="margin:8px 0 14px">' +
      (me.role === "client" ? '<a class="btn btn-green btn-sm" href="#/post">Post a job</a>' : '<a class="btn btn-green btn-sm" href="#/jobs">Browse jobs</a>') +
      '</div>' + (projs.length ? projs.map(p => '<div class="proj"><h3><a href="#/project/' + p.id + '">' + esc(p.title) + '</a></h3><div class="meta">' + esc(p.category || "") + ' · ' + esc(p.location) + ' · ' + ksh(p.budget) + ' · ' + esc(p.status) + '</div><p>' + esc(p.description) + '</p><a class="btn btn-ghost btn-sm" href="#/project/' + p.id + '">Open project</a></div>').join("") : '<p class="empty">No projects yet. Post your first job or send a quote on the Job board.</p>'));
  }
  const projs = await db(sb.from("projects").select("*").or(`client_id.eq.${me.id},fundi_id.eq.${me.id}`).order("created_at", { ascending: false }));
  const ids = projs.map(p => p.id);
  const ms = ids.length ? await db(sb.from("milestones").select("*").in("project_id", ids).order("idx")) : [];
  const names = await namesFor(projs.map(p => me.role === "client" ? p.fundi_id : p.client_id));
  let tiles = [], extra = "";
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const amtOf = m => m.amount;
  const active = projs.filter(p => p.status === "open" || p.status === "hired").length;
  if (me.role === "client") {
    const held = sum(ms.filter(m => ["secured", "working", "delivered", "disputed"].includes(m.status)), amtOf);
    const rel = sum(ms.filter(m => m.status === "released"), amtOf);
    tiles = [["Payment records (not custody)", ksh(held)], ["Recorded releases (not payouts)", ksh(rel)], ["Active projects", active]];
  } else {
    const led = await db(sb.from("ledger").select("*").eq("fundi_id", me.id));
    const earned = sum(led.filter(l => l.type === "release_out"), l => l.net);
    const pending = sum(led.filter(l => l.type === "release_out" && l.payout_status === "pending"), l => l.net);
    const secured = sum(ms.filter(m => ["secured", "working", "delivered"].includes(m.status)), amtOf);
    tiles = [["Earned (after fee)", ksh(earned)], ["Payout being sent", ksh(pending)], ["Test/recorded status (not funds)", ksh(secured)], ["Active jobs", active]];
    const bids = await db(sb.from("bids").select("*").eq("fundi_id", me.id).eq("status", "pending"));
    if (bids.length) extra = `<p class="note">You have ${bids.length} quote(s) waiting for a client's answer. See them on the <a href="#/jobs">Job board</a>.</p>`;
  }
  return page(`<h2>${me.role === "client" ? t("My projects") : t("My jobs")}</h2>
    <div class="actions" style="margin:8px 0 14px">${me.role === "client" ? '<a class="btn btn-green btn-sm" href="#/post">Post a job</a><a class="btn btn-ghost btn-sm" href="#/fundis">Find fundis</a>' : '<a class="btn btn-green btn-sm" href="#/jobs">Browse jobs</a><a class="btn btn-ghost btn-sm" href="#/profile">Update profile</a>'}<a class="btn btn-ghost btn-sm" href="#/notifications">Notifications</a></div>
    <div class="stats">${tiles.map(x => `<div class="stat"><b>${x[1]}</b><span>${x[0]}</span></div>`).join("")}</div>${extra}
    ${me.role === "client" ? `<a class="btn btn-green btn-sm" href="#/post">${t("Post a job")}</a>` : ""}
    ${projs.length ? projs.map(p => projCard(p, ms.filter(m => m.project_id === p.id), me.role === "client" ? (p.fundi_id ? "Fundi: " + nm(names, p.fundi_id) : "Waiting for quotes") : "Client: " + nm(names, p.client_id))).join("")
      : `<p class="empty">${me.role === "client" ? 'No projects yet. <a href="#/post">Post your first job</a>.' : 'No jobs yet. Send quotes on the <a href="#/jobs">Job board</a>.'}</p>`}`);
};


/* ---------- field agent operations ---------- */
VIEWS.agent = async () => {
  if (!session) return loginPrompt();
  if (!me) return noProfile();
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    if (me.role !== "field_agent" || !myAgent || !myAgent.active) return page('<div class="warnbox">This account is not an active Kazi Safi field agent.</div>');
    const result = await window.KS_API.get("/field-agent/assignments");
    const assignments = result.assignments || [];
    return page('<h2>Field Agent Workspace</h2><p class="sub">Inspect assigned projects and submit factual evidence. You cannot approve payments or release money.</p><div class="warnbox">Only inspect assigned work. Obtain permission before taking photos and never photograph national IDs.</div>' +
      (assignments.length ? assignments.map(a => '<div class="panel" style="margin-top:12px"><h3>' + esc(a.project?.title || "Assigned project") + '</h3><div class="meta">' + esc(a.project?.location || "") + ' · ' + esc(a.project?.status || "") + '</div><p class="note">' + esc(a.note || "Complete the assigned inspection and submit your observations.") + '</p>' +
      '<form data-form="agentInspection" data-assignment="' + a._id + '"><label>Verified completion (%)</label><input name="progress" type="number" min="0" max="100" value="100" required><label>Recommendation</label><select name="recommendation"><option value="approve">Approve — work appears complete</option><option value="follow_up">Follow-up needed</option><option value="reject">Reject — significant issues</option></select><label>Inspection checklist</label><div class="checks"><label><input type="checkbox" name="identity" required> Fundi identity matched</label><label><input type="checkbox" name="scope" required> Work matches agreed scope</label><label><input type="checkbox" name="materials" required> Materials match agreement</label><label><input type="checkbox" name="workmanship" required> Workmanship checked</label><label><input type="checkbox" name="site" required> Site safety checked</label></div><label>Findings</label><textarea name="findings" required minlength="10" maxlength="5000"></textarea><label>Inspection photographs</label><input type="file" name="evidence" accept="image/jpeg,image/png,image/webp" multiple required><button class="btn btn-green" type="submit">Submit inspection report</button></form></div>').join("") : '<p class="empty">No inspections are currently assigned to you.</p>'));
  }
  if (!myAgent || !myAgent.active) return page('<div class="warnbox">This account is not an active Kazi Safi field agent. Contact an administrator if you believe this is a mistake.</div>');
  const assignments = await db(sb.from("field_agent_assignments").select("*").eq("agent_id", me.id).eq("status", "assigned").order("created_at", { ascending: false }));
  const ids = assignments.map(a => a.project_id);
  const [projects, milestones, inspections] = await Promise.all([
    ids.length ? db(sb.from("projects").select("*").in("id", ids)) : [],
    ids.length ? db(sb.from("milestones").select("*").in("project_id", ids).order("idx")) : [],
    ids.length ? db(sb.from("field_inspections").select("*").in("project_id", ids).order("submitted_at", { ascending: false })) : []
  ]);
  let h = '<h2>Field Agent Workspace</h2><p class="sub">Inspect assigned projects, record what you see and submit evidence. You cannot approve payments or release money.</p>';
  h += '<div class="warnbox">Only inspect the assigned project and milestone. Obtain permission before taking photographs, avoid capturing unrelated people or private documents, and report concerns honestly.</div>';
  if (!assignments.length) h += '<p class="empty">No active inspections assigned to you yet.</p>';
  for (const a of assignments) {
    const p = projects.find(x => x.id === a.project_id) || {};
    const pms = milestones.filter(x => x.project_id === a.project_id);
    const delivered = pms.filter(x => x.status === "delivered");
    const reports = inspections.filter(x => x.assignment_id === a.id);
    h += '<div class="panel" style="margin-top:12px"><h3>'+esc(p.title || "Assigned project")+'</h3><div class="meta">'+esc(p.area || "")+' · '+ksh(p.budget || 0)+' · '+esc(p.category || "")+'</div>';
    h += reports.length ? '<h4>Previous inspection reports</h4>'+reports.map(x=>'<div class="rv"><b>'+esc(x.status)+'</b> · '+esc(x.progress_percent)+'% · '+esc(x.recommendation)+'<div class="meta">'+fmtT(x.submitted_at)+' · '+esc(x.findings)+'</div></div>').join("") : "";
    if (delivered.length) {
      h += '<form data-form="agentInspection" data-assignment="'+a.id+'" data-project="'+a.project_id+'" class="panel" style="margin-top:10px"><h4>Submit milestone inspection</h4><label>Milestone</label><select name="milestone" required>'+delivered.map(m=>'<option value="'+m.id+'">'+esc(m.label)+' · '+ksh(m.amount)+'</option>').join("")+'</select><label>Verified completion (%)</label><input name="progress" type="number" min="0" max="100" value="100" required><label>Inspection checklist</label><div class="checks"><label><input type="checkbox" name="identity" required> Fundi identity matched the assigned profile</label><label><input type="checkbox" name="scope" required> Work matches the agreed scope</label><label><input type="checkbox" name="materials" required> Materials match the agreement</label><label><input type="checkbox" name="workmanship" required> Workmanship and finish checked</label><label><input type="checkbox" name="site" required> Site condition and safety checked</label></div><label>Recommendation</label><select name="recommendation"><option value="approve">Approve — work appears complete</option><option value="hold">Hold — needs further review</option><option value="rework">Rework — corrections needed</option></select><label>Findings (10–2,000 characters)</label><textarea name="findings" required minlength="10" maxlength="2000"></textarea><label>Inspection photographs</label><input type="file" name="evidence" accept="image/jpeg,image/png,image/webp" multiple required><button class="btn btn-green" type="submit">Submit inspection report</button></form>';
    } else h += '<p class="note">No delivered milestone is waiting for inspection.</p>';
    h += '</div>';
  }
  return page(h);
};

/* ---------- one project ---------- */
VIEWS.project = async r => {
  if (!session) return loginPrompt();
  if (!me) return noProfile();
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    if (!/^[a-f0-9]{24}$/i.test(r.id)) return VIEWS.notfound();
    const [result, stageResult, disputeResult, activityResult, visitResult] = await Promise.all([
      window.KS_API.get("/projects/" + r.id),
      window.KS_API.get("/projects/" + r.id + "/stages"),
      window.KS_API.get("/projects/" + r.id + "/disputes"),
      window.KS_API.get("/projects/" + r.id + "/activity"),
      window.KS_API.get("/projects/" + r.id + "/visit-passes")
    ]);
    const p = result.project, quotes = result.quotes || [], milestones = result.milestones || [];
    const stages = stageResult.stages || [], disputes = disputeResult.disputes || [], activity = activityResult.activity || [], visitPasses = visitResult.visitPasses || [];
    if (!p) return page('<p class="empty">Project not found.</p>');
    const isClient = p.client && p.client.id === me.id;
    const isFundi = p.fundi && p.fundi.id === me.id;
    const quoteCards = isClient && p.status === "open" ? quotes.map(q =>
      '<div class="proj"><h3>' + esc(q.fundi || "Fundi") + ' · ' + ksh(q.amount) + '</h3><p>' + esc(q.message || "") + '</p><button class="btn btn-green btn-sm" data-act="acceptMongoQuote" data-pid="' + p.id + '" data-qid="' + q.id + '">Accept quote</button></div>'
    ).join("") : "";
    const msCards = milestones.map(m => '<div class="proj"><b>' + esc(m.title) + '</b> · ' + ksh(m.amount) + '<div class="meta">' + esc(m.status) + ' · ' + m.percentage + '%' + (m.approvedAt ? ' · Client accepted' : '') + '</div>' + (isClient && m.status === "unpaid" ? '<button class="btn btn-green btn-sm" data-act="pay" data-ms="' + m.id + '" data-amt="' + m.amount + '">Pay milestone with M-Pesa</button>' : '') + (isFundi && m.status === "secured" ? '<button class="btn btn-green btn-sm" data-act="mongoMilestoneAction" data-pid="' + p.id + '" data-ms="' + m.id + '" data-action="start">Start work</button>' : '') + (isFundi && m.status === "working" ? '<button class="btn btn-green btn-sm" data-act="mongoMilestoneAction" data-pid="' + p.id + '" data-ms="' + m.id + '" data-action="deliver">Mark delivered</button>' : '') + (isClient && m.status === "delivered" && !m.approvedAt ? '<button class="btn btn-green btn-sm" data-act="mongoMilestoneAction" data-pid="' + p.id + '" data-ms="' + m.id + '" data-action="accept">Accept delivery</button>' : '') + '</div>').join("");
    const projectPhotos = (result.photos || []).map(photo => '<img src="' + esc(pubUrl(photo.key)) + '" alt="Project reference photo" loading="lazy">').join("");
    const progressPhotos = (result.progressPhotos || []).map(photo => '<img src="' + esc(pubUrl(photo.key)) + '" alt="Work progress photo" loading="lazy">').join("");
    const stageCards = stages.map(st => '<div class="proj"><b>' + esc(st.title) + '</b><div class="meta">Stage ' + (st.sequence + 1) + ' · ' + esc(st.status) + '</div><p>' + esc(st.description || "") + '</p><div class="actions">' +
      (isClient && st.status === "proposed" ? '<button class="btn btn-green btn-sm" data-act="mongoStageAction" data-pid="' + p.id + '" data-stage="' + st._id + '" data-action="approve">Approve stage</button><button class="btn btn-red btn-sm" data-act="mongoStageAction" data-pid="' + p.id + '" data-stage="' + st._id + '" data-action="reject">Request changes</button>' : '') +
      (isFundi && st.status === "approved" ? '<button class="btn btn-green btn-sm" data-act="mongoStageAction" data-pid="' + p.id + '" data-stage="' + st._id + '" data-action="start">Start stage</button>' : '') +
      (isFundi && st.status === "in_progress" ? '<button class="btn btn-green btn-sm" data-act="mongoStageAction" data-pid="' + p.id + '" data-stage="' + st._id + '" data-action="complete">Mark complete</button>' : '') +
      '</div><div class="pics">' + (st.photos || []).map(photo => '<img src="' + esc(pubUrl(photo.key)) + '" alt="Stage progress photo">').join("") + '</div>' +
      (isFundi && st.status === "in_progress" ? '<label class="btn btn-ghost btn-sm" for="stage-photo-' + st._id + '">Add progress photo</label><input type="file" id="stage-photo-' + st._id + '" accept="image/*" hidden data-change="stagePhoto" data-pid="' + p.id + '" data-stage="' + st._id + '">' : '') +
      '</div>').join("");
    const visitPanel = p.fundi ? '<section class="panel" style="margin-top:14px"><h3>Site visit access</h3>' + (isClient ? '<button class="btn btn-ghost btn-sm" data-act="issueMongoVisitPass" data-pid="' + p.id + '">Issue one-time visit pass</button><p class="note">Share the code and PIN with your assigned fundi through the project chat. The pass expires after 24 hours.</p>' : '') + (isFundi && visitPasses.some(v => v.status === "issued") ? '<form data-form="visitPin" data-pid="' + p.id + '" style="margin-top:10px"><label>Visit pass code</label><input name="token" required minlength="24"><label>Six-digit PIN</label><input name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required><button class="btn btn-green btn-sm" type="submit">Verify visit pass</button></form>' : '') + (visitPasses.length ? '<div class="meta" style="margin-top:8px">' + visitPasses.map(v => '<span class="badge">' + esc(v.status) + '</span> · expires ' + fmtT(v.expiresAt)).join('<br>') + '</div>' : '<p class="meta">No visit passes issued yet.</p>') + '</section>' : '';
    const disputeCards = disputes.map(d => '<div class="disp"><b>Project dispute</b> <span class="badge">' + esc(d.status) + '</span><p>' + esc(d.reason) + '</p></div>').join("");
    const timeline = activity.map(a => '<div class="mrow"><b>' + esc(a.action.replace(/_/g, " ")) + '</b><div class="meta">' + esc(a.actor?.fullName || "System") + ' · ' + fmtT(a.createdAt) + '</div></div>').join("");
    const chat = p.fundi ? '<div class="panel" style="margin-top:12px"><h3>Project conversation</h3><a class="btn btn-ghost btn-sm" href="#/chat/' + (isClient ? p.fundi.id : p.client.id) + '?p=' + p.id + '">Open project chat</a><button class="btn btn-ghost btn-sm" type="button" data-act="openSafetyReport" data-project="' + p.id + '">Report safety concern</button></div>' : "";
    const cancelButton = isClient && p.status === "open" ? '<button class="btn btn-red btn-sm" data-act="cancelMongoProject" data-id="' + p.id + '">Cancel project</button>' : "";
    const propose = isFundi && ["hired", "in_progress"].includes(p.status) ? '<div class="panel"><h3>Propose a work stage</h3><form data-form="stageAdd" data-pid="' + p.id + '"><label>Stage title</label><input name="title" required minlength="2" maxlength="100"><label>Details</label><textarea name="description" maxlength="2000"></textarea><button class="btn btn-green btn-sm" type="submit">Submit stage for approval</button></form></div>' : "";
    const disputeForm = (isClient || isFundi) && !disputes.some(d => d.status === "open") ? '<div class="panel"><h3>Raise a dispute</h3><form data-form="dispute" data-pid="' + p.id + '"><label>Explain the issue</label><textarea name="reason" required minlength="10" maxlength="3000"></textarea><button class="btn btn-red btn-sm" type="submit">Submit dispute</button></form><p class="note">A dispute records the issue for review. It does not move or refund money.</p></div>' : "";
    const reviewForm = isClient && p.status === "completed" ? '<div class="panel"><h3>Review your fundi</h3><form data-form="review" data-pid="' + p.id + '"><label>Rating</label><select name="rating"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select><label>Review</label><textarea name="body" maxlength="2000"></textarea><button class="btn btn-green btn-sm" type="submit">Submit review</button></form></div>' : "";
    return page('<a class="meta" href="#/projects">&larr; My projects</a><div class="panel" style="margin-top:10px"><h2>' + esc(p.title) + '</h2><div class="meta">' + esc(p.category || "") + ' · ' + esc(p.location) + ' · ' + ksh(p.budget) + ' · ' + esc(p.status) + (p.deadline ? ' · Needed by ' + fmtD(p.deadline) : '') + '</div><p style="margin-top:8px">' + esc(p.description) + '</p><p class="meta">Client: ' + esc(p.client?.fullName || "Client") + (p.fundi ? ' · Fundi: ' + esc(p.fundi.fullName) : "") + '</p></div>' +
      (projectPhotos ? '<h3 style="margin:18px 0 8px">Project reference photos</h3><div class="pics">' + projectPhotos + '</div>' : '') +
      (progressPhotos ? '<h3 style="margin:18px 0 8px">Work progress photos</h3><div class="pics">' + progressPhotos + '</div>' : '') +
      cancelButton +
      (quoteCards ? '<h3 style="margin:18px 0 8px">Quotes</h3>' + quoteCards : '') +
      (msCards ? '<h3 style="margin:18px 0 8px">Milestones</h3>' + msCards : '<p class="note">Milestones appear after a quote is accepted. Payments are not enabled yet.</p>') +
      (stages.length ? '<h3 style="margin:18px 0 8px">Work stages</h3>' + stageCards : '') + propose +
      visitPanel + (disputeCards ? '<h3 style="margin:18px 0 8px">Disputes</h3>' + disputeCards : '') + disputeForm + reviewForm + chat +
      '<section class="panel" style="margin-top:14px"><h3>Project activity history</h3>' + (timeline || '<p class="meta">No activity recorded yet.</p>') + '</section>');
  }
  if (!UUID.test(r.id)) return VIEWS.notfound();
  const p = await db(sb.from("projects").select("*").eq("id", r.id).maybeSingle());
  if (!p) return page('<p class="empty">Project not found.</p>');
  const [ms, photos, bids, disputes, rev, clientRev, stages, stagePhotos, stageActivity, activity, fieldInspections] = await Promise.all([
    db(sb.from("milestones").select("*").eq("project_id", p.id).order("idx")),
    db(sb.from("progress_photos").select("*").eq("project_id", p.id).order("created_at")),
    db(sb.from("bids").select("*").eq("project_id", p.id)),
    db(sb.from("disputes").select("*").eq("project_id", p.id).order("created_at")),
    db(sb.from("reviews").select("*").eq("project_id", p.id).maybeSingle()),
    db(sb.from("client_reviews").select("*").eq("project_id", p.id).maybeSingle()),
    db(sb.from("project_stages").select("*").eq("project_id", p.id).order("idx")),
    db(sb.from("stage_photos").select("*").eq("project_id", p.id).order("created_at")),
    db(sb.from("stage_activity").select("*").eq("project_id", p.id).order("created_at")),
    db(sb.from("project_activity").select("*").eq("project_id", p.id).order("created_at", { ascending: false }).limit(100)),
    db(sb.from("field_inspections").select("*").eq("project_id", p.id).order("submitted_at", { ascending: false }))
  ]);
  const names = await namesFor([p.client_id, p.fundi_id, ...bids.map(b => b.fundi_id)]);
  const signed = await signedMap(photos.map(x => x.path));
  const stageSigned = await signedMap(stagePhotos.map(x => x.path));
  const isClient = p.client_id === me.id, isFundi = p.fundi_id === me.id, isAdmin = me.role === "admin";
  const otherId = isClient ? p.fundi_id : isFundi ? p.client_id : null;
  const myBid = bids.find(b => b.fundi_id === me.id);
  const visits = (isClient || isFundi) ? await db(sb.from("visit_checkins").select("*").eq("project_id", p.id).order("checked_in_at", { ascending: false }).limit(5)) : [];
  const visitLog = visits.length ? visits.map(v => '<div class="meta">Verified visit: ' + fmtT(v.checked_in_at) + '</div>').join("") : '<p class="meta">No verified visits recorded yet.</p>';
  let h = `<a class="meta" href="#/projects">&larr; ${isClient ? t("My projects") : t("My jobs")}</a>
    <div class="panel" style="margin-top:10px"><h2 style="margin:0">${esc(p.title)}</h2>
    <div style="margin:6px 0">${msBadge(p, ms)}</div>
    <div class="meta">Project ref: KS-${p.id.slice(0,8).toUpperCase()} &middot; ${esc(p.category)} &middot; ${esc(p.area)} &middot; ${ksh(p.budget)}${p.deadline ? " &middot; Needed by " + fmtD(p.deadline) : ""}</div>
    <div class="meta">${personChip(names, p.client_id, "Client")}${p.fundi_id ? personChip(names, p.fundi_id, "Fundi") : ""}</div>
    ${p.details ? `<p style="margin-top:8px">${esc(p.details)}</p>` : ""}
    <div class="actions" style="margin-top:10px">
      ${otherId ? `<a class="btn btn-ghost btn-sm" href="#/chat/${otherId}?p=${p.id}">Chat with ${esc(nm(names, otherId).split(" ")[0])}</a><button class="btn btn-ghost btn-sm" type="button" data-act="openSafetyReport" data-user="${otherId}" data-project="${p.id}">Report safety concern</button>` : ""}
      ${isClient && ["open", "hired"].includes(p.status) && !ms.some(m => m.status !== "unpaid") ? `<button class="btn btn-red btn-sm" data-act="cancelProject" data-pid="${p.id}">Cancel project</button>` : ""}
      ${me.role === "fundi" && p.status === "open" && !isClient ? `<button class="btn btn-green btn-sm" data-act="quote" data-pid="${p.id}" data-budget="${p.budget}" data-title="${esc(p.title)}" data-price="${myBid ? myBid.price : ""}" data-msg="${myBid ? esc(myBid.message || "") : ""}">${myBid ? "Change quote" : t("Send quote")}</button>` : ""}
    </div></div>`;

  if (p.status === "hired" && isClient) {
    h += '<div class="panel" style="margin-top:12px"><h3>Safe arrival verification</h3>' +
      '<p class="note">When the fundi arrives, scan the QR code shown in their Kazi Safi app. Check that the photo and name match the person standing in front of you before revealing the PIN.</p>' +
      '<button class="btn btn-green" data-act="scanVisitQr" data-pid="' + p.id + '">Scan fundi QR code</button>' + visitLog + '</div>';
  } else if (p.status === "hired" && isFundi) {
    h += '<div class="panel" style="margin-top:12px"><h3>Safe visit check-in</h3>' +
      '<p class="note">Generate a fresh QR pass when you arrive. The client scans it and shares a one-time PIN. Enter that PIN here to record the visit.</p>' +
      '<div class="actions"><button class="btn btn-green" data-act="issueVisitPass" data-pid="' + p.id + '">Show my visit QR</button>' +
      '<button class="btn btn-ghost" data-act="enterVisitPin" data-pid="' + p.id + '">Enter client PIN</button></div>' + visitLog + '</div>';
  }

  if (p.status === "open" && isClient) {
    h += `<h3 style="margin:18px 0 8px">Quotes from fundis (${bids.length})</h3>` + (bids.length ? bids.map(b => `<div class="proj"><div class="top"><div class="av">${esc(initials(nm(names, b.fundi_id)))}</div><div><h3>${esc(nm(names, b.fundi_id))} &middot; ${ksh(b.price)}</h3>
      <div class="meta">${b.price < p.budget ? "Below your budget" : b.price > p.budget ? "Above your budget" : "Matches your budget"}</div></div></div>
      ${b.message ? `<p style="margin-top:6px;font-size:14px">${esc(b.message)}</p>` : ""}
      <div class="actions" style="margin-top:8px"><a class="btn btn-ghost btn-sm" href="#/fundi/${b.fundi_id}">View profile</a><a class="btn btn-ghost btn-sm" href="#/chat/${b.fundi_id}?p=${p.id}">${t("Message")}</a>
      <button class="btn btn-green btn-sm" data-act="acceptBid" data-bid="${b.id}" data-name="${esc(nm(names, b.fundi_id))}" data-price="${b.price}">Accept this quote</button></div></div>`).join("") : '<p class="empty">No quotes yet. Verified fundis can see your job on the Job board.</p>');
  }
  if (p.status === "open" && myBid && !isClient) h += `<div class="safe-bar" style="margin-top:12px">Your quote: <b>${ksh(myBid.price)}</b> (${esc(myBid.status)}). The client will pick a fundi.</div>`;

  if (p.tracking_level === "large" && p.status !== "open" && p.status !== "cancelled") {
    const lockedPlan = stages.some(s => ["in_progress","completed"].includes(s.status)) || ms.some(m => ["working","delivered","released"].includes(m.status));
    h += '<section style="padding:18px 0"><h3>Detailed project progress</h3><p class="sub">The fundi proposes the construction stages. You review the plan, then follow progress photos and updates as each stage is completed.</p><div class="panel">';
    if (!stages.length) h += '<p class="meta">The fundi has not proposed the project stages yet.</p>';
    stages.forEach((stage, index) => {
      const badgeClass = stage.status === "completed" ? "ok" : stage.status === "rejected" ? "bad" : "";
      const badgeText = ({proposed:"Awaiting your review",approved:"Approved — waiting to start",in_progress:"In progress",completed:"Completed",rejected:"Changes requested"})[stage.status] || stage.status;
      const priorDone = index === 0 || stages.slice(0,index).every(x => x.status === "completed");
      const pics = stagePhotos.filter(x => x.stage_id === stage.id);
      const events = stageActivity.filter(x => x.stage_id === stage.id);
      let controls = "";
      if (isClient && stage.status === "proposed") controls = '<button class="btn btn-green btn-sm" data-act="stageApprove" data-stage="'+stage.id+'">Approve stage</button><button class="btn btn-red btn-sm" data-act="stageReject" data-stage="'+stage.id+'">Request changes</button>';
      if (isFundi && stage.status === "rejected") controls = '<button class="btn btn-ghost btn-sm" data-act="stageDelete" data-stage="'+stage.id+'">Remove rejected stage</button>';
      if (isFundi && stage.status === "approved" && priorDone) controls = '<button class="btn btn-green btn-sm" data-act="stageStart" data-stage="'+stage.id+'">Start this stage</button>';
      if (isFundi && stage.status === "in_progress") controls = '<label class="btn btn-ghost btn-sm" for="stage-photo-'+stage.id+'" style="margin:0;display:inline-block">Add progress photo</label><input type="file" id="stage-photo-'+stage.id+'" accept="image/*" hidden data-change="stagePhoto" data-pid="'+p.id+'" data-stage="'+stage.id+'"> <button class="btn btn-green btn-sm" data-act="stageComplete" data-stage="'+stage.id+'">Mark stage complete</button>';
      h += '<div class="mrow '+(stage.status === "completed" ? "done" : (stage.status === "in_progress" ? "now" : ""))+'" style="flex-direction:column;gap:7px"><div style="display:flex;gap:10px;align-items:flex-start"><span class="dot"></span><div style="flex:1"><b>'+(index+1)+'. '+esc(stage.title)+'</b> <span class="badge '+badgeClass+'">'+badgeText+'</span>'+(stage.description ? '<p class="meta">'+esc(stage.description)+'</p>' : '')+'<p class="meta">'+(stage.started_at ? 'Started '+fmtT(stage.started_at) : '')+(stage.completed_at ? ' · Completed '+fmtT(stage.completed_at) : '')+'</p></div></div>';
      if (pics.length) h += '<div class="pics">'+pics.map(x => stageSigned[x.path] ? '<img src="'+esc(stageSigned[x.path])+'" alt="Stage progress photo" data-act="bigpic" data-src="'+esc(stageSigned[x.path])+'" style="cursor:zoom-in">' : '').join('')+'</div>';
      if (events.length) h += '<div class="meta">'+events.map(ev => esc(({proposed:"Proposed",approved:"Client approved",rejected:"Changes requested",started:"Work started",completed:"Stage completed",note:"Update"})[ev.action] || ev.action)+' · '+fmtT(ev.created_at)+(ev.note ? ' — '+esc(ev.note) : '')).join('<br>')+'</div>';
      if (controls) h += '<div class="actions">'+controls+'</div>';
      h += '</div>';
    });
    if (isFundi && p.status === "hired" && !lockedPlan) h += '<form data-form="stageAdd" data-pid="'+p.id+'" style="border-top:1px solid var(--line);padding-top:12px;margin-top:10px"><b>Propose a work stage</b><label>Stage name</label><input name="title" required minlength="2" maxlength="100" placeholder="e.g. Assemble bed frame"><label>What will happen in this stage?</label><textarea name="description" maxlength="500" placeholder="Describe the work the client should expect"></textarea><button class="btn btn-green btn-sm" type="submit">Add stage for client approval</button></form>';
    if (isClient) h += '<p class="note">Approve or request changes to proposed stages. The fundi cannot start a stage until you approve it. Progress updates do not release payments.</p>';
    if (isFundi && lockedPlan) h += '<p class="note">The approved work plan is locked once a stage starts. Discuss any major scope changes with the client in chat.</p>';
    h += '</div></section>';
  }

  if (ms.length) {
    const fee = settings.fee;
    h += `<h3 style="margin:18px 0 8px">Payment milestones</h3><div class="panel">`;
    ms.forEach((m, i) => {
      const prevDone = i === 0 || ms[i - 1].status === "released";
      const mp = photos.filter(x => x.milestone_id === m.id);
      let act = "";
      if (isClient) {
        if (m.status === "unpaid" && prevDone && p.status === "hired") {
        if (settings.demo) act = `<button class="btn btn-green btn-sm" data-act="pay" data-ms="${m.id}" data-amt="${m.amount}" data-label="${esc(m.label)}">Test pay ${ksh(m.amount)}</button>`;
        
        else act = `<button class="btn btn-green btn-sm" data-act="pay" data-ms="${m.id}" data-amt="${m.amount}" data-label="${esc(m.label)}">Pay with M-Pesa ${ksh(m.amount)}</button><span class="meta">M-Pesa STK Push · Kazi Safi checkout</span>`;
      }
        else if (m.status === "secured") act = settings.demo ? '<span class="meta">Test status only — no real money is held by Kazi Safi.</span>' : '<span class="meta">M-Pesa payment verified and funds secured. Work can proceed under the agreed milestone terms.</span>';
        else if (m.status === "working") act = '<span class="meta">The fundi is working. Check the photos below.</span>';
        else if (m.status === "delivered") act = (settings.demo ? `<button class="btn btn-green btn-sm" data-act="approve" data-ms="${m.id}" data-amt="${m.amount}">Test approval</button>` : '<span class="meta">Delivery recorded. Payout is disabled until a matching customer payment and approved payment-partner arrangement are confirmed.</span>') + ` <button class="btn btn-red btn-sm" data-act="dispute" data-ms="${m.id}">${t("Raise dispute")}</button>`;
      } else if (isFundi) {
        if (m.status === "unpaid") act = '<span class="meta">Waiting for the client to pay this milestone.</span>';
        else if (m.status === "secured") act = `<button class="btn btn-green btn-sm" data-act="start" data-ms="${m.id}">${t("Start work")}</button>`;
        else if (m.status === "working") act = `<label class="btn btn-ghost btn-sm" for="ph-${m.id}" style="margin:0;display:inline-block">Add progress photo</label><input type="file" id="ph-${m.id}" accept="image/*" hidden data-change="progressPhoto" data-pid="${p.id}" data-ms="${m.id}"> <button class="btn btn-green btn-sm" data-act="deliver" data-ms="${m.id}">${t("Mark as delivered")}</button>`;
        else if (m.status === "delivered") act = '<span class="meta">Waiting for the client to approve.</span>';
      }
      const net = m.status === "released" && isFundi ? ` &middot; you receive ${ksh(m.amount - Math.round(m.amount * fee / 100))} after the ${fee}% fee` : "";
      h += `<div class="mrow ${m.status === "released" ? "done" : (m.status !== "unpaid" && m.status !== "refunded" ? "now" : "")}" style="flex-direction:column;gap:6px">
        <div style="display:flex;gap:10px"><span class="dot"></span><div><b>${esc(m.label)}</b> &middot; ${m.pct}% &middot; ${ksh(m.amount)}<div class="meta">${t(MS_LABEL[m.status])}${net}</div></div></div>
        ${mp.length ? `<div class="pics">${mp.map(x => signed[x.path] ? `<img src="${esc(signed[x.path])}" alt="Progress photo" data-act="bigpic" data-src="${esc(signed[x.path])}" style="cursor:zoom-in">` : "").join("")}</div>` : ""}
        ${act ? `<div class="actions">${act}</div>` : ""}</div>`;
    });
    h += "</div>";
    if (isClient && ms.some(m => m.status === "unpaid")) h += `<p class="note">${settings.demo ? "Test mode: payments are simulated." : ""} Only pay inside Kazi Safi. Money paid outside the app is not protected.</p>`;
  }
  disputes.forEach(d => {
    const m = ms.find(x => x.id === d.milestone_id);
    h += `<div class="disp"><b>Dispute on "${esc(m ? m.label : "milestone")}"</b> <span class="badge ${d.status === "open" ? "bad" : "ok"}">${d.status === "open" ? "Under review" : "Resolved: " + (d.decision === "release" ? "money released to the fundi" : "money refunded to the client")}</span>
      <p class="meta" style="margin-top:6px">Reason: ${esc(d.reason || "")}</p>${d.status === "open" ? '<p class="note">Kazi Safi reviews the chat and the photos. The money stays held until a decision is made.</p>' : ""}
      ${d.status === "open" && isAdmin ? `<div class="actions"><button class="btn btn-green btn-sm" data-act="resolve" data-d="${d.id}" data-dec="release">Release to fundi</button><button class="btn btn-red btn-sm" data-act="resolve" data-d="${d.id}" data-dec="refund">Refund client</button></div>` : ""}</div>`;
  });
  if (p.status === "completed") {
    if (isClient) {
      if (rev) h += `<h3 style="margin:18px 0 8px">Your review of the fundi</h3><div class="rv"><span class="stars">${"&#9733;".repeat(rev.rating)}</span> ${esc(rev.body || "")}</div>`;
      else h += `<h3 style="margin:18px 0 8px">Rate ${esc(nm(names, p.fundi_id))}</h3><div class="panel"><form data-form="review" data-pid="${p.id}"><label>Rating</label><select name="rating"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select><label>How was the work?</label><textarea name="body" minlength="3" maxlength="1000" required></textarea><div style="margin-top:10px"><button class="btn btn-green btn-sm" type="submit">Submit review</button></div></form></div>`;
    }
    if (isFundi) {
      if (clientRev) h += `<h3 style="margin:18px 0 8px">Your review of the client</h3><div class="rv"><span class="stars">${"&#9733;".repeat(clientRev.rating)}</span> ${esc(clientRev.body || "")}</div>`;
      else h += `<h3 style="margin:18px 0 8px">Rate your client</h3><div class="panel"><form data-form="clientReview" data-pid="${p.id}"><label>Rating</label><select name="rating"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select><label>How was the client experience?</label><textarea name="body" minlength="3" maxlength="1000" required></textarea><div style="margin-top:10px"><button class="btn btn-green btn-sm" type="submit">Submit client review</button></div></form></div>`;
    }
  }
  h += '<section class="panel" style="margin-top:14px"><h3>Project activity history</h3><p class="sub">A record of project updates and messages. Private chat content is not copied into this history.</p>' +
    (activity.length ? '<div class="timeline">' + activity.map(ev => '<div class="mrow"><b>' + esc(ev.event_type.replace(/_/g, ' ')) + '</b><div class="meta">' + esc(ev.summary) + ' · ' + fmtT(ev.created_at) + '</div></div>').join('') + '</div>' : '<p class="meta">No activity recorded yet.</p>') + '</section>';


  if (fieldInspections.length) {
    h += '<section class="panel" style="margin-top:14px"><h3>Kazi Safi field inspection reports</h3><p class="sub">Independent site observations. The report does not replace your own review or guarantee the work.</p>';
    for (const ins of fieldInspections) {
      const reportPhotos=[];
      for (const path of (ins.evidence_paths||[])) { const u=await sb.storage.from("field-inspections").createSignedUrl(path,300); if(u.data&&u.data.signedUrl) reportPhotos.push(u.data.signedUrl); }
      const checks=ins.checklist||{};
      h += '<div class="rv"><b>'+esc(ins.status)+'</b> · '+esc(ins.progress_percent)+'% · '+esc(ins.recommendation)+'<div class="meta">Inspection submitted '+fmtT(ins.submitted_at)+'</div><p>'+esc(ins.findings)+'</p><div class="meta">Identity: '+(checks.identity_matched?'Checked':'Not checked')+' · Scope: '+(checks.scope_matches?'Checked':'Not checked')+' · Materials: '+(checks.materials_match?'Checked':'Not checked')+' · Workmanship: '+(checks.workmanship_checked?'Checked':'Not checked')+' · Site safety: '+(checks.site_safety_checked?'Checked':'Not checked')+'</div><div class="pics">'+reportPhotos.map(u=>'<img src="'+esc(u)+'" alt="Field inspection evidence" data-act="bigpic" data-src="'+esc(u)+'">').join("")+'</div>'+(ins.review_note?'<p class="note">Review note: '+esc(ins.review_note)+'</p>':'')+'</div>';
    }
    h += '</section>';
  }

  if (p.tracking_level === "large" && p.status === "hired") {
    afterRender = () => { pollTimer = setInterval(() => refresh().catch(() => {}), 15000); };
  }
  return page(h);
};

/* ---------- notifications ---------- */
VIEWS.notifications = async () => {
  if (!session) return loginPrompt();
  if (!me) return noProfile();
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    const result = await window.KS_API.get("/notifications");
    const rows = result.notifications || [];
    return page('<h2>Notifications</h2><p class="sub">Project updates and messages that need your attention.</p>' +
      (rows.length ? rows.map(n => '<div class="proj" style="' + (n.readAt ? 'opacity:.72' : 'border-left:4px solid var(--green)') + '"><b>' + esc(n.title) + '</b><p style="margin:5px 0">' + esc(n.body) + '</p><div class="meta">' + fmtT(n.createdAt) + '</div><div class="actions">' +
      (n.link ? '<a class="btn btn-ghost btn-sm" href="#' + esc(n.link) + '">Open</a>' : '') +
      (!n.readAt ? '<button class="btn btn-ghost btn-sm" data-act="markNotification" data-id="' + n._id + '">Mark as read</button>' : '<span class="meta">Read</span>') + '</div></div>').join("") : '<p class="empty">You have no notifications yet.</p>'));
  }
  const rows = await db(sb.from("notifications").select("*").eq("user_id", me.id).order("created_at", { ascending: false }).limit(100));
  return page('<h2>Notifications</h2><p class="sub">Project updates and messages that need your attention.</p>' +
    (rows.length ? rows.map(n => '<div class="proj" style="' + (n.read_at ? 'opacity:.72' : 'border-left:4px solid var(--green)') + '"><b>' + esc(n.title) + '</b><p style="margin:5px 0">' + esc(n.body) + '</p><div class="meta">' + fmtT(n.created_at) + '</div><div class="actions">' + (n.project_id ? '<a class="btn btn-ghost btn-sm" href="#/project/' + n.project_id + '">Open project</a>' : '') + (!n.read_at ? '<button class="btn btn-ghost btn-sm" data-act="markNotification" data-id="' + n.id + '">Mark as read</button>' : '<span class="meta">Read</span>') + '</div></div>').join('') : '<p class="empty">You have no notifications yet.</p>'));
};

/* ---------- messages ---------- */
function bubbles(list) {
  return list.length ? list.map(m => `<div class="bub ${m.sender_id === me.id ? "me" : ""}">${esc(m.body)}<small>${fmtT(m.created_at)}</small></div>`).join("")
    : '<p class="meta" style="margin:auto">No messages yet. Say hi and agree the details here.</p>';
}
VIEWS.messages = async () => {
  if (!session) return loginPrompt();
  if (!me) return noProfile();
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    const result = await window.KS_API.get("/messages/inbox");
    const threads = result.threads || [];
    return page('<h2>' + t("Messages") + '</h2><p class="sub">Your project conversations are saved inside Kazi Safi.</p>' +
      (threads.length ? threads.map(x => '<a class="thread" href="#/chat/' + x.otherUserId + '?p=' + x.projectId + '"><div><b>' + esc(x.otherUserName) + ' · ' + esc(x.projectTitle) + '</b><div class="meta">' + esc(x.body.slice(0, 70)) + '</div></div><span class="meta">' + fmtT(x.createdAt) + '</span></a>').join("") : '<p class="empty">No project conversations yet. Open a project and contact its assigned fundi.</p>'));
  }
  const msgs = await db(sb.from("messages").select("*").or('sender_id.eq.' + me.id + ',recipient_id.eq.' + me.id).order("created_at", { ascending: false }).limit(300));
  const last = {};
  msgs.forEach(m => { const o = m.sender_id === me.id ? m.recipient_id : m.sender_id; if (!last[o]) last[o] = m; });
  const ids = Object.keys(last);
  const names = await namesFor(ids);
  return page('<h2>' + t("Messages") + '</h2>' +
    (ids.length ? ids.map(o => '<a class="thread" href="#/chat/' + o + '"><b>' + esc(nm(names, o)) + '</b><div class="meta">' + esc(last[o].body.slice(0, 70)) + '</div></a>').join("") : '<p class="empty">No chats yet.</p>'));
};
VIEWS.chat = async r => {
  if (!session) return loginPrompt();
  if (!me) return noProfile();
  const o = r.id, pid = r.query.get("p") || "";
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    if (!/^[a-f0-9]{24}$/i.test(pid)) return page('<div class="warnbox">Open a conversation from an assigned project so messages remain linked to the correct job.</div><a href="#/projects">My projects</a>');
    const load = async () => (await window.KS_API.get("/messages/" + pid)).messages || [];
    const first = await load();
    const redraw = async () => {
      const log = $("chatLog"); if (!log) return;
      const list = await load();
      const near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
      log.innerHTML = list.map(m => '<div class="bubble ' + (m.sender?._id?.toString() === me.id ? "mine" : "") + '"><div>' + esc(m.body) + '</div><small>' + esc(m.sender?.fullName || "User") + ' · ' + fmtT(m.createdAt) + '</small></div>').join("");
      if (near) log.scrollTop = log.scrollHeight;
    };
    afterRender = () => { const log = $("chatLog"); if (log) log.scrollTop = log.scrollHeight; window.__ksRedraw = redraw; pollTimer = setInterval(() => redraw().catch(() => {}), 7000); };
    return page('<a class="meta" href="#/project/' + pid + '">&larr; Back to project</a><h2 style="margin-top:6px">Project chat</h2><div class="safe-bar">Keep project discussions here. Never share passwords or M-Pesa PINs.</div><div class="chatlog" id="chatLog">' +
      first.map(m => '<div class="bubble ' + (m.sender?.id === me.id ? "mine" : "") + '"><div>' + esc(m.body) + '</div><small>' + esc(m.sender?.fullName || "User") + ' · ' + fmtT(m.createdAt) + '</small></div>').join("") +
      '</div><form class="chatform" data-form="chat" data-to="' + esc(o) + '" data-pid="' + pid + '"><input name="body" placeholder="Type a message" autocomplete="off" required maxlength="5000"><button class="btn btn-green btn-sm" type="submit">Send</button></form>');
  }
  if (!UUID.test(o) || o === me.id) return VIEWS.notfound();
  const pidLegacy = UUID.test(pid) ? pid : "";
  const names = await namesFor([o]);
  const load = () => db(sb.from("messages").select("*").or('and(sender_id.eq.' + me.id + ',recipient_id.eq.' + o + '),and(sender_id.eq.' + o + ',recipient_id.eq.' + me.id + ')').order("created_at").limit(500));
  const first = await load();
  const redraw = async () => { const log = $("chatLog"); if (!log) return; const list = await load(); log.innerHTML = bubbles(list); };
  afterRender = () => { const log = $("chatLog"); if (log) log.scrollTop = log.scrollHeight; window.__ksRedraw = redraw; pollTimer = setInterval(() => redraw().catch(() => {}), 6000); try { chan = sb.channel("chat-" + me.id + "-" + o).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => redraw().catch(() => {})).subscribe(); } catch (e) {} };
  return page('<a class="meta" href="' + (pidLegacy ? "#/project/" + pidLegacy : "#/messages") + '">&larr; Back</a><h2 style="margin-top:6px">' + personChip(names, o, "") + '</h2><div class="chatlog" id="chatLog">' + bubbles(first) + '</div><form class="chatform" data-form="chat" data-to="' + o + '" data-pid="' + pidLegacy + '"><input name="body" placeholder="Type a message" autocomplete="off" required maxlength="2000"><button class="btn btn-green btn-sm" type="submit">Send</button></form>');
};

/* ---------- profile ---------- */
/* ---------- profile ---------- */
VIEWS.profile = async r => {
  if (!session) return loginPrompt();
  if (!me) return noProfile();
  const priv = CFG.DATA_PROVIDER === "mongodb" ? { phone: me.phone || "", mpesa_number: me.mpesa_number || me.mpesaPhone || "" } : ((await db(sb.from("user_private").select("*").eq("id", me.id).maybeSingle())) || {});
  let fundiBlock = "";
  let identity = null;
  if (me.role === "fundi" && myFundi && CFG.DATA_PROVIDER === "mongodb") {
    fundiBlock = '<section class="panel" style="margin:16px 0"><h3>Identity verification</h3><p><span class="badge">' + esc(myFundi.identityStatus || "not_submitted") + '</span></p>' +
      ((myFundi.identityStatus === "approved") ? '<p class="note">Your identity documents have been approved.</p>' :
      '<form data-form="identitySubmit"><label>Full legal name</label><input name="legal_name" required minlength="3" value="' + esc(myFundi.identityLegalName || me.full_name || "") + '">' +
      '<label>National ID number</label><input name="id_number" required minlength="5" maxlength="30" autocomplete="off">' +
      '<label>Front of national ID</label><input name="id_front" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required>' +
      '<label>Back of national ID</label><input name="id_back" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required>' +
      '<label class="agree"><input type="checkbox" name="identity_consent" required><span>I consent to restricted processing of my ID for identity verification and security.</span></label>' +
      '<button class="btn btn-green" type="submit">Submit identity documents</button></form>') + '</section>' +
      '<h3 style="margin:18px 0 8px">Your work</h3><label>What do you make?</label><div class="checks" id="specs">' +
      CATS.map(c => '<label><input type="checkbox" name="spec" value="' + esc(c) + '" form="profForm" ' + ((myFundi.specialities || []).includes(c) ? "checked" : "") + '> ' + esc(c) + '</label>').join("") +
      '</div><div class="row"><div><label>Years of experience</label><input name="years" form="profForm" type="number" min="0" max="60" value="' + (myFundi.years_experience || 0) + '"></div><div></div></div><label>About your work</label><textarea name="bio" form="profForm">' + esc(myFundi.bio || "") + '</textarea><h3 style="margin:18px 0 8px">Photos of your past work</h3><p class="note">Upload up to 10 examples of your furniture work.</p><label class="btn btn-ghost btn-sm" for="pf" style="display:inline-block">Choose work photos</label><input type="file" id="pf" accept="image/*" multiple hidden data-change="portfolioPhoto"><div class="pgrid" style="margin-top:10px">' + (myFundi.portfolio || []).map(p => '<div><img src="' + esc(pubUrl(p.url)) + '" alt="Past work"><button class="btn btn-red btn-sm" data-act="delPhoto" data-path="' + esc(p.url) + '">Delete</button></div>').join("") + '</div>';
  } else if (me.role === "fundi" && myFundi) {
    const [photos, identityRows] = await Promise.all([
      db(sb.from("fundi_photos").select("*").eq("fundi_id", me.id).order("created_at", { ascending: false })),
      db(sb.from("fundi_identity_documents").select("legal_name,status,review_note,submitted_at,reviewed_at").eq("fundi_id", me.id).maybeSingle())
    ]);
    identity = identityRows || null;
    const idStatus = identity ? identity.status : "not_submitted";
    const idLabel = idStatus === "approved" ? "Identity documents approved" : idStatus === "rejected" ? "Identity documents need correction" : idStatus === "pending" ? "Identity documents awaiting review" : "Identity documents not submitted";
    fundiBlock = `<section class="panel" style="margin:16px 0"><h3>Identity verification</h3>
      <p><span class="badge ${idStatus === "approved" ? "ok" : idStatus === "rejected" ? "bad" : ""}">${idLabel}</span></p>
      <p class="note">To protect clients and support accountability, fundis must submit their legal name, national ID number and clear images of both sides of their ID. Only authorised Kazi Safi administrators can access these records. They are never shown on your public profile.</p>
      ${identity && identity.status === "approved" ? '<p class="note">Your ID documents have been approved. Your overall fundi verification also requires a profile photograph and reviewed work samples.</p>' : `<form data-form="identitySubmit">
        <label>Full legal name (as printed on your ID)</label><input name="legal_name" required minlength="3" value="${esc(identity && identity.legal_name || me.full_name || "")}">
        <label>National ID number</label><input name="id_number" required minlength="5" maxlength="30" autocomplete="off" placeholder="Enter your ID number">
        <label>Front of national ID</label><input name="id_front" type="file" accept="image/*,application/pdf" required>
        <label>Back of national ID</label><input name="id_back" type="file" accept="image/*,application/pdf" required>
        <p class="note">Accepted: JPG, PNG, WebP or PDF. Maximum 5 MB per file. Submit only your own documents.</p>
        <p class="note">Kazi Safi uses these details only for identity checks, account security and lawful incident handling. Access is restricted to authorised administrators; records are retained only as long as necessary under the applicable privacy policy and law.</p>
        <label class="agree"><input type="checkbox" name="identity_consent" required><span>I confirm these are my own documents and consent to Kazi Safi processing them for identity verification, security and lawful accountability purposes.</span></label>
        ${identity && identity.review_note ? `<p class="warnbox">Admin note: ${esc(identity.review_note)}</p>` : ""}
        <button class="btn btn-green" type="submit">${identity ? "Resubmit identity documents" : "Submit identity documents"}</button>
      </form>`}
    </section>
    <h3 style="margin:18px 0 8px">Your work</h3>
      <label>What do you make?</label><div class="checks" id="specs">${CATS.map(c => `<label><input type="checkbox" name="spec" value="${c}" form="profForm" ${(myFundi.specialities || []).includes(c) ? "checked" : ""}> ${c}</label>`).join("")}</div>
      <div class="row"><div><label>Years of experience</label><input name="years" form="profForm" type="number" min="0" max="60" value="${myFundi.years_experience || 0}"></div><div></div></div>
      <label>About your work</label><textarea name="bio" form="profForm">${esc(myFundi.bio || "")}</textarea>
      <h3 style="margin:18px 0 8px">Photos of your past work</h3>
      <p class="note">Add clear pictures of furniture you have made or repaired. At least one work photo is required for verification.</p>
      <label class="btn btn-ghost btn-sm" for="pf" style="display:inline-block">Choose from gallery or take work photos</label><input type="file" id="pf" accept="image/*" multiple hidden data-change="portfolioPhoto">
      <div class="pgrid" style="margin-top:10px">${photos.map(p => `<div><img src="${esc(pubUrl(p.path))}" alt="Past work" loading="lazy"><button class="btn btn-red btn-sm" style="width:100%;margin-top:4px" data-act="delPhoto" data-id="${p.id}" data-path="${esc(p.path)}">Delete</button></div>`).join("")}</div>`;
  }
  const statusLine = me.role === "fundi" && myFundi ? (myFundi.status === "verified" ? '<div class="ver">&#10003; Verified fundi</div>' : myFundi.status === "rejected" ? '<div class="badge bad">Verification was not approved. Review the identity section and contact Kazi Safi.</div>' : '<div class="badge">Verification pending: complete identity verification, profile photo and work portfolio checks.</div>') : "";
  return page(`<h2>${t("Profile")}</h2><p class="meta">${esc(session.user.email)} &middot; ${esc(me.role)}</p>${statusLine}
    <div class="panel" style="margin-top:12px"><div class="row" style="align-items:center;margin-bottom:14px"><div class="av" style="width:88px;height:88px;overflow:hidden;flex:0 0 88px">${me.avatar_path ? `<img src="${esc(avatarUrl(me.avatar_path))}" alt="Your profile photo" style="width:100%;height:100%;object-fit:cover">` : "?"}</div><div><b>Profile photograph <span class="badge ${me.avatar_path ? "ok" : "bad"}">${me.avatar_path ? "Photo saved" : "Required"}</span></b><p class="note">Use a clear, recent photo of your face. Clients use this to recognise who they are meeting.</p><label class="btn btn-ghost btn-sm" for="avatarFile">Choose from gallery or take photo</label><input id="avatarFile" type="file" accept="image/*" hidden data-change="avatarPhoto"></div></div>
    <form id="profForm" data-form="profile">
      <label>${t("Full name")}</label><input name="full_name" required minlength="2" value="${esc(me.full_name)}">
      <div class="row"><div><label>${t("Your area")}</label><input name="area" list="areas" value="${esc(me.area || "")}"></div>
      <div><label>${t("Phone number")}</label><input name="phone" inputmode="tel" value="${esc(priv.phone || "")}"></div></div>
      <datalist id="areas">${AREAS.map(a => `<option value="${a}">`).join("")}</datalist>
      ${me.role === "fundi" ? `<label>M-Pesa number for payouts</label><input name="mpesa" inputmode="tel" value="${esc(priv.mpesa_number || "")}">` : ""}
      ${fundiBlock}
      <p class="note">Your phone and M-Pesa numbers are private. Other users never see them.</p>
      <div style="margin-top:12px"><button class="btn btn-green" type="submit">${t("Save")}</button></div></form></div>`);
};

/* ---------- admin ---------- */
VIEWS.admin = async () => {
  if (!session) return loginPrompt();
  if (!me || me.role !== "admin") return page('<div class="warnbox">This page is for Kazi Safi admins only.</div>');
  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    const [identityResult, fundiResult, overviewResult, userResult, agentResult, projectResult, safetyResult, inspectionResult, disputeResult] = await Promise.all([
      window.KS_API.get("/admin/identity-documents"), window.KS_API.get("/admin/fundis"),
      window.KS_API.get("/admin/overview"), window.KS_API.get("/admin/users?limit=30"),
      window.KS_API.get("/admin/field-agents"), window.KS_API.get("/admin/projects?status=open"),
      window.KS_API.get("/admin/safety-reports"), window.KS_API.get("/admin/field-inspections"), window.KS_API.get("/admin/disputes")
    ]);
    const docs = identityResult.documents || [], fundis = fundiResult.fundis || [];
    const overview = overviewResult.overview || {}, users = userResult.users || [];
    const agents = agentResult.fieldAgents || [], openProjects = projectResult.projects || [];
    const safetyReports = safetyResult.reports || [], inspections = inspectionResult.inspections || [], disputes = disputeResult.disputes || [];
    return page('<h2>Admin dashboard</h2><div class="stats">' +
      [['Users', overview.users], ['Clients', overview.clients], ['Fundis', overview.fundis], ['Projects', overview.projects], ['Open jobs', overview.openProjects]].map(x => '<div class="stat"><b>' + Number(x[1] || 0) + '</b><span>' + x[0] + '</span></div>').join("") + '</div>' +
      '<h3 style="margin:18px 0 8px">Invite a field agent</h3><div class="panel"><form data-form="fieldAgentInvite"><label>Full name</label><input name="full_name" required minlength="2"><label>Email address</label><input name="email" type="email" required><div class="row"><div><label>Phone</label><input name="phone"></div><div><label>Home/service area</label><input name="area"></div></div><label>Service areas (comma separated)</label><input name="service_areas" placeholder="Nairobi, Kiambu, Machakos"><button class="btn btn-green btn-sm" type="submit">Send field-agent invitation</button></form></div>' +
      '<h3 style="margin:18px 0 8px">Field agents</h3>' +
      (agents.length ? agents.map(a => '<div class="proj"><b>' + esc(a.fullName) + '</b><div class="meta">' + esc(a.email) + ' · ' + esc(a.area) + ' · ' + (a.active ? 'Active' : 'Inactive') + '</div><button class="btn btn-ghost btn-sm" data-act="mongoFieldAgentActivation" data-id="' + a.userId + '" data-active="' + (!a.active) + '">' + (a.active ? 'Deactivate' : 'Activate') + '</button></div>').join("") : '<p class="empty">No field agents invited yet.</p>') +
      '<h3 style="margin:18px 0 8px">Assign field inspections</h3>' +
      (agents.filter(a => a.active).length && openProjects.length ? openProjects.map(p => '<div class="proj"><b>' + esc(p.title) + '</b><div class="meta">' + esc(p.location) + ' · ' + esc(p.status) + '</div><form data-form="fieldAgentAssign" data-pid="' + p.id + '"><label>Active field agent</label><select name="agent_id" required>' + agents.filter(a => a.active).map(a => '<option value="' + a.userId + '">' + esc(a.fullName) + '</option>').join("") + '</select><label>Inspection instructions</label><textarea name="note" maxlength="2000"></textarea><button class="btn btn-green btn-sm" type="submit">Assign inspection</button></form></div>').join("") : '<p class="empty">Activate a field agent and open a project before assigning an inspection.</p>') +
      '<h3 style="margin:18px 0 8px">Identity documents awaiting review</h3><p class="sub">Private ID files are visible only to administrators. Approving identity does not itself verify a fundi.</p>' +
      (docs.length ? docs.map(d => '<div class="proj"><h3>' + esc(d.fundiName) + '</h3><div class="meta">' + esc(d.fundiEmail) + ' · Legal name: ' + esc(d.legalName) + ' · Submitted ' + fmtT(d.submittedAt) + '</div><div class="pics"><img src="' + esc(fileUrl(d.frontKey)) + '" alt="Front of ID"><img src="' + esc(fileUrl(d.backKey)) + '" alt="Back of ID"></div><div class="actions"><button class="btn btn-green btn-sm" data-act="reviewMongoIdentity" data-id="' + d.id + '" data-status="approved">Approve ID</button><button class="btn btn-red btn-sm" data-act="reviewMongoIdentity" data-id="' + d.id + '" data-status="rejected">Reject ID</button></div></div>').join("") : '<p class="empty">No pending identity documents.</p>') +
      '<h3 style="margin:18px 0 8px">Fundi verification</h3>' +
      (fundis.length ? fundis.map(f => '<div class="proj"><h3>' + esc(f.fullName) + ' <span class="badge">' + esc(f.verificationStatus) + '</span></h3><div class="meta">' + esc(f.email) + ' · ID: ' + esc(f.identityStatus) + ' · Portfolio photos: ' + f.portfolioCount + ' · Account: ' + esc(f.accountStatus) + '</div><div class="actions">' +
        (f.verificationStatus !== "verified" ? '<button class="btn btn-green btn-sm" data-act="mongoFundiVerification" data-id="' + f.userId + '" data-status="verified">Verify fundi</button>' : '<span class="badge ok">Verified</span>') +
        (f.verificationStatus !== "rejected" ? '<button class="btn btn-red btn-sm" data-act="mongoFundiVerification" data-id="' + f.userId + '" data-status="rejected">Reject</button>' : '') + '</div></div>').join("") : '<p class="empty">No fundi profiles yet.</p>') +
      '<h3 style="margin:18px 0 8px">Pending field inspections</h3>' +
      (inspections.length ? inspections.map(i => '<div class="proj"><b>' + esc(i.projectTitle) + ' · ' + esc(i.agentName) + '</b><div class="meta">' + esc(i.recommendation) + ' · ' + i.progress + '% · ' + fmtT(i.createdAt) + '</div><p>' + esc(i.findings) + '</p><div class="pics">' + (i.evidence || []).map(key => '<img src="' + esc(fileUrl(key)) + '" alt="Inspection evidence">').join("") + '</div><div class="actions"><button class="btn btn-green btn-sm" data-act="reviewMongoInspection" data-id="' + i.id + '" data-status="approved">Approve report</button><button class="btn btn-red btn-sm" data-act="reviewMongoInspection" data-id="' + i.id + '" data-status="rejected">Reject report</button></div></div>').join("") : '<p class="empty">No inspection reports awaiting review.</p>') +
      '<h3 style="margin:18px 0 8px">Open disputes</h3><p class="note">Record an administrative decision only. This screen does not release or refund money.</p>' +
      (disputes.length ? disputes.map(d => '<div class="proj"><b>' + esc(d.projectTitle) + ' · ' + esc(d.raisedBy) + '</b><div class="meta">' + esc(d.status) + ' · ' + fmtT(d.createdAt) + '</div><p>' + esc(d.reason) + '</p><div class="actions"><button class="btn btn-ghost btn-sm" data-act="resolveMongoDispute" data-id="' + d.id + '" data-decision="release">Record decision: release</button><button class="btn btn-red btn-sm" data-act="resolveMongoDispute" data-id="' + d.id + '" data-decision="refund">Record decision: refund</button></div></div>').join("") : '<p class="empty">No open disputes.</p>') +
      '<h3 style="margin:18px 0 8px">Safety reports</h3>' +
      (safetyReports.length ? safetyReports.map(r => '<div class="proj"><b>' + esc(r.category) + ' · ' + esc(r.reporter?.fullName || "User") + '</b><div class="meta">' + esc(r.status) + ' · ' + fmtT(r.createdAt) + '</div><p>' + esc(r.description) + '</p><form data-form="updateSafetyReport" data-id="' + r._id + '"><select name="status"><option value="reviewing">Reviewing</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select><textarea name="resolution" placeholder="Admin notes / resolution" required minlength="5"></textarea><button class="btn btn-green btn-sm" type="submit">Save safety report</button></form></div>').join("") : '<p class="empty">No safety reports.</p>') +
      '<h3 style="margin:18px 0 8px">Recent accounts</h3>' + users.map(u => '<div class="thread"><div><b>' + esc(u.fullName) + '</b><div class="meta">' + esc(u.email) + ' · ' + esc(u.role) + ' · ' + esc(u.status) + '</div></div><button class="btn btn-ghost btn-sm" data-act="mongoAccountStatus" data-id="' + u.id + '" data-status="' + (u.status === "active" ? "suspended" : "active") + '">' + (u.status === "active" ? "Suspend" : "Activate") + '</button></div>').join(""));

  }
  const [fundis, disputes, delivered, heldMilestones, ledger, safetyReports, auditLogs] = await Promise.all([
    loadFundis(true),
    db(sb.from("disputes").select("*").eq("status", "open").order("created_at")),
    db(sb.from("milestones").select("*").eq("status", "delivered")),
    db(sb.from("milestones").select("*").in("status", ["secured", "working", "delivered", "disputed"]).order("updated_at", { ascending: false })),
    db(sb.from("ledger").select("*").order("created_at", { ascending: false }).limit(300)),
    db(sb.from("safety_reports").select("*").in("status", ["open", "reviewing"]).order("created_at", { ascending: false }).limit(100)),
    db(sb.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(100))
  ]);
  const priv = fundis.length ? await db(sb.from("user_private").select("*").in("id", fundis.map(f => f.id))) : [];
  const identityRows = fundis.length ? await db(sb.from("fundi_identity_documents").select("*").in("fundi_id", fundis.map(f => f.id))) : [];
  const identityLinks = {};
  for (const doc of identityRows) {
    const [front, back] = await Promise.all([
      sb.storage.from("identity-documents").createSignedUrl(doc.front_path, 300),
      sb.storage.from("identity-documents").createSignedUrl(doc.back_path, 300)
    ]);
    identityLinks[doc.fundi_id] = { front: front.data && front.data.signedUrl, back: back.data && back.data.signedUrl };
  }

  const [fieldAgents, allProfiles, largeProjects, fieldAssignments, pendingInspections] = await Promise.all([
    db(sb.from("field_agents").select("*").order("created_at", { ascending: false })),
    db(sb.from("profiles").select("id,full_name,role,area,created_at").order("created_at", { ascending: false })),
    db(sb.from("projects").select("id,title,budget,area,status").eq("status","hired").order("created_at", { ascending: false }).limit(100)),
    db(sb.from("field_agent_assignments").select("*").order("created_at", { ascending: false }).limit(150)),
    db(sb.from("field_inspections").select("*").eq("status","submitted").order("submitted_at", { ascending: false }).limit(100))
  ]);
  const hiredProjectIds = largeProjects.map(p=>p.id);
  const hiredMilestones = hiredProjectIds.length ? await db(sb.from("milestones").select("project_id,amount").in("project_id",hiredProjectIds)) : [];
  const totalsByProject = {};
  hiredMilestones.forEach(m=>{totalsByProject[m.project_id]=(totalsByProject[m.project_id]||0)+Number(m.amount||0);});
  largeProjects.splice(0,largeProjects.length,...largeProjects.filter(p=>(totalsByProject[p.id]||p.budget)>=30000));
  const activeAgentIds = fieldAgents.filter(a=>a.active).map(a=>a.user_id);
  const candidateProfiles = allProfiles.filter(x=>x.role==="client" && !fieldAgents.some(a=>a.user_id===x.id));
  const fieldNames = await namesFor([...fieldAgents.map(a=>a.user_id),...pendingInspections.map(i=>i.inspector_id)]);
  const fieldProjectIds = [...new Set([...fieldAssignments.map(a=>a.project_id),...pendingInspections.map(i=>i.project_id)])];
  const fieldProjects = fieldProjectIds.length ? await db(sb.from("projects").select("id,title,budget,area").in("id",fieldProjectIds)) : [];
  const fieldMilestoneIds = [...new Set(pendingInspections.map(i=>i.milestone_id))];
  const fieldMilestones = fieldMilestoneIds.length ? await db(sb.from("milestones").select("id,label,amount").in("id",fieldMilestoneIds)) : [];

  const overdue = delivered.filter(m => Date.now() - new Date(m.updated_at).getTime() > 3 * 864e5);
  const pids = [...new Set([...disputes.map(d => d.project_id), ...overdue.map(m => m.project_id), ...heldMilestones.map(m => m.project_id)])];
  const projs = pids.length ? await db(sb.from("projects").select("*").in("id", pids)) : [];
  const dms = disputes.length ? await db(sb.from("milestones").select("*").in("id", disputes.map(d => d.milestone_id))) : [];
  const names = await namesFor([...projs.map(p => p.client_id), ...projs.map(p => p.fundi_id), ...ledger.map(l => l.fundi_id)]);
  const dPhotos = disputes.length ? await db(sb.from("progress_photos").select("*").in("milestone_id", disputes.map(d => d.milestone_id))) : [];
  const signed = await signedMap(dPhotos.map(x => x.path));
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const held = sum(ledger.filter(l => l.type === "secured_in"), l => l.gross) - sum(ledger.filter(l => l.type === "release_out"), l => l.gross) - sum(ledger.filter(l => l.type === "refund_out"), l => l.gross);
  const fees = sum(ledger.filter(l => l.type === "release_out"), l => l.fee);
  const due = ledger.filter(l => l.type === "release_out" && l.payout_status === "pending");

  let h = `<h2>${t("Admin")}</h2><div class="stats">
    <button type="button" class="stat" data-act="adminJump" data-target="admin-held" style="text-align:left;font:inherit;color:inherit;cursor:pointer"><b>${ksh(held)}</b><span>Ledger balance (not custody) · View</span></button><div class="stat"><b>${ksh(fees)}</b><span>Fees earned</span></div>
    <button type="button" class="stat" data-act="adminJump" data-target="admin-payouts" style="text-align:left;font:inherit;color:inherit;cursor:pointer"><b>${ksh(sum(due, l => l.net))}</b><span>Payouts to send · View</span></button><button type="button" class="stat" data-act="adminJump" data-target="admin-disputes" style="text-align:left;font:inherit;color:inherit;cursor:pointer"><b>${disputes.length}</b><span>Open disputes · View</span></button></div>`;

  h += `<section class="panel" style="margin-top:14px"><h3>Payments · M-Pesa Daraja</h3><p class="note">Kazi Safi checkout is being prepared for an in-app M-Pesa STK Push. No external checkout pages are used. Live collections remain disabled until Safaricom credentials, callback verification and approved safeguarded-funds arrangements are configured.</p><span class="badge">Setup required</span><p class="note">Configure Daraja credentials as Supabase Edge Function secrets. Never enter API secrets in this dashboard or browser code.</p></section>`;

  const fundiById = Object.fromEntries(fundis.map(f => [f.id, f]));
  const pendingFundiCount = allProfiles.filter(p => p.role === "fundi" && (!fundiById[p.id] || fundiById[p.id].status !== "verified")).length;
  const clientCount = allProfiles.filter(p => p.role === "client").length;
  h += `<section id="admin-registrations" class="panel" style="margin-top:14px"><h3>Account registrations</h3>
    <div class="stats"><div class="stat"><b>${allProfiles.length}</b><span>Total registered accounts</span></div><div class="stat"><b>${pendingFundiCount}</b><span>Fundis awaiting review</span></div><div class="stat"><b>${clientCount}</b><span>Client accounts</span></div></div>
    <p class="note">Every account is listed here, including clients. Fundis remain unavailable to clients until identity and work checks are completed and an administrator verifies them.</p>
    ${allProfiles.length ? allProfiles.map(p => {
      const f = fundiById[p.id];
      const status = p.role === "fundi" ? (f ? f.status : "profile incomplete") : "registered";
      return `<div class="proj"><div class="top"><div><b>${esc(p.full_name || "Unnamed user")}</b> <span class="badge">${esc(p.role)}</span> <span class="badge ${status === "verified" ? "ok" : status === "rejected" ? "bad" : ""}">${esc(status)}</span><div class="meta">${esc(p.area || "Area not provided")} · Registered ${fmtT(p.created_at)}</div></div></div></div>`;
    }).join("") : '<p class="empty">No registered accounts found.</p>'}
  </section>`;
  h += `<section id="admin-safety-reports"><h3 style="margin:16px 0 8px">Safety reports needing attention (${safetyReports.length})</h3>`;
  if (!safetyReports.length) h += '<p class="empty">No open safety reports.</p>';
  for (const report of safetyReports) {
    const reportNames = await namesFor([report.reporter_id, report.reported_user_id]);
    h += `<div class="disp"><b>${esc(report.category.replace(/_/g, " "))}</b><div class="meta">Reported account: ${esc(nm(reportNames, report.reported_user_id))} · Submitted by: ${esc(nm(reportNames, report.reporter_id))} · ${fmtT(report.created_at)}</div><p style="margin:8px 0">${esc(report.details)}</p>${report.project_id ? `<a href="#/project/${report.project_id}">Open related project</a>` : ""}<div class="actions" style="margin-top:8px"><button class="btn btn-ghost btn-sm" data-act="updateSafetyReport" data-report="${report.id}" data-status="reviewing">Mark reviewing</button><button class="btn btn-green btn-sm" data-act="updateSafetyReport" data-report="${report.id}" data-status="resolved">Resolve</button><button class="btn btn-red btn-sm" data-act="updateSafetyReport" data-report="${report.id}" data-status="dismissed">Dismiss</button></div></div>`;
  }
  h += `</section>`;
  h += `<section id="admin-held"><h3 style="margin:16px 0 8px">Payment ledger records — not proof of custody</h3>`;
  h += heldMilestones.length ? heldMilestones.map(m => { const p = projs.find(x => x.id === m.project_id) || {}; return `<div class="proj"><b>${esc(p.title || "Project")}</b> &middot; ${esc(m.label)} &middot; ${ksh(m.amount)} <span class="badge">${esc(m.status)}</span><div class="meta">${p.id ? `<a href="#/project/${p.id}">Open project</a> · ` : ""}${fmtT(m.updated_at)}</div></div>`; }).join("") : '<p class="empty">No project payments are currently held.</p>';
  h += `</section><section id="admin-disputes"><h3 style="margin:16px 0 8px">Open disputes</h3>`;
  if (!disputes.length) h += '<p class="empty">No open disputes.</p>';
  for (const d of disputes) {
    const p = projs.find(x => x.id === d.project_id) || {}, m = dms.find(x => x.id === d.milestone_id) || {};
    const thread = (p.client_id && p.fundi_id) ? await db(sb.from("messages").select("*").or(`and(sender_id.eq.${p.client_id},recipient_id.eq.${p.fundi_id}),and(sender_id.eq.${p.fundi_id},recipient_id.eq.${p.client_id})`).order("created_at", { ascending: false }).limit(8)) : [];
    h += `<div class="disp"><b>${esc(p.title || "Project")}</b> &middot; ${esc(m.label || "")} &middot; ${ksh(m.amount)}
      <div class="meta">Client: ${esc(nm(names, p.client_id))} &middot; Fundi: ${esc(nm(names, p.fundi_id))}</div><p style="margin-top:6px">Reason: ${esc(d.reason || "")}</p>
      <div class="two"><div><div class="meta"><b>Latest chat</b></div>${thread.length ? thread.slice().reverse().map(x => `<div class="rv"><b>${x.sender_id === p.client_id ? "Client" : "Fundi"}:</b> ${esc(x.body)}</div>`).join("") : '<div class="rv meta">No messages.</div>'}</div>
      <div><div class="meta"><b>Photos</b></div><div class="pics">${dPhotos.filter(x => x.milestone_id === d.milestone_id).map(x => signed[x.path] ? `<img src="${esc(signed[x.path])}" alt="" data-act="bigpic" data-src="${esc(signed[x.path])}">` : "").join("") || '<span class="meta">No photos.</span>'}</div></div></div>
      <div class="actions" style="margin-top:8px"><button class="btn btn-green btn-sm" data-act="resolve" data-d="${d.id}" data-dec="release">Release to fundi</button><button class="btn btn-red btn-sm" data-act="resolve" data-d="${d.id}" data-dec="refund">Refund client</button></div></div>`;
  }

  h += `</section><h3 style="margin:16px 0 8px">Delivered, client silent for over 3 days</h3>`;
  h += overdue.length ? overdue.map(m => { const p = projs.find(x => x.id === m.project_id) || {}; return `<div class="proj"><b>${esc(p.title || "Project")}</b> &middot; ${esc(m.label)} &middot; ${ksh(m.amount)}
      <div class="meta">Delivered ${fmtT(m.updated_at)} &middot; Client: ${esc(nm(names, p.client_id))}</div><div class="actions" style="margin-top:6px"><button class="btn btn-green btn-sm" data-act="adminRelease" data-ms="${m.id}">Release to fundi</button></div></div>`; }).join("") : '<p class="empty">Nothing waiting.</p>';

  h += `<section id="admin-payouts"><h3 style="margin:16px 0 8px">Payouts to send to fundis</h3>`;
  h += due.length ? `<p class="note">Send each amount to the fundi's M-Pesa number, then tap Mark as paid.</p>` + due.map(l => { const pv = priv.find(x => x.id === l.fundi_id) || {}; return `<div class="proj"><b>${esc(nm(names, l.fundi_id))}</b> &middot; send <b>${ksh(l.net)}</b> to ${esc(pv.mpesa_number || pv.phone || "no number")}
      <div class="meta">Gross ${ksh(l.gross)}, fee ${ksh(l.fee)} &middot; ${fmtT(l.created_at)}</div><div class="actions" style="margin-top:6px"><button class="btn btn-green btn-sm" data-act="markPaid" data-l="${l.id}">Mark as paid</button></div></div>`; }).join("") : '<p class="empty">No payouts waiting.</p>';

  h += `</section><h3 style="margin:16px 0 8px">Fundis (${fundis.length})</h3>`;
  h += fundis.length ? fundis.map(f => {
    const pv = priv.find(x => x.id === f.id) || {};
    const canVerify = !!f.avatar && f.photos.length > 0 && identityRows.some(x => x.fundi_id === f.id && x.status === "approved");
    const doc = identityRows.find(x => x.fundi_id === f.id), links = identityLinks[f.id] || {};
    const identityMarkup = doc
      ? '<div class="panel" style="margin-top:10px"><b>Private identity verification</b><div class="meta">Legal name: ' + esc(doc.legal_name) + ' · ID number: ' + esc(doc.id_number) + ' · Status: ' + esc(doc.status) + '</div><div style="margin-top:6px">' + (links.front ? '<a href="' + esc(links.front) + '" target="_blank" rel="noopener">View ID front</a>' : 'Front unavailable') + ' · ' + (links.back ? '<a href="' + esc(links.back) + '" target="_blank" rel="noopener">View ID back</a>' : 'Back unavailable') + '</div>' + (doc.review_note ? '<p class="note">Previous note: ' + esc(doc.review_note) + '</p>' : '') + (doc.status !== "approved" ? '<div class="actions"><button class="btn btn-green btn-sm" data-act="identityReview" data-fundi="' + f.id + '" data-decision="approved">Approve ID documents</button><button class="btn btn-red btn-sm" data-act="identityReview" data-fundi="' + f.id + '" data-decision="rejected">Reject / request correction</button></div>' : '<span class="badge ok">ID approved</span>') + '</div>'
      : '<div class="warnbox">No national ID documents submitted yet.</div>';
    return `<div class="proj"><div class="top"><div class="av" style="overflow:hidden">${f.avatar ? `<img src="${esc(f.avatar)}" alt="${esc(f.name)} profile photo" style="width:100%;height:100%;object-fit:cover">` : esc(initials(f.name))}</div><div><b>${esc(f.name)}</b> <span class="badge ${f.status === "verified" ? "ok" : f.status === "rejected" ? "bad" : ""}">${esc(f.status)}</span>
      <div class="meta">${esc(f.area)} &middot; ${f.years} yrs &middot; Phone ${esc(pv.phone || "-")} &middot; M-Pesa ${esc(pv.mpesa_number || "-")}</div></div></div>
      ${identityMarkup}
      ${(f.bio ? '<p class="meta" style="margin-top:6px">' + esc(f.bio) + '</p>' : '') + (f.photos.length ? '<div class="pics" style="margin-top:6px">' + f.photos.slice(0, 6).map(p => '<img src="' + esc(p.url) + '" alt="" data-act="bigpic" data-src="' + esc(p.url) + '">' ).join('') + '</div>' : '<p class="meta">No photos uploaded.</p>')}
      <div class="actions" style="margin-top:8px">${f.status !== "verified" ? (canVerify ? `<button class="btn btn-green btn-sm" data-act="adminStatus" data-fundi="${f.id}" data-s="verified">Verify (ID and work checked)</button>` : `<span class="note">Approved ID documents, a profile photo and at least one work photo are required before verification.</span>`) : `<button class="btn btn-ghost btn-sm" data-act="adminStatus" data-fundi="${f.id}" data-s="pending">Remove verification</button>`}
      ${f.status !== "rejected" ? `<button class="btn btn-red btn-sm" data-act="adminStatus" data-fundi="${f.id}" data-s="rejected">Reject</button>` : ""}</div></div>`; }).join("") : '<p class="empty">No fundis yet.</p>';

  h += '<section id="admin-field-ops"><h3 style="margin:18px 0 8px">Kazi Safi Project Assurance — Field Operations</h3><p class="note">Large projects (KSh 30,000+) require an approved field inspection for each milestone before release. Agents report evidence; only admins review reports. This does not activate or represent real payment custody.</p>';
  h += '<div class="panel"><h4>Register a field agent</h4><p class="note">Only activate a person after you have personally checked their identity, profile photograph and phone contact. This approval is recorded in the admin audit log.</p>';
  h += candidateProfiles.length ? '<form data-form="fieldAgentEnroll"><label>Existing client account</label><select name="user_id" required>'+candidateProfiles.map(x=>'<option value="'+x.id+'">'+esc(x.full_name)+' · '+esc(x.area||"Area not set")+'</option>').join("")+'</select><label>Service areas (comma separated)</label><input name="areas" placeholder="Ruiru, Juja, Thika"><button class="btn btn-green" type="submit">Activate as field agent</button></form>' : '<p class="empty">No eligible client accounts available to register. Create a normal account for the person first.</p>';
  h += '</div>';
  h += '<div class="panel" style="margin-top:10px"><h4>Assign an agent to a large project</h4>';
  h += largeProjects.length && activeAgentIds.length ? '<form data-form="fieldAgentAssign"><label>Project</label><select name="project_id" required>'+largeProjects.map(p=>'<option value="'+p.id+'">'+esc(p.title)+' · '+esc(p.area)+' · '+ksh(p.budget)+'</option>').join("")+'</select><label>Field agent</label><select name="agent_id" required>'+fieldAgents.filter(a=>a.active).map(a=>'<option value="'+a.user_id+'">'+esc(nm(fieldNames,a.user_id))+' · '+esc((a.service_areas||[]).join(", "))+'</option>').join("")+'</select><label>Instructions (optional)</label><input name="note" placeholder="Inspect the completed furniture and agreed materials"><button class="btn btn-green" type="submit">Assign field agent</button></form>' : '<p class="empty">You need an active field agent and an awarded project of at least KSh 30,000 to make an assignment.</p>';
  h += '</div><h4 style="margin-top:14px">Registered field agents ('+fieldAgents.length+')</h4>';
  h += fieldAgents.length ? fieldAgents.map(a=>'<div class="proj"><b>'+esc(nm(fieldNames,a.user_id))+'</b> <span class="badge '+(a.active?'ok':'bad')+'">'+(a.active?'Active':'Inactive')+'</span><div class="meta">Areas: '+esc((a.service_areas||[]).join(", ")||"Not specified")+'</div><button class="btn btn-ghost btn-sm" data-act="fieldAgentToggle" data-user="'+a.user_id+'" data-active="'+a.active+'">'+(a.active?'Deactivate agent':'Reactivate agent')+'</button></div>').join("") : '<p class="empty">No field agents registered yet.</p>';
  h += '<h4 style="margin-top:14px">Recent assignments ('+fieldAssignments.length+')</h4>';
  h += fieldAssignments.length ? fieldAssignments.slice(0,30).map(a=>{const p=fieldProjects.find(x=>x.id===a.project_id)||{};return '<div class="rv"><b>'+esc(p.title||"Project")+'</b> · '+esc(nm(fieldNames,a.agent_id))+' · '+esc(a.status)+'<div class="meta">'+esc(p.area||"")+' · '+fmtT(a.created_at)+'</div></div>';}).join("") : '<p class="empty">No field assignments yet.</p>';
  h += '<h4 style="margin-top:14px">Inspection reports awaiting admin review ('+pendingInspections.length+')</h4>';
  if (!pendingInspections.length) h += '<p class="empty">No inspection reports awaiting review.</p>';
  for (const i of pendingInspections) {
    const p=fieldProjects.find(x=>x.id===i.project_id)||{}, m=fieldMilestones.find(x=>x.id===i.milestone_id)||{};
    const links=[];
    for (const path of (i.evidence_paths||[])) { const u=await sb.storage.from("field-inspections").createSignedUrl(path,300); if(u.data&&u.data.signedUrl) links.push(u.data.signedUrl); }
    h += '<div class="disp"><b>'+esc(p.title||"Project")+' · '+esc(m.label||"Milestone")+'</b><div class="meta">Agent: '+esc(nm(fieldNames,i.inspector_id))+' · '+esc(i.progress_percent)+'% · '+esc(i.recommendation)+' · '+fmtT(i.submitted_at)+'</div><p>'+esc(i.findings)+'</p><div class="meta">Checklist: '+esc(JSON.stringify(i.checklist||{}))+'</div><div class="pics">'+links.map(u=>'<img src="'+esc(u)+'" alt="Inspection evidence" data-act="bigpic" data-src="'+esc(u)+'">').join("")+'</div><div class="actions" style="margin-top:8px"><button class="btn btn-green btn-sm" data-act="fieldInspectionReview" data-inspection="'+i.id+'" data-decision="approved">Approve inspection</button><button class="btn btn-red btn-sm" data-act="fieldInspectionReview" data-inspection="'+i.id+'" data-decision="rejected">Reject report</button></div></div>';
  }
  h += '</section>';

  h += `<section id="admin-audit"><h3 style="margin:16px 0 8px">Sensitive admin action history</h3><p class="note">Records role changes, fundi verification decisions, identity review status, dispute outcomes and payout status changes. Identity numbers and ID images are never copied here.</p>`;
  if (!auditLogs.length) h += '<p class="empty">No sensitive admin actions recorded yet.</p>';
  else {
    const actorNames = await namesFor(auditLogs.map(x => x.actor_id).filter(Boolean));
    h += auditLogs.map(x => `<div class="rv"><b>${esc(x.action.replace(/_/g, " "))}</b><div class="meta">${esc(x.entity_type)} · ${esc(x.entity_id || "")} · ${esc(nm(actorNames, x.actor_id) || "System")} · ${fmtT(x.created_at)}</div><div class="meta">Before: ${esc(JSON.stringify(x.before_state || {}))} → After: ${esc(JSON.stringify(x.after_state || {}))}</div></div>`).join("");
  }
  h += `</section>`;
  return page(h);
};

/* ================= actions (buttons) ================= */
const ACTS = {
  adminJump(el) { const target = document.getElementById(el.dataset.target); if (target) target.scrollIntoView({ behavior: "smooth", block: "start" }); },
  async updateSafetyReport(el) {
    const note = prompt("Optional admin note (do not include ID numbers or passwords):") || "";
    if (!confirm("Update this safety report to " + el.dataset.status + "?")) return;
    await rpc("fn_admin_update_safety_report", { p_report: el.dataset.report, p_status: el.dataset.status, p_note: note });
    toast("Safety report updated."); refresh();
  },
  async fieldAgentToggle(el) {
    const active = el.dataset.active === "true";
    if (!confirm((active ? "Deactivate" : "Reactivate") + " this field agent?")) return;
    await rpc("fn_admin_set_field_agent", { p_user: el.dataset.user, p_active: !active, p_areas: [] });
    toast(active ? "Field agent deactivated." : "Field agent reactivated."); refresh();
  },
  async fieldInspectionReview(el) {
    const decision = el.dataset.decision;
    const note = decision === "rejected" ? (prompt("Explain what needs correction (required):") || "") : "";
    if (decision === "rejected" && !note.trim()) return;
    if (!confirm(decision === "approved" ? "Approve this field inspection? The report must show full completion and recommend approval." : "Reject this inspection report?")) return;
    await rpc("fn_admin_review_field_inspection", { p_inspection: el.dataset.inspection, p_decision: decision, p_note: note });
    toast("Inspection review saved."); refresh();
  },
  async identityReview(el) {
    const decision = el.dataset.decision;
    const note = decision === "rejected" ? (prompt("What must the fundi correct?") || "") : "";
    if (decision === "rejected" && !note.trim()) return;
    if (!confirm(decision === "approved" ? "Confirm that the ID images and legal name match the original ID presented by this fundi?" : "Reject these identity documents and request corrections?")) return;
    await rpc("fn_review_fundi_identity", { p_fundi: el.dataset.fundi, p_decision: decision, p_note: note });
    toast(decision === "approved" ? "ID documents approved. Complete the remaining fundi checks before full verification." : "Identity documents rejected; fundi must resubmit.");
    refresh();
  },
  toggleLang() { lang = lang === "en" ? "sw" : "en"; lsSet("ks_lang", lang); refresh(); },
  toggleTheme() { theme = theme === "dark" ? "light" : "dark"; lsSet("ks_theme", theme); applyTheme(); },
  modalBackdrop(el, e) { if (e.target === el) closeModal(); },
  closeModal() { closeModal(); },
  reload() { render(); },
  async issueVisitPass(el) {
    const result = await rpc("fn_issue_visit_pass", { p_project: el.dataset.pid });
    if (!window.QRCode || !window.QRCode.toCanvas) throw new Error("QR generator did not load. Refresh and try again.");
    openModal('<h3>Your Kazi Safi visit QR</h3><p class="note">Show this code to the client. It expires in 10 minutes and can only be used once.</p><div style="text-align:center;padding:12px"><canvas id="visitQr"></canvas></div><p class="meta" style="text-align:center">Keep this QR inside the Kazi Safi app. Do not post or share it elsewhere.</p>');
    await window.QRCode.toCanvas($("visitQr"), "KAZISAFI|1|" + el.dataset.pid + "|" + result.token, { width: 250, margin: 2 });
  },
  enterVisitPin(el) {
    openModal('<h3>Confirm client visit PIN</h3><p class="note">Ask the client to read the six-digit PIN displayed in their Kazi Safi app.</p>' +
      '<form data-form="visitPin" data-pid="' + el.dataset.pid + '"><label>Six-digit PIN</label><input name="pin" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" required autocomplete="one-time-code">' +
      '<div style="margin-top:12px"><button class="btn btn-green" type="submit">Verify visit</button></div></form>');
  },
  async scanVisitQr(el) {
    if (!window.Html5Qrcode) throw new Error("QR scanner did not load. Refresh and try again.");
    openModal('<h3>Scan fundi visit QR</h3><p class="note">Allow camera access. Scan the QR displayed by the assigned fundi.</p><div id="qrReader" style="width:100%;max-width:360px;margin:auto"></div><p class="meta">If the person or photo does not match your assigned fundi, do not reveal the PIN.</p>');
    const scanner = new window.Html5Qrcode("qrReader");
    window.__ksQrScanner = scanner;
    let handled = false;
    try {
      await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 220, height: 220 } }, async decoded => {
        if (handled) return;
        handled = true;
        try {
          const parts = String(decoded).split("|");
          if (parts.length !== 4 || parts[0] !== "KAZISAFI" || parts[1] !== "1" || parts[2] !== el.dataset.pid) throw new Error("This QR code does not belong to this Kazi Safi job.");
          await scanner.stop(); await scanner.clear(); window.__ksQrScanner = null;
          const result = await rpc("fn_scan_visit_qr", { p_project: el.dataset.pid, p_token: parts[3] });
          window.__ksPendingVisitPin = result;
          const photo = result.avatar_path ? '<img src="' + esc(avatarUrl(result.avatar_path)) + '" alt="Assigned fundi profile photo" style="width:92px;height:92px;border-radius:50%;object-fit:cover">' : "";
          openModal('<h3>Check the fundi identity</h3><div style="text-align:center;padding:12px">' + photo + '<h3>' + esc(result.fundi_name || "Assigned fundi") + '</h3></div>' +
            '<div class="warnbox">Before revealing the PIN, make sure the person physically present matches this verified profile photograph and name. If they do not match, stop the visit.</div>' +
            '<button class="btn btn-green" data-act="revealVisitPin">The person matches — show PIN</button>' +
            '<button class="btn btn-ghost" data-act="closeModal" style="margin-left:8px">Do not confirm</button>');
        } catch (err) { window.__ksQrScanner = null; toast(niceErr(err)); closeModal(); }
      });
    } catch (err) {
      window.__ksQrScanner = null;
      closeModal();
      throw new Error("Camera could not start. Check browser camera permission and try again. " + niceErr(err));
    }
  },
  revealVisitPin() {
    const data = window.__ksPendingVisitPin;
    if (!data || !data.pin) throw new Error("This PIN is no longer available. Scan a fresh QR code.");
    window.__ksPendingVisitPin = null;
    openModal('<h3>Show this one-time PIN to the fundi</h3><div style="font-size:38px;font-weight:800;letter-spacing:8px;text-align:center;padding:20px 4px">' + esc(data.pin) + '</div>' +
      '<p class="note">The PIN expires in 5 minutes and can be used once. The fundi must enter it in their own Kazi Safi account.</p><button class="btn btn-ghost" data-act="closeModal">Close</button>');
  },
  openSafetyReport(el) {
    if (!session || !me) throw new Error("Please log in to report an account.");
    openModal('<h3>Report a safety concern</h3><p class="note">For safety, impersonation, harassment or suspected fraud. For a payment milestone issue, use Raise dispute instead.</p>' +
      '<form data-form="safetyReport" data-user="' + esc(el.dataset.user) + '" data-project="' + esc(el.dataset.project || "") + '">' +
      '<label>Reason</label><select name="category" required><option value="identity_concern">Identity or impersonation concern</option><option value="unsafe_behaviour">Unsafe behaviour</option><option value="harassment">Harassment or threats</option><option value="fraud_or_payment">Suspected fraud or off-platform payment</option><option value="work_quality">Serious work-quality concern</option><option value="other">Other</option></select>' +
      '<label>What happened?</label><textarea name="details" minlength="10" maxlength="2000" required placeholder="Describe what happened and when."></textarea>' +
      '<p class="note">Do not include passwords, full ID numbers or bank details.</p><button class="btn btn-green" type="submit">Submit report</button></form>');
  },
  async mongoAccountStatus(el) {
    if (!confirm((el.dataset.status === "suspended" ? "Suspend" : "Activate") + " this account?")) return;
    await window.KS_API.patch("/admin/users/" + el.dataset.id + "/status", { status: el.dataset.status });
    toast("Account status updated."); refresh();
  },
  async mongoFieldAgentActivation(el) {
    await window.KS_API.patch("/admin/field-agents/" + el.dataset.id + "/activation", { active: el.dataset.active === "true" });
    toast("Field-agent access updated."); refresh();
  },
  async reviewMongoInspection(el) {
    const reviewNote = window.prompt("Administrator review note (optional):") || "";
    await window.KS_API.patch("/admin/field-inspections/" + el.dataset.id + "/review", { status: el.dataset.status, reviewNote });
    toast("Inspection review saved."); refresh();
  },
  async resolveMongoDispute(el) {
    if (!confirm("Record this dispute decision? This does not move funds or execute a refund.")) return;
    await window.KS_API.patch("/disputes/" + el.dataset.id + "/resolve", { decision: el.dataset.decision });
    toast("Dispute decision recorded. No funds were moved."); refresh();
  },
  async mongoFundiVerification(el) {
    if (!confirm((el.dataset.status === "verified" ? "Verify" : "Reject") + " this fundi? Verification requires approved ID, profile photo and at least one portfolio image.")) return;
    await window.KS_API.patch("/admin/fundis/" + el.dataset.id + "/verification", { verificationStatus: el.dataset.status });
    toast("Fundi verification updated."); refresh();
  },
  async reviewMongoIdentity(el) {
    const reviewNote = el.dataset.status === "rejected" ? window.prompt("Explain what the fundi must correct:") : "";
    if (el.dataset.status === "rejected" && (!reviewNote || reviewNote.trim().length < 5)) return;
    if (!confirm((el.dataset.status === "approved" ? "Approve" : "Reject") + " these identity documents?")) return;
    await window.KS_API.patch("/admin/identity-documents/" + el.dataset.id, { status: el.dataset.status, reviewNote: reviewNote || "" });
    toast("Identity review saved."); refresh();
  },
  async markNotification(el) {
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.patch("/notifications/" + el.dataset.id + "/read", {}); refresh(); return;
    }
    await db(sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", el.dataset.id).eq("user_id", me.id));
    refresh();
  },
  bigpic(el) { openModal(`<img src="${esc(el.dataset.src)}" alt="Photo" style="width:100%;border-radius:12px;margin-top:8px">`); },
  signupTab(el) {
    document.querySelectorAll('[data-act="signupTab"]').forEach(b => b.classList.toggle("on", b === el));
    $("roleIn").value = el.dataset.role;
    $("fundiBlock").classList.toggle("hidden", el.dataset.role !== "fundi");
  },
  useEst() { const v = estimate(); if (v) { $("budget").value = v; toast("Budget set to " + ksh(v)); } },
  quote(el) {
    const d = el.dataset;
    openModal(`<h3>Send your quote</h3><p class="meta">${esc(d.title)} &middot; Client budget ${ksh(d.budget)}</p>
      <form data-form="quote" data-pid="${d.pid}"><label>Your price (KSh)</label><input name="price" type="number" min="1000" step="500" required value="${esc(d.price || d.budget)}">
      <label>Estimated completion time (days)</label><input name="days" type="number" min="1" max="365" value="14" required>
      <label>Message to the client (wood, timeline, what is included)</label><textarea name="message" required>${esc(d.msg || "")}</textarea>
      <p class="note">If the client accepts, the price is split into 3 milestones: 30% / 40% / 30%. You will be paid ${100 - settings.fee}% of each after the ${settings.fee}% Kazi Safi fee.</p>
      <div style="margin-top:12px"><button class="btn btn-green" type="submit">${t("Send quote")}</button></div></form>`);
  },
  acceptBid(el) {
    if (!confirm("Accept the quote from " + el.dataset.name + " for " + ksh(el.dataset.price) + "? By accepting, you confirm that this is the agreed price for the project details shown above. Other quotes will be declined.")) return;
    return rpc("fn_accept_bid", { p_bid: el.dataset.bid }).then(() => { toast("Quote accepted. Now pay the first milestone to start."); refresh(); });
  },
  async issueMongoVisitPass(el) {
    if (!confirm("Issue a one-time visit pass that expires after 24 hours?")) return;
    const result = await window.KS_API.post("/projects/" + el.dataset.pid + "/visit-passes", {});
    const pass = result.visitPass;
    openModal('<h3>One-time site visit pass</h3><p>Share both details with your assigned fundi in the project chat. This pass expires ' + esc(fmtT(pass.expiresAt)) + '.</p><label>Visit pass code</label><textarea readonly rows="3">' + esc(pass.token) + '</textarea><label>Six-digit PIN</label><input readonly value="' + esc(pass.pin) + '"><p class="note">The code and PIN are shown only once. Do not share them publicly.</p>');
    refresh();
  },
  async cancelMongoProject(el) {
    if (!confirm("Cancel this open project? It cannot be cancelled here after a quote has been accepted.")) return;
    await window.KS_API.patch("/projects/" + el.dataset.id + "/cancel", {});
    toast("Project cancelled."); refresh();
  },
  async mongoMilestoneAction(el) {
    const action = el.dataset.action;
    const prompt = action === "accept" ? "Accept this delivered milestone? This records your approval but does not release funds or initiate a payout." : action === "start" ? "Start work on this funded milestone?" : "Mark this milestone as delivered for the client to inspect?";
    if (!confirm(prompt)) return;
    await window.KS_API.patch("/projects/" + el.dataset.pid + "/milestones/" + el.dataset.ms, { action });
    toast(action === "accept" ? "Delivery accepted. No payout was made." : action === "start" ? "Work started." : "Milestone marked as delivered.");
    refresh();
  },
  async mongoStageAction(el) {
    const action = el.dataset.action;
    if (action === "reject" && !confirm("Request changes to this proposed stage?")) return;
    await window.KS_API.patch("/projects/" + el.dataset.pid + "/stages/" + el.dataset.stage, { action });
    toast("Project stage updated."); refresh();
  },
  acceptMongoQuote(el) {
    if (!confirm("Accept this quote? This records the agreed price and creates milestones. It does not collect or hold money.")) return;
    return window.KS_API.post("/projects/" + el.dataset.pid + "/accept-quote/" + el.dataset.qid, {})
      .then(() => { toast("Quote accepted. Payments are not enabled yet."); refresh(); });
  },
  cancelProject(el) {
    if (!confirm("Cancel this project?")) return;
    return rpc("fn_cancel_project", { p_project: el.dataset.pid }).then(() => { toast("Project cancelled."); refresh(); });
  },
  async pay(el) {
    const d = el.dataset;
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      openModal(`<h3>Pay with M-Pesa</h3><p class="note">Milestone amount: <b>${ksh(d.amt)}</b>. Enter the Safaricom number that should receive the STK Push. Live collections remain disabled until safeguarded custody approval is configured.</p><label for="mpesaPhone">M-Pesa phone number</label><input id="mpesaPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="07XXXXXXXX or 2547XXXXXXXX" maxlength="13"><button class="btn btn-green" style="width:100%;margin:12px 0" data-act="payMpesa" data-ms="${d.ms}" data-amt="${d.amt}">Send M-Pesa request</button><p class="note">Never share your M-Pesa PIN.</p>`); return;
    }
    if (settings.demo) {
      openModal(`<h3>Pay ${ksh(d.amt)} <span class="badge">test mode</span></h3>
        <p class="note">This legacy demo payment is simulated and does not move real money.</p>
        <button class="btn btn-green" data-act="confirmPay" data-ms="${d.ms}">Confirm test payment</button>`);
      return;
    }
    if (!session?.access_token) throw new Error("Please sign in again before paying.");
    openModal(`<h3>Pay with M-Pesa</h3>
      <p class="note">Milestone amount: <b>${ksh(d.amt)}</b>. Enter the Safaricom M-Pesa number that should receive the STK Push.</p>
      <label for="mpesaPhone">M-Pesa phone number</label>
      <input id="mpesaPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="07XXXXXXXX or 2547XXXXXXXX" maxlength="13">
      <button class="btn btn-green" style="width:100%;margin:12px 0" data-act="payMpesa" data-ms="${d.ms}" data-amt="${d.amt}">Send M-Pesa request</button>
      <p class="note">You will approve the payment on your phone. Never share your M-Pesa PIN with anyone.</p>`);
  },
  async payMpesa(el) {
    const phone = ($("mpesaPhone")?.value || "").trim();
    if (!/^0[17]\\d{8}$/.test(phone) && !/^254[17]\\d{8}$/.test(phone) && !/^\\+254[17]\\d{8}$/.test(phone)) {
      throw new Error("Enter a valid Kenyan Safaricom number, e.g. 0712345678.");
    }
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      toast("Sending secure M-Pesa request...");
      const data = await window.KS_API.post("/payments/mpesa/initiate", { milestoneId: el.dataset.ms, phone });
      openModal(`<h3>Check your phone</h3><p class="note">An M-Pesa request for <b>${ksh(el.dataset.amt)}</b> has been sent to ${esc(phone)}. Approve it on your phone, then check the status here.</p><button class="btn btn-green" style="width:100%" data-act="checkMpesa" data-checkout="${esc(data.checkoutRequestId)}">I have approved · Check payment</button><p class="note">Do not send another payment while this request is pending.</p>`); return;
    }
    if (!session?.access_token) throw new Error("Please sign in again before paying.");
    toast("Sending secure M-Pesa request...");
    const { data, error } = await sb.functions.invoke("mpesa-payments", {
      body: { action: "initiate", milestoneId: el.dataset.ms, phone },
      headers: { Authorization: "Bearer " + session.access_token }
    });
    if (error) throw error;
    if (!data?.checkoutRequestId) throw new Error(data?.error || "M-Pesa request could not be started.");
    openModal(`<h3>Check your phone</h3>
      <p class="note">An M-Pesa payment request for <b>${ksh(el.dataset.amt)}</b> has been sent to ${esc(phone)}. Enter your M-Pesa PIN on your phone to approve.</p>
      <button class="btn btn-green" style="width:100%" data-act="checkMpesa" data-checkout="${esc(data.checkoutRequestId)}">I've approved · Check payment</button>
      <p class="note">Do not pay again while this request is pending. Kazi Safi will only confirm payment after Safaricom verification.</p>`);
  },
  async checkMpesa(el) {
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      toast("Verifying payment with Safaricom...");
      const data = await window.KS_API.post("/payments/mpesa/check-status", { checkoutRequestId: el.dataset.checkout });
      if (data.status === "succeeded") { closeModal(); toast(data.custodyConfirmed ? "M-Pesa payment verified and safeguarded milestone secured." : "Payment verified, but funds are not secured by Kazi Safi. Do not start work until support confirms the safeguarded arrangement."); refresh(); return; }
      if (data.status === "pending") { toast(data.message || "Payment is still pending. Check again shortly."); return; }
      throw new Error("Payment status: " + data.status + ". Contact support before retrying.");
    }
    if (!session?.access_token) throw new Error("Please sign in again before checking payment.");
    toast("Verifying payment with Safaricom...");
    const { data, error } = await sb.functions.invoke("mpesa-payments", {
      body: { action: "check-status", checkoutRequestId: el.dataset.checkout },
      headers: { Authorization: "Bearer " + session.access_token }
    });
    if (error) throw error;
    if (data?.status === "completed") {
      closeModal();
      toast(data.custodyConfirmed ? "M-Pesa payment confirmed and funds secured." : "M-Pesa test payment verified; no funds are secured and work is not unlocked.");
      refresh(); return;
    }
    if (data?.status === "pending") {
      toast("Payment is still pending. Approve the request on your phone, then check again."); return;
    }
    throw new Error(data?.message || "Safaricom has not confirmed this payment. Please contact support before retrying.");
  },
  confirmPay(el) { return rpc("fn_demo_pay", { p_milestone: el.dataset.ms }).then(() => { closeModal(); toast("Test payment recorded. The fundi can start."); refresh(); }); },
  start(el) { return rpc("fn_start_work", { p_milestone: el.dataset.ms }).then(() => { toast("Work started."); refresh(); }); },
  deliver(el) { return rpc("fn_deliver", { p_milestone: el.dataset.ms }).then(() => { toast("Marked as delivered. The client can now approve."); refresh(); }); },
  approve(el) {
    if (!confirm("Approve this work and release " + ksh(el.dataset.amt) + " to the fundi? This cannot be undone.")) return;
    return rpc("fn_approve", { p_milestone: el.dataset.ms }).then(() => { toast("Money released to the fundi. Kazi safi!"); refresh(); });
  },
  dispute(el) {
    openModal(`<h3>Raise a dispute</h3><p class="note">Kazi Safi will review the project evidence. In this beta, no customer funds are held by the platform, so this report does not trigger a refund or payout.</p>
      <form data-form="dispute" data-ms="${el.dataset.ms}"><label>What is wrong?</label><textarea name="reason" required minlength="5" placeholder="e.g. The wood is not mahogany as agreed"></textarea>
      <div style="margin-top:12px"><button class="btn btn-red" type="submit">Submit dispute</button></div></form>`);
  },
  resolve(el) {
    if (!confirm((el.dataset.dec === "release" ? "Release the money to the fundi" : "Refund the client") + "? This is final.")) return;
    return rpc("fn_resolve_dispute", { p_dispute: el.dataset.d, p_decision: el.dataset.dec }).then(() => { toast("Dispute resolved."); refresh(); });
  },
  adminRelease(el) {
    if (!confirm("Release this money to the fundi?")) return;
    return rpc("fn_admin_release", { p_milestone: el.dataset.ms }).then(() => { toast("Released."); refresh(); });
  },
  markPaid(el) { return rpc("fn_mark_paid", { p_ledger: el.dataset.l }).then(() => { toast("Marked as paid."); refresh(); }); },
  adminStatus(el) {
    const s = el.dataset.s, ok = s === "verified";
    if (ok && !confirm("Have you personally checked this fundi's original government ID and reviewed at least one genuine work photo? Only confirm if both checks are complete.")) return;
    return rpc("fn_set_fundi_status", { p_fundi: el.dataset.fundi, p_status: s, p_id_checked: ok, p_work_reviewed: ok }).then(() => { toast("Updated."); refresh(); });
  },
  stageApprove(el) {
    return rpc("fn_review_project_stage", { p_stage: el.dataset.stage, p_approve: true, p_note: null }).then(() => { toast("Stage approved."); refresh(); });
  },
  stageReject(el) {
    if (!confirm("Request changes to this proposed stage? The fundi will need to remove and propose it again.")) return;
    return rpc("fn_review_project_stage", { p_stage: el.dataset.stage, p_approve: false, p_note: "Please revise this stage and submit it again." }).then(() => { toast("Changes requested."); refresh(); });
  },
  stageDelete(el) {
    if (!confirm("Remove this rejected stage?")) return;
    return rpc("fn_delete_rejected_project_stage", { p_stage: el.dataset.stage }).then(() => { toast("Rejected stage removed."); refresh(); });
  },
  stageStart(el) {
    openModal('<h3>Start this stage?</h3><p class="note">This will mark the approved stage as in progress. Add a short note if useful.</p><form data-form="stageUpdate" data-stage="'+el.dataset.stage+'" data-status="in_progress"><label>Progress note (optional)</label><textarea name="note" placeholder="e.g. Cutting and assembling the bed frame"></textarea><button class="btn btn-green" type="submit">Start stage</button></form>');
  },
  stageComplete(el) {
    openModal('<h3>Complete this stage</h3><p class="note">At least one progress photo is required before a stage can be completed.</p><form data-form="stageUpdate" data-stage="'+el.dataset.stage+'" data-status="completed"><label>Completion note (optional)</label><textarea name="note" placeholder="e.g. Frame assembled and joints checked"></textarea><button class="btn btn-green" type="submit">Confirm stage completion</button></form>');
  },
  async delPhoto(el) {
    if (!confirm("Delete this photo?")) return;
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.delete("/fundis/me/portfolio?key=" + encodeURIComponent(el.dataset.path));
      toast("Photo deleted."); refresh(); return;
    }
    await sb.storage.from("portfolio").remove([el.dataset.path]);
    await db(sb.from("fundi_photos").delete().eq("id", el.dataset.id));
    toast("Photo deleted."); refresh();
  }
};

/* ================= forms ================= */
const normPhone = s => { s = String(s || "").replace(/[\s\-().]/g, ""); if (s.startsWith("+")) s = s.slice(1); if (s.startsWith("0")) s = "254" + s.slice(1); return s; };
const validPhone = s => /^254[17]\d{8}$/.test(s);
const FORMS = {
  async updateSafetyReport(f) {
    const d = new FormData(f);
    await window.KS_API.patch("/admin/safety-reports/" + f.dataset.id, { status: String(d.get("status")), resolution: String(d.get("resolution") || "").trim() });
    toast("Safety report updated."); refresh();
  },
  async fieldAgentInvite(f) {
    const d = new FormData(f);
    const serviceAreas = String(d.get("service_areas") || "").split(",").map(x => x.trim()).filter(Boolean);
    await window.KS_API.post("/admin/field-agents", {
      fullName: String(d.get("full_name") || "").trim(), email: String(d.get("email") || "").trim(),
      phone: String(d.get("phone") || "").trim(), area: String(d.get("area") || "").trim(), serviceAreas
    });
    toast("Field-agent invitation sent. Activate the account after confirming their details."); refresh();
  },
  async fieldAgentEnroll(f) {
    if (!me || me.role !== "admin") throw new Error("Admins only.");
    const d=new FormData(f);
    const areas=String(d.get("areas")||"").split(",").map(x=>x.trim()).filter(Boolean);
    await rpc("fn_admin_set_field_agent",{p_user:d.get("user_id"),p_active:true,p_areas:areas});
    toast("Field agent activated."); refresh();
  },
  async fieldAgentAssign(f) {
    if (!me || me.role !== "admin") throw new Error("Admins only.");
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/admin/projects/" + f.dataset.pid + "/field-agent-assignments", {
        agentId: String(d.get("agent_id")), note: String(d.get("note") || "").trim()
      });
      toast("Field inspection assigned."); refresh(); return;
    }
    await rpc("fn_admin_assign_field_agent",{p_project:d.get("project_id"),p_agent:d.get("agent_id"),p_note:String(d.get("note")||"").trim()});
    toast("Field agent assigned."); refresh();
  },
  async agentInspection(f) {
    if (!myAgent || !myAgent.active) throw new Error("Active field agent access required.");
    const d = new FormData(f), files = Array.from(d.getAll("evidence")).filter(x => x instanceof File && x.size);
    if (!files.length) throw new Error("Upload at least one inspection photo.");
    if (files.length > 8) throw new Error("Upload no more than 8 photos per inspection.");
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      const evidence = [];
      for (let i = 0; i < files.length; i++) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(files[i].type)) throw new Error("Use JPG, PNG or WebP inspection photos.");
        const blob = await compress(files[i], 1400, 0.82);
        const key = me.id + "/inspections/" + f.dataset.assignment + "/" + Date.now() + "-" + i + ".jpg";
        await upload("field-inspections", key, blob, "image/jpeg"); evidence.push(key);
      }
      await window.KS_API.post("/field-agent/assignments/" + f.dataset.assignment + "/inspections", {
        progress: Number(d.get("progress")), recommendation: String(d.get("recommendation")),
        findings: String(d.get("findings") || "").trim(), evidence,
        checklist: { identityMatched: d.has("identity"), scopeMatches: d.has("scope"), materialsMatch: d.has("materials"), workmanshipChecked: d.has("workmanship"), siteSafetyChecked: d.has("site") }
      });
      toast("Inspection report submitted for admin review."); refresh(); return;
    }
    const project = f.dataset.project, paths = [];
    for (let i = 0; i < files.length; i++) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(files[i].type)) throw new Error("Use JPG, PNG or WebP inspection photos.");
      const blob = await compress(files[i], 1400, 0.82);
      const path = me.id + "/" + project + "/" + Date.now() + "-" + i + ".jpg";
      await upload("field-inspections", path, blob, "image/jpeg", { assignmentId: f.dataset.assignment }); paths.push(path);
    }
    const checklist = { identity_matched: d.get("identity") === "on", scope_matches: d.get("scope") === "on", materials_match: d.get("materials") === "on", workmanship_checked: d.get("workmanship") === "on", site_safety_checked: d.get("site") === "on" };
    await rpc("fn_agent_submit_inspection", { p_assignment: f.dataset.assignment, p_milestone: d.get("milestone"), p_progress: parseInt(d.get("progress"), 10), p_checklist: checklist, p_findings: String(d.get("findings") || "").trim(), p_recommendation: d.get("recommendation"), p_evidence_paths: paths });
    toast("Inspection report submitted for admin review."); refresh();
  },
  async login(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      const result = await window.KS_API.post("/auth/login", { email: String(d.get("email")).trim(), password: String(d.get("password")) });
      session = { user: { id: result.user.id, email: result.user.email } };
      await loadMe(); render({ keep: true });
    } else {
      const { error } = await sb.auth.signInWithPassword({ email: String(d.get("email")).trim(), password: String(d.get("password")) });
      if (error) throw error;
    }
    const next = f.dataset.next;
    setTimeout(() => { location.hash = next && next.startsWith("/") ? "#" + next : "#/"; }, 0);
  },
  async forgot(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) await window.KS_API.post("/auth/forgot-password", { email: String(d.get("email")).trim() });
    else { const { error } = await sb.auth.resetPasswordForEmail(String(d.get("email")).trim(), { redirectTo: location.href.split("#")[0] }); if (error) throw error; }
    f.innerHTML = '<p>If that email has an account, a reset link is on its way. Check your inbox.</p>';
  },
  async reset(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) await window.KS_API.post("/auth/reset-password", { token: String(d.get("token") || ""), password: String(d.get("password")) });
    else { const { error } = await sb.auth.updateUser({ password: String(d.get("password")) }); if (error) throw error; }
    toast("Password updated. You can now log in."); location.hash = "#/login";
  },
  async identitySubmit(f) {
    const d = new FormData(f), front = d.get("id_front"), back = d.get("id_back");
    if (d.get("identity_consent") !== "on") throw new Error("Please confirm the identity-document privacy notice.");
    if (!(front instanceof File) || !front.size || !(back instanceof File) || !back.size) throw new Error("Upload both sides of your national ID.");
    for (const file of [front, back]) {
      if (file.size > 5 * 1024 * 1024) throw new Error("Each ID file must be 5 MB or smaller.");
      if (!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)) throw new Error("Use JPG, PNG, WebP or PDF files only.");
    }
    toast("Uploading your private identity documents...");
    const base = me.id + "/identity-" + Date.now();
    const frontPath = base + "-front";
    const backPath = base + "-back";
    await upload("identity-documents", frontPath, front, front.type);
    await upload("identity-documents", backPath, back, back.type);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/verification/identity", {
        legalName: String(d.get("legal_name")).trim(), idNumber: String(d.get("id_number")).trim(),
        frontKey: frontPath, backKey: backPath, consent: true
      });
      await loadMe(); toast("Identity documents submitted privately for admin review."); refresh(); return;
    }
    await rpc("fn_submit_fundi_identity", {
      p_legal_name: String(d.get("legal_name")).trim(),
      p_id_number: String(d.get("id_number")).trim(),
      p_front_path: frontPath,
      p_back_path: backPath
    });
    toast("Identity documents submitted privately for admin review.");
    refresh();
  },
  async signup(f) {
    const d = new FormData(f), role = d.get("role") === "fundi" ? "fundi" : "client";
    const phone = normPhone(d.get("phone"));
    if (!validPhone(phone)) throw new Error("Enter a valid Kenyan phone number, e.g. 0712 345 678.");
    const mpesa = normPhone(d.get("mpesa") || d.get("phone"));
    if (!validPhone(mpesa)) throw new Error("Enter a valid M-Pesa number.");
    const specs = d.getAll("spec");
    if (role === "fundi" && !specs.length) throw new Error("Pick at least one thing you make.");
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      const result = await window.KS_API.post("/auth/register", {
        fullName: String(d.get("full_name")).trim(), email: String(d.get("email")).trim(),
        password: String(d.get("password")), role, phone, area: String(d.get("area")).trim(),
        mpesaPhone: mpesa, specialities: specs,
        yearsExperience: Math.max(0, parseInt(d.get("years"), 10) || 0), bio: String(d.get("bio") || "").trim()
      });
      session = { user: { id: result.user.id, email: result.user.email } };
      await loadMe(); toast("Welcome to Kazi Safi! Your account is ready."); location.hash = "#/profile"; return;
    }
    const meta = { role, full_name: String(d.get("full_name")).trim(), area: String(d.get("area")).trim(), phone, mpesa_number: mpesa };
    if (role === "fundi") Object.assign(meta, { specialities: specs, years_experience: Math.max(0, parseInt(d.get("years"), 10) || 0), bio: String(d.get("bio") || "").trim() });
    const { data, error } = await sb.auth.signUp({ email: String(d.get("email")).trim(), password: String(d.get("password")), options: { data: meta, emailRedirectTo: window.location.origin + "/" } });
    if (error) throw error;
    if (data.session) { setTimeout(() => { location.hash = "#/profile"; }, 0); toast("Welcome to Kazi Safi! Add your required profile photograph to continue."); }
    else f.parentNode.innerHTML = "<h2>Check your email</h2><p>We sent a confirmation link. Open it, then log in.</p><a class='btn btn-green' href='#/login'>Log in</a>";
  },
  async post(f) {
    if (!me || me.role !== "client") throw new Error("Only client accounts can post a project.");
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      const d = new FormData(f), details = String(d.get("details") || "").trim();
      const description = details.length >= 20 ? details : (details + " Project specifications to be confirmed with the selected fundi.").slice(0, 5000);
      const result = await window.KS_API.post("/projects", {
        title: String(d.get("title")).trim(), category: String(d.get("category") || "").trim(),
        location: String(d.get("area") || "").trim(), budget: Number(d.get("budget")),
        deadline: d.get("deadline") || null, description,
        trackingLevel: d.get("tracking_level") || "standard"
      });
      const photos = d.getAll("project_photos").filter(file => file && file.size);
      if (photos.length > 6) throw new Error("Choose no more than 6 project photos.");
      for (let i = 0; i < photos.length; i++) {
        if (!photos[i].type.startsWith("image/")) throw new Error("Project attachments must be images.");
        const blob = await compress(photos[i], 1600, 0.82);
        const key = me.id + "/projects/" + result.project.id + "/" + Date.now() + "-" + i + ".jpg";
        await upload("project-photos", key, blob, "image/jpeg", { projectId: result.project.id });
        await window.KS_API.post("/projects/" + result.project.id + "/photos", { key });
      }
      toast("Project posted. Fundis can now send quotes.");
      location.hash = "#/project/" + result.project.id; return;
    }
    if (!me.avatar_path) throw new Error("Please upload your client profile photograph in My Profile before posting a project.");
    const d = new FormData(f);
    const id = await rpc("fn_create_project", {
      p_title: String(d.get("title")).trim(), p_category: d.get("category"), p_area: String(d.get("area")).trim(), p_budget: parseInt(d.get("budget"), 10),
      p_deadline: d.get("deadline") || null, p_details: String(d.get("details") || "").trim(), p_fundi_id: d.get("fundi") || null
    });
    await rpc("fn_set_project_tracking_level", { p_project: id, p_level: d.get("tracking_level") || "standard" });
    const photos = Array.from(d.getAll("project_photos")).filter(file => file instanceof File && file.size);
    if (photos.length > 6) throw new Error("Choose no more than 6 project photos.");
    if (photos.some(file => !["image/jpeg","image/png","image/webp"].includes(file.type))) throw new Error("Project photos must be JPG, PNG or WebP.");
    if (photos.some(file => file.size > 12 * 1024 * 1024)) throw new Error("Each project photo must be 12 MB or smaller.");
    for (let i = 0; i < photos.length; i++) {
      const blob = await compress(photos[i], 1400, 0.82);
      const path = me.id + "/" + id + "/" + Date.now() + "-" + i + ".jpg";
      await upload("project-photos", path, blob, "image/jpeg");
      await db(sb.from("project_photos").insert({ project_id: id, uploaded_by: me.id, path }));
    }
    toast(photos.length ? "Job and project photos posted." : "Job posted.");
    location.hash = "#/project/" + id;
  },
  async quote(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/projects/" + f.dataset.pid + "/quotes", {
        amount: Number(d.get("price")), message: String(d.get("message") || "").trim(),
        estimatedDays: Math.max(1, Number(d.get("days") || 14))
      });
      closeModal(); toast("Quote sent."); refresh(); return;
    }
    await rpc("fn_submit_bid", { p_project: f.dataset.pid, p_price: parseInt(d.get("price"), 10), p_message: String(d.get("message")).trim() });
    closeModal(); toast("Quote sent."); refresh();
  },
  async stageAdd(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/projects/" + f.dataset.pid + "/stages", { title: String(d.get("title")).trim(), description: String(d.get("description") || "").trim() });
      toast("Stage proposed. The client can now review it."); refresh(); return;
    }
    await rpc("fn_add_project_stage", { p_project: f.dataset.pid, p_title: String(d.get("title")).trim(), p_description: String(d.get("description") || "").trim() });
    toast("Stage proposed. The client can now review it."); refresh();
  },
  async stageUpdate(f) {
    const d = new FormData(f);
    await rpc("fn_update_project_stage", { p_stage: f.dataset.stage, p_status: f.dataset.status, p_note: String(d.get("note") || "").trim() });
    closeModal(); toast(d.get("note") ? "Progress update saved." : "Stage updated."); refresh();
  },
  async dispute(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/projects/" + f.dataset.pid + "/disputes", { reason: String(d.get("reason") || "").trim() });
      toast("Dispute opened for administrator review. No funds were moved."); refresh(); return;
    }
    await rpc("fn_raise_dispute", { p_milestone: f.dataset.ms, p_reason: String(d.get("reason")).trim() });
    closeModal(); toast("Dispute opened. Kazi Safi will review it."); refresh();
  },
  async safetyReport(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      if (!f.dataset.project) throw new Error("A project must be linked to this safety report.");
      await window.KS_API.post("/projects/" + f.dataset.project + "/safety-reports", { category: String(d.get("category") || ""), description: String(d.get("details") || "").trim() });
      closeModal(); toast("Report submitted privately to the Kazi Safi admin team."); refresh(); return;
    }
    await rpc("fn_submit_safety_report", { p_reported_user: f.dataset.user, p_project: f.dataset.project || null, p_category: d.get("category"), p_details: String(d.get("details") || "").trim() });
    closeModal(); toast("Report submitted privately to the Kazi Safi admin team."); refresh();
  },
  async review(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/projects/" + f.dataset.pid + "/reviews", { rating: Number(d.get("rating")), body: String(d.get("body") || "").trim() });
      toast("Thank you for your review."); refresh(); return;
    }
    await rpc("fn_submit_review", { p_project: f.dataset.pid, p_rating: parseInt(d.get("rating"), 10), p_body: String(d.get("body")).trim() });
    toast("Thank you for your review."); refresh();
  },
  async clientReview(f) {
    const d = new FormData(f);
    await rpc("fn_submit_client_review", { p_project: f.dataset.pid, p_rating: parseInt(d.get("rating"), 10), p_body: String(d.get("body")).trim() });
    toast("Thank you for sharing your client experience."); refresh();
  },
  async visitPin(f) {
    const d = new FormData(f);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/visit-passes/check-in", { token: String(d.get("token") || "").trim(), pin: String(d.get("pin") || "").trim() });
      toast("Visit pass verified and check-in recorded."); refresh(); return;
    }
    const result = await rpc("fn_confirm_visit_pin", { p_project: f.dataset.pid, p_pin: String(d.get("pin") || "").trim() });
    if (!result.ok) { toast(result.message || "Visit PIN could not be verified."); return; }
    closeModal(); toast("Visit verified and recorded. You can now start the secured work."); refresh();
  },
  async chat(f) {
    const d = new FormData(f), body = String(d.get("body")).trim();
    if (!body) return;
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/messages/" + f.dataset.pid, { body });
      if (/(\\+?254\\d{9})|(\\b0[17]\\d{8}\\b)|\\bcash\\b|outside the app|whatsapp/i.test(body)) toast("Reminder: money paid outside Kazi Safi is not protected.");
      f.reset(); if (window.__ksRedraw) await window.__ksRedraw(); return;
    }
    const row = { sender_id: me.id, recipient_id: f.dataset.to, body };
    if (UUID.test(f.dataset.pid || "")) row.project_id = f.dataset.pid;
    await db(sb.from("messages").insert(row));
    if (/(\\+?254\\d{9})|(\\b0[17]\\d{8}\\b)|\\bcash\\b|outside the app|whatsapp/i.test(body)) toast("Reminder: phone numbers are hidden and money paid outside Kazi Safi is not protected.");
    f.reset(); if (window.__ksRedraw) await window.__ksRedraw();
  },
  async profile(f) {
    const d = new FormData(f);
    const phone = String(d.get("phone") || "").trim() ? normPhone(d.get("phone")) : "";
    if (phone && !validPhone(phone)) throw new Error("Enter a valid Kenyan phone number.");
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      const fundi = me.role === "fundi" ? {
        bio: String(d.get("bio") || "").trim(), skills: d.getAll("spec"),
        serviceAreas: [String(d.get("area") || "").trim()].filter(Boolean),
        experienceYears: Math.max(0, parseInt(d.get("years"), 10) || 0)
      } : undefined;
      if (fundi && !fundi.skills.length) throw new Error("Pick at least one thing you make.");
      const mpesaPhone = me.role === "fundi" ? normPhone(d.get("mpesa") || "") : undefined;
      if (mpesaPhone && !validPhone(mpesaPhone)) throw new Error("Enter a valid M-Pesa number.");
      await window.KS_API.put("/profile/me", {
        fullName: String(d.get("full_name")).trim(), area: String(d.get("area") || "").trim(),
        phone, ...(mpesaPhone !== undefined ? { mpesaPhone } : {}), ...(fundi ? { fundi } : {})
      });
      await loadMe(); toast("Saved."); refresh(); return;
    }
    if (["client", "fundi"].includes(me.role) && !me.avatar_path) throw new Error("Please take or upload your profile photograph before saving or using Kazi Safi.");
    await db(sb.from("profiles").update({ full_name: String(d.get("full_name")).trim(), area: String(d.get("area") || "").trim() }).eq("id", me.id));
    const upd = { phone: phone || null };
    if (me.role === "fundi") { const mp = String(d.get("mpesa") || "").trim() ? normPhone(d.get("mpesa")) : ""; if (mp && !validPhone(mp)) throw new Error("Enter a valid M-Pesa number."); upd.mpesa_number = mp || null; }
    await db(sb.from("user_private").update(upd).eq("id", me.id));
    if (me.role === "fundi") {
      const specs = d.getAll("spec");
      if (!specs.length) throw new Error("Pick at least one thing you make.");
      await db(sb.from("fundi_profiles").update({ bio: String(d.get("bio") || "").trim(), specialities: specs, years_experience: Math.max(0, parseInt(d.get("years"), 10) || 0) }).eq("id", me.id));
    }
    await loadMe(); toast("Saved."); refresh();
  }
};

/* ================= file inputs and selects ================= */
const CHANGES = {
  setLanguage(el) { const next = el.value; if (!LANG[next]) return; lang = next; lsSet("ks_lang", lang); applyLangBtn(); if (window.FCC_I18N) window.FCC_I18N.setLanguage(lang); refresh(); },
  est() { estimate(); },
  async progressPhoto(el) {
    const file = el.files && el.files[0]; if (!file) return;
    toast("Uploading photo...");
    const blob = await compress(file);
    const path = el.dataset.pid + "/" + el.dataset.ms + "-" + Date.now() + ".jpg";
    await upload("progress", path, blob, "image/jpeg", { projectId: el.dataset.pid });
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/projects/" + el.dataset.pid + "/milestones/" + el.dataset.ms + "/photos", { key: path, caption: "" });
      toast("Progress photo uploaded."); refresh(); return;
    }
    await db(sb.from("progress_photos").insert({ project_id: el.dataset.pid, milestone_id: el.dataset.ms, path, uploaded_by: me.id }));
    toast("Photo added."); refresh();
  },
  async stagePhoto(el) {
    const file = el.files && el.files[0]; if (!file) return;
    if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
    toast("Uploading stage progress photo...");
    const blob = await compress(file);
    const path = el.dataset.pid + "/stages/" + el.dataset.stage + "-" + Date.now() + ".jpg";
    await upload("progress", path, blob);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.post("/projects/" + el.dataset.pid + "/stages/" + el.dataset.stage + "/photos", { key: path, caption: "" });
      toast("Stage progress photo added."); refresh(); return;
    }
    await db(sb.from("stage_photos").insert({ project_id: el.dataset.pid, stage_id: el.dataset.stage, path, uploaded_by: me.id }));
    toast("Stage photo added."); refresh();
  },
  async avatarPhoto(el) {
    const file = el.files && el.files[0]; if (!file) return;
    if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
    toast("Preparing profile photograph...");
    const blob = await compress(file, 900, 0.82);
    const path = me.id + "/profile-" + Date.now() + ".jpg";
    await upload("avatars", path, blob);
    if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
      await window.KS_API.patch("/profile/avatar", { key: path });
      me.avatar_path = path; toast("Profile photograph saved."); refresh(); return;
    }
    const oldPath = me.avatar_path;
    await db(sb.from("profiles").update({ avatar_path: path }).eq("id", me.id));
    me.avatar_path = path;
    if (oldPath) await sb.storage.from("avatars").remove([oldPath]);
    toast("Profile photograph saved."); refresh();
  },
  async portfolioPhoto(el) {
    const files = Array.from(el.files || []).filter(file => file && file.size);
    if (!files.length) return;
    if (me.role !== "fundi") throw new Error("Only fundis can upload portfolio photos.");
    if (files.length > 10) throw new Error("Choose no more than 10 photos at a time.");
    if (files.some(file => !file.type.startsWith("image/"))) throw new Error("Choose image files only.");
    if (files.some(file => file.size > 12 * 1024 * 1024)) throw new Error("Each photo must be 12 MB or smaller.");
    toast("Uploading " + files.length + " photo(s)...");
    for (let i = 0; i < files.length; i++) {
      const blob = await compress(files[i]);
      const path = me.id + "/" + Date.now() + "-" + i + ".jpg";
      await upload("portfolio", path, blob);
      if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) await window.KS_API.post("/fundis/me/portfolio", { key: path });
      else await db(sb.from("fundi_photos").insert({ fundi_id: me.id, path }));
    }
    toast(files.length + " photo(s) added to your portfolio.");
    el.value = "";
    refresh();
  }
};

document.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const fn = ACTS[el.dataset.act]; if (!fn) return;
  if (el.tagName === "A" && !el.getAttribute("href")) e.preventDefault();
  try { await fn(el, e); } catch (err) { console.error(err); toast(niceErr(err)); }
});
document.addEventListener("submit", async e => {
  const f = e.target.closest("[data-form]"); if (!f) return;
  e.preventDefault();
  const fn = FORMS[f.dataset.form]; if (!fn) return;
  const btns = f.querySelectorAll("button[type=submit]"); btns.forEach(b => b.disabled = true);
  try { await fn(f); } catch (err) { console.error(err); toast(niceErr(err)); }
  finally { btns.forEach(b => b.disabled = false); }
});
document.addEventListener("change", async e => {
  const el = e.target.closest("[data-change]"); if (!el) return;
  const fn = CHANGES[el.dataset.change]; if (!fn) return;
  try { await fn(el); } catch (err) { console.error(err); toast(niceErr(err)); }
  if (el.type === "file") el.value = "";
});
document.addEventListener("change", e => { if (e.target && e.target.id === "cat" && $("eOut")) estimate(); });

/* ================= start ================= */
async function init() {
  if (CFG.DATA_PROVIDER !== "mongodb" && configured() && !window.supabase) {
    try { await loadSupabaseSdk(); } catch (error) { console.error("Legacy backend SDK:", error); }
  }
  applyTheme(); applyLangBtn();
  window.addEventListener("hashchange", () => render());

  // Render the public home page immediately. A slow/stalled auth or settings
  // request must never leave the visitor staring at the initial Loading screen.
  render();

  if (CFG.DATA_PROVIDER === "mongodb" && window.KS_API) {
    try {
      const current = await Promise.race([
        window.KS_API.get("/auth/me"),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Authentication is taking too long. Public browsing is still available.")), 7000))
      ]);
      session = { user: { id: current.user.id, email: current.user.email } };
      await loadMe();
    } catch (e) {
      if (e.status !== 401) console.error("Kazi Safi MongoDB startup:", e);
      session = null; me = null; myFundi = null; myAgent = null;
    }
  } else if (configured() && window.supabase) {
    try {
      sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
      sb.auth.onAuthStateChange((ev, s2) => {
        setTimeout(async () => {
          session = s2;
          try { await Promise.race([loadMe(), new Promise(resolve => setTimeout(resolve, 7000))]); }
          catch (e) { console.error("Profile load:", e); }
          if (ev === "PASSWORD_RECOVERY") location.hash = "#/reset";
          if (ev === "SIGNED_IN" || ev === "SIGNED_OUT" || ev === "USER_UPDATED" || ev === "PASSWORD_RECOVERY") render({ keep: true });
        }, 0);
      });

      // Bound startup waits so a weak mobile connection cannot block the app.
      const s = await Promise.race([
        sb.auth.getSession(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Authentication is taking too long. You can still browse the public pages; refresh to try signing in again.")), 7000))
      ]);
      session = s.data.session;
      await Promise.race([
        Promise.all([loadMe(), loadSettings()]),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Account setup is taking too long. Public browsing is still available.")), 7000))
      ]);
    } catch (e) { console.error("Kazi Safi startup:", e); }
  }
  render();
}
init();
})();
