import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Database,
  Download,
  Timer,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildMemberMap,
  formatDateID,
  formatRupiah,
  PROGRAM_LEVELS,
  resolveMemberIdentity,
  type Announcement,
  type Attendance,
  type ClubMeta,
  type CoachHonor,
  type Invoice,
  type Member,
  type PbRecord,
  type Registration,
  type Schedule,
  type SwimEvent,
} from '../types/club';
import { seedSampleClubData } from '../services/clubService';
import {
  exportAttendanceCsv,
  exportCoachHonorsCsv,
  exportInvoicesCsv,
  exportMembersCsv,
} from '../utils/exportCsv';
import { levelTextColor, primaryBtnClass, secondaryBtnClass, statusTextColor } from './UI';

interface DashboardViewProps {
  members: Member[];
  pbRecords: PbRecord[];
  invoices: Invoice[];
  schedules: Schedule[];
  events: SwimEvent[];
  announcements: Announcement[];
  registrations: Registration[];
  clubMeta: ClubMeta | null;
  attendance?: Attendance[];
  coachHonors?: CoachHonor[];
  onNavigate: (view: string) => void;
  onRefreshData: () => Promise<void>;
}

export function DashboardView({
  members,
  pbRecords,
  invoices,
  schedules,
  events,
  announcements,
  registrations,
  clubMeta,
  attendance = [],
  coachHonors = [],
  onNavigate,
  onRefreshData,
}: DashboardViewProps) {
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'Aktif'),
    [members]
  );
  const memberMap = useMemo(() => buildMemberMap(members), [members]);

  const levelChartData = useMemo(
    () =>
      PROGRAM_LEVELS.map((level) => ({
        level,
        jumlah: activeMembers.filter((m) => m.programLevel === level).length,
      })),
    [activeMembers]
  );

  const lowSessionMembers = useMemo(
    () =>
      activeMembers
        .filter((m) => m.sessionQuota > 0 && m.sessionQuota - m.sessionUsed <= 2)
        .sort((a, b) => a.sessionQuota - a.sessionUsed - (b.sessionQuota - b.sessionUsed)),
    [activeMembers]
  );

  const paidTotal = useMemo(
    () => invoices.filter((i) => i.status === 'Lunas').reduce((sum, i) => sum + i.amount, 0),
    [invoices]
  );
  const pendingTotal = useMemo(
    () => invoices.filter((i) => i.status !== 'Lunas').reduce((sum, i) => sum + i.amount, 0),
    [invoices]
  );
  const pendingRegistrations = useMemo(
    () => registrations.filter((r) => r.status === 'Menunggu').length,
    [registrations]
  );

  const handleSeedData = async () => {
    setSeeding(true);
    setSeedMessage(null);
    try {
      const didSeed = await seedSampleClubData();
      setSeedMessage(
        didSeed
          ? 'Data contoh Bina Aquatik SC berhasil dimuat ke database online.'
          : 'Data contoh sudah pernah dimuat sebelumnya.'
      );
      await onRefreshData();
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Gagal memuat data contoh.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Ringkasan Administrasi Klub</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Gambaran menyeluruh anggota, kuota pertemuan pemula, rekor PB, dan keuangan Bina Aquatik SC.
          </p>
        </div>
        {!clubMeta?.seeded && members.length === 0 && (
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedData}
            className={primaryBtnClass}
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Memuat...' : 'Isi Data Awal Contoh'}
          </button>
        )}
      </div>

      {seedMessage && (
        <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {seedMessage}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Anggota Aktif</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {activeMembers.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Pemula: {activeMembers.filter((m) => m.programLevel === 'Pemula').length} · Atlet: {activeMembers.filter((m) => m.programLevel === 'Atlet').length}
          </p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Catatan Waktu PB</span>
            <Timer className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {pbRecords.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {pbRecords.filter((p) => p.isOfficialPB).length} rekor PB resmi
          </p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>SPP &amp; Paket Lunas</span>
            <Wallet className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-2">
            {formatRupiah(paidTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Tertunda: {formatRupiah(pendingTotal)}
          </p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Pendaftaran Menunggu</span>
            <Trophy className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {pendingRegistrations}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {events.filter((e) => e.status === 'Buka Pendaftaran').length} event buka daftar
          </p>
        </div>
      </div>

      {/* Total Peserta per Kelas */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Total Peserta per Kelas</h2>
            <p className="text-xs text-slate-500">Jumlah peserta yang sudah disetujui &amp; aktif (otomatis terhitung)</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('members')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer self-start sm:self-auto"
          >
            Lihat Daftar <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {(['Reguler', 'Privat', 'Privat Istimewa', 'Pra-Atlet', 'Atlet'] as const).map((lvl) => {
            const count = activeMembers.filter((m) => m.programLevel === lvl).length;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onNavigate('members')}
                className="text-left p-4 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-sky-50 hover:border-sky-200 transition-colors cursor-pointer"
              >
                <p className={`text-xs font-semibold ${levelTextColor(lvl)}`}>{lvl}</p>
                <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                  {count}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">peserta aktif</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Level Distribution Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Distribusi Anggota per Jenjang</h2>
              <p className="text-xs text-slate-500">Pemula hingga skuad Atlet aktif saat ini</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
            >
              Kelola Anggota <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={levelChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="level" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="jumlah" name="Anggota Aktif" fill="#0284C7" radius={[6, 6, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Low Session Alert (Pemula Quota Tracking) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Kuota Pertemuan Menipis</h2>
              <p className="text-xs text-slate-500">Perenang dengan sisa ≤ 2 sesi paket</p>
            </div>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          {lowSessionMembers.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
              Seluruh paket pertemuan anggota masih mencukupi.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {lowSessionMembers.map((m) => (
                <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{m.fullName}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{m.memberCode}</span> ·{' '}
                      <span className={levelTextColor(m.programLevel)}>{m.programLevel}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono font-bold text-rose-700 tabular-nums">
                      Sisa {Math.max(0, m.sessionQuota - m.sessionUsed)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {m.sessionUsed}/{m.sessionQuota} sesi
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
          >
            Buka Absensi &amp; Perpanjang Paket →
          </button>
        </div>
      </div>

      {/* Bottom Row: Schedules & Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Jadwal Latihan Aktif</h2>
            <button
              type="button"
              onClick={() => onNavigate('club')}
              className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
            >
              Ubah Jadwal
            </button>
          </div>
          {schedules.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada jadwal.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {schedules.slice(0, 4).map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{s.title}</p>
                    <p className="text-xs text-slate-500">{s.dayOfWeek} · {s.poolLocation}</p>
                  </div>
                  <span className="text-xs font-mono font-medium text-slate-700 tabular-nums whitespace-nowrap">
                    {s.startTime}–{s.endTime}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Tagihan Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
            >
              Kelola SPP
            </button>
          </div>
          {invoices.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada tagihan tercatat.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {invoices.slice(0, 4).map((inv) => {
                const id = resolveMemberIdentity(memberMap, inv);
                return (
                <div key={inv.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{id.memberName}</p>
                    <p className="text-xs text-slate-500 truncate">{inv.title} · Batas {formatDateID(inv.dueDate)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                      {formatRupiah(inv.amount)}
                    </p>
                    <p className={`text-[11px] font-semibold ${statusTextColor(inv.status)}`}>
                      {inv.status}
                    </p>
                  </div>
                </div>
                );
              })}
            </div>
          )}
          {announcements[0] && (
            <div className="pt-3 border-t border-slate-100 text-xs text-slate-600">
              <span className="font-semibold text-slate-900">Info Terakhir: </span>
              {announcements[0].title}
            </div>
          )}
        </div>
      </div>

      {/* Export Data (Excel/CSV) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Export Data ke Excel / CSV</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Unduh rekap data klub yang langsung rapi dibuka di Microsoft Excel atau Google Sheets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={members.length === 0}
            onClick={() => exportMembersCsv(members)}
            className={secondaryBtnClass}
          >
            <Download className="w-4 h-4" />
            Data Anggota
          </button>
          <button
            type="button"
            disabled={invoices.length === 0}
            onClick={() => exportInvoicesCsv(invoices, memberMap)}
            className={secondaryBtnClass}
          >
            <Download className="w-4 h-4" />
            Pembayaran SPP
          </button>
          <button
            type="button"
            disabled={attendance.length === 0}
            onClick={() => exportAttendanceCsv(attendance, memberMap)}
            className={secondaryBtnClass}
          >
            <Download className="w-4 h-4" />
            Absensi
          </button>
          <button
            type="button"
            disabled={coachHonors.length === 0}
            onClick={() => exportCoachHonorsCsv(coachHonors)}
            className={secondaryBtnClass}
          >
            <Download className="w-4 h-4" />
            Honor Pelatih
          </button>
        </div>
      </section>
    </div>
  );
}
