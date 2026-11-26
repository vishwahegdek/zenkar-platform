import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, addDays } from 'date-fns';
import toast from 'react-hot-toast';
import { api } from '../../api';

// Fingerprint device (eSSL K21 Pro, ADMS push): device status + approval, matching device users
// to labourers, and each day's punches. [BIO-01]

const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '—');
const ago = (iso) => {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
};
const STATUS = { 0: 'In', 1: 'Out', 2: 'Break out', 3: 'Break in', 4: 'OT in', 5: 'OT out' };

export default function LabourFingerprint() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [showLog, setShowLog] = useState(false);

  const devices = useQuery({ queryKey: ['biometric', 'devices'], queryFn: () => api.get('/biometric/devices'), refetchInterval: 15000 });
  const people = useQuery({ queryKey: ['biometric', 'people'], queryFn: () => api.get('/biometric/people'), refetchInterval: 30000 });
  const day = useQuery({ queryKey: ['biometric', 'day', date], queryFn: () => api.get(`/biometric/day?date=${date}`), refetchInterval: 30000 });

  const updateDevice = useMutation({
    mutationFn: ({ id, ...data }) => api.patch(`/biometric/devices/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['biometric'] }),
    onError: (e) => toast.error(e.message),
  });
  const setPin = useMutation({
    mutationFn: ({ labourerId, pin }) => api.patch(`/biometric/labourers/${labourerId}/pin`, { pin }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['biometric'] });
      qc.invalidateQueries({ queryKey: ['labourDaily'] });
      toast.success('Matched');
    },
    onError: (e) => toast.error(e.message),
  });

  // Picking a labourer for a device user moves the ID to them (and off anyone else)
  const match = async (pin, labourerId, current) => {
    if (current && String(current.id) === String(labourerId)) return;
    if (current) await setPin.mutateAsync({ labourerId: current.id, pin: null });
    if (labourerId) await setPin.mutateAsync({ labourerId: Number(labourerId), pin });
  };

  const labourers = people.data?.labourers ?? [];
  const users = people.data?.users ?? [];
  const today = format(new Date(), 'yyyy-MM-dd');

  return (
    <div className="min-h-screen pb-10">
      <div className="flex justify-between items-center py-3 px-4 bg-gray-900 border-b border-gray-700 shadow-sm">
        <h1 className="text-white text-2xl font-bold m-0">Fingerprint</h1>
        <button type="button" onClick={() => navigate('/labour/daily')} className="bg-green-600 hover:bg-green-500 text-white px-3 py-1.5 rounded-md shadow text-sm font-semibold">
          ← Labour Entry
        </button>
      </div>

      <div className="max-w-4xl mx-auto p-3 md:p-4 space-y-4 text-gray-900">
        {/* Device */}
        <section className="bg-white rounded-xl shadow p-4 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Device</h2>
          {devices.isLoading ? (
            <p className="text-gray-500">Loading…</p>
          ) : (devices.data ?? []).length === 0 ? (
            <SetupHelp />
          ) : (
            (devices.data ?? []).map((d) => (
              <div key={d.id} className="border border-gray-200 rounded-lg p-3 space-y-3">
                <div className="flex flex-wrap items-center gap-3 justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`inline-block w-3 h-3 rounded-full ${d.online ? 'bg-green-500' : 'bg-gray-400'}`} aria-hidden="true" />
                    <span className="font-bold text-lg">{d.name || 'Fingerprint device'}</span>
                    <span className="text-sm text-gray-500">{d.online ? 'Online' : `Offline · last seen ${ago(d.lastSeenAt)}`}</span>
                  </div>
                  <label className="flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-5 h-5 accent-green-600"
                      checked={d.enabled}
                      onChange={(e) => updateDevice.mutate({ id: d.id, enabled: e.target.checked })}
                    />
                    {d.enabled ? 'Accepting punches' : 'Enable (accept punches)'}
                  </label>
                </div>
                {!d.enabled && (
                  <p className="bg-amber-50 border border-amber-200 text-amber-900 rounded p-2 text-sm">
                    This device contacted the server and is waiting for approval. Check the serial number matches the one on the device
                    (Menu → System Info → Device Info), then tick Enable. It keeps its punches until then and sends them after.
                  </p>
                )}
                <dl className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                  <Info label="Serial number" value={d.serialNumber} />
                  <Info label="Firmware" value={d.info?.firmware || d.info?.FirmVer || '—'} />
                  <Info label="Users / fingerprints" value={`${d.info?.userCount ?? '—'} / ${d.info?.fingerprintCount ?? '—'}`} />
                  <Info label="Punches received" value={`${d.punchCount}${d.lastPunchAt ? ` · last ${ago(d.lastPunchAt)}` : ''}`} />
                  <Info label="Internet address" value={d.lastIp || '—'} />
                  <Info label="Accepts from" value={d.allowedIps ? d.allowedIps : 'Any address'} />
                  <Info label="Unmatched users" value={d.unmatchedUsers} warn={d.unmatchedUsers > 0} />
                  <div className="flex items-end">
                    <button
                      type="button"
                      className="text-blue-700 underline text-sm"
                      onClick={() => {
                        const name = window.prompt('Device name', d.name || 'Workshop');
                        if (name !== null) updateDevice.mutate({ id: d.id, name });
                      }}
                    >
                      Rename
                    </button>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-3 text-sm">
                  {d.lastIp && d.allowedIps !== d.lastIp && (
                    <button type="button" className="px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50" onClick={() => updateDevice.mutate({ id: d.id, allowedIps: d.lastIp })}>
                      Only accept from {d.lastIp}
                    </button>
                  )}
                  {d.allowedIps && (
                    <button type="button" className="px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50" onClick={() => updateDevice.mutate({ id: d.id, allowedIps: '' })}>
                      Accept from any address
                    </button>
                  )}
                  <button type="button" className="px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50" onClick={() => setShowLog((v) => !v)}>
                    {showLog ? 'Hide' : 'Show'} recent messages
                  </button>
                </div>
                {showLog && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <tbody>
                        {(d.recentExchanges ?? []).map((x, i) => (
                          <tr key={i} className="border-t border-gray-100">
                            <td className="py-1 pr-2 whitespace-nowrap text-gray-500">{new Date(x.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                            <td className="py-1 pr-2 whitespace-nowrap">{x.method} {x.path}</td>
                            <td className={`py-1 pr-2 ${x.status === 200 ? 'text-green-700' : 'text-red-700'}`}>{x.status}</td>
                            <td className="py-1 text-gray-700">{x.note || x.reply}</td>
                          </tr>
                        ))}
                        {(d.recentExchanges ?? []).length === 0 && (
                          <tr>
                            <td className="py-1 text-gray-500">Nothing since the server last restarted.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))
          )}
        </section>

        {/* Matching */}
        <section className="bg-white rounded-xl shadow p-4 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Device users → labourers</h2>
          <p className="text-sm text-gray-600">
            Each person enrolled on the device has a user ID (the number shown when they punch). Pick which labourer it is. Their punches,
            earlier ones too, then show up under that labourer and fill in attendance: first to last punch more than 6 hours = full day,
            more than 3 hours = half day. A punch within 5 minutes of the previous one is a repeat tap and doesn't count. A day you set by hand in Labour Entry (including clearing it) is never changed, and settled periods are never touched.
          </p>
          {users.length === 0 ? (
            <p className="text-gray-500 text-sm">No one has punched yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b">
                    <th className="py-2 pr-2">Device user</th>
                    <th className="py-2 pr-2">Name on device</th>
                    <th className="py-2 pr-2">Punches</th>
                    <th className="py-2">Labourer</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.pin} className={`border-b border-gray-100 ${u.labourer ? '' : 'bg-amber-50'}`}>
                      <td className="py-2 pr-2 font-bold">{u.pin}</td>
                      <td className="py-2 pr-2">{u.deviceName || <span className="text-gray-400">—</span>}</td>
                      <td className="py-2 pr-2 text-gray-600">
                        {u.punchCount}
                        {u.lastPunchAt ? ` · ${ago(u.lastPunchAt)}` : ''}
                      </td>
                      <td className="py-2">
                        <select
                          className="border border-gray-300 rounded px-2 py-1.5 w-full max-w-[220px] bg-white"
                          value={u.labourer?.id ?? ''}
                          disabled={setPin.isPending}
                          onChange={(e) => match(u.pin, e.target.value, u.labourer)}
                          aria-label={`Labourer for device user ${u.pin}`}
                        >
                          <option value="">— Not matched —</option>
                          {labourers
                            .filter((l) => !l.biometricPin || l.biometricPin === u.pin)
                            .map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.name}
                              </option>
                            ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Day */}
        <section className="bg-white rounded-xl shadow p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Punches</h2>
            <div className="flex items-center gap-2">
              <button type="button" className="w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200 font-bold" onClick={() => setDate(format(addDays(new Date(date), -1), 'yyyy-MM-dd'))} aria-label="Previous day">
                ‹
              </button>
              <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="border border-gray-300 rounded px-2 py-1.5" />
              <button
                type="button"
                className="w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200 font-bold disabled:opacity-30"
                disabled={date >= today}
                onClick={() => setDate(format(addDays(new Date(date), 1), 'yyyy-MM-dd'))}
                aria-label="Next day"
              >
                ›
              </button>
            </div>
          </div>
          {(day.data?.rows ?? []).length === 0 ? (
            <p className="text-gray-500 text-sm">{day.isLoading ? 'Loading…' : 'No punches on this day.'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b">
                    <th className="py-2 pr-2">Name</th>
                    <th className="py-2 pr-2">First in</th>
                    <th className="py-2 pr-2">Last out</th>
                    <th className="py-2 pr-2">Hours</th>
                    <th className="py-2 pr-2">Attendance</th>
                    <th className="py-2">All punches</th>
                  </tr>
                </thead>
                <tbody>
                  {day.data.rows.map((r) => (
                    <tr key={(r.labourer?.id ?? 'p') + r.pin} className={`border-b border-gray-100 ${r.labourer ? '' : 'bg-amber-50'}`}>
                      <td className="py-2 pr-2 font-semibold">{r.labourer?.name ?? `Device user ${r.pin} (not matched)`}</td>
                      <td className="py-2 pr-2">{time(r.firstIn)}</td>
                      <td className="py-2 pr-2">{r.lastOut ? time(r.lastOut) : <span className="text-red-600">no out punch</span>}</td>
                      <td className="py-2 pr-2">{r.hours != null ? r.hours.toFixed(1) : '—'}</td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        <AttendanceCell row={r} />
                      </td>
                      <td className="py-2 text-gray-600">
                        {r.punches.map((p, i) => (
                          <span key={i} className={p.repeat ? 'text-gray-400 line-through' : ''} title={p.repeat ? 'Within 5 minutes of the previous punch: not counted' : undefined}>
                            {i > 0 ? ', ' : ''}
                            {time(p.at)}
                            {STATUS[p.status] ? ` ${STATUS[p.status]}` : ''}
                            {p.repeat ? ' (repeat)' : ''}
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <SetupHelp compact />
      </div>
    </div>
  );
}

const days = (v) => (v === 1 ? 'Full day' : v === 0.5 ? 'Half day' : 'None');

/** What's saved for the day; flags a manual entry that differs from the punches. [BIO-02] */
function AttendanceCell({ row }) {
  if (!row.labourer) return <span className="text-gray-400">match first</span>;
  const saved = row.attendance;
  if (!saved) return <span className="text-gray-500">{row.ruleAttendance ? days(row.ruleAttendance) : 'None'}{row.lastOut ? '' : ' (no out)'}</span>;
  if (saved.source === 'device') return <span className="text-green-700 font-semibold">{days(saved.value)} 👆</span>;
  return (
    <span className="font-semibold">
      {days(saved.value)} <span className="text-gray-500 font-normal">(by hand{saved.value !== row.ruleAttendance ? `; punches say ${days(row.ruleAttendance).toLowerCase()}` : ''})</span>
    </span>
  );
}

function Info({ label, value, warn }) {
  return (
    <div>
      <dt className="text-gray-500 text-xs">{label}</dt>
      <dd className={`font-semibold break-all ${warn ? 'text-amber-700' : ''}`}>{value}</dd>
    </div>
  );
}

function SetupHelp({ compact }) {
  const host = window.location.hostname;
  return (
    <section className={compact ? 'bg-white/90 rounded-xl p-4 text-sm text-gray-700' : 'text-sm text-gray-700'}>
      <h3 className="font-bold mb-1">{compact ? 'Device settings' : 'No device has connected yet'}</h3>
      <p>
        On the K21 Pro: <b>Menu → Comm. → Cloud Server Setting</b> (ADMS). Server mode <b>ADMS</b>, Enable domain name <b>ON</b>, Server
        address <b>{host}</b>, Server port <b>80</b>, HTTPS <b>off</b>, Proxy <b>off</b>. Set the device's date and time to Indian time. It
        appears here within a minute; then tick Enable.
      </p>
    </section>
  );
}
