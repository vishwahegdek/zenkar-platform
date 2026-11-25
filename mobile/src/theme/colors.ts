/**
 * Zenkar colour tokens. Mirrors the web app (frontend/src/index.css, Tailwind blue/gray)
 * so existing users recognise the app: "familiar but finer" (docs/ANDROID_ROADMAP.md).
 */
export const colors = {
  primary: '#2563eb', // web --primary (blue-600)
  primarySoft: '#e0ecff', // web --primary-soft
  background: '#f9fafb', // gray-50
  surface: '#ffffff',
  border: '#e5e7eb', // gray-200
  text: '#111827', // gray-900
  textMuted: '#6b7280', // gray-500
  danger: '#dc2626', // red-600 (outstanding balance)
  success: '#16a34a', // green-600 (paid)
  estimate: '#f59e0b', // amber-500 (estimates)
} as const;
