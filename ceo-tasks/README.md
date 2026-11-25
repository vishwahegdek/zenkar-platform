# Zenkar Tasks

Personal priority task manager (Expo / React Native). Split out of `mobile/` on 2026-11-25
so the Zenkar business app ships without it (see `docs/TECH_DEBT.md` MOB-09).

- Data is stored on the device only (AsyncStorage keys `@zenkar_ceo_tasks`, `@zenkar_ceo_categories`).
- Run: `npm install` then `npx expo start`. APK: `npm run build:apk` (EAS).
