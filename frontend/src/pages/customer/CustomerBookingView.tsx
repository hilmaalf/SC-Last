import { useState, useEffect, useMemo } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { kategoriLayanan, namaKategoriSingkat } from '../../lib/kategori';

interface Treatment {
  id: string;
  nama_treatment: string;
  deskripsi: string;
  harga: number;
  durasi: number;
  jumlah_blok: number | null;
}

interface SlotItem {
  blok: number;
  jam_mulai: string;
  jam_selesai: string;
  status: 'tersedia' | 'terisi' | 'terlewat' | 'ditutup' | 'belum_dibuka';
  is_mine?: boolean;
}

interface DateItem {
  id: string;
  day: string;
  date: string;
  month: string;
  year: string;
  badge?: string;
}

function getNext7DaysWIB(): DateItem[] {
  const days = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
  const now = new Date();
  const list: DateItem[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    list.push({
      id: `${yyyy}-${mm}-${dd}`,
      day: days[d.getDay()],
      date: dd,
      month: months[d.getMonth()],
      year: String(yyyy),
      badge: i === 0 ? 'HARI INI' : undefined,
    });
  }
  return list;
}

const STATUS_LABEL: Record<SlotItem['status'], string> = {
  tersedia: 'TERSEDIA',
  terisi: 'PENUH',
  terlewat: 'TERLEWAT',
  ditutup: 'TUTUP',
  belum_dibuka: 'BELUM DIBUKA',
};

function slotLabel(s: SlotItem): string {
  if (s.is_mine) return 'SLOT ANDA';
  return STATUS_LABEL[s.status] || String(s.status).toUpperCase();
}

function slotHint(s: SlotItem): string {
  if (s.is_mine) return 'Jadwal milik Anda';
  switch (s.status) {
    case 'tersedia':
      return 'Slot tersedia';
    case 'terisi':
      return 'Sudah dipesan';
    case 'terlewat':
      return 'Waktu sudah lewat';
    case 'ditutup':
      return 'Studio tutup';
    default:
      return 'Belum dibuka';
  }
}

export default function CustomerBookingView({
  preselectedTreatment,
  onSlotFull,
  onBookingSuccess,
}: {
  preselectedTreatment?: string | null;
  onSlotFull?: () => void;
  onBookingSuccess?: (bookingData: any) => void;
}) {
  const { user } = useAuth();
  const userName = user?.fullName || 'Pelanggan';

  const dates = useMemo(() => getNext7DaysWIB(), []);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [loadingTreatments, setLoadingTreatments] = useState(true);
  const [selectedTreatmentId, setSelectedTreatmentId] = useState('');
  const [selectedDate, setSelectedDate] = useState(dates[0].id);

  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotMeta, setSlotMeta] = useState<{
    buka: boolean;
    alasan_tutup: string | null;
    jam_buka: string;
    jam_tutup: string;
    menit_per_blok: number;
  }>({ buka: true, alasan_tutup: null, jam_buka: '08:00', jam_tutup: '12:30', menit_per_blok: 45 });
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [selectedBlok, setSelectedBlok] = useState<number | null>(null);
  const [hoveredBlok, setHoveredBlok] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Ambil daftar treatment aktif dari database lalu terapkan layanan yang
  // diklik "PILIH" dari halaman Pricelist (jika ada).
  useEffect(() => {
    api.get('/treatments')
      .then((res) => {
        const items: Treatment[] = Array.isArray(res.data?.data) ? res.data.data : [];
        setTreatments(items);
        if (items.length > 0) {
          const query = (preselectedTreatment || '').toLowerCase().trim();
          const matched = query
            ? items.find((t) => t.nama_treatment.toLowerCase().trim() === query)
            : null;
          const firstBookable = matched || items[0];
          setSelectedTreatmentId(firstBookable.id);
        }
      })
      .catch(() => setTreatments([]))
      .finally(() => setLoadingTreatments(false));
  }, [preselectedTreatment]);

  // Ambil daftar slot blok waktu berdasarkan tanggal dari database
  useEffect(() => {
    setLoadingSlots(true);
    setSelectedBlok(null);
    setHoveredBlok(null);
    setError('');
    api.get('/queues/slots', { params: { tanggal: selectedDate } })
      .then((res) => {
        setSlotMeta({
          buka: Boolean(res.data?.buka),
          alasan_tutup: res.data?.alasan_tutup || null,
          jam_buka: res.data?.jam_buka || '08:00',
          jam_tutup: res.data?.jam_tutup || '12:30',
          menit_per_blok: Number(res.data?.menit_per_blok) || 45,
        });
        setSlots(Array.isArray(res.data?.data) ? res.data.data : []);
      })
      .catch((err) => {
        setSlots([]);
        setError(err.response?.data?.message || 'Gagal memuat slot jadwal.');
      })
      .finally(() => setLoadingSlots(false));
  }, [selectedDate]);

  const selectedTreatment = treatments.find((t) => t.id === selectedTreatmentId);
  const neededBlocks = selectedTreatment
    ? Math.max(1, selectedTreatment.jumlah_blok ?? Math.ceil(selectedTreatment.durasi / slotMeta.menit_per_blok))
    : 1;

  const canStartAtIndex = (idx: number): boolean => {
    if (idx < 0 || idx + neededBlocks > slots.length) return false;
    for (let i = 0; i < neededBlocks; i++) {
      if (slots[idx + i]?.status !== 'tersedia') return false;
    }
    return true;
  };

  // Reset blok terpilih jika setelah ganti layanan ternyata slot sebelumnya tidak mencukupi
  useEffect(() => {
    if (selectedBlok === null) return;
    const idx = slots.findIndex((s) => s.blok === selectedBlok);
    if (!canStartAtIndex(idx)) {
      setSelectedBlok(null);
    }
  }, [selectedTreatmentId, neededBlocks, slots]);

  const selectedStartIndex = selectedBlok !== null ? slots.findIndex((s) => s.blok === selectedBlok) : -1;
  const selectedSlot = selectedStartIndex >= 0 ? slots[selectedStartIndex] : undefined;
  const selectedEndSlot =
    selectedStartIndex >= 0 && selectedStartIndex + neededBlocks - 1 < slots.length
      ? slots[selectedStartIndex + neededBlocks - 1]
      : selectedSlot;
  const selectedDateObj = dates.find((d) => d.id === selectedDate) || dates[0];
  const jamBukaTampil = (slotMeta.jam_buka || '08:00').replace(':', '.');
  const jamTutupTampil = (slotMeta.jam_tutup || '12:30').replace(':', '.');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!selectedTreatmentId) {
      setError('Pilih layanan terlebih dahulu.');
      return;
    }
    if (!selectedBlok) {
      setError('Pilih slot waktu yang tersedia terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/queues', {
        treatment_id: selectedTreatmentId,
        tanggal: selectedDate,
        blok: selectedBlok,
      });
      setSubmitting(false);
      if (onBookingSuccess) {
        onBookingSuccess({
          ...res.data?.data,
          treatment: selectedTreatment?.nama_treatment,
          harga: selectedTreatment?.harga,
        });
      }
    } catch (err: any) {
      setSubmitting(false);
      const msg = err.response?.data?.message || 'Gagal membuat booking.';
      setError(msg);
      if (err.response?.status === 409 && msg.toLowerCase().includes('terisi') && onSlotFull) {
        onSlotFull();
      }
    }
  };

  const selectedCardClass =
    'bg-gradient-to-br from-[#0b0f16] via-[#101620] to-[#080b10] border-2 border-[#c2d4e6] ring-2 ring-[#9cb4cc]/65 text-white shadow-[0_10px_28px_rgba(0,0,0,0.55),0_0_12px_rgba(208,224,240,0.75),0_0_28px_rgba(156,180,204,0.85),inset_0_0_16px_rgba(176,198,220,0.2)]';
  const selectedPillClass =
    'bg-[#8da6c1]/30 text-[#eef4fa] border border-[#c2d4e6]/80 shadow-[0_0_12px_rgba(176,198,220,0.55)]';

  return (
    <div className="w-full max-w-full min-w-0 bg-transparent flex-grow overflow-x-hidden">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-4 sm:space-y-8 pb-28 sm:pb-16 flex-1 flex flex-col min-w-0">
        {/* Page Header Section */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-5 pb-3 sm:pb-4 border-b border-black/10">
          <div className="space-y-1 sm:space-y-1.5">
            <span className="block text-[10px] sm:text-xs font-bold uppercase tracking-widest text-slate-700 font-headline">
              RESERVASI JADWAL
            </span>
            <h1 className="text-xl sm:text-4xl lg:text-5xl font-black uppercase tracking-tight text-neutral-900 font-headline">
              BOOKING TREATMENT
            </h1>
            <p className="font-body text-[11px] sm:text-sm font-medium text-slate-700 max-w-2xl leading-relaxed">
              Pilih tanggal, menu potongan rambut, dan jam giliran Anda. Bebas antre, langsung dilayani di studio.
            </p>
          </div>

          <div className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full bg-[#18212c]/90 border border-white/15 px-2.5 py-1 sm:px-4 sm:py-1.5 text-[10px] sm:text-xs font-semibold tracking-wider text-white shadow-md backdrop-blur-sm">
            <span>Jam Operasional: <strong className="text-white font-bold">{jamBukaTampil} - {jamTutupTampil} WIB</strong></span>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-[#28151a]/95 border border-[#c97885]/40 text-[#f0c4cb] text-xs font-medium">
            {error}
          </div>
        )}

        {/* Main Two-Column Workflow Layout */}
        <form noValidate onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-8 items-start">
          {/* LEFT WORKFLOW COLUMN */}
          <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-4 sm:gap-8">
            {/* 1. PILIH TANGGAL KUNJUNGAN */}
            <div className="flex flex-col gap-2.5 sm:gap-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-[#18212c] border border-white/15 flex items-center justify-center text-[10px] sm:text-xs font-headline font-bold text-white shadow-sm">
                    1
                  </span>
                  <h2 className="font-headline text-xs sm:text-base font-black text-neutral-900 tracking-wide uppercase">
                    PILIH TANGGAL KUNJUNGAN
                  </h2>
                </div>
                <span className="font-label text-[10px] sm:text-xs text-slate-600 font-bold uppercase tracking-wider">
                  {selectedDateObj.month} {selectedDateObj.year}
                </span>
              </div>

              {/* Date Ribbon Picker */}
              <div className="grid grid-cols-3 gap-2 sm:gap-3 sm:grid-cols-4 xl:grid-cols-7">
                {dates.map((d) => {
                  const isSelected = selectedDate === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDate(d.id)}
                      className={`group relative flex flex-col items-center justify-center p-2 sm:p-3.5 rounded-lg sm:rounded-2xl transition-all duration-300 ease-out cursor-pointer hover:-translate-y-1 hover:scale-[1.03] active:scale-95 ${isSelected
                        ? selectedCardClass
                        : 'metallic-glass shadow-md bg-[#1c2432]/95 border border-white/20 text-slate-300 hover:border-slate-300/40 hover:bg-[#1c2635] hover:text-white hover:shadow-[0_12px_24px_rgba(0,0,0,0.35),0_0_16px_rgba(155,183,212,0.2)]'
                        }`}
                    >
                      {d.badge && (
                        <span className="absolute -top-2.5 px-2 sm:px-2.5 py-0.5 rounded-full text-[8px] sm:text-[9px] font-label font-bold uppercase tracking-wider bg-[#7791ad] text-[#0f1722] shadow-sm">
                          {d.badge}
                        </span>
                      )}
                      <span className="font-label text-[9px] sm:text-[11px] font-bold tracking-wider text-slate-400 group-hover:text-[#9cb4cc]">{d.day}</span>
                      <span className="font-headline text-xl sm:text-3xl font-black text-white tabular-nums my-0.5 transition-transform duration-300 ease-out group-hover:scale-105">
                        {d.date}
                      </span>
                      <span className="font-label text-[8px] sm:text-[10px] text-slate-400 uppercase font-bold">{d.month}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. PILIH TREATMENT */}
            <div className="flex flex-col gap-2.5 sm:gap-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-[#18212c] border border-white/15 flex items-center justify-center text-[10px] sm:text-xs font-headline font-bold text-white shadow-sm">
                    2
                  </span>
                  <h2 className="font-headline text-xs sm:text-base font-black text-neutral-900 tracking-wide uppercase">
                    PILIH TREATMENT
                  </h2>
                </div>
                <span className="font-label text-[10px] sm:text-xs text-slate-600 font-bold uppercase tracking-wider">HARGA</span>
              </div>

              {loadingTreatments ? (
                <div className="metallic-glass rounded-xl sm:rounded-2xl p-4 text-xs text-slate-300">
                  Memuat layanan dari database...
                </div>
              ) : treatments.length === 0 ? (
                <div className="metallic-glass rounded-xl sm:rounded-2xl p-4 text-xs text-slate-300">
                  Belum ada layanan aktif di database.
                </div>
              ) : (
                <div className="max-h-[250px] sm:max-h-[350px] overflow-y-auto px-3.5 sm:px-5 py-3 sm:py-4 space-y-3 scroll-py-4 [scrollbar-width:thin] [scrollbar-color:rgba(123,146,173,0.5)_transparent] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-black/20 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-500/50 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">
                  {treatments.map((t) => {
                    const isSelected = selectedTreatmentId === t.id;
                    const tBlocks = Math.max(
                      1,
                      t.jumlah_blok ?? Math.ceil(t.durasi / slotMeta.menit_per_blok)
                    );
                    return (
                      <div
                        key={t.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedTreatmentId(t.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedTreatmentId(t.id);
                          }
                        }}
                        className={`group relative flex items-center justify-between p-2.5 sm:px-4 sm:py-3 rounded-lg sm:rounded-xl cursor-pointer transition-all duration-200 ease-out border hover:scale-[1.01] active:scale-[0.99] ${isSelected
                          ? selectedCardClass
                          : 'metallic-glass shadow-md bg-[#1c2432]/95 border border-white/20 text-slate-300 hover:border-slate-300/40 hover:bg-[#1c2635] hover:text-white hover:shadow-[0_8px_20px_rgba(0,0,0,0.35),0_0_12px_rgba(155,183,212,0.18)]'
                          }`}
                      >
                        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                          <div
                            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${isSelected ? 'border-[#b8cadc] bg-[#8da3bc] shadow-[0_0_10px_rgba(156,180,204,0.75)]' : 'border-white/30 bg-transparent'
                              }`}
                          >
                            {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-[#0d1219]" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                              <span className={`text-[9px] sm:text-[10px] font-label font-bold uppercase tracking-wider ${isSelected ? 'text-[#b8cadc]' : 'text-slate-400'}`}>
                                {namaKategoriSingkat(kategoriLayanan(t.nama_treatment))}
                              </span>
                              <span className="text-slate-500 text-[10px] sm:text-xs">•</span>
                              <span className={`text-[9px] sm:text-[10px] font-label font-bold uppercase tracking-wider ${isSelected ? 'text-[#cbd9e6]' : 'text-[#9cb4cc]'}`}>
                                {t.durasi} MENIT
                              </span>
                              {tBlocks > 1 && (
                                <>
                                  <span className="text-slate-500 text-[10px] sm:text-xs">•</span>
                                  <span className="text-[9px] sm:text-[10px] font-label font-bold text-slate-300 uppercase tracking-wider">
                                    {tBlocks} BLOK
                                  </span>
                                </>
                              )}
                              {isSelected && (
                                <span className={`px-1.5 py-0.5 rounded-full text-[8px] sm:text-[9px] font-label font-bold uppercase tracking-wider ${selectedPillClass}`}>
                                  DIPILIH
                                </span>
                              )}
                            </div>
                            <h3 className="font-headline font-bold text-xs sm:text-sm text-white group-hover:text-slate-100 transition-colors leading-snug truncate sm:whitespace-normal">
                              {t.nama_treatment}
                            </h3>
                          </div>
                        </div>

                        <div className="text-right shrink-0 pl-2 sm:pl-3">
                          <span className={`font-headline font-black text-xs sm:text-base tabular-nums block transition-transform duration-200 ease-out group-hover:scale-105 ${isSelected ? 'text-[#cbd9e6] drop-shadow-[0_0_8px_rgba(156,180,204,0.4)]' : 'text-[#9cb4cc] group-hover:text-[#b8cadc]'}`}>
                            Rp {Number(t.harga).toLocaleString('id-ID')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. PILIH BLOK WAKTU */}
            <div className="flex flex-col gap-2.5 sm:gap-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-[#18212c] border border-white/15 flex items-center justify-center text-[10px] sm:text-xs font-headline font-bold text-white shadow-sm">
                    3
                  </span>
                  <h2 className="font-headline text-xs sm:text-base font-black text-neutral-900 tracking-wide uppercase">
                    PILIH BLOK WAKTU PELAYANAN
                  </h2>
                  {neededBlocks > 1 && (
                    <span className="rounded-full bg-[#18212c]/90 border border-white/15 px-2.5 py-0.5 text-[10px] font-headline font-bold text-[#9cb4cc] uppercase tracking-wider">
                      Pilih {neededBlocks} Blok Berurutan
                    </span>
                  )}
                </div>
              </div>

              {loadingSlots ? (
                <div className="metallic-glass rounded-xl sm:rounded-2xl p-4 text-xs text-slate-300">
                  Memuat ketersediaan slot...
                </div>
              ) : !slotMeta.buka ? (
                <div className="p-4 rounded-xl bg-[#28151a]/95 border border-[#c97885]/40 text-[#f0c4cb] text-xs">
                  {slotMeta.alasan_tutup || 'Studio tutup pada tanggal ini.'}
                </div>
              ) : slots.length === 0 ? (
                <div className="metallic-glass rounded-xl sm:rounded-2xl p-4 text-xs text-slate-300">
                  Tidak ada slot waktu tersedia untuk tanggal ini.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                  {slots.map((s, idx) => {
                    const available = s.status === 'tersedia';
                    const canStartHere = canStartAtIndex(idx);
                    const isInSelectedRange =
                      selectedBlok !== null &&
                      s.blok >= selectedBlok &&
                      s.blok < selectedBlok + neededBlocks;
                    const isInHoverRange =
                      !isInSelectedRange &&
                      hoveredBlok !== null &&
                      s.blok >= hoveredBlok &&
                      s.blok < hoveredBlok + neededBlocks;

                    const orderInSelected = isInSelectedRange && selectedBlok !== null ? s.blok - selectedBlok + 1 : 0;
                    const orderInHover = isInHoverRange && hoveredBlok !== null ? s.blok - hoveredBlok + 1 : 0;

                    const cardClass = isInSelectedRange
                      ? `${selectedCardClass} cursor-pointer`
                      : isInHoverRange
                        ? 'bg-[#1a2434] border-2 border-[#7b92ad]/70 text-white -translate-y-1 scale-[1.03] shadow-[0_12px_24px_rgba(0,0,0,0.35),0_0_16px_rgba(155,183,212,0.22)] cursor-pointer'
                        : !available
                          ? 'bg-[#221519]/90 border-[#c97885]/35 opacity-75 shadow-md cursor-not-allowed'
                          : !canStartHere
                            ? 'bg-[#141a24]/75 border-white/10 opacity-60 shadow-md cursor-not-allowed'
                            : 'metallic-glass shadow-md bg-[#1c2432]/95 border border-white/20 hover:border-slate-300/40 hover:bg-[#1a2332] text-white cursor-pointer hover:-translate-y-1 hover:scale-[1.03] active:scale-95 hover:shadow-[0_12px_24px_rgba(0,0,0,0.35),0_0_16px_rgba(155,183,212,0.2)]';

                    const badgeText = isInSelectedRange
                      ? neededBlocks > 1
                        ? `TERPILIH (${orderInSelected}/${neededBlocks})`
                        : 'TERPILIH'
                      : isInHoverRange && neededBlocks > 1
                        ? `BLOK ${orderInHover}/${neededBlocks}`
                        : available && !canStartHere
                          ? 'TIDAK CUKUP'
                          : slotLabel(s);

                    const hintText = isInSelectedRange
                      ? neededBlocks > 1
                        ? `Blok ke-${orderInSelected} dari ${neededBlocks}`
                        : 'Slot dipilih'
                      : available && !canStartHere
                        ? idx + neededBlocks > slots.length
                          ? 'Melewati jam tutup'
                          : `Butuh ${neededBlocks} blok berurutan`
                        : slotHint(s);

                    return (
                      <button
                        key={s.blok}
                        type="button"
                        disabled={!canStartHere}
                        onMouseEnter={() => {
                          if (canStartHere) setHoveredBlok(s.blok);
                        }}
                        onMouseLeave={() => {
                          if (hoveredBlok === s.blok) setHoveredBlok(null);
                        }}
                        onClick={() => {
                          if (canStartHere) setSelectedBlok(s.blok);
                        }}
                        className={`group relative flex flex-col p-2 sm:p-3.5 rounded-lg sm:rounded-2xl text-left transition-all duration-300 ease-out backdrop-blur-md border ${cardClass}`}
                      >
                        <div className="flex items-center justify-between mb-1 sm:mb-1.5">
                          <span
                            className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${isInSelectedRange
                              ? 'bg-[#9cb4cc] shadow-[0_0_8px_rgba(156,180,204,0.85)] animate-ping'
                              : isInHoverRange
                                ? 'bg-[#9cb4cc]'
                                : !available
                                  ? 'bg-[#e08a98]'
                                  : !canStartHere
                                    ? 'bg-slate-500'
                                    : 'bg-emerald-400'
                              }`}
                          />
                          <span
                            className={`text-[8px] sm:text-[9px] font-label font-bold uppercase tracking-wider px-1.5 sm:px-2 py-0.5 rounded-full ${isInSelectedRange
                              ? selectedPillClass
                              : !available
                                ? 'bg-[#28151a] text-[#f0c4cb] border border-[#c97885]/40'
                                : !canStartHere
                                  ? 'bg-slate-800/80 text-slate-400 border border-white/10'
                                  : 'bg-[#50667f]/30 text-[#9cb4cc] border border-[#728aa6]/40'
                              }`}
                          >
                            {badgeText}
                          </span>
                        </div>
                        <span className="font-headline font-black text-[11px] sm:text-sm text-white tabular-nums my-0.5 transition-transform duration-300 ease-out group-hover:scale-105">
                          {s.jam_mulai} - {s.jam_selesai}
                        </span>
                        <span className="font-label text-[8px] sm:text-[10px] text-slate-300 truncate font-semibold">
                          {hintText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: STICKY BOOKING SUMMARY PANEL */}
          <aside className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24">
            <div className="metallic-glass relative overflow-hidden rounded-xl sm:rounded-2xl bg-[#1c2432]/95 p-3.5 sm:p-6 lg:p-7 text-white shadow-2xl border border-white/20 backdrop-blur-xl transition-all duration-300 ease-out hover:scale-[1.01] hover:-translate-y-1 hover:border-slate-300/40 hover:shadow-[0_24px_50px_rgba(0,0,0,0.45),0_0_24px_rgba(155,183,212,0.2)]">
              <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#7b92ad] to-transparent" />

              <div className="flex items-center justify-between pb-4 border-b border-white/15">
                <div>
                  <h2 className="font-headline font-black text-lg text-white tracking-wide uppercase">Ringkasan Booking</h2>
                  <p className="font-body text-xs text-slate-300">Konfirmasi detail kunjungan Anda</p>
                </div>
              </div>

              {/* Specs List */}
              <div className="py-4 space-y-3.5 border-b border-white/10 text-xs">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400 uppercase font-label text-[10px] tracking-wider font-bold">
                    Nama Pelanggan
                  </span>
                  <span className="font-headline font-bold text-white text-sm text-right truncate">{userName}</span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400 uppercase font-label text-[10px] tracking-wider font-bold">
                    Tanggal
                  </span>
                  <span className="font-headline font-semibold text-white text-right">
                    {selectedDateObj.day}, {selectedDateObj.date} {selectedDateObj.month} {selectedDateObj.year}
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400 uppercase font-label text-[10px] tracking-wider font-bold">
                    Sesi Slot Waktu
                  </span>
                  <span className="font-headline font-black text-[#9cb4cc] tabular-nums text-right">
                    {selectedSlot && selectedEndSlot
                      ? `${selectedSlot.jam_mulai} - ${selectedEndSlot.jam_selesai} WIB${neededBlocks > 1 ? ` (${neededBlocks} Blok)` : ''}`
                      : 'Pilih Slot'}
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400 uppercase font-label text-[10px] tracking-wider font-bold">
                    Layanan
                  </span>
                  <span className="font-headline font-semibold text-white text-right max-w-[180px] truncate">
                    {selectedTreatment?.nama_treatment || '-'}
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400 uppercase font-label text-[10px] tracking-wider font-bold">
                    Durasi
                  </span>
                  <span className="font-headline text-white font-medium">
                    {selectedTreatment
                      ? `${selectedTreatment.durasi} Menit${neededBlocks > 1 ? ` (${neededBlocks} Blok)` : ''}`
                      : '-'}
                  </span>
                </div>
              </div>

              {/* Price Calculation */}
              <div className="pt-4 pb-6 space-y-2">
                <div className="flex justify-between items-baseline gap-2">
                  <span className="font-headline font-bold text-xs uppercase tracking-wider text-slate-300">
                    TOTAL PEMBAYARAN
                  </span>
                  <span className="font-headline font-black text-2xl text-[#9cb4cc] tabular-nums">
                    {selectedTreatment ? `Rp ${Number(selectedTreatment.harga).toLocaleString('id-ID')}` : '-'}
                  </span>
                </div>
                <p className="font-body text-[10px] text-slate-400 italic pt-1">
                  * Pembayaran langsung di kasir studio via Cash atau QRIS.
                </p>
              </div>

              {/* CTA Submit Button */}
              <button
                type="submit"
                disabled={submitting || !selectedBlok || !selectedTreatmentId}
                className="w-full py-3.5 px-4 rounded-xl font-headline font-black text-xs uppercase tracking-wider text-neutral-900 bg-white hover:bg-slate-100 hover:shadow-[0_8px_25px_rgba(255,255,255,0.35)] hover:scale-[1.03] active:scale-[0.98] transition-all duration-300 ease-out shadow-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:hover:scale-100"
              >
                {submitting ? (
                  'Memproses Reservasi...'
                ) : (
                  <>
                    <span>Konfirmasi Tiket Booking</span>
                    <span className="material-symbols-outlined text-sm font-bold">arrow_forward</span>
                  </>
                )}
              </button>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}
