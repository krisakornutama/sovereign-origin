/* pay-tier-qr.js — ตัวเลือกแพ็กเกจบนหน้าจ่ายตรง (pay.html / pay-en.html)
 *
 * ทำงาน: ผู้ใช้เลือก Home/Business/Pro → รูป QR พร้อมเพย์ + ยอด + การ์ด "ยอดที่ต้องโอน" (Amount to send)
 *   + ลิงก์หน้าคำสั่งซื้อเปลี่ยนตาม · ยอด/ชื่อ/รายละเอียดอ่านจาก pricing.json
 *   (tiers[].thb / tiers[].usd / tiers[].machines / tiers[].updates) · ถ้าโหลดไม่ได้ใช้ราคาสำรอง
 *   data-thb / data-usd / data-machines / data-perpetual บนปุ่ม ซึ่ง pricing:check บังคับให้ตรง JSON
 * ไฟล์ QR ถูก commit ไว้ใน portfolio/qr/ (สร้างด้วย tools/payments/promptpay-qr.mjs)
 */
(function () {
  'use strict';

  var QR_FILES = { home: 'qr/home.svg', business: 'qr/business.svg', pro: 'qr/pro.svg' };
  var NAMES = { home: 'Home', business: 'Business', pro: 'Pro' };

  var pricing = null;

  function fmt(n) { return '฿' + Number(n).toLocaleString('th-TH'); }
  function fmtUsd(n) {
    var v = Math.round(Number(n) * 100) / 100;
    return '$' + (v % 1 === 0 ? String(v) : v.toFixed(2));
  }
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  function numOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function tierFromPricing(tier) {
    var tiers = pricing && Array.isArray(pricing.tiers) ? pricing.tiers : [];
    for (var i = 0; i < tiers.length; i += 1) {
      if (tiers[i] && tiers[i].id === tier) return tiers[i];
    }
    return null;
  }

  function fallback(tier, attr) {
    var radio = document.querySelector('[data-tier][value="' + tier + '"]');
    return radio ? radio.getAttribute(attr) : null;
  }

  function amountFor(tier) {
    var data = tierFromPricing(tier);
    var fromJson = data ? numOrNull(data.thb) : null;
    return fromJson !== null ? fromJson : numOrNull(fallback(tier, 'data-thb'));
  }

  function usdFor(tier) {
    var data = tierFromPricing(tier);
    var fromJson = data ? numOrNull(data.usd) : null;
    return fromJson !== null ? fromJson : numOrNull(fallback(tier, 'data-usd'));
  }

  /* หน้าที่โหลดสคริปต์นี้มี lang="th" หรือ lang="en" — ใช้เลือกถ้อยคำบรรยายใต้ราคา */
  function lang() {
    var root = document.documentElement;
    var value = root ? String(root.lang || (root.getAttribute && root.getAttribute('lang')) || '') : '';
    return /^en\b/i.test(value) ? 'en' : 'th';
  }

  /* บรรทัดรายละเอียดใต้ราคา: ไทยใช้ถ้อยคำจาก pricing.json (tiers[].updates)
   * อังกฤษไม่มีฟิลด์นั้นใน JSON จึงแปลงจาก machines/perpetual/days ชุดตัวเลขเดียวกัน */
  function detailFor(tier) {
    var data = tierFromPricing(tier) || {};
    var machines = data.machines !== undefined ? numOrNull(data.machines) : numOrNull(fallback(tier, 'data-machines'));
    var perpetual = typeof data.perpetual === 'boolean'
      ? data.perpetual
      : fallback(tier, 'data-perpetual') === 'true';
    var days = numOrNull(data.days);

    if (lang() === 'en') {
      if (perpetual) return 'Perpetual — no expiry';
      var years = days !== null && days > 0 ? Math.round(days / 365) : 1;
      var machineText = machines === null ? '' : machines + (machines === 1 ? ' machine · ' : ' machines · ');
      return machineText + years + (years === 1 ? ' year' : ' years') + ' of 1.x updates';
    }
    if (perpetual) return String(data.updates || 'ซื้อขาด ไม่มีวันหมดอายุ');
    var machineTh = machines === null ? '' : 'ใช้ ' + machines + ' เครื่อง · ';
    return machineTh + String(data.updates || 'อัปเดต 1 ปี');
  }

  function render(tier) {
    var amount = amountFor(tier);
    var usd = usdFor(tier);
    var data = tierFromPricing(tier);
    var name = (data && data.name) || NAMES[tier] || tier;
    var detail = detailFor(tier);

    each('[data-qr-img]', function (img) {
      if (QR_FILES[tier]) img.src = QR_FILES[tier];
      img.alt = 'PromptPay QR — Sovereign OS ' + name + (amount === null ? '' : ' ' + fmt(amount));
    });
    if (amount !== null) {
      each('[data-qr-amount]', function (el) { el.textContent = fmt(amount); });
    }
    each('[data-qr-tier]', function (el) { el.textContent = name; });
    each('[data-qr-link]', function (a) { a.href = 'order.html?tier=' + encodeURIComponent(tier) + '#tiers'; });

    /* การ์ด "ยอดที่ต้องโอน" / "Amount to send" — ต้องตามแพ็กเกจเดียวกับ QR */
    if (usd !== null) {
      each('[data-pay-usd]', function (el) { el.textContent = fmtUsd(usd); });
    }
    if (amount !== null) {
      each('[data-pay-thb]', function (el) { el.textContent = fmt(amount); });
    }
    each('[data-pay-tier]', function (el) { el.textContent = name; });
    each('[data-pay-detail]', function (el) { el.textContent = detail; });
  }

  function currentTier() {
    var checked = document.querySelector('[data-tier]:checked');
    return checked ? checked.value : 'home';
  }

  each('[data-tier]', function (radio) {
    radio.addEventListener('change', function () { render(currentTier()); });
  });

  render(currentTier());

  fetch('pricing.json', { cache: 'no-store' })
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (json) {
      if (!json) return;
      pricing = json;
      render(currentTier());
    })
    .catch(function () { /* ออฟไลน์/ถูกบล็อก → ใช้ราคาสำรอง data-thb ที่ด่านตรวจ */ });
})();
