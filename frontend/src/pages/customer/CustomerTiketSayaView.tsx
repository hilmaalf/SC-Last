import { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export default function CustomerTiketSayaView({
  onCancelTicket,
  onNavigateToBooking,
  refreshKey = 0,
}: {
  onCancelTicket?: (ticket: { id: string; nomor: string; jam_mulai: string; tanggal?: string; harga?: number }) => void;
  onNavigateToBooking?: () => void;
  refreshKey?: number;
}) {
  const { user } = useAuth();
  const [ticket, setTicket] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchMyTicket = useCallback(async () => {
    setLoading(true);
    try {
      // Cek antrean hari ini terlebih dahulu
      const liveRes = await api.get('/queues/live');
      const liveItems = Array.isArray(liveRes.data?.data) ? liveRes.data.data : [];
      const activeLive = liveItems.find(
        (q: any) => q.is_mine && ['menunggu', 'dipanggil', 'dilayani'].includes(String(q.status).toLowerCase())
      );

      if (activeLive) {
        setTicket({
          id: activeLive.id,
          nomor: activeLive.nomor,
          treatment: activeLive.treatment,
          jam_mulai: activeLive.jam_mulai,
          jam_selesai: activeLive.jam_selesai,
          status: activeLive.status,
          tanggal: liveRes.data?.tanggal,
          urutan: activeLive.urutan,
          harga: activeLive.harga,
        });
        setLoading(false);
        return;
      }

      // Jika tidak ada hari ini, cek transaksi aktif (booking untuk hari mendatang)
      if (user?.id) {
        const txRes = await api.get(`/users/${user.id}/transactions`, {
          params: { jenis: 'layanan', page: 1, limit: 5 },
        });
        const txRows = Array.isArray(txRes.data?.data) ? txRes.data.data : [];
        const activeTx = txRows.find((t: any) =>
          ['menunggu', 'dipanggil', 'dilayani'].includes(String(t.status).toLowerCase())
        );
        if (activeTx) {
          setTicket({
            id: activeTx.id,
            nomor: activeTx.nomor,
            treatment: activeTx.treatment,
            jam_mulai: activeTx.jam_mulai,
            jam_selesai: activeTx.jam_selesai,
            status: activeTx.status,
            tanggal: activeTx.waktu ? String(activeTx.waktu).slice(0, 10) : undefined,
            nominal: activeTx.nominal,
            harga: activeTx.nominal,
          });
          setLoading(false);
          return;
        }
      }

      setTicket(null);
    } catch {
      setTicket(null);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchMyTicket();
  }, [fetchMyTicket, refreshKey]);

  const canCancel = ticket && String(ticket.status).toLowerCase() === 'menunggu';
  const ticketPrice = ticket?.harga ?? ticket?.nominal ?? null;

  return (
    <div className="w-full max-w-full min-w-0 bg-transparent flex-grow overflow-x-hidden">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-4 sm:space-y-8 pb-28 sm:pb-16 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-5 pb-3 sm:pb-4 border-b border-black/10">
          <div className="space-y-1 sm:space-y-1.5">
            <span className="block text-[10px] sm:text-xs font-bold uppercase tracking-widest text-slate-700 font-headline">
              E-TIKET &amp; RESERVASI
            </span>
            <h1 className="text-xl sm:text-4xl lg:text-5xl font-black uppercase tracking-tight text-neutral-900 font-headline">
              MY TICKET
            </h1>
            <p className="font-body text-[11px] sm:text-sm font-medium text-slate-700 max-w-2xl leading-relaxed">
              Pantau status tiket antrean aktif Anda secara real-time.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchMyTicket}
            className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full bg-[#18212c]/90 border border-white/15 px-3.5 py-1.5 text-[10px] sm:text-xs font-semibold tracking-wider text-white shadow-md cursor-pointer hover:bg-[#223041]"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            <span>PERBARUI STATUS</span>
          </button>
        </div>

        {loading ? (
          <div className="metallic-glass rounded-2xl p-8 text-center text-slate-300 text-sm bg-[#1c2432]/95 border border-white/20">
            Memuat tiket aktif dari database...
          </div>
        ) : !ticket ? (
          <div className="metallic-glass rounded-2xl p-10 text-center bg-[#1c2432]/95 border border-white/20 space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-300">
              <span className="material-symbols-outlined text-3xl">confirmation_number</span>
            </div>
            <div className="space-y-1">
              <h3 className="font-headline font-black text-lg text-white uppercase">
                Belum Ada Tiket Aktif
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Anda belum memiliki antrean aktif di database saat ini. Silakan ambil slot jadwal di halaman Booking.
              </p>
            </div>
            {onNavigateToBooking && (
              <button
                type="button"
                onClick={onNavigateToBooking}
                className="px-5 py-2.5 rounded-xl bg-white text-neutral-900 font-headline font-black text-xs uppercase tracking-wider cursor-pointer hover:bg-slate-100"
              >
                BOOKING SEKARANG
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            <div className="lg:col-span-7 metallic-glass rounded-2xl overflow-hidden shadow-2xl bg-[#1c2432]/95 border border-white/20">
              <div className="h-1 w-full bg-gradient-to-r from-[#7b92ad] via-white to-[#7b92ad]" />
              <div className="p-5 sm:p-7 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline font-black text-sm text-white tracking-wider uppercase">
                      STUDIO CUKUR BOYOLALI
                    </h2>
                    <p className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">
                      CHAIR RESERVATION PASS
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-[11px] font-headline font-bold uppercase tracking-wider bg-blue-500/20 text-blue-200 border border-blue-400/30">
                    {ticket.status}
                  </span>
                </div>

                <div className="p-5 rounded-xl bg-[#141b25] border border-white/10 text-center space-y-1">
                  <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">
                    NOMOR ANTREAN ANDA
                  </span>
                  <div className="font-headline font-black text-4xl sm:text-5xl text-white tracking-tight">
                    {ticket.nomor}
                  </div>
                  <p className="text-xs text-slate-300">{user?.fullName || '-'}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
                    <span className="block text-[10px] uppercase text-slate-400 font-bold">Layanan</span>
                    <span className="font-bold text-white mt-0.5 block">{ticket.treatment}</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
                    <span className="block text-[10px] uppercase text-slate-400 font-bold">Jadwal Slot</span>
                    <span className="font-bold text-white mt-0.5 block">
                      {ticket.jam_mulai} - {ticket.jam_selesai} WIB
                    </span>
                  </div>
                </div>

                {/* Rincian Harga */}
                <div className="p-3.5 sm:p-4 rounded-xl bg-[#141b25] border border-white/10 space-y-2 text-xs">
                  <span className="block text-[10px] uppercase text-slate-400 font-bold tracking-wider">
                    Rincian Harga
                  </span>
                  <div className="flex items-center justify-between gap-2 text-slate-300">
                    <span className="truncate">{ticket.treatment}</span>
                    <span className="font-semibold text-white tabular-nums shrink-0">
                      {ticketPrice !== null ? `Rp ${Number(ticketPrice).toLocaleString('id-ID')}` : '-'}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      Total Bayar (Di Kasir Studio)
                    </span>
                    <span className="font-headline font-black text-sm sm:text-base text-[#cbd9e6] tabular-nums shrink-0">
                      {ticketPrice !== null ? `Rp ${Number(ticketPrice).toLocaleString('id-ID')}` : '-'}
                    </span>
                  </div>
                </div>

                {canCancel && onCancelTicket && (
                  <button
                    type="button"
                    onClick={() =>
                      onCancelTicket({
                        id: ticket.id,
                        nomor: ticket.nomor,
                        jam_mulai: ticket.jam_mulai,
                        tanggal: ticket.tanggal,
                        harga: ticketPrice ?? undefined,
                      })
                    }
                    className="w-full h-11 rounded-xl bg-[#9e3546]/20 hover:bg-[#9e3546]/35 border border-[#c97885]/40 text-[#f0c4cb] text-xs font-headline font-bold uppercase tracking-wider transition-all cursor-pointer active:scale-[0.98]"
                  >
                    BATALKAN ANTREAN INI
                  </button>
                )}
              </div>
            </div>

            {/* Card 2: PANDUAN & KEBIJAKAN STUDIO (Matching Screenshot) */}
            <div className="lg:col-span-5 metallic-glass group relative rounded-xl sm:rounded-2xl p-3.5 sm:p-6 space-y-2.5 sm:space-y-4 shadow-xl backdrop-blur-md bg-[#1c2432]/95 border border-white/20 transition-all duration-300 ease-out hover:-translate-y-1 hover:scale-[1.01] hover:border-slate-300/40 hover:bg-[#1c2635] hover:shadow-[0_24px_50px_rgba(0,0,0,0.4),0_0_24px_rgba(155,183,212,0.2)] overflow-hidden">
              <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#7b92ad]/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <div className="flex items-center gap-2 pb-2 border-b border-white/10">
                <span className="material-symbols-outlined text-[#9cb4cc] text-[18px] transition-transform duration-300 group-hover:scale-110">
                  verified_user
                </span>
                <h3 className="font-headline font-black text-xs uppercase tracking-wider text-white">
                  PANDUAN &amp; KEBIJAKAN STUDIO
                </h3>
              </div>

              <ul className="space-y-3.5 text-xs text-slate-300 font-body">
                <li className="flex items-start gap-2">
                  <span className="text-[#9cb4cc] font-bold select-none">•</span>
                  <span>
                    <strong className="text-white">Ketepatan Waktu:</strong> Harap tiba 5–10 menit sebelum jam reservasi Anda.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#9cb4cc] font-bold select-none">•</span>
                  <span>
                    <strong className="text-white">Status Antrean Terhubung:</strong> Nomor pada halaman ini tersinkronisasi di studio.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#9cb4cc] font-bold select-none">•</span>
                  <span>
                    <strong className="text-white">Pembatalan Bebas:</strong> Batal gratis kapan saja minimal 20 menit sebelum waktu kedatangan.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
