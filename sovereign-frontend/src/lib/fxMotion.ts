// เปิดเอฟเฟกต์การเคลื่อนไหวในแอป desktop แม้ Windows ตั้ง "ลดการเคลื่อนไหว"
// ทำไม: เจ้าของสั่งให้เห็นเอฟเฟกต์ GRAPHICS-V3 ในแอป แต่เครื่องนี้ปิด animation ของระบบ
// กติกา: ทำงานเฉพาะ origin app:// · ปิดเองได้ด้วย localStorage 'sovereign-fx-motion' = 'off'
// เว็บปกติ (http/https) ยังเคารพ prefers-reduced-motion ตามเดิม
//
// GRAPHICS-V8 (แผนข้อ 3): หยุดภาพเคลื่อนไหวอัตโนมัติเมื่อหน้าต่าง/แท็บไม่แสดงผล
// ตั้ง html[data-app-hidden='1'] ให้ CSS ส่วนกลางหยุดแอนิเมชัน แล้วลบทิ้งเมื่อกลับมาแสดงผล
// — ทำงานทุก origin (เว็บ http เองก็ประหยัดแบตเหมือนกัน) ไม่ต้องให้ผู้ใช้กดอะไรเพิ่ม
if (typeof window !== 'undefined') {
  try {
    if (window.location.protocol === 'app:') {
      // GRAPHICS-V6: ระดับกราฟิกต่ำ (ปุ่มในหน้า Settings/Sidebar) ไม่เปิดการเคลื่อนไหวเลย
      const quality = localStorage.getItem('sovereign-graphics-quality');
      if (quality !== 'low' && localStorage.getItem('sovereign-fx-motion') !== 'off') {
        document.documentElement.dataset.fxMotion = 'on';
      }
    }
    const syncHidden = () => {
      if (document.hidden) {
        document.documentElement.dataset.appHidden = '1';
      } else {
        delete document.documentElement.dataset.appHidden;
      }
    };
    syncHidden();
    document.addEventListener('visibilitychange', syncHidden);
  } catch {
    /* localStorage/DOM ไม่พร้อม — ปล่อยตามค่าของ OS */
  }
}
