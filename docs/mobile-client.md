# Mobile Client (sovereign-mobile)

Flutter companion app for Sovereign Origin. Repo: https://github.com/krisakornutama/sovereign-mobile

## Clone (keep on E:, not C:)
```
git clone https://github.com/krisakornutama/sovereign-mobile.git "E:/My work/sovereign-mobile"
```

## Build
```
cd "E:/My work/sovereign-mobile"
flutter pub get
flutter run --dart-define=API_BASE_URL=http://<host>:3001
flutter build apk --release --dart-define=API_BASE_URL=http://<host>:3001
```

## API compatibility with core (this repo)
Core provides these compat paths for mobile:
- GET /api/telemetry -> { data: [{name, value}] } (web keeps /latest, /history)
- POST /api/relay/:relayId body {state: bool} (role-gated like /control)
- GET /api/devices returns additive aliases name/state/on

## Limits
- MFA login not supported (use web dashboard)
- HTTP cleartext requires android:usesCleartextTraffic=true (set in manifest)
- Relay toggle needs relay ids from /api/relay/status (device UUIDs are not relay ids)

## Phase 0 (2026-12-15) — QR pairing, runtime server URL, download page

### Pair a phone without rebuilding the APK
1. Web: Settings → Connect phone → **สร้าง QR จับคู่โทรศัพท์** (code lives 5 minutes, bound to your account).
2. Phone: open the app → **Pair with QR** → scan the QR.
3. The app stores the server URL and a 90-day token on the device and goes straight to the dashboard.

QR text format: `sovereign-pair:1|<server origin>|<code>`.
API:
- `POST /api/mobile/pairing-code` (auth) → `{ code, expires_at, expires_in }` — HMAC-signed, stateless, bound to `User.token_version`.
- `POST /api/mobile/pair` (public, rate-limited) body `{ code }` → `{ token, user }`.

The build-time `--dart-define=API_BASE_URL=...` is now only the default until a QR is scanned.
Changing the password bumps `token_version` and cancels every paired phone.

### Download page
`sovereign-frontend/src/pages/download.tsx` → `/download`. Put the APK at
`sovereign-frontend/public/downloads/sovereign-mobile.apk` (or set `NEXT_PUBLIC_APK_URL`).
Update the version/size/sha256 constants in that page when a new APK is published.

### Still open for Phase 0
- Release keystore (current APK is signed with the debug key), HTTPS-only + secure token storage, biometric lock
- Deploy: merge to main + `docker restart sovereign-core-api`, then `/download` APK must point at the public server (not a tunnel)
