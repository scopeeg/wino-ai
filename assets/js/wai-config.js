/* wimo ai - reads the one-time contact settings from wai/contact.txt */
(function () {
  function waiParse(t) {
    var o = {};
    String(t || "").split(/\r?\n/).forEach(function (l) {
      l = l.trim(); if (!l || l.charAt(0) === "#") return;
      var i = l.indexOf("="); if (i < 1) return;
      o[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
    });
    return { whatsapp: o.whatsapp || "", phoneDisplay: o.phone || "", facebook: o.facebook || "", email: o.email || "", orderEndpoint: o.orders_url || "" };
  }
  /* cached copy = instant start; the file is re-read every time and the cache refreshed */
  window.waiLoad = function (root, cb) {
    var K = "wimo-contact", done = false, c = {};
    try { c = JSON.parse(localStorage.getItem(K) || "{}") || {}; } catch (_) {}
    function fin(x) { if (!done) { done = true; cb(x); } }
    if (c.whatsapp || c.email || c.orderEndpoint || c.facebook) fin(c);
    var tm = setTimeout(function () { fin(c); }, 1500);
    try {
      fetch(root + "wai/contact.txt?v=" + Math.floor(Date.now() / 60000), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw 0; return r.text(); })
        .then(function (t) { var n = waiParse(t); try { localStorage.setItem(K, JSON.stringify(n)); } catch (_) {} clearTimeout(tm); fin(n); })
        .catch(function () { clearTimeout(tm); fin(c); });
    } catch (_) { clearTimeout(tm); fin(c); }
  };
  window.waiFill = function (t, C) {
    var wa = String(C.whatsapp || "").replace(/\D/g, "");
    var m = { WHATSAPP: wa, PHONE: C.phoneDisplay || (wa ? "+" + wa : ""), EMAIL: C.email || "", FACEBOOK: C.facebook || "" };
    return String(t).replace(/\{\{(\w+)\}\}/g, function (x, k) { return k in m ? m[k] : x; });
  };
})();
