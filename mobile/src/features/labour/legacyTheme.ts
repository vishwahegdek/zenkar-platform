/**
 * The web Labour screens' own colours, kept on purpose: the people who enter labour every day
 * know these screens by heart, so the app looks and is laid out the same way (owner's decision,
 * 2026-11-27, docs/LABOUR_INVENTORY.md). Values from LabourEntry.jsx / LabourReport.jsx.
 */
export const legacy = {
  // Labour Entry
  bg: 'rgb(59, 100, 116)',
  headerBar: '#111827', // gray-900
  headerBorder: '#374151', // gray-700
  dateBar: 'rgba(0,0,0,0.2)',
  stepBtn: 'rgba(255,255,255,0.2)',
  tableHeaderBg: '#4caf50',
  cellBg: '#4d4d4d',
  cellBorder: '#dddddd',
  settledBg: '#333333',
  inputBg: '#dddddd',
  nameLink: '#60a5fa', // blue-400
  check: '#22c55e', // green-500
  manageBtn: '#16a34a', // green-600
  settledText: '#fca5a5', // red-300
  // Report / settlements (Tailwind gray scale)
  gray900: '#111827',
  gray800: '#1f2937',
  gray700: '#374151',
  gray600: '#4b5563',
  gray500: '#6b7280',
  gray400: '#9ca3af',
  gray300: '#d1d5db',
  green400: '#4ade80',
  yellow300: '#fde047',
  yellow400: '#facc15',
  yellow500: '#eab308',
  blue300: '#93c5fd',
  blue400: '#60a5fa',
  blue600: '#2563eb',
  blue900: '#1e3a8a',
  red400: '#f87171',
  red500: '#ef4444',
  green600: '#16a34a',
} as const;
