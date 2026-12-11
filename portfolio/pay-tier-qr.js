/* pay-tier-qr.js — ตัวเลือกแพ็กเกจบนหน้าจ่ายตรง (pay.html / pay-en.html)
 *
 * ทำงาน: ผู้ใช้เลือก Home/Business/Pro → รูป QR พร้อมเพย์ + ยอด + การ์ด "ยอดที่ต้องโอน" (Amount to send)
 *   + ลิงก์หน้าคำสั่งซื้อ + อีเมลส่งสลิป (เขียนให้ครบ 7 อย่าง) + ปุ่มคัดลอกเปลี่ยนตาม
 *   เปิดหน้าด้วยลิงก์ ?tier=business|pro → เลือกแพ็กเกจนั้นตั้งแต่ต้น (ค่าแปลก/ไม่มี → Home)
 *   ยอด/ชื่อ/รายละเอียดอ่านจาก pricing.json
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

  /* ข้อความอีเมลส่งสลิป — เขียนให้ลูกค้าครบ 7 อย่างที่ fulfill.mjs ต้องใช้
   * (เลขที่คำสั่งซื้อ/สลิป/แพ็กเกจ/ยอด/ชื่อบนไลเซนส์/อีเมลรับไฟล์/เวลาโอน)
   * ลูกค้าแก้เลข SO-YYMMDD-XXXX ด้วยเลขจริงจากหน้า order.html ก่อนส่ง */
  function slipSubject(tier, name, amount) {
    var bahtText = amount === null ? '' : ' ' + fmt(amount);
    if (lang() === 'en') return 'Sovereign OS direct transfer — ' + name + bahtText + ' (attach the slip)';
    return 'ซื้อ Sovereign OS แบบโอนตรง — ' + name + bahtText + ' (แนบสลิป)';
  }

  function slipBody(tier, name, amount) {
    var bahtText = amount === null ? '-' : fmt(amount) + ' (' + amount + ')';
    if (lang() === 'en') {
      return [
        'Hello, I have transferred the payment. Please issue the license.',
        '',
        'order reference [SO-YYMMDD-XXXX]: (copy the real number from order.html and put it in the transfer note)',
        'Attach the slip: (please attach the slip image to this email)',
        'Tier: ' + name,
        'Amount sent: ' + bahtText,
        'License name: ',
        'Email: ',
        'Transfer time: ',
        'Machine id (optional): ',
        '',
        'Thank you.'
      ].join('\n');
    }
    return [
      'สวัสดีครับ ผมโอนเงินเรียบร้อยแล้ว ขอไลเซนส์ตามรายละเอียดด้านล่างครับ',
      '',
      'เลขที่คำสั่งซื้อ [SO-...]: (คัดลอกเลขจริงจากหน้า order.html และใส่ในหมายเหตุการโอนด้วย)',
      'แนบสลิป: (แนบรูปสลิปในอีเมลนี้)',
      'แพ็กเกจ: ' + name,
      'ยอดที่โอน: ' + bahtText,
      'ชื่อบนไลเซนส์: ',
      'อีเมลรับไฟล์: ',
      'เวลาโอน: ',
      'machine id (ไม่บังคับ): ',
      '',
      'ขอบคุณครับ'
    ].join('\n');
  }

  function copyText(text, btn) {
    if (!navigator || !navigator.clipboard || !navigator.clipboard.writeText) return Promise.resolve(false);
    var done = lang() === 'en' ? 'Copied: ' : 'คัดลอกแล้ว: ';
    var fail = lang() === 'en' ? 'Copy failed — select and copy manually: ' : 'คัดลอกไม่ได้ — เลือกข้อความเอง: ';
    return navigator.clipboard.writeText(String(text)).then(function () {
      if (btn) btn.textContent = done + text;
      return true;
    }, function () {
      if (btn) btn.textContent = fail + text;
      return false;
    });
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

    /* ปุ่ม/ลิงก์ส่งสลิป: เขียนอีเมลให้ครบตามแพ็กเกจที่เลือก (ลูกค้าแค่เติมเลข SO- + ชื่อ + อีเมล + เวลา) */
    var mailHref = 'mailto:oweenhoper@gmail.com?subject=' + encodeURIComponent(slipSubject(tier, name, amount)) +
      '&body=' + encodeURIComponent(slipBody(tier, name, amount));
    each('[data-slip-mail]', function (a) { a.href = mailHref; });

    /* ปุ่มคัดลอกยอดโอน: ตัวเลขเปล่าตามแพ็กเกจ (กันพิมพ์ผิดบนมือถือ) — ค่าแสดงจริงบนปุ่มอยู่ใน HTML */
    if (amount !== null) {
      each('[data-copy-amount]', function (btn) { (btn.setAttribute ? btn.setAttribute('data-copy-value', String(amount)) : (btn.attrs && (btn.attrs['data-copy-value'] = String(amount)))); });
    }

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

  /* เปิดด้วยลิงก์ ?tier=<id> → ติ๊กแพ็กเกจนั้นตั้งแต่ต้น (กันจ่ายผิดยอดจากลิงก์ Business/Pro)
   * ค่าไม่รู้จัก → อยู่ Home ตามค่าเริ่มต้นใน HTML (ไม่เดายอดจาก tier แปลก) */
  function tierFromUrl() {
    try {
      var search = (typeof window !== 'undefined' && window.location && window.location.search) || '';
      var m = /[?&]tier=([a-z]+)/i.exec(search);
      if (!m) return null;
      var id = m[1].toLowerCase();
      return QR_FILES[id] ? id : null;
    } catch (e) { return null; }
  }

  var urlTier = tierFromUrl();
  if (urlTier) {
    each('[data-tier]', function (radio) {
      var on = radio.value === urlTier;
      radio.checked = on;
      if (on && radio.setAttribute) { /* คงพฤติกรรมเดิม: ไม่เปลี่ยน attribute */ }
    });
  }

  /* ปุ่มคัดลอก (data-copy=เลขบัญชีคงที่ / data-copy-amount=ยอดตามแพ็กเกจ) — แบบเดียวกับ order.html */
  each('[data-copy]', function (btn) {
    btn.addEventListener('click', function () {
      var value = btn.getAttribute('data-copy');
      var old = btn.textContent;
      copyText(value, btn).then(function () {
        setTimeout(function () { btn.textContent = old; }, 2200);
      });
    });
  });
  each('[data-copy-amount]', function (btn) {
    btn.addEventListener('click', function () {
      var value = btn.getAttribute('data-copy-value') || '';
      if (!value) { var a = amountFor(currentTier()); value = a === null ? '' : String(a); }
      var old = btn.textContent;
      copyText(value, btn).then(function () {
        setTimeout(function () { btn.textContent = old; }, 2200);
      });
    });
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
