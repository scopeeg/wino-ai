/**
 * إرسال الطلبات تلقائياً إلى بريدك (Gmail) عند تأكيد العميل — مجاني.
 * 1) افتح https://script.google.com ← مشروع جديد ← الصق هذا الملف.
 * 2) غيّر TO إلى بريدك.
 * 3) Deploy ← New deployment ← Web app ← Execute as: Me ← Who has access: Anyone ← Deploy، وامنح الصلاحية.
 * 4) انسخ رابط Web app وضعه في index.html داخل data-order-endpoint="..."
 * ملاحظة: حد Gmail المجاني نحو 100 رسالة يومياً.
 */
const TO = "you@gmail.com";

function doPost(e) {
  try {
    const o = JSON.parse(e.postData.contents);
    // تجاهل أي طلب لا يحمل رقماً بالصيغة المتوقعة (يخفف الرسائل العشوائية)
    if (!/^[A-Z]{2,10}-\d{6}-[A-Z0-9]{4}$/.test(String(o.id))) return out("ignored");
    const body = String(o.message || "").slice(0, 3000);
    MailApp.sendEmail({ to: TO, subject: "طلب جديد " + o.id, body: body });
    return out("ok");
  } catch (err) {
    return out("error");
  }
}
function out(t) { return ContentService.createTextOutput(t); }
