import { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../../services/api';
import { getNext7DaysWIB } from '../../lib/jam';
import LiveQueueFilterBar, { filterQueueRows } from '../../components/LiveQueueFilterBar';

function addDaysYyyyMmDd(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}

export default function AdminLiveAntreanView() {
  const days = useMemo(() => getNext7DaysWIB(), []);
  const todayStr = days[0].id;
  const maxWalkInDate = useMemo(() => addDaysYyyyMmDd(todayStr, 7), [todayStr]);
  const [selectedDate, setSelectedDate] = useState(days[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [queues, setQueues] = useState<any[]>([]);
  const [unfinished, setUnfinished] = useState<any[]>([]);
  const [treatments, setTreatments] = useState<any[]>([]);
  const [slots, setSlots] = useState<any[]>([]);
  const [meta, setMeta] = useState<{ tanggal?: string; hari?: string; buka?: boolean; alasan_tutup?: string | null }>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [detailQueue, setDetailQueue] = useState<any | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isToday = selectedDate === days[0].id;

  // Modal Walk-in Manual
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualForm, setManualForm] = useState({
    tanggal: days[0].id,
    blok: '',
    treatment_id: '',
    nama: '',
    no_whatsapp: '',
  });
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualError, setManualError] = useState('');
  const [manualDateClosedReason, setManualDateClosedReason] = useState('');

  const validateWalkInDate = useCallback(
    (tanggal: string): string => {
      if (!tanggal) return 'Pilih tanggal antrean terlebih dahulu.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return 'Format tanggal tidak valid.';
      if (tanggal < todayStr) return 'Tanggal tidak boleh berada di masa lampau.';
      if (tanggal > maxWalkInDate) return 'Tanggal antrean walk-in maksimal H+7 (1 minggu ke depan).';
      return '';
    },
    [todayStr, maxWalkInDate]
  );

  const fetchAll = useCallback(async () => {
    try {
      const [liveRes, unfinishedRes, treatRes] = await Promise.all([
        api.get('/queues/live', { params: { tanggal: selectedDate } }),
        api.get('/queues/unfinished').catch(() => ({ data: { data: [] } })),
        api.get('/treatments').catch(() => ({ data: { data: [] } })),
      ]);

      setMeta({
        tanggal: liveRes.data?.tanggal,
        hari: liveRes.data?.hari,
        buka: liveRes.data?.buka,
        alasan_tutup: liveRes.data?.alasan_tutup,
      });
      setQueues(Array.isArray(liveRes.data?.data) ? liveRes.data.data : []);
      setUnfinished(Array.isArray(unfinishedRes.data?.data) ? unfinishedRes.data.data : []);
      const treatList = Array.isArray(treatRes.data?.data) ? treatRes.data.data : [];
      setTreatments(treatList);
      if (treatList.length > 0) {
        setManualForm((f) => (f.treatment_id ? f : { ...f, treatment_id: treatList[0].id }));
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Gagal memuat antrean dari database.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    setLoading(true);
    fetchAll();
    const timer = setInterval(fetchAll, 10000);
    return () => clearInterval(timer);
  }, [fetchAll]);

  // Load slots saat modal manual dibuka atau tanggal berubah
  useEffect(() => {
    if (!showManualModal) return;
    const dateErr = validateWalkInDate(manualForm.tanggal);
    if (dateErr) {
      setSlots([]);
      setManualDateClosedReason('');
      setManualForm((f) => (f.blok ? { ...f, blok: '' } : f));
      return;
    }
    api.get('/queues/slots', { params: { tanggal: manualForm.tanggal } })
      .then((res) => {
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        setSlots(list);
        setManualDateClosedReason(res.data?.buka === false ? res.data?.alasan_tutup || 'Studio tutup pada tanggal ini.' : '');
        const firstAvail = list.find((s: any) => s.status === 'tersedia');
        setManualForm((f) => ({ ...f, blok: firstAvail ? String(firstAvail.blok) : '' }));
      })
      .catch(() => {
        setSlots([]);
        setManualDateClosedReason('');
      });
  }, [showManualModal, manualForm.tanggal, validateWalkInDate]);

  const handleAction = async (id: string, aksi: 'panggil' | 'konfirmasi' | 'selesai' | 'skip') => {
    setError('');
    setBusyId(id);
    try {
      await api.patch(`/queues/${id}/status`, { aksi });
      await fetchAll();
      if (detailQueue?.id === id) {
        setDetailQueue(null);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || `Gagal menjalankan aksi ${aksi}.`);
    } finally {
      setBusyId('');
    }
  };

  const handleServe = async (item: any) => {
    setError('');
    setBusyId(item.id);
    try {
      const st = String(item.status || '').toLowerCase();
      if (st === 'menunggu') {
        await api.patch(`/queues/${item.id}/status`, { aksi: 'panggil' });
      }
      await api.patch(`/queues/${item.id}/status`, { aksi: 'konfirmasi' });
      await fetchAll();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Gagal memulai layanan antrean.');
      await fetchAll();
    } finally {
      setBusyId('');
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');
    const dateErr = validateWalkInDate(manualForm.tanggal);
    if (dateErr) {
      setManualError(dateErr);
      return;
    }
    if (manualDateClosedReason) {
      setManualError(manualDateClosedReason);
      return;
    }
    const availableSlots = slots.filter((s) => s.status === 'tersedia');
    if (availableSlots.length === 0) {
      setManualError('Semua blok waktu pada tanggal tersebut sudah penuh atau tidak tersedia.');
      return;
    }
    if (!manualForm.nama.trim() || !manualForm.treatment_id || !manualForm.blok) {
      setManualError('Lengkapi nama pelanggan, layanan, dan blok waktu.');
      return;
    }
    const rawWa = manualForm.no_whatsapp.trim();
    if (!rawWa) {
      setManualError('Nomor WhatsApp wajib diisi.');
      return;
    }
    const waDigits = rawWa.replace(/[\s\-()+]/g, '');
    const normalizedWa = waDigits.startsWith('62')
      ? waDigits
      : waDigits.startsWith('0')
        ? `62${waDigits.slice(1)}`
        : waDigits.startsWith('8')
          ? `62${waDigits}`
          : waDigits;
    if (!/^\d+$/.test(waDigits) || !/^628\d{8,12}$/.test(normalizedWa)) {
      setManualError('Format nomor WhatsApp tidak valid (contoh: 081234567890).');
      return;
    }
    setManualSubmitting(true);
    try {
      await api.post('/queues/manual', {
        tanggal: manualForm.tanggal,
        blok: Number(manualForm.blok),
        treatment_id: manualForm.treatment_id,
        nama: manualForm.nama.trim(),
        no_whatsapp: rawWa,
      });
      setManualSubmitting(false);
      setShowManualModal(false);
      setManualForm((f) => ({ ...f, nama: '', no_whatsapp: '' }));
      await fetchAll();
    } catch (err: any) {
      setManualSubmitting(false);
      setManualError(err.response?.data?.message || 'Gagal menambah antrean manual.');
    }
  };

  const activeServing = queues.find((q) => String(q.status).toLowerCase() === 'dilayani');
  const waitingCount = queues.filter((q) => ['menunggu', 'dipanggil'].includes(String(q.status).toLowerCase())).length;
  const completedQueues = queues.filter((q) => String(q.status).toLowerCase() === 'selesai');
  const doneCount = completedQueues.length;
  const filteredQueues = useMemo(
    () => filterQueueRows(queues, searchQuery, statusFilter),
    [queues, searchQuery, statusFilter]
  );

  // Timer live setiap detik untuk DURASI BERJALAN pada antrean yang sedang dicukur
  useEffect(() => {
    if (!activeServing?.started_at) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeServing?.started_at]);

  const runningTimerText = useMemo(() => {
    if (!activeServing?.started_at) return '--:--';
    const startMs = Date.parse(activeServing.started_at);
    if (Number.isNaN(startMs)) return '--:--';
    const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
    const mins = Math.floor(elapsedSec / 60);
    const secs = elapsedSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [activeServing?.started_at, nowMs]);

  const durationKpi = useMemo(() => {
    if (completedQueues.length === 0) {
      return {
        avgMinutes: '-',
        statusText: 'Menunggu Layanan Selesai',
        diffText: activeServing?.durasi ? `Target ${activeServing.durasi}m` : 'Belum ada data',
      };
    }

    let totalActual = 0;
    let totalTarget = 0;
    completedQueues.forEach((q) => {
      const targetMin = Number(q.durasi || 30);
      totalTarget += targetMin;
      if (q.started_at && q.finished_at) {
        const diffMin = (Date.parse(q.finished_at) - Date.parse(q.started_at)) / 60000;
        if (!Number.isNaN(diffMin) && diffMin >= 1) {
          totalActual += diffMin;
          return;
        }
      }
      totalActual += targetMin;
    });

    const avgActual = Math.round(totalActual / completedQueues.length);
    const avgTarget = Math.round(totalTarget / completedQueues.length);
    const diff = avgActual - avgTarget;

    return {
      avgMinutes: String(avgActual),
      statusText: diff <= 0 ? 'Efisiensi Waktu Optimal' : 'Melebihi Estimasi',
      diffText: diff === 0 ? 'Sesuai target' : `${diff > 0 ? `+${diff}` : diff}m dr target`,
    };
  }, [completedQueues, activeServing?.durasi]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-slate-600">
            KONTROL ANTREAN HARIAN
          </span>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-neutral-900 font-headline">
            LIVE ANTREAN
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchAll}
            className="px-3.5 py-2.5 rounded-xl bg-[#1c2432] border border-white/15 text-white text-xs font-bold uppercase tracking-wider cursor-pointer hover:bg-[#253042] hover:border-slate-300/40 hover:shadow-[0_10px_24px_rgba(0,0,0,0.35),0_0_14px_rgba(155,183,212,0.18)] transition-all duration-200 hover:-translate-y-0.5 active:scale-95"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setManualError('');
              setManualForm((f) => ({ ...f, tanggal: selectedDate }));
              setShowManualModal(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-neutral-900 text-white text-xs font-headline font-black uppercase tracking-wider shadow-lg cursor-pointer hover:bg-neutral-800 hover:shadow-[0_10px_25px_rgba(0,0,0,0.35)] hover:scale-[1.02] active:scale-95 transition-all duration-200 flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">add</span>
            <span>Walk-In</span>
          </button>
        </div>
      </div>

      {meta.buka === false && (
        <div className="p-3.5 rounded-xl bg-[#28151a]/95 border border-[#c97885]/40 text-[#f0c4cb] text-xs flex items-center gap-2.5 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#d9939e]/60 hover:shadow-[0_12px_28px_rgba(0,0,0,0.35)]">
          <span className="material-symbols-outlined text-[#e08a98] text-[18px] shrink-0">event_busy</span>
          <span>
            Studio tutup pada tanggal ini: <strong className="text-white">{meta.alasan_tutup || 'Bukan hari operasional'}</strong>
          </span>
        </div>
      )}

      {!isToday && (
        <div className="p-3.5 rounded-xl bg-[#18212c]/95 border border-[#7b92ad]/40 text-slate-200 text-xs flex items-center gap-2.5 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#9cb4cc]/60 hover:shadow-[0_12px_28px_rgba(0,0,0,0.35),0_0_16px_rgba(155,183,212,0.15)]">
          <span className="material-symbols-outlined text-[#9cb4cc] text-[18px] shrink-0">info</span>
          <span>
            Mode jadwal mendatang ({meta.hari ? `${meta.hari}, ${meta.tanggal}` : selectedDate}). Aksi <strong className="text-white">Panggil</strong>, <strong className="text-white">Skip</strong>, dan <strong className="text-white">Layani</strong> hanya aktif pada hari H.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-[#28151a]/95 border border-[#c97885]/40 text-[#f0c4cb] text-xs">
          {error}
        </div>
      )}

      {/* 2 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        <div className="metallic-glass rounded-2xl p-5 sm:p-6 bg-[#1c2432]/95 border border-white/15 shadow-xl flex flex-col justify-between gap-4 text-white transition-all duration-300 ease-out hover:-translate-y-1 hover:scale-[1.01] hover:border-slate-300/40 hover:bg-[#1c2635] hover:shadow-[0_24px_50px_rgba(0,0,0,0.4),0_0_24px_rgba(155,183,212,0.2)] active:scale-[0.985]">
          <div className="space-y-2">
            <span className="block text-[10px] sm:text-[11px] font-headline font-bold uppercase tracking-wider text-slate-400">
              {isToday ? 'TOTAL ANTREAN HARI INI' : `TOTAL ANTREAN (${meta.hari ? `${meta.hari}, ${meta.tanggal}` : selectedDate})`}
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="font-headline font-black text-3xl sm:text-4xl text-white tabular-nums">
                {queues.length}
              </span>
              <span className="text-[11px] sm:text-xs font-headline font-bold uppercase tracking-wider text-slate-400">
                TAMU TERDAFTAR
              </span>
            </div>
          </div>
          <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-[#9cb4cc]">{doneCount} Selesai Potong</span>
            <span className="font-semibold text-white">{waitingCount} Dalam Antrean</span>
          </div>
        </div>

        <div className="metallic-glass rounded-2xl p-5 sm:p-6 bg-[#1c2432]/95 border border-white/15 shadow-xl flex flex-col justify-between gap-4 text-white transition-all duration-300 ease-out hover:-translate-y-1 hover:scale-[1.01] hover:border-slate-300/40 hover:bg-[#1c2635] hover:shadow-[0_24px_50px_rgba(0,0,0,0.4),0_0_24px_rgba(155,183,212,0.2)] active:scale-[0.985]">
          <div className="space-y-2">
            <span className="block text-[10px] sm:text-[11px] font-headline font-bold uppercase tracking-wider text-slate-400">
              RATA-RATA DURASI PANGKAS
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="font-headline font-black text-3xl sm:text-4xl text-white tabular-nums">
                {durationKpi.avgMinutes}
              </span>
              <span className="text-[11px] sm:text-xs font-headline font-bold uppercase tracking-wider text-slate-400">
                MENIT / KEPALA
              </span>
            </div>
          </div>
          <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-[#9cb4cc]">{durationKpi.statusText}</span>
            <span className="text-slate-400 font-medium">{durationKpi.diffText}</span>
          </div>
        </div>
      </div>

      {/* Antrean Dikerjakan */}
      <div className="metallic-glass rounded-2xl p-5 sm:p-6 bg-[#1c2432]/95 border border-white/15 shadow-2xl space-y-4 transition-all duration-300 ease-out hover:border-slate-300/35 hover:shadow-[0_24px_50px_rgba(0,0,0,0.42),0_0_24px_rgba(155,183,212,0.18)]">
        <h2 className="font-headline font-black text-xs sm:text-sm uppercase tracking-wider text-white">
          ANTREAN DIKERJAKAN
        </h2>

        <div className="rounded-xl sm:rounded-2xl bg-[#101620] border border-white/10 p-5 sm:p-6 space-y-5 transition-all duration-300 ease-out hover:border-slate-300/35 hover:bg-[#131b28] hover:shadow-[0_12px_28px_rgba(0,0,0,0.4),0_0_18px_rgba(155,183,212,0.16)] active:scale-[0.99]">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#243244] border border-white/15 text-[10px] font-headline font-bold uppercase tracking-wider text-[#cbd9e6]">
                {activeServing ? 'SEDANG MEMOTONG' : 'MENUNGGU GILIRAN'}
              </span>
              <div className="font-headline font-black text-2xl sm:text-3xl text-white tracking-tight pt-1 truncate">
                {activeServing ? activeServing.nama : 'Belum Ada Antrean Aktif'}
              </div>
              <p className="text-xs sm:text-sm text-slate-400">
                {activeServing
                  ? activeServing.treatment
                  : 'Klik tombol Layani pada antrean menunggu di bawah untuk memulai sesi.'}
              </p>
            </div>

            <div className="rounded-xl bg-[#18212c] border border-white/10 px-4 py-2.5 text-center shrink-0 min-w-[96px] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.03] hover:border-[#9cb4cc]/45 hover:bg-[#1e2938] hover:shadow-[0_10px_22px_rgba(0,0,0,0.35),0_0_14px_rgba(155,183,212,0.18)] active:scale-95">
              <span className="block text-[9px] font-headline font-bold uppercase tracking-wider text-slate-400">
                NOMOR TIKET
              </span>
              <span className="block font-headline font-black text-xl sm:text-2xl text-white tabular-nums mt-0.5">
                {activeServing ? activeServing.nomor : '-'}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="inline-flex items-center gap-3 self-start px-4 py-2.5 rounded-xl bg-[#161f2c] border border-white/10 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.02] hover:border-[#9cb4cc]/45 hover:bg-[#1c2738] hover:shadow-[0_10px_22px_rgba(0,0,0,0.35),0_0_14px_rgba(155,183,212,0.18)] active:scale-95">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${activeServing
                  ? 'bg-[#a7c9f8] shadow-[0_0_10px_#a7c9f8] animate-pulse'
                  : 'bg-slate-500'
                  }`}
              />
              <div>
                <span className="block text-[9px] font-headline font-bold uppercase tracking-wider text-slate-400">
                  DURASI BERJALAN
                </span>
                <span className="block font-headline font-black text-sm sm:text-base text-white tabular-nums">
                  {runningTimerText}
                </span>
              </div>
            </div>

            {activeServing && (
              <button
                type="button"
                disabled={busyId === activeServing.id || !isToday}
                onClick={() => handleAction(activeServing.id, 'selesai')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white hover:bg-slate-100 text-neutral-900 font-headline font-black text-xs uppercase tracking-wider shadow-lg transition-all cursor-pointer hover:scale-[1.02] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100"
              >
                <span className="material-symbols-outlined text-[16px]">check</span>
                <span>SELESAI CUKUR</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Daftar Antrean / Kontrol Antrean */}
      <div className="metallic-glass rounded-2xl overflow-hidden bg-[#1c2432]/95 border border-white/15 shadow-2xl transition-all duration-300 ease-out hover:border-slate-300/35 hover:shadow-[0_24px_50px_rgba(0,0,0,0.42),0_0_24px_rgba(155,183,212,0.16)]">
        <LiveQueueFilterBar
          title={`KONTROL ANTREAN ${isToday ? '' : `— ${meta.hari ? `${meta.hari}, ${meta.tanggal}` : selectedDate}`}`.trim()}
          countLabel={`${waitingCount} Menunggu di Studio`}
          days={days}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
        />

        {loading ? (
          <div className="p-8 text-center text-slate-400 text-sm">Memuat antrean dari database...</div>
        ) : queues.length === 0 ? (
          <div className="p-10 text-center text-slate-400 space-y-1">
            <p className="text-sm font-bold text-white uppercase">
              Belum Ada Antrean {isToday ? 'Hari Ini' : ''}
            </p>
            <p className="text-xs">
              Database antrean untuk {isToday ? 'hari ini' : `tanggal ${meta.tanggal || selectedDate}`} masih kosong.
            </p>
          </div>
        ) : filteredQueues.length === 0 ? (
          <div className="p-10 text-center text-slate-400 space-y-3">
            <p className="text-sm font-bold text-white uppercase">Tidak Ada Hasil Pencarian</p>
            <p className="text-xs">Tidak ada antrean yang cocok dengan filter atau kata kunci Anda.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('semua');
              }}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-headline font-bold uppercase tracking-wider cursor-pointer"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm text-slate-200">
              <thead className="bg-[#141b25]/80 text-[10px] uppercase tracking-wider text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-5 py-3.5">No. Tiket</th>
                  <th className="px-4 py-3.5">Nama Pelanggan</th>
                  <th className="px-4 py-3.5">Layanan</th>
                  <th className="px-4 py-3.5">Estimasi / Status</th>
                  <th className="px-5 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredQueues.map((q) => {
                  const st = String(q.status || '').toLowerCase();
                  const isBusy = busyId === q.id;
                  const isServing = st === 'dilayani';
                  const isWaiting = st === 'menunggu' || st === 'dipanggil';

                  return (
                    <tr
                      key={q.id || q.nomor}
                      className={`transition-colors border-l-4 ${isServing
                        ? 'bg-[#25364d]/75 border-l-[#a7c9f8] hover:bg-[#2a3d57]/85'
                        : 'border-l-transparent hover:bg-white/5'
                        }`}
                    >
                      <td className="px-5 py-4 font-headline font-black whitespace-nowrap">
                        <div className={`inline-flex items-center gap-2 ${isServing ? 'text-[#a7c9f8]' : 'text-white'}`}>
                          <span>{q.nomor}</span>
                          {isServing && (
                            <span className="h-2 w-2 rounded-full bg-[#a7c9f8] shadow-[0_0_8px_#a7c9f8] animate-pulse" />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="font-bold text-white leading-snug">{q.nama}</div>
                      </td>
                      <td className="px-4 py-4 text-slate-200 leading-snug">{q.treatment}</td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        {isServing ? (
                          <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#a7c9f8] text-[#0f172a] text-[10px] font-headline font-black uppercase tracking-wider shadow-sm">
                            SEDANG DICUKUR
                          </span>
                        ) : st === 'selesai' ? (
                          <span className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[10px] font-headline font-bold uppercase tracking-wider">
                            SELESAI
                          </span>
                        ) : st === 'batal' ? (
                          <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#9e3546]/20 border border-[#c97885]/40 text-[#f0c4cb] text-[10px] font-headline font-bold uppercase tracking-wider">
                            BATAL
                          </span>
                        ) : (
                          <span className="font-medium text-slate-200 tabular-nums">
                            {q.jam_mulai} – {q.jam_selesai} WIB
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailQueue(q)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#273f5b] hover:bg-[#314e70] border border-[#5f80a8]/50 text-[#e2ecf5] text-[10px] sm:text-[11px] font-headline font-bold uppercase tracking-wider cursor-pointer transition-all hover:scale-[1.03] active:scale-95"
                          >
                            <span className="material-symbols-outlined text-[7px]">info</span>
                            <span>Detail Antrean</span>
                          </button>

                          {isServing && (
                            <button
                              type="button"
                              disabled={isBusy || !isToday}
                              title={!isToday ? 'Hanya tersedia pada hari ini' : undefined}
                              onClick={() => handleAction(q.id, 'selesai')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-neutral-900 text-[10px] sm:text-[11px] font-headline font-black uppercase tracking-wider cursor-pointer shadow-md transition-all hover:scale-[1.03] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100"
                            >
                              <span className="material-symbols-outlined text-[15px]">check</span>
                              <span>Selesai</span>
                            </button>
                          )}

                          {isWaiting && !activeServing && (
                            <button
                              type="button"
                              disabled={isBusy || !isToday}
                              title={!isToday ? 'Hanya tersedia pada hari ini' : undefined}
                              onClick={() => handleServe(q)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-neutral-900 text-[10px] sm:text-[11px] font-headline font-black uppercase tracking-wider cursor-pointer shadow-md transition-all hover:scale-[1.03] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100"
                            >
                              <span className="material-symbols-outlined text-[15px]">play_arrow</span>
                              <span>Layani</span>
                            </button>
                          )}

                          {isWaiting && (
                            <button
                              type="button"
                              disabled={isBusy || !isToday}
                              title={!isToday ? 'Hanya tersedia pada hari ini' : undefined}
                              onClick={() => handleAction(q.id, 'skip')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#101620] hover:bg-[#192231] border border-white/10 hover:border-white/25 text-white text-[10px] sm:text-[11px] font-headline font-bold uppercase tracking-wider cursor-pointer transition-all hover:scale-[1.03] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100"
                            >
                              <span className="material-symbols-outlined text-[15px]">skip_next</span>
                              <span>Skip</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Antrean Tanggal Lalu yang Belum Selesai */}
      {unfinished.length > 0 && (
        <div className="metallic-glass rounded-2xl overflow-hidden bg-[#1c2432]/95 border border-amber-500/30 shadow-xl">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
            <h3 className="font-headline font-bold text-xs text-amber-300 uppercase tracking-wider">
              Antrean Tanggal Lalu yang Belum Diselesaikan ({unfinished.length})
            </h3>
          </div>
          <div className="divide-y divide-white/5">
            {unfinished.map((u) => (
              <div key={u.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs text-slate-200">
                <div>
                  <span className="font-bold text-white mr-2">{u.nomor}</span>
                  <span>{u.nama} — {u.treatment} ({u.tanggal}) [{u.status}]</span>
                </div>
                <div className="space-x-2 shrink-0">
                  {String(u.status).toLowerCase() === 'dilayani' && (
                    <button
                      type="button"
                      onClick={() => handleAction(u.id, 'selesai')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white font-bold cursor-pointer"
                    >
                      Selesai
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Tambah Walk-in / Manual */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl bg-[#1c2432] border border-white/20 p-6 text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-black text-base uppercase">Tambah Antrean Manual</h3>
              <button type="button" onClick={() => setShowManualModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {manualError && (
              <div className="p-3 rounded-lg bg-[#28151a]/95 border border-[#c97885]/40 text-[#f0c4cb] text-xs">
                {manualError}
              </div>
            )}

            <form noValidate onSubmit={handleManualSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold uppercase text-slate-300 mb-1">Nama Pelanggan</label>
                <input
                  type="text"
                  value={manualForm.nama}
                  onChange={(e) => setManualForm({ ...manualForm, nama: e.target.value })}
                  placeholder="Contoh: Pak Hendra"
                  className="w-full h-10 px-3 rounded-lg bg-[#0f141c] border border-white/15 text-white"
                />
              </div>
              <div>
                <label className="block font-bold uppercase text-slate-300 mb-1">No. WhatsApp</label>
                <input
                  type="tel"
                  value={manualForm.no_whatsapp}
                  onChange={(e) => setManualForm({ ...manualForm, no_whatsapp: e.target.value })}
                  placeholder="08xxxxxxxxxx"
                  className="w-full h-10 px-3 rounded-lg bg-[#0f141c] border border-white/15 text-white"
                />
              </div>
              <div>
                <label className="block font-bold uppercase text-slate-300 mb-1">Layanan</label>
                <select
                  value={manualForm.treatment_id}
                  onChange={(e) => setManualForm({ ...manualForm, treatment_id: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg bg-[#0f141c] border border-white/15 text-white"
                >
                  {treatments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nama_treatment} ({t.durasi} mnt - Rp {Number(t.harga).toLocaleString('id-ID')})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase text-slate-300 mb-1">Tanggal</label>
                  <input
                    type="date"
                    min={todayStr}
                    max={maxWalkInDate}
                    value={manualForm.tanggal}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setManualForm({ ...manualForm, tanggal: nextDate });
                      setManualError(validateWalkInDate(nextDate));
                    }}
                    className="w-full h-10 px-3 rounded-lg bg-[#0f141c] border border-white/15 text-white [color-scheme:dark] focus:outline-none focus:border-[#9cb4cc]"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-300 mb-1">Blok Waktu</label>
                  <select
                    value={manualForm.blok}
                    onChange={(e) => setManualForm({ ...manualForm, blok: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg bg-[#0f141c] border border-white/15 text-white focus:outline-none focus:border-[#9cb4cc]"
                  >
                    <option value="">-- Pilih Blok --</option>
                    {slots
                      .filter((s) => s.status === 'tersedia')
                      .map((s) => (
                        <option key={s.blok} value={s.blok}>
                          Blok {s.blok} ({s.jam_mulai} - {s.jam_selesai})
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={manualSubmitting}
                className="w-full h-11 rounded-xl bg-white hover:bg-slate-100 text-neutral-900 font-headline font-black uppercase tracking-wider cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
              >
                {manualSubmitting ? 'MENYIMPAN...' : 'SIMPAN ANTREAN'}
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Modal Detail Antrean Pelanggan */}
      {detailQueue && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => setDetailQueue(null)}
        >
          <div
            className="relative w-full max-w-lg rounded-2xl bg-[#1c2432]/98 border border-white/20 p-5 sm:p-6 text-white shadow-2xl space-y-5"
            style={{
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-headline font-black text-sm sm:text-base uppercase tracking-wider text-white">
                DETAIL ANTREAN PELANGGAN
              </h3>
              <button
                type="button"
                onClick={() => setDetailQueue(null)}
                aria-label="Tutup Rincian"
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="rounded-xl bg-[#141b25] border border-white/10 px-4 sm:px-5 py-1 divide-y divide-white/5 text-xs sm:text-sm">
              <div className="py-3.5 flex items-center justify-between gap-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  NOMOR TIKET:
                </span>
                <span className="font-headline font-black text-white">{detailQueue.nomor}</span>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  NAMA PELANGGAN:
                </span>
                <span className="font-bold text-white text-right">{detailQueue.nama}</span>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  NOMOR TELEPON:
                </span>
                <span className="font-semibold text-[#9cb4cc] tabular-nums text-right">
                  {detailQueue.no_whatsapp || '-'}
                </span>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  ESTIMASI BLOK WAKTU:
                </span>
                <span className="font-bold text-white tabular-nums text-right">
                  {detailQueue.jam_mulai} – {detailQueue.jam_selesai} WIB
                </span>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  LAYANAN TREATMENT:
                </span>
                <span className="font-bold text-white text-right">{detailQueue.treatment}</span>
              </div>
            </div>

            <div className="flex items-center justify-end pt-1">
              <button
                type="button"
                onClick={() => setDetailQueue(null)}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-neutral-900 text-xs font-headline font-black uppercase tracking-wider cursor-pointer shadow-md transition-all"
              >
                TUTUP RINCIAN
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
