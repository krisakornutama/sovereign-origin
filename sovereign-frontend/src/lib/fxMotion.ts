// เปิดเอฟเฟกต์การเคลื่อนไหวในแอป desktop แม้ Windows ตั้ง "ลดการเคลื่อนไหว"
// ทำไม: เจ้าของสั่งให้เห็นเอฟเฟกต์ GRAPHICS-V3 ในแอป แต่เครื่องนี้ปิด animation ของระบบ
// กติกา: ทำงานเฉพาะ origin app:// · ปิดเองได้ด้วย localStorage 'sovereign-fx-motion' = 'off'
// เว็บปกติ (http/https) ยังเคารพ prefers-reduced-motion ตามเดิม
if (typeof window !== 'undefined' && window.location.protocol === 'app:') {
  try {
    // GRAPHICS-V6: ระดับกราฟิกต่ำ (ปุ่มในหน้า Settings/Sidebar) ไม่เปิดการเคลื่อนไหวเลย
    const quality = localStorage.getItem('sovereign-graphics-quality');
    if (quality !== 'low' && localStorage.getItem('sovereign-fx-motion') !== 'off') {
      document.documentElement.dataset.fxMotion = 'on';
    }
  } catch {
    /* localStorage ใช้ไม่ได้ — ปล่อยตามค่าของ OS */
  }
}
