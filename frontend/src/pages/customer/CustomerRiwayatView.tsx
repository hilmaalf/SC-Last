import { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

interface TransactionItem {
  jenis: string;
  id: string;
  waktu: string;
  status: string;
  nominal: number;
  nomor: string;
  treatment: string;
  durasi?: number | null;
  jam_mulai: string;
  jam_selesai: string;
}

interface TransactionSummary {
  total_kunjungan: number;
  total_pembayaran: number;
  kunjungan_terakhir: string | null;
}

const ITEMS_PER_PAGE = 5;

function formatTanggalPanjang(waktuStr?: string | null): string {
  if (!waktuStr) return '-';
  const datePart = String(waktuStr).slice(0, 10);
  const dt = new Date(`${datePart}T00:00:00+07:00`);
  if (Number.isNaN(dt.getTime())) return datePart;
  return dt.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
}

function formatTanggalSingkat(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const datePart = String(dateStr).slice(0, 10);
  const dt = new Date(`${datePart}T00:00:00+07:00`);
  if (Number.isNaN(dt.getTime())) return datePart;
  return dt.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
}

export default function CustomerRiwayatView({
  onOpenTicket,
}: {
  onOpenTicket?: (ticket: any) => void;
}) {
  const { user } = useAuth();
  const [items, setItems] = useState<TransactionItem[]>([]);
  const [summary, setSummary] = useState<TransactionSummary>({
    total_kunjungan: 0,
    total_pembayaran: 0,
    kunjungan_terakhir: null,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTransactions = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/users/${user.id}/transactions`, {
        params: { jenis: 'layanan', page: currentPage, limit: ITEMS_PER_PAGE },
      });
      const rows = Array.isArray(res.data?.data) ? res.data.data : [];
      const pag = res.data?.pagination;
      const sum = res.data?.summary;
      setItems(rows);
      setTotalPages(Math.max(1, pag?.total_pages || 1));
      if (sum) {
        setSummary({
          total_kunjungan: Number(sum.total_kunjungan || 0),
          total_pembayaran: Number(sum.total_pembayaran || 0),
          kunjungan_terakhir: sum.kunjungan_terakhir || null,
        });
      }
    } catch (err: any) {
      setItems([]);
      setError(err.response?.data?.message || 'Gagal memuat riwayat transaksi.');
    } finally {
      setLoading(false);
    }
  }, [user?.id, currentPage]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const formatRupiah = (amount: number) => `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;

  const getStatusStyle = (status: string) => {
    const s = String(status || '').toLowerCase();
    if (s === 'selesai') {
      return {
        pill: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
        dot: 'bg-emerald-400',
      };
    }
    if (s === 'batal') {
      return {
        pill: 'bg-[#9e3546]/20 text-[#f0c4cb] border-[#c97885]/40',
        dot: 'bg-[#e08a98]',
      };
    }
    if (s === 'dilayani') {
      return {
        pill: 'bg-[#a7c9f8]/20 text-[#dbeafe] border-[#a7c9f8]/45',
        dot: 'bg-[#a7c9f8]',
      };
    }
    return {
      pill: 'bg-[#2a3647] text-slate-200 border-white/15',
      dot: 'bg-slate-400',
    };
  };

  return (
    <div className="w-full max-w-full min-w-0 bg-transparent flex-grow overflow-x-hidden">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-5 sm:space-y-7 pb-28 sm:pb-16 min-w-0">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-5 pb-3 sm:pb-4 border-b border-black/10">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black uppercase tracking-tight text-neutral-900 font-headline">
              MY HISTORY
            </h1>
            <p className="font-body text-xs sm:text-sm font-medium text-slate-700 max-w-2xl leading-relaxed">
              Catatan riwayat kunjungan dan treatment Anda di Studio Cukur.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full bg-[#18212c]/95 border border-white/15 px-3.5 py-1.5 text-[10px] sm:text-xs font-headline font-bold uppercase tracking-wider text-white shadow-md">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span>SYNCHRONIZED</span>
          </div>
        </div>

        {/* 2 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
          <div className="metallic-glass rounded-2xl p-5 sm:p-6 bg-[#1c2432]/95 border border-white/15 shadow-xl flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <span className="block text-[10px] sm:text-[11px] font-headline font-bold uppercase tracking-wider text-slate-400">
                TOTAL KUNJUNGAN TREATMENT
              </span>
              <div className="flex items-baseline gap-2.5">
                <span className="font-headline font-black text-3xl sm:text-4xl text-white tabular-nums">
                  {summary.total_kunjungan}
                </span>
                <span className="text-[11px] sm:text-xs font-headline font-bold uppercase tracking-wider text-slate-400">
                  KALI LAYANAN
                </span>
              </div>
            </div>
            <div className="pt-3 border-t border-white/10 text-xs text-slate-400">
              Kunjungan Terakhir:{' '}
              <strong className="text-white">
                {formatTanggalSingkat(summary.kunjungan_terakhir)}
              </strong>
            </div>
          </div>

          <div className="metallic-glass rounded-2xl p-5 sm:p-6 bg-[#1c2432]/95 border border-white/15 shadow-xl flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <span className="block text-[10px] sm:text-[11px] font-headline font-bold uppercase tracking-wider text-slate-400">
                TOTAL PEMBAYARAN
              </span>
              <div className="font-headline font-black text-3xl sm:text-4xl text-white tabular-nums">
                {formatRupiah(summary.total_pembayaran)}
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-[#28151a]/95 border border-[#c97885]/40 text-[#f0c4cb] text-xs">
            {error}
          </div>
        )}

        {loading ? (
          <div className="metallic-glass rounded-2xl p-8 text-center text-slate-300 text-sm bg-[#1c2432]/95 border border-white/20">
            Memuat riwayat transaksi dari database...
          </div>
        ) : items.length === 0 ? (
          <div className="metallic-glass rounded-2xl p-10 text-center bg-[#1c2432]/95 border border-white/20 space-y-2">
            <span className="material-symbols-outlined text-4xl text-slate-400">receipt_long</span>
            <h3 className="font-headline font-bold text-base text-white uppercase">
              Belum Ada Riwayat Layanan
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Belum ada transaksi layanan yang tercatat di database untuk akun Anda.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((item) => {
              const badge = getStatusStyle(item.status);
              const jamMulaiTitik = item.jam_mulai ? item.jam_mulai.replace(':', '.') : '-';
              const jamSelesaiTitik = item.jam_selesai ? item.jam_selesai.replace(':', '.') : '';
              return (
                <div
                  key={item.id}
                  className="metallic-glass rounded-2xl p-4 sm:p-6 bg-[#1c2432]/95 border border-white/15 shadow-xl space-y-4 hover:border-white/30 transition-all"
                >
                  {/* Top Meta Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-[#101620] border border-white/15 font-headline font-black text-[11px] text-white tracking-wider">
                        TIKET #{item.nomor}
                      </span>
                      <span className="text-slate-500">•</span>
                      <span className="text-slate-300 font-medium">
                        {formatTanggalPanjang(item.waktu)}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-headline font-black uppercase tracking-wider border ${badge.pill}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                      <span>{item.status}</span>
                    </span>
                  </div>

                  {/* Bottom Details & Action Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <h3 className="font-headline font-black text-base sm:text-lg text-white leading-snug">
                        {item.treatment}
                      </h3>
                      <div className="space-y-1 text-xs text-slate-300">
                        <div>
                          Durasi:{' '}
                          <strong className="space-y-1 text-xs text-slate-300">
                            {item.durasi ? `${item.durasi} Menit` : '-'}
                          </strong>
                        </div>
                        {item.jam_mulai && (
                          <div>
                            Slot Waktu:{' '}
                            <strong className="space-y-1 text-xs text-slate-300">
                              {jamMulaiTitik}
                              {jamSelesaiTitik ? ` - ${jamSelesaiTitik}` : ''} WIB
                            </strong>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-5 pt-3 sm:pt-0 border-t sm:border-t-0 border-white/10">
                      <div className="text-left sm:text-right">
                        <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                          TOTAL PEMBAYARAN
                        </span>
                        <span className="font-headline font-black text-lg sm:text-xl text-white tabular-nums">
                          {formatRupiah(item.nominal)}
                        </span>
                      </div>
                      {onOpenTicket && (
                        <button
                          type="button"
                          onClick={() => onOpenTicket(item)}
                          className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-neutral-900 text-[11px] font-headline font-black uppercase tracking-wider shadow-md transition-all cursor-pointer active:scale-95 shrink-0"
                        >
                          DETAIL TIKET
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-3">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3.5 py-2 rounded-xl bg-[#1c2432] border border-white/15 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                >
                  Sebelumnya
                </button>
                <span className="text-xs font-bold text-neutral-800 px-3">
                  Halaman {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3.5 py-2 rounded-xl bg-[#1c2432] border border-white/15 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                >
                  Berikutnya
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
