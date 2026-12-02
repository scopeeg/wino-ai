/* Shared logic for inner pages: language, footer, contacts, tracking */
waiLoad("", function (CF) {
  "use strict";
  var C = CF;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return document.querySelectorAll(s); };
  var LANG = "ar";
  var ST = { New: ["New", "جديد"], Preparing: ["Preparing", "قيد التجهيز"], Shipped: ["Shipped", "تم الشحن"], Delivered: ["Delivered", "تم التسليم"], Cancelled: ["Cancelled", "ملغي"] };
  var TXT = {
    empty: ["Please enter an order number or phone.", "اكتب رقم الطلب أو رقم الهاتف."],
    check: ["Checking...", "جارٍ التحقق..."],
    none: ["No order found with that number.", "لم يتم العثور على طلب بهذا الرقم."],
    err: ["Could not reach the tracking service. Try again shortly.", "تعذر الوصول لخدمة التتبع. حاول مرة أخرى بعد قليل."]
  };
  function tx(k) { return TXT[k][LANG === "ar" ? 1 : 0]; }

  function contacts() {
    var wa = C.whatsapp.replace(/\D/g, "");
    var ar = LANG === "ar";
    return [
      [ar ? "واتساب" : "WhatsApp", C.phoneDisplay, "https://wa.me/" + wa],
      ["Facebook", C.facebook, "https://facebook.com/" + encodeURIComponent(C.facebook)],
      [ar ? "البريد الإلكتروني" : "Email", C.email, "mailto:" + C.email]
    ];
  }
  function fill(ul, withValue) {
    if (!ul) return;
    ul.innerHTML = "";
    contacts().forEach(function (it, i) {
      var li = document.createElement("li"), a = document.createElement("a");
      a.href = it[2]; a.target = "_blank"; a.rel = "noopener noreferrer";
      if (withValue) {
        var s = document.createElement("small"), b = document.createElement("b");
        s.textContent = it[0]; b.textContent = it[1]; a.append(s, b);
      } else a.textContent = it[0] === "Facebook" ? "Facebook" : it[0] + " · " + it[1];
      li.appendChild(a); ul.appendChild(li);
    });
  }

  function setLang(l) {
    LANG = l; var ar = l === "ar";
    document.documentElement.lang = l; document.documentElement.dir = ar ? "rtl" : "ltr";
    $$("[data-en]").forEach(function (el) { el.textContent = el.dataset[ar ? "ar" : "en"]; });
    $$("[data-ph-en]").forEach(function (el) { el.placeholder = el.dataset[ar ? "phAr" : "phEn"]; });
    var tt = document.body.dataset; if (tt.titleEn) document.title = ar ? tt.titleAr : tt.titleEn;
    $("#lang-btn").textContent = ar ? "English" : "العربية";
    fill($("#footer-contacts"), false); fill($("#contact-list"), true);
    try { localStorage.setItem("wimo-lang", l); } catch (_) {}
  }

  function renderTrack(d, id) {
    var res = $("#track-result"); res.innerHTML = "";
    var o = (d.orders && d.orders[0]) ? d.orders[0] : d;
    var st = o.status || d.status || "New";
    var head = document.createElement("div"); head.className = "status";
    head.textContent = (o.id || id) + " · " + (ST[st] ? ST[st][LANG === "ar" ? 1 : 0] : st);
    res.appendChild(head);
    var note = (o.note || d.note || "").trim();
    if (note) { var p = document.createElement("p"); p.className = "note"; p.textContent = note; res.appendChild(p); }
    var stages = ["New", "Preparing", "Shipped", "Delivered"], idx = stages.indexOf(st);
    if (idx > -1) {
      var bar = document.createElement("div"); bar.className = "track-steps";
      stages.forEach(function (_, i) { var s = document.createElement("span"); if (i <= idx) s.className = "on"; bar.appendChild(s); });
      res.appendChild(bar);
    }
    var ar = LANG === "ar";
    var rows = [[ar ? "التاريخ" : "Date", o.date], [ar ? "الطلب" : "Items", o.items], [ar ? "الإجمالي" : "Total", o.total],
      [ar ? "الاسم" : "Name", o.name], [ar ? "الهاتف" : "Phone", o.phone], [ar ? "العنوان" : "Address", o.address]].filter(function (r) { return r[1]; });
    if (rows.length) {
      var g = document.createElement("div"); g.className = "track-details";
      rows.forEach(function (r) {
        var row = document.createElement("div"); row.className = "track-detail";
        var k = document.createElement("span"); k.className = "k"; k.textContent = r[0];
        var v = document.createElement("span"); v.className = "v"; v.textContent = r[1];
        row.append(k, v); g.appendChild(row);
      });
      res.appendChild(g);
    }
  }

  (function (f) { if (document.readyState !== "loading") f(); else document.addEventListener("DOMContentLoaded", f); })(function () {
    var y = $("#year"); if (y) y.textContent = new Date().getFullYear();
    $("#lang-btn").addEventListener("click", function () { setLang(LANG === "ar" ? "en" : "ar"); });
    var mt = $("#menu-toggle");
    if (mt) mt.addEventListener("click", function () { var o = $("#nav-links").classList.toggle("open"); this.setAttribute("aria-expanded", o ? "true" : "false"); });
    var f = $("#track-form");
    if (f) f.addEventListener("submit", function (e) {
      e.preventDefault();
      var id = $("#track-id").value.trim(), res = $("#track-result");
      if (!id) { res.innerHTML = '<span class="err">' + tx("empty") + "</span>"; return; }
      res.textContent = tx("check");
      fetch(C.orderEndpoint + "?id=" + encodeURIComponent(id.toUpperCase()))
        .then(function (r) { return r.json(); })
        .then(function (d) { if (!d || !d.found) { res.innerHTML = '<span class="err">' + tx("none") + "</span>"; return; } renderTrack(d, id.toUpperCase()); })
        .catch(function () { res.innerHTML = '<span class="err">' + tx("err") + "</span>"; });
    });
    var saved = ""; try { saved = localStorage.getItem("wimo-lang") || ""; } catch (_) {}
    setLang(saved || ((navigator.language || "").slice(0, 2) === "en" ? "en" : "ar"));
  });
});
