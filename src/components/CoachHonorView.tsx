import React, { useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Download,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  formatDateID,
  formatMonthKeyID,
  formatRupiah,
  getDayNameID,
  type Attendance,
  type CoachAccount,
  type CoachHonor,
} from '../types/club';
import {
  deleteCoachHonor,
  markCoachHonorPaid,
  markCoachHonorsBatchPaid,
  syncCoachHonorsForMonth,
} from '../services/clubService';
import { exportCoachHonorsCsv } from '../utils/exportCsv';
import {
  EmptyState,
  levelTextColor,
  secondaryBtnClass,
} from './UI';

interface CoachHonorViewProps {
  honors: CoachHonor[];
  coachAccounts?: CoachAccount[];
  attendance?: Attendance[];
  onGoToCoachAccounts: () => void;
  onRefreshData: () => Promise<void>;
}

export function CoachHonorView({
  honors,
  coachAccounts = [],
  attendance = [],
  onGoToCoachAccounts,
  onRefreshData,
}: CoachHonorViewProps) {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const monthHonors = useMemo(
    () =>
      honors
        .filter((h) => h.monthKey === selectedMonth && (h.presentCount > 0 || h.totalHonor > 0))
        .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || a.coachName.localeCompare(b.coachName)),
    [honors, selectedMonth]
  );

  const summary = useMemo(() => {
    const totalSessions = monthHonors.length;
    const totalAmount = monthHonors.reduce((s, h) => s + h.totalHonor, 0);
    const paidAmount = monthHonors
      .filter((h) => h.status === 'Sudah Dibayar')
      .reduce((s, h) => s + h.totalHonor, 0);
    const unpaidAmount = totalAmount - paidAmount;
    return { totalSessions, totalAmount, paidAmount, unpaidAmount };
  }, [monthHonors]);

  const recapByDay = useMemo(() => {
    const map = new Map<
      string,
      {
        sessionDate: string;
        dayName: string;
        sessionCount: number;
        totalPresent: number;
        totalHonor: number;
      }
    >();
    for (const h of monthHonors) {
      const existing = map.get(h.sessionDate) || {
        sessionDate: h.sessionDate,
        dayName: h.dayName || getDayNameID(h.sessionDate),
        sessionCount: 0,
        totalPresent: 0,
        totalHonor: 0,
      };
      existing.sessionCount += 1;
      existing.totalPresent += h.presentCount;
      existing.totalHonor += h.totalHonor;
      map.set(h.sessionDate, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  }, [monthHonors]);

  const recapByCoach = useMemo(() => {
    const map = new Map<
      string,
      {
        coachEmail: string;
        coachName: string;
        sessionCount: number;
        totalPresent: number;
        totalHonor: number;
        unpaidIds: string[];
      }
    >();
    for (const h of monthHonors) {
      const existing = map.get(h.coachEmail) || {
        coachEmail: h.coachEmail,
        coachName: h.coachName,
        sessionCount: 0,
        totalPresent: 0,
        totalHonor: 0,
        unpaidIds: [],
      };
      existing.sessionCount += 1;
      existing.totalPresent += h.presentCount;
      existing.totalHonor += h.totalHonor;
      if (h.status !== 'Sudah Dibayar') existing.unpaidIds.push(h.id);
      map.set(h.coachEmail, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.coachName.localeCompare(b.coachName));
  }, [monthHonors]);

  const handleSyncMonth = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await syncCoachHonorsForMonth({
        monthKey: selectedMonth,
        coachAccounts,
        attendance,
      });
      setFeedback(
        `Sinkronisasi selesai (${res.datesProcessed} tanggal): ${res.synced} sesi diperbarui, ${res.removed} data kosong dibersihkan${
          res.locked > 0 ? `, ${res.locked} sesi sudah dibayar tetap aman` : ''
        }.`
      );
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyinkronkan honor.');
    } finally {
      setSyncing(false);
    }
  };

  const handleMarkCoachPaid = async (coachName: string, unpaidIds: string[]) => {
    if (unpaidIds.length === 0) return;
    setBusyId(coachName);
    setFeedback(null);
    try {
      await markCoachHonorsBatchPaid(unpaidIds);
      setFeedback(`Honor ${coachName} bulan ${formatMonthKeyID(selectedMonth)} ditandai Sudah Dibayar.`);
      await onRefreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkOnePaid = async (honor: CoachHonor) => {
    setBusyId(honor.id);
    setFeedback(null);
    try {
      await markCoachHonorPaid(honor.id);
      setFeedback(`Honor sesi ${honor.coachName} (${formatDateID(honor.sessionDate)}) ditandai Sudah Dibayar.`);
      await onRefreshData();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Honor Pelatih Otomatis</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Skema per atlet hadir (Reguler Rp35.000, Privat Rp70.000, Privat Istimewa Rp100.000) &amp; flat sesi (Atlet / Pra-Atlet Rp50.000, gabungan = 1x).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800"
          />
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncMonth}
            className={secondaryBtnClass}
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Menyinkronkan...' : 'Sinkronkan Absensi'}
          </button>
          <button
            type="button"
            disabled={monthHonors.length === 0}
            onClick={() => exportCoachHonorsCsv(monthHonors, selectedMonth)}
            className={secondaryBtnClass}
          >
            <Download className="w-4 h-4" />
            Export Excel/CSV
          </button>
          <button type="button" onClick={onGoToCoachAccounts} className={secondaryBtnClass}>
            <Settings2 className="w-4 h-4" />
            Atur Tarif
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Monthly Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Total Sesi ({formatMonthKeyID(selectedMonth)})</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {summary.totalSessions} sesi
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Total Honor</p>
          <p className="text-xl font-bold text-sky-800 font-mono tabular-nums mt-1">
            {formatRupiah(summary.totalAmount)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Sudah Dibayar</p>
          <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {formatRupiah(summary.paidAmount)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Belum Dibayar</p>
          <p className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-1">
            {formatRupiah(summary.unpaidAmount)}
          </p>
        </div>
      </div>

      {monthHonors.length === 0 ? (
        <EmptyState
          icon={<Banknote className="w-5 h-5" />}
          title="Belum Ada Catatan Honor Bulan Ini"
          description="Saat absensi disimpan dengan coach pengajar terpilih, honor harian dan bulanan akan otomatis dihitung di sini tanpa dobel."
          action={
            <button type="button" onClick={onGoToCoachAccounts} className={secondaryBtnClass}>
              Atur Tarif Honor Pelatih
            </button>
          }
        />
      ) : (
        <>
          {/* Monthly Recap Per Coach */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Rekap per Pelatih — {formatMonthKeyID(selectedMonth)}
            </h2>
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left font-semibold px-4 py-3">Pelatih</th>
                      <th className="text-right font-semibold px-4 py-3">Jumlah Sesi</th>
                      <th className="text-right font-semibold px-4 py-3">Total Hadir</th>
                      <th className="text-right font-semibold px-4 py-3">Total Honor</th>
                      <th className="text-left font-semibold px-4 py-3">Status</th>
                      <th className="text-right font-semibold px-4 py-3">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recapByCoach.map((row) => {
                      const allPaid = row.unpaidIds.length === 0;
                      return (
                        <tr key={row.coachEmail} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{row.coachName}</p>
                            <p className="text-xs font-mono text-slate-500">{row.coachEmail}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                            {row.sessionCount} sesi
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                            {row.totalPresent} anak
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                            {formatRupiah(row.totalHonor)}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                            <span className={allPaid ? 'text-emerald-700' : 'text-amber-700'}>
                              {allPaid ? 'Sudah Dibayar' : `Belum Dibayar (${row.unpaidIds.length} sesi)`}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {!allPaid && (
                              <button
                                type="button"
                                disabled={busyId === row.coachName}
                                onClick={() => handleMarkCoachPaid(row.coachName, row.unpaidIds)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Tandai Sudah Dibayar
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Daily Recap */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">Total per Hari</h2>
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left font-semibold px-4 py-3">Tanggal &amp; Hari</th>
                      <th className="text-right font-semibold px-4 py-3">Jumlah Sesi</th>
                      <th className="text-right font-semibold px-4 py-3">Total Atlet Hadir</th>
                      <th className="text-right font-semibold px-4 py-3">Total Honor Hari</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recapByDay.map((d) => (
                      <tr key={d.sessionDate} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 text-xs">
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {formatDateID(d.sessionDate)}
                          </span>
                          <span className="text-slate-500 ml-2">{d.dayName}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {d.sessionCount} sesi
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {d.totalPresent} anak
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {formatRupiah(d.totalHonor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Session Detail Log */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">Rincian per Sesi</h2>
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left font-semibold px-4 py-3">Tanggal &amp; Sesi</th>
                      <th className="text-left font-semibold px-4 py-3">Pelatih</th>
                      <th className="text-left font-semibold px-4 py-3">Kelas</th>
                      <th className="text-left font-semibold px-4 py-3">Skema</th>
                      <th className="text-right font-semibold px-4 py-3">Hadir</th>
                      <th className="text-right font-semibold px-4 py-3">Tarif</th>
                      <th className="text-right font-semibold px-4 py-3">Total Honor</th>
                      <th className="text-left font-semibold px-4 py-3">Status</th>
                      <th className="text-right font-semibold px-4 py-3">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthHonors.map((h) => {
                      const isPerAtlet = h.scheme === 'per_atlet';
                      return (
                        <tr key={h.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="text-xs font-semibold text-slate-900 tabular-nums">
                              {formatDateID(h.sessionDate)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {h.dayName} · Sesi {h.sessionSlot || 'Sore'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-slate-900 whitespace-nowrap">
                            {h.coachName}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            <span className={`font-semibold ${levelTextColor(h.programLevel)}`}>
                              {h.classLabel || h.programLevel}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[11px] whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                isPerAtlet ? 'text-teal-700' : 'text-indigo-700'
                              }`}
                            >
                              {isPerAtlet ? 'Per Atlet' : 'Flat Sesi'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
                            {isPerAtlet ? `${h.presentCount} atlet` : `1 sesi (${h.presentCount} hadir)`}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600">
                            {formatRupiah(h.rate)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                            {formatRupiah(h.totalHonor)}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                            <span
                              className={
                                h.status === 'Sudah Dibayar' ? 'text-emerald-700' : 'text-amber-700'
                              }
                            >
                              {h.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {h.status !== 'Sudah Dibayar' && (
                                <button
                                  type="button"
                                  disabled={busyId === h.id}
                                  onClick={() => handleMarkOnePaid(h)}
                                  title="Tandai Sudah Dibayar"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md cursor-pointer whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Dibayar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!confirm(`Hapus catatan honor sesi ${h.coachName} (${formatDateID(h.sessionDate)})?`)) return;
                                  await deleteCoachHonor(h.id);
                                  await onRefreshData();
                                }}
                                title="Hapus"
                                className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
