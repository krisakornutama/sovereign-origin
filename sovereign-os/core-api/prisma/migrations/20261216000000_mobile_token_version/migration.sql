-- MOBILE-REVOKE-001: scoped mobile-only revocation.
-- เพิ่มคอลัมน์ mobile_token_version แยกจาก token_version ทั่วไป
-- เพื่อให้ revoke โทรศัพท์ทำให้ mobile token ตาย แต่ web session ยังใช้ได้
ALTER TABLE "users" ADD COLUMN "mobile_token_version" INTEGER NOT NULL DEFAULT 0;
