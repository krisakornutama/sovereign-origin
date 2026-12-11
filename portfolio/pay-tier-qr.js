/* pay-tier-qr.js — ตัวเลือกแพ็กเกจบนหน้าจ่ายตรง (pay.html / pay-en.html)
 *
 * ทำงาน: ผู้ใช้เลือก Home/Business/Pro → รูป QR พร้อมเพย์ + ยอด + ลิงก์หน้าคำสั่งซื้อเปลี่ยนตาม
 *   ยอดอ่านจาก pricing.json (tiers[].thb) · ถ้าโหลดไม่ได้ใช้ราคาสำรอง data-thb บนปุ่ม
 *   ซึ่ง pricing:check บังคับให้ตรง pricing.json อยู่แล้ว
 * ไฟล์ QR ถูก commit ไว้ใน portfolio/qr/ (สร้างด้วย tools/payments/promptpay-qr.mjs)
 */
(function () {
  'use strict';

  var QR_FILES = { home: 'qr/home.svg', business: 'qr/business.svg', pro: 'qr/pro.svg' };
  var NAMES = { home: 'Home', business: 'Business', pro: 'Pro' };

  function fmt(n) { return '฿' + Number(n).toLocaleString('th-TH'); }
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  function amountFromPricing(tier) {
    var tiers = pricing && Array.isArray(pricing.tiers) ? pricing.tiers : [];
    for (var i = 0; i < tiers.length; i += 1) {
      if (tiers[i] && tiers[i].id === tier && isFinite(Number(tiers[i].thb))) return Number(tiers[i].thb);
    }
    return null;
  }

  function amountFallback(tier) {
    var radio = document.querySelector('[data-tier][value="' + tier + '"]');
    var n = radio ? Number(radio.getAttribute('data-thb')) : NaN;
    return isFinite(n) ? n : null;
  }

  var pricing = null;

  function render(tier) {
    var amount = amountFromPricing(tier);
    if (amount === null) amount = amountFallback(tier);
    var name = NAMES[tier] || tier;

    each('[data-qr-img]', function (img) {
      if (QR_FILES[tier]) img.src = QR_FILES[tier];
      img.alt = 'PromptPay QR — Sovereign OS ' + name + (amount === null ? '' : ' ' + fmt(amount));
    });
    if (amount !== null) {
      each('[data-qr-amount]', function (el) { el.textContent = fmt(amount); });
    }
    each('[data-qr-tier]', function (el) { el.textContent = name; });
    each('[data-qr-link]', function (a) { a.href = 'order.html?tier=' + encodeURIComponent(tier) + '#tiers'; });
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
