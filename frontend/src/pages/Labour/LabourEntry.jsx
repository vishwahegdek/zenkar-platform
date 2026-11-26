
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api';
import { format, addDays } from 'date-fns';
import toast from 'react-hot-toast';

export default function LabourEntry() {
  const navigate = useNavigate();
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const queryClient = useQueryClient();

  const { data: dailyView, isLoading } = useQuery({
    queryKey: ['labourDaily', selectedDate],
    queryFn: async () => {
      const res = await api.get(`/labour/daily?date=${selectedDate}`);
      return res;
    }
  });

  // Fingerprint punches for the day, shown under each name to help tick attendance [BIO-01]
  const { data: punchDay } = useQuery({
    queryKey: ['biometric', 'day', selectedDate],
    queryFn: () => api.get(`/biometric/day?date=${selectedDate}`),
    retry: false,
  });
  const punchesFor = (labourerId) => punchDay?.rows?.find(r => r.labourer?.id === labourerId);
  const punchTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

  const mutation = useMutation({
    mutationFn: (updates) => api.post('/labour/daily', { date: selectedDate, updates }),
    onSuccess: (res, updates) => {
      queryClient.invalidateQueries(['labourDaily', selectedDate]);
      // Entries inside an already-settled period are not saved; say so instead of a false "saved". [LAB-01]
      const skippedIds = res?.skipped || [];
      if (skippedIds.length > 0) {
        const names = skippedIds
          .map(id => dailyView?.find(l => l.id === id)?.name || `#${id}`)
          .join(', ');
        if (skippedIds.length < updates.length) toast.success('Other entries saved.');
        toast.error(`Not saved for ${names}: this date is already settled.`, { duration: 6000 });
      } else {
        toast.success('Updated Successfully!');
      }
    },
    onError: (err) => toast.error('Update Failed: ' + err.message)
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const updates = [];
    
    dailyView.forEach(labourer => {
       const form = e.target;
       const att05 = form[`attendance_${labourer.id}_0.5`].checked;
       const att10 = form[`attendance_${labourer.id}_1`].checked;
       const amount = form[`amount_${labourer.id}`].value;

       let attendance = 0;
       if (att10) attendance = 1;
       else if (att05) attendance = 0.5;

       if (attendance !== labourer.attendance || parseFloat(amount) !== parseFloat(labourer.amount || 0)) {
         updates.push({
           contactId: labourer.id,
           attendance,
           amount: parseFloat(amount) || 0
         });
       }
    });

    if (updates.length > 0) mutation.mutate(updates);
    else toast('No changes to save.', { icon: 'ℹ️' });
  };

  const changeDate = (days) => {
      const newDate = addDays(new Date(selectedDate), days);
      // Prevent future dates
      if (newDate > new Date()) return;
      setSelectedDate(format(newDate, 'yyyy-MM-dd'));
  };

  // Legacy Theme Colors
  const theme = {
    bg: 'rgb(59, 100, 116)',
    tableHeaderBg: '#4caf50',
    tableHeaderColor: 'white',
    tableCellBg: '#4d4d4d',
    tableCellColor: 'white',
    inputBg: '#ddd',
    buttonBg: '#4caf50',
  };

  if (isLoading) return <div className="text-white p-4">Loading...</div>;

  return (
    <div style={{ backgroundColor: theme.bg, minHeight: '100vh', padding: '0px', fontFamily: 'Arial, sans-serif' }}>
      <style>{`
        @media (max-width: 400px) {
           .responsive-hide { display: none; }
           .responsive-text { font-size: 14px !important; }
           .responsive-padding { padding: 4px !important; }
           .responsive-input { width: 60px !important; padding: 4px !important; }
        }
      `}</style>
      <div className="flex justify-between items-center py-3 px-4 bg-gray-900 border-b border-gray-700 shadow-sm">
        <h1 className="text-white text-2xl font-bold m-0">Labour Entry</h1>
        <div className="flex gap-2">
            <button 
               type="button"
               onClick={() => navigate('/labour/fingerprint')}
               className="bg-gray-700 hover:bg-gray-600 text-white px-3 py-1.5 rounded-md shadow text-sm font-semibold flex items-center gap-1 transition-colors"
            >
               👆 Fingerprint
            </button>
            <button 
               type="button"
               onClick={() => navigate('/labour/analytics')}
               className="bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded-md shadow text-sm font-semibold flex items-center gap-1 transition-colors"
            >
               📊 Analytics
            </button>
            <button 
               type="button"
               onClick={() => navigate('/labour/manage')}
               className="bg-green-600 hover:bg-green-500 text-white px-3 py-1.5 rounded-md shadow text-sm font-semibold flex items-center gap-1 transition-colors"
            >
               ⚙️ Manage
            </button>
        </div>
      </div>
      
      <div className="flex justify-center items-center gap-4 mb-4 p-2 bg-black/20">
        <button 
            type="button" 
            onClick={() => changeDate(-1)}
            className="bg-white/20 hover:bg-white/40 text-white rounded-full w-10 h-10 flex items-center justify-center font-bold text-xl"
        >
            &lt;
        </button>

        <input 
          type="date" 
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          max={format(new Date(), 'yyyy-MM-dd')}
          className="p-2 rounded text-lg font-bold text-center"
          style={{ backgroundColor: theme.inputBg, color: 'black' }}
        />

        <button 
            type="button" 
            onClick={() => changeDate(1)}
            disabled={selectedDate >= format(new Date(), 'yyyy-MM-dd')}
            className={`rounded-full w-10 h-10 flex items-center justify-center font-bold text-xl ${
                selectedDate >= format(new Date(), 'yyyy-MM-dd') 
                ? 'bg-transparent text-gray-500 cursor-not-allowed' 
                : 'bg-white/20 hover:bg-white/40 text-white'
            }`}
        >
            &gt;
        </button>
      </div>

      <form onSubmit={handleSubmit} key={selectedDate + dailyView?.length}>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th style={{ backgroundColor: theme.tableHeaderBg, color: theme.tableHeaderColor, padding: '10px' }}>Name</th>
              <th style={{ backgroundColor: theme.tableHeaderBg, color: theme.tableHeaderColor, padding: '10px' }}>Att.</th>
              <th style={{ backgroundColor: theme.tableHeaderBg, color: theme.tableHeaderColor, padding: '10px' }}>Cash</th>
            </tr>
          </thead>
          <tbody>
            {dailyView?.map((labourer) => {
              const isSettled = labourer.lastSettlementDate && new Date(selectedDate) <= new Date(labourer.lastSettlementDate);
              const rowOpacity = isSettled ? '0.5' : '1';
              const rowBg = isSettled ? '#333' : theme.tableCellBg;

              return (
              <tr key={labourer.id} style={{ opacity: rowOpacity, backgroundColor: rowBg }}>
                <td className="responsive-padding responsive-text" style={{ backgroundColor: theme.tableCellBg, color: theme.tableCellColor, padding: '10px', textAlign: 'center', border: '1px solid #ddd', fontSize: '16px' }}>
                  <button 
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      window.location.href = `/labour/report?labourerId=${labourer.id}`;
                    }}
                    className="text-blue-400 hover:text-blue-300 font-bold underline cursor-pointer"
                  >
                    {labourer.name}
                  </button>
                  {punchesFor(labourer.id) && (() => {
                    const r = punchesFor(labourer.id);
                    return (
                      <div className="text-xs mt-1" style={{ color: theme.tableCellColor, opacity: 0.85 }} title="Fingerprint punches">
                        👆 {punchTime(r.firstIn)}{r.lastOut ? ` – ${punchTime(r.lastOut)}` : ' (no out)'}{r.hours != null ? ` · ${r.hours.toFixed(1)}h` : ''}
                      </div>
                    );
                  })()}
                </td>
                <td className="responsive-padding" style={{ backgroundColor: theme.tableCellBg, color: theme.tableCellColor, padding: '10px', textAlign: 'center', border: '1px solid #ddd' }}>
                  <div className="flex justify-center gap-2">
                    <label className="cursor-pointer flex items-center gap-1 text-sm">
                        <input 
                            type="checkbox" 
                            name={`attendance_${labourer.id}_0.5`}
                            disabled={isSettled}
                            defaultChecked={Number(labourer.attendance) === 0.5}
                            onChange={(e) => {
                                if(e.target.checked) document.getElementsByName(`attendance_${labourer.id}_1`)[0].checked = false;
                            }}
                            className="w-5 h-5 accent-green-500"
                        /> 
                        ½
                    </label>
                    <label className="cursor-pointer flex items-center gap-1 text-sm">
                        <input 
                            type="checkbox" 
                            name={`attendance_${labourer.id}_1`} 
                            disabled={isSettled}
                            defaultChecked={Number(labourer.attendance) === 1}
                            onChange={(e) => {
                                if(e.target.checked) document.getElementsByName(`attendance_${labourer.id}_0.5`)[0].checked = false;
                            }}
                            className="w-5 h-5 accent-green-500"
                        /> 
                        1
                    </label>
                  </div>
                  {isSettled && <div className="text-xs text-red-300 mt-1 font-bold">Settled</div>}
                  {labourer.attendanceSource === 'device' && Number(labourer.attendance) > 0 && (
                    <div className="text-xs mt-1" style={{ color: theme.tableCellColor, opacity: 0.85 }} title="Set from fingerprint punches. Change it here and save to override.">
                      👆 from fingerprint
                    </div>
                  )}
                </td>
                <td className="responsive-padding" style={{ backgroundColor: theme.tableCellBg, color: theme.tableCellColor, padding: '10px', textAlign: 'center', border: '1px solid #ddd' }}>
                  <input 
                    type="text" 
                    inputMode="text"
                    disabled={isSettled} 
                    className="responsive-input font-bold"
                    name={`amount_${labourer.id}`}
                    defaultValue={labourer.amount || ''}
                    placeholder="0"
                    style={{ backgroundColor: theme.inputBg, color: 'black', width: '80px', padding: '8px' }}
                    onChange={(e) => {
                      if (!/^-?\d*\.?\d*$/.test(e.target.value)) {
                         e.target.value = e.target.value.replace(/[^0-9.-]/g, '');
                      }
                    }}
                  />
                </td>

              </tr>
              );
            })}
          </tbody>
        </table>

        <div className="fixed bottom-0 left-0 w-full p-0 z-50">
            <button 
                type="submit" 
                style={{ backgroundColor: theme.buttonBg, height: '60px' }}
                className="w-full text-white text-xl font-bold hover:bg-green-600 transition-colors shadow-[0_-5px_15px_rgba(0,0,0,0.3)] border-t border-green-400"
            >
                SAVE UPDATES
            </button>
        </div>
      </form>
      <div className="h-24"></div> {/* Spacer for fixed button */}
    </div>
  );
}
