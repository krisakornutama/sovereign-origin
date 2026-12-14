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
