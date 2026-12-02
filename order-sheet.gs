/**
 * wimo ai: save orders to a Google Sheet, email the owner, and let customers track status. Free.
 * 1) Create a Google Sheet, then Extensions > Apps Script, and paste this file.
 * 2) Set TO to your email.
 * 3) Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone > Deploy.
 * 4) Put the Web app URL in index.html (WAI_CONFIG.orderEndpoint) and data-order-endpoint.
 * To update an order: change the Status column (I) and write where it has reached in "Tracking Note" (J). Customers see both instantly, by order number or phone.
 * After editing: Deploy > Manage deployments > Edit > New version > Deploy.
 *
 * ORDER NUMBERS ARE CREATED HERE, ON THE SERVER, UNDER A LOCK:
 *  - a number is checked against every order already in the sheet (and any archive tab) before it is used, so it can never repeat;
 *  - the same order sent twice (double tap, retry, bad network) is saved once: column K "Ref" holds the order's unique key;
 *  - typing a duplicate number by hand in column A is rejected by the sheet.
 * Search works by order number (any case, with or without dashes/spaces) or by phone (Arabic digits, 0 / +20 / 20 prefixes all fine),
 * across the "Orders" tab and every other tab whose first header cell is "Order ID" (old orders / archives).
 */
const TO = "waledelassy58@gmail.com";   // 1) Gmail: always on, no setup needed

// 2) WhatsApp (pick ONE option, leave the other empty)
//  a) Free CallMeBot: send "I allow callmebot to send me messages" to +34 644 51 95 23 on WhatsApp, you get an apikey.
const CALLMEBOT_PHONE = "201274672579";  // your number, country code, no +
const CALLMEBOT_KEY   = "";              // apikey from CallMeBot
//  b) Official WhatsApp Cloud API (Meta). Needs an approved template named below, with 1 body variable.
const WA_TOKEN = "", WA_PHONE_ID = "", WA_TO = "201274672579", WA_TEMPLATE = "new_order", WA_LANG = "en";

// 3) Facebook Messenger: Page access token + your own PSID. Meta only lets a Page message
//    someone who messaged it in the last 24 hours, so it works while you keep chatting with your Page.
const FB_PAGE_TOKEN = "", FB_OWNER_PSID = "";

const PREFIX_DEFAULT = "WIMO";
const HEAD = ["Order ID","Date","Name","Phone","Address","Items","Total","Notes","Status","Tracking Note","Ref"];
const ID_RE = /^[A-Z]{2,10}-\d{6}-[A-Z0-9]{4}$/;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no I, O, 0, 1: easy to read out loud
const COLS = {   // header names understood when reading old sheets (lower case); defaults are the standard positions
  id: ["order id", "order number", "order no", "id", "رقم الطلب", "رقم الاوردر", "رقم الأوردر", "كود الطلب"],
  date: ["date", "التاريخ"], name: ["name", "customer", "الاسم", "اسم العميل"], phone: ["phone", "mobile", "tel", "الهاتف", "رقم الهاتف", "التليفون", "الموبايل", "الجوال"],
  address: ["address", "العنوان"], items: ["items", "order", "الطلب", "المنتجات"], total: ["total", "الإجمالي", "الاجمالي"], status: ["status", "الحالة"], note: ["tracking note", "note", "ملاحظة التتبع"], ref: ["ref"]
};

/* ---------- helpers ---------- */
const idKey_ = v => String(v == null ? "" : v).toUpperCase().replace(/[^A-Z0-9]/g, "");          // WIMO-261130-K7QX == wimo 261130 k7qx
const digits_ = v => String(v == null ? "" : v).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/\D/g, "");
const clean_ = v => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B-\u001F]/g, " ").trim().slice(0, 600);
const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const out_ = t => ContentService.createTextOutput(t);

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName("Orders") || ss.insertSheet("Orders");
  if (!sh.getLastRow()) { sh.appendRow(HEAD); sh.setFrozenRows(1); }
  return sh;
}
// One-time formatting (re-runs only when the version below changes).
function prepare_(sh) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("sheetSetup") === "3") return;
  if (sh.getRange("J1").getValue() !== "Tracking Note") sh.getRange("J1").setValue("Tracking Note");
  if (sh.getRange("K1").getValue() !== "Ref") { sh.getRange("K1").setValue("Ref"); try { sh.hideColumns(11); } catch (e) {} }
  sh.getRange("I2:I1000").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["New","Preparing","Shipped","Delivered","Cancelled"]).build());
  // a number typed by hand in column A that already exists is refused
  sh.getRange("A2:A5000").setDataValidation(SpreadsheetApp.newDataValidation()
    .requireFormulaSatisfied("=COUNTIF($A$2:$A$5000,A2)=1").setAllowInvalid(false).setHelpText("This order number already exists.").build());
  sh.getRange("A2:A5000").setNumberFormat("@");   // order numbers and phones are text, so leading zeros and + are kept
  sh.getRange("D2:D5000").setNumberFormat("@");
  props.setProperty("sheetSetup", "3");
}
// Every tab that looks like an orders tab: the live "Orders" tab plus any archive/old-orders tab with the same first header.
function orderSheets_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheets().filter(sh => {
    if (sh.getName() === "Orders") return true;
    if (!sh.getLastRow()) return false;
    const h = String(sh.getRange(1, 1).getValue()).trim().toLowerCase();
    return COLS.id.indexOf(h) >= 0;
  });
}
function cols_(head) {
  const h = (head || []).map(x => String(x).trim().toLowerCase()), f = (names, d) => { const i = h.findIndex(x => names.indexOf(x) >= 0); return i >= 0 ? i : d; };
  return { id: f(COLS.id, 0), date: f(COLS.date, 1), name: f(COLS.name, 2), phone: f(COLS.phone, 3), address: f(COLS.address, 4), items: f(COLS.items, 5), total: f(COLS.total, 6), status: f(COLS.status, 8), note: f(COLS.note, 9), ref: f(COLS.ref, 10) };
}
function load_() {
  return orderSheets_().map(sh => { const v = sh.getLastRow() ? sh.getDataRange().getValues() : [[]]; return { sh, c: cols_(v[0]), rows: v.slice(1) }; });
}
function taken_(data) {
  const ids = {}, refs = {};
  data.forEach(d => d.rows.forEach(r => { const k = idKey_(r[d.c.id]); if (k) ids[k] = String(r[d.c.id]).trim(); const rf = String(r[d.c.ref] || "").trim(); if (rf && k) refs[rf] = String(r[d.c.id]).trim(); }));
  return { ids, refs };
}
function newId_(prefix, ids) {
  const day = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyMMdd");
  for (let n = 0; n < 500; n++) {
    let s = ""; for (let i = 0; i < 4; i++) s += ALPHA.charAt(Math.floor(Math.random() * ALPHA.length));
    const id = prefix + "-" + day + "-" + s;
    if (!ids[idKey_(id)]) return id;
  }
  throw new Error("could not find a free order number");   // never reuse a number: fail instead
}

/* ---------- save an order ---------- */
function doPost(e) {
  const lock = LockService.getScriptLock();
  let id, dup = false, o, msg;
  try {
    o = JSON.parse(e.postData.contents);
    if (o && o.action === "notify") return notifyPending_(o);   // step 2 from the chat: send email / WhatsApp now
    const ref = String(o.key || "").trim(), legacy = String(o.id || "").trim().toUpperCase();
    if (!(/^[A-Za-z0-9_-]{16,64}$/.test(ref) || ID_RE.test(legacy))) return json_({ ok: false, error: "ignored" });   // not from our chat: drop
    const name = clean_(o.name), phone = clean_(o.phone), items = clean_(o.items);
    if (!name || !phone || !items) return json_({ ok: false, error: "missing fields" });
    lock.waitLock(30000);   // one order at a time, so two customers can never get the same number
    const sh = sheet_(); prepare_(sh);
    const data = load_(), t = taken_(data);
    if (/^[A-Za-z0-9_-]{16,64}$/.test(ref) && t.refs[ref]) { id = t.refs[ref]; dup = true; }   // same order sent again: reuse its number, save nothing
    else {
      const wanted = ID_RE.test(legacy) && !t.ids[idKey_(legacy)] ? legacy : "";                // old chat versions pick their own number: keep it only if free
      const prefix = /^[A-Z]{2,10}$/.test(String(o.prefix || "").toUpperCase()) ? String(o.prefix).toUpperCase() : PREFIX_DEFAULT;
      id = wanted || newId_(prefix, t.ids);
      const r = sh.getLastRow() + 1;
      sh.getRange(r, 1, 1, HEAD.length).setNumberFormat("@");
      sh.getRange(r, 2).setNumberFormat("yyyy-mm-dd hh:mm");
      sh.getRange(r, 1, 1, HEAD.length).setValues([[id, new Date(), name, phone, clean_(o.address), items, clean_(o.total), clean_(o.notes), "New", "", /^[A-Za-z0-9_-]{16,64}$/.test(ref) ? ref : ""]]);
      SpreadsheetApp.flush();   // make the row visible to the next request before the lock is released
    }
    msg = String(o.message || "").slice(0, 3000).replace(/\{id\}/g, id);
  } catch (err) {
    console.error(String(err));
    return json_({ ok: false, error: "busy: " + String(err).slice(0, 160) });   // the chat retries with the same key: safe, nothing is saved twice
  } finally { try { lock.releaseLock(); } catch (e) {} }
  if (!dup) {
    if (o.defer) { try { CacheService.getScriptCache().put("n:" + String(o.key || ""), JSON.stringify({ id: id, msg: msg }), 1800); } catch (err) { notify_(id, msg); } }   // chat will ask for the notification right after it shows the number
    else notify_(id, msg);   // old chat versions: notify here as before
  }
  return json_({ ok: true, id: id, duplicate: dup });
}
// Step 2: the chat calls this right after the customer sees the order number. Works once per order key.
function notifyPending_(o) {
  const ref = String(o.key || "").trim();
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(ref)) return json_({ ok: false, error: "bad key" });
  const cache = CacheService.getScriptCache(), lock = LockService.getScriptLock();
  let raw = null;
  try { lock.waitLock(10000); raw = cache.get("n:" + ref); if (raw) cache.remove("n:" + ref); } catch (err) { console.error(String(err)); } finally { try { lock.releaseLock(); } catch (e) {} }
  if (!raw) return json_({ ok: true, sent: false });   // already sent, or unknown key
  const d = JSON.parse(raw); notify_(d.id, d.msg);
  return json_({ ok: true, sent: true });
}
// All channels go out together (WhatsApp / Messenger requests run in parallel), then the email. One failing never blocks the others.
function notify_(id, msg) {
  const run = (f) => { try { f(); } catch (err) { console.error(String(err)); } };
  const reqs = [];
  if (CALLMEBOT_KEY) reqs.push({ url: "https://api.callmebot.com/whatsapp.php?phone=" + CALLMEBOT_PHONE + "&apikey=" + CALLMEBOT_KEY + "&text=" + encodeURIComponent(msg), muteHttpExceptions: true });
  if (WA_TOKEN && WA_PHONE_ID) reqs.push({ url: "https://graph.facebook.com/v21.0/" + WA_PHONE_ID + "/messages", method: "post", contentType: "application/json", headers: { Authorization: "Bearer " + WA_TOKEN }, muteHttpExceptions: true,
    payload: JSON.stringify({ messaging_product: "whatsapp", to: WA_TO, type: "template",
      template: { name: WA_TEMPLATE, language: { code: WA_LANG }, components: [{ type: "body", parameters: [{ type: "text", text: msg.replace(/\s*\n\s*/g, " | ").slice(0, 900) }] }] } }) });
  if (FB_PAGE_TOKEN && FB_OWNER_PSID) reqs.push({ url: "https://graph.facebook.com/v21.0/me/messages?access_token=" + encodeURIComponent(FB_PAGE_TOKEN), method: "post", contentType: "application/json", muteHttpExceptions: true,
    payload: JSON.stringify({ recipient: { id: FB_OWNER_PSID }, messaging_type: "RESPONSE", message: { text: msg.slice(0, 1900) } }) });
  run(() => { if (reqs.length) UrlFetchApp.fetchAll(reqs).forEach(r => { if (r.getResponseCode() >= 400) console.error("notify " + r.getResponseCode() + " " + r.getContentText().slice(0, 200)); }); });
  run(() => MailApp.sendEmail({ to: TO, subject: "New order " + id, body: msg }));
}
// Run this once from the editor to authorize permissions and test all channels.
function testSetup() { notify_("WIMO-000000-TEST", "Test order from wimo ai\nName: Test\nItems: 1 x sample"); }

/* ---------- search: order number OR phone, in the live sheet and old order tabs ---------- */
function doGet(e) {
  if (e && e.parameter && e.parameter.ping) {   // open  YOUR_URL?ping=1  in the browser to check the deployment
    try { const ss = SpreadsheetApp.getActiveSpreadsheet(); return json_({ ok: !!ss, sheet: ss ? ss.getName() : "NOT BOUND TO A SHEET: create the script from the Sheet via Extensions > Apps Script" }); }
    catch (err) { return json_({ ok: false, error: String(err).slice(0, 160) }); }
  }
  const p = e.parameter || {}, raw = String(p.q || p.id || "").trim().slice(0, 80), tz = Session.getScriptTimeZone();
  const m = raw.toUpperCase().match(/[A-Z]{2,10}[\s-]*\d{6}[\s-]*[A-Z0-9]{4}/);   // pull the number out of a sentence such as "رقم الطلب WIMO-261130-K7QX"
  const qid = idKey_(m ? m[0] : raw), qph = digits_(raw), phone9 = qph.length >= 9 ? qph.slice(-9) : "";
  const idHits = [], phoneHits = []; let seq = 0;
  if (raw) load_().forEach(d => d.rows.forEach(r => {
    seq++;
    const rid = idKey_(r[d.c.id]); if (!rid) return;
    const byId = qid.length >= 6 && (rid === qid || rid.endsWith(qid));
    const byPhone = phone9 && digits_(r[d.c.phone]).indexOf(phone9) >= 0;
    if (!byId && !byPhone) return;
    const dt = r[d.c.date] instanceof Date ? r[d.c.date] : null;
    const hit = { t: dt ? dt.getTime() : 0, seq, info: { id: String(r[d.c.id]).trim(), date: dt ? Utilities.formatDate(dt, tz, "yyyy-MM-dd") : String(r[d.c.date] || "").slice(0, 10), name: String(r[d.c.name] || r[2] || "").slice(0, 120), phone: String(r[d.c.phone] || r[3] || "").slice(0, 40), address: String(r[d.c.address] || r[4] || "").slice(0, 200), items: String(r[d.c.items] || r[5] || "").slice(0, 200), total: String(r[d.c.total] || r[6] || "").slice(0, 80), status: r[d.c.status] || "New", note: String(r[d.c.note] || "").slice(0, 300) } };
    (byId ? idHits : phoneHits).push(hit);
  }));
  const hits = (idHits.length ? idHits : phoneHits).sort((a, b) => b.t - a.t || b.seq - a.seq).slice(0, 5).map(h => h.info);   // newest first
  return json_(hits.length ? { found: true, status: hits[0].status, note: hits[0].note, orders: hits } : { found: false });
}

/* ---------- maintenance ---------- */
// Run from the editor: marks every repeated order number in red and lists them in the log (use it once to clean old data).
function auditDuplicates() {
  const seen = {}; let dups = 0;
  load_().forEach(d => d.rows.forEach((r, i) => {
    const k = idKey_(r[d.c.id]); if (!k) return;
    if (seen[k]) { dups++; d.sh.getRange(i + 2, d.c.id + 1).setBackground("#f4cccc"); console.log("Duplicate " + r[d.c.id] + " in tab " + d.sh.getName() + " row " + (i + 2)); } else seen[k] = true;
  }));
  console.log(dups ? dups + " duplicate(s) marked red. Give each a new number by hand." : "No duplicates.");
}
