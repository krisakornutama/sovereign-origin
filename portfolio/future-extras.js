
(() => {
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;

  /* scroll progress */
  const prog = $('#scrollProg');
  const onProg = () => {
    const h = document.documentElement;
    const max = h.scrollHeight - h.clientHeight;
    prog.style.width = (max > 0 ? (scrollY / max) * 100 : 0) + '%';
  };
  addEventListener('scroll', onProg, {passive:true}); onProg();

  /* cursor glow + dot */
  if (fine && !reduce) {
    const glow = $('#cursorGlow'), dot = $('#cursorDot');
    let gx = innerWidth/2, gy = innerHeight/2, tx = gx, ty = gy;
    addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; dot.style.left = tx+'px'; dot.style.top = ty+'px'; }, {passive:true});
    const loop = () => { gx += (tx-gx)*0.12; gy += (ty-gy)*0.12; glow.style.left = gx+'px'; glow.style.top = gy+'px'; requestAnimationFrame(loop); };
    loop();
  }

  /* tilt cards */
  if (fine && !reduce) $$('.cell').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      const rx = ((e.clientY - r.top)/r.height - .5) * -6;
      const ry = ((e.clientX - r.left)/r.width - .5) * 8;
      card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-2px)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });

  /* POS toy */
  const products = [
    {id:1, name:'ข้าวกะเพราไก่', price:60, stock:24},
    {id:2, name:'กาแฟเย็น', price:45, stock:40},
    {id:3, name:'ขนมปังปิ้ง', price:35, stock:18},
    {id:4, name:'น้ำส้มคั้น', price:40, stock:30},
    {id:5, name:'เค้กชิ้นเล็ก', price:55, stock:12},
    {id:6, name:'สลัดผักสด', price:70, stock:9},
  ];
  const grid = $('#posGrid'), itemsEl = $('#posItems');
  if (!grid || !itemsEl) return;
  const cart = new Map();
  const money = n => '฿' + n.toLocaleString('th-TH');
  function renderGrid(){
    grid.innerHTML = products.map(p => `
      <button type="button" class="pos-item" data-add="${p.id}" ${p.stock<=0?'disabled':''}>
        <b>${p.name}</b><span>฿${p.price}</span><em>แตะเพื่อเพิ่ม</em><span class="stock">เหลือ ${p.stock} ชิ้น (ตัวอย่าง)</span>
      </button>`).join('');
    $$('[data-add]', grid).forEach(b => b.addEventListener('click', () => add(+b.dataset.add)));
  }
  function add(id){
    const p = products.find(x=>x.id===id); if(!p || p.stock<=0) return;
    p.stock--; cart.set(id, (cart.get(id)||0)+1);
    setStatus(`เพิ่ม ${p.name} แล้ว สต็อกตัวอย่างลดเหลือ ${p.stock}`, false);
    pushFeed(`ขาย ${p.name} +1 รายการ`);
    render();
  }
  function render(){
    renderGrid();
    if (!cart.size) itemsEl.innerHTML = '<p class="pos-empty">ยังไม่มีสินค้า กดเลือกสินค้าทางซ้ายได้เลย</p>';
    else itemsEl.innerHTML = [...cart].map(([id,qty]) => {
      const p = products.find(x=>x.id===id);
      return `<div class="pos-line"><span>${p.name} × ${qty}</span><span>${money(p.price*qty)}</span><span><button type="button" data-dec="${id}" aria-label="ลดจำนวน">−</button> <button type="button" data-inc="${id}" aria-label="เพิ่มจำนวน">+</button></span></div>`;
    }).join('');
    $$('[data-dec]', itemsEl).forEach(b=>b.addEventListener('click',()=>chg(+b.dataset.dec,-1)));
    $$('[data-inc]', itemsEl).forEach(b=>b.addEventListener('click',()=>chg(+b.dataset.inc,1)));
    const sub = [...cart].reduce((s,[id,q])=>s+products.find(x=>x.id===id).price*q,0);
    const vat = Math.round(sub*0.07), total = sub+vat;
    $('#posSub').textContent = money(sub);
    $('#posVat').textContent = money(vat);
    $('#posTotal').textContent = money(total);
  }
  function chg(id,d){
    const p = products.find(x=>x.id===id); const q = cart.get(id)||0;
    if (d>0){ if(p.stock<=0) return; p.stock--; cart.set(id,q+1); }
    else { if(q<=1) cart.delete(id); else cart.set(id,q-1); p.stock++; }
    render();
  }
  function setStatus(txt, wait){
    const el = $('#posStatus'); el.textContent = txt; el.classList.toggle('wait', !!wait);
  }
  $('#posClear').addEventListener('click', () => {
    cart.forEach((qty,id)=>{ products.find(x=>x.id===id).stock += qty; });
    cart.clear(); render(); setStatus('ล้างตะกร้าแล้ว คืนสต็อกตัวอย่างเรียบร้อย', true);
  });
  $('#posPay').addEventListener('click', () => {
    if (!cart.size){ setStatus('ยังไม่มีสินค้าในตะกร้า เลือกสินค้าก่อนชำระเงิน', true); return; }
    const total = $('#posTotal').textContent;
    setStatus(`ชำระเงินสำเร็จ (ตัวอย่าง) ยอดรวม ${total} สต็อกตัดแล้ว ใบกำกับแยกภาษีมูลค่าเพิ่มให้แล้ว`, false);
    pushFeed(`ชำระเงินสำเร็จ ${total} ผ่าน PromptPay (voorbeeld)`.replace(' (voorbeeld)',' (ตัวอย่าง)'));
    cart.clear(); render();
  });

  /* live feed */
  const feedEl = $('#feedList');
  const feedPool = ['มีออเดอร์ใหม่จากหน้าร้าน','ลูกค้าสแกนจ่าย PromptPay แล้ว','สต็อกสินค้าถูกตัดอัตโนมัติ','ออกใบกำกับและแยกภาษีมูลค่าเพิ่มแล้ว','ยอดขายชั่วโมงนี้เพิ่มขึ้น','ปิดงวดตัวอย่างพร้อมส่งนักบัญชี'];
  function pushFeed(txt){
    if(!feedEl) return;
    const li = document.createElement('li');
    const t = new Date().toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    li.textContent = `${t} — ${txt}`;
    feedEl.prepend(li);
    while (feedEl.children.length > 5) feedEl.lastChild.remove();
  }
  feedPool.slice(0,3).reverse().forEach(pushFeed);
  setInterval(()=>pushFeed(feedPool[Math.floor(Math.random()*feedPool.length)]), 3800);

  render(); setStatus('รอรายการสินค้า กดสินค้าทางซ้ายเพื่อเริ่ม', true);

  /* reveal try section triggers already handled; add press effect to pos items via CSS */
})();

/* งวด picker → ตราประทับพิมพ์ใหม่ (สัญญาเดียวกับแท็บภาษีของระบบจริง) */
(function(){
  var sel=document.getElementById('periodSel'); if(!sel) return;
  var P={'2569-09':{label:'กันยายน 2569',out:'700.00',inn:'210.00',prev:'0.00',net:'490.00'},'2569-08':{label:'สิงหาคม 2569',out:'560.00',inn:'210.00',prev:'0.00',net:'350.00'},'2569-07':{label:'กรกฎาคม 2569',out:'420.00',inn:'70.00',prev:'0.00',net:'350.00'}};
  sel.addEventListener('change',function(){var d=P[sel.value]; if(!d) return;
    document.getElementById('stampPeriod').textContent=d.label;
    document.getElementById('amtOut').textContent=d.out;
    document.getElementById('amtIn').textContent=d.inn;
    document.getElementById('amtPrev').textContent=d.prev;
    document.getElementById('amtNet').textContent=d.net;
    var w=document.getElementById('stampWrap'); w.classList.remove('reink'); void w.offsetWidth; w.classList.add('reink');});
})();
