import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Moon,
  RefreshCw,
  Settings2,
  Sun,
  Sunset,
  Trash2,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import {
  buildMemberMap,
  formatDateID,
  formatDateLongID,
  formatMonthKeyID,
  formatRupiah,
  isSafeImageSrc,
  makeAttendanceUniqueKey,
  makeHonorDocId,
  normalizeCoachName,
  resolveCoachEmailByAccount,
  resolveMemberIdentity,
  type Attendance,
  type Coach,
  type CoachAccount,
  type CoachHonor,
  type Member,
  type SessionSlot,
} from '../types/club';
import {
  cleanupDuplicateAttendanceRecords,
  deleteCoachHonor,
  markCoachHonorPaid,
  markCoachHonorsBatchPaid,
  markCoachHonorUnpaid,
  syncCoachHonorsForMonth,
} from '../services/clubService';
import { exportCoachHonorsCsv } from '../utils/exportCsv';
import { EmptyState, Modal, primaryBtnClass, secondaryBtnClass } from './UI';

interface CoachHonorViewProps {
  honors: CoachHonor[];
  coachAccounts?: CoachAccount[];
  coaches?: Coach[];
  attendance?: Attendance[];
  members?: Member[];
  onGoToCoachAccounts: () => void;
  onRefreshData: () => Promise<void>;
}

const AVATAR_TONES = [
  { bg: 'bg-sky-100', fg: 'text-[#0B3B66]' },
  { bg: 'bg-rose-100', fg: 'text-[#1E3A5F]' },
  { bg: 'bg-emerald-100', fg: 'text-[#0E4F46]' },
  { bg: 'bg-indigo-100', fg: 'text-[#243269]' },
  { bg: 'bg-amber-100', fg: 'text-[#5B3C11]' },
  { bg: 'bg-cyan-100', fg: 'text-[#0E4D5D]' },
];

function getSlotStyle(slot: SessionSlot): {
  classes: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (slot) {
    case 'Pagi':
      return {
        classes: 'bg-sky-50 text-sky-800 border-sky-200/80',
        Icon: Sun,
      };
    case 'Siang':
      return {
        classes: 'bg-amber-50 text-amber-800 border-amber-200/80',
        Icon: Sun,
      };
    case 'Malam':
      return {
        classes: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
        Icon: Moon,
      };
    case 'Sore':
    default:
      return {
        classes: 'bg-orange-50 text-orange-800 border-orange-200/80',
        Icon: Sunset,
      };
  }
}

function getHonorFormulaLabel(h: CoachHonor): string {
  if (h.scheme === 'per_atlet') {
    return `${h.presentCount} atlet × ${formatRupiah(h.rate)}`;
  }
  return `Flat 1 sesi (${h.presentCount} hadir)`;
}

export function CoachHonorView({
  honors,
  coachAccounts = [],
  coaches = [],
  attendance = [],
  members = [],
  onGoToCoachAccounts,
  onRefreshData,
}: CoachHonorViewProps) {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [expandedCoachKey, setExpandedCoachKey] = useState<string | null>(null);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [showPaidByCoach, setShowPaidByCoach] = useState<Record<string, boolean>>({});
  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, 'Sudah Dibayar' | 'Belum Dibayar'>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const memberMap = useMemo(() => buildMemberMap(members), [members]);

  // Count duplicate attendance groups in loaded data using unique key (tanggal+sesi+kelas+athleteId)
  const localDuplicateStats = useMemo(() => {
    const groups = new Map<string, number>();
    for (const a of attendance) {
      if (!a.memberId || !a.sessionDate) continue;
      const key = makeAttendanceUniqueKey(
        a.sessionDate,
        a.sessionSlot || 'Sore',
        a.programLevel,
        a.memberId
      );
      groups.set(key, (groups.get(key) || 0) + 1);
    }
    let duplicateGroups = 0;
    let extraRecords = 0;
    for (const count of groups.values()) {
      if (count > 1) {
        duplicateGroups += 1;
        extraRecords += count - 1;
      }
    }
    return { duplicateGroups, extraRecords };
  }, [attendance]);

  // Lookup latest coach display name from coachAccounts (using coachEmail as internal ID key)
  const coachNameByEmail = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of coachAccounts) {
      map.set(acc.email.trim().toLowerCase(), acc.name);
    }
    return map;
  }, [coachAccounts]);

  // Lookup optional profile photo from Profil Pelatih by normalized coach name (ignores titles/punctuation)
  const coachPhotoByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of coaches) {
      if (c.photoUrl && isSafeImageSrc(c.photoUrl)) {
        map.set(normalizeCoachName(c.name), c.photoUrl);
      }
    }
    return map;
  }, [coaches]);

  // Pre-index UNIQUE attended participant names for every honor session using the EXACT same attendance source
  const sessionParticipantsMap = useMemo(() => {
    const byHonorKey = new Map<
      string,
      {
        presentIds: Set<string>;
        nonPresentIds: Set<string>;
        nameById: Map<string, string>;
      }
    >();

    for (const a of attendance) {
      const aEmail = resolveCoachEmailByAccount(coachAccounts, a.coachEmail, a.coachName);
      if (!aEmail) continue;
      const slot: SessionSlot = a.sessionSlot || 'Sore';
      const honorId = makeHonorDocId(aEmail, a.sessionDate, a.programLevel, slot);
      const entry = byHonorKey.get(honorId) || {
        presentIds: new Set<string>(),
        nonPresentIds: new Set<string>(),
        nameById: new Map<string, string>(),
      };
      const athleteKey = (a.memberId || a.memberCode || a.memberName || a.id).trim();
      if (a.status === 'Hadir') {
        const resolved = resolveMemberIdentity(memberMap, a);
        entry.presentIds.add(athleteKey);
        entry.nameById.set(athleteKey, resolved.memberName);
        entry.nonPresentIds.delete(athleteKey);
      } else if (!entry.presentIds.has(athleteKey)) {
        entry.nonPresentIds.add(athleteKey);
      }
      byHonorKey.set(honorId, entry);
    }

    const result = new Map<
      string,
      { names: string[]; presentCount: number; nonPresentCount: number }
    >();
    for (const [honorId, entry] of byHonorKey.entries()) {
      const names = Array.from(entry.nameById.values()).sort((x, y) =>
        x.localeCompare(y, 'id-ID')
      );
      result.set(honorId, {
        names,
        presentCount: entry.presentIds.size,
        nonPresentCount: entry.nonPresentIds.size,
      });
    }
    return result;
  }, [attendance, coachAccounts, memberMap]);

  const monthHonors = useMemo(
    () =>
      honors
        .filter((h) => h.monthKey === selectedMonth && (h.presentCount > 0 || h.totalHonor > 0))
        .map((h) =>
          statusOverrides[h.id] ? { ...h, status: statusOverrides[h.id] } : h
        )
        .sort(
          (a, b) =>
            b.sessionDate.localeCompare(a.sessionDate) ||
            (b.sessionSlot || 'Sore').localeCompare(a.sessionSlot || 'Sore') ||
            a.coachName.localeCompare(b.coachName, 'id-ID')
        ),
    [honors, selectedMonth, statusOverrides]
  );

  const coachCards = useMemo(() => {
    const map = new Map<
      string,
      {
        coachKey: string;
        coachName: string;
        photoUrl: string;
        sessionCount: number;
        totalHonor: number;
        paidHonor: number;
        unpaidHonor: number;
        unpaidIds: string[];
        unpaidSessions: CoachHonor[];
        paidSessions: CoachHonor[];
        sessions: CoachHonor[];
      }
    >();

    for (const h of monthHonors) {
      const coachKey =
        resolveCoachEmailByAccount(coachAccounts, h.coachEmail, h.coachName) ||
        normalizeCoachName(h.coachName);
      const canonicalName = coachNameByEmail.get(coachKey) || h.coachName || 'Pelatih';
      const photoUrl = coachPhotoByName.get(normalizeCoachName(canonicalName)) || '';

      const existing = map.get(coachKey) || {
        coachKey,
        coachName: canonicalName,
        photoUrl,
        sessionCount: 0,
        totalHonor: 0,
        paidHonor: 0,
        unpaidHonor: 0,
        unpaidIds: [],
        unpaidSessions: [],
        paidSessions: [],
        sessions: [],
      };
      existing.sessionCount += 1;
      existing.totalHonor += h.totalHonor;
      if (h.status === 'Sudah Dibayar') {
        existing.paidHonor += h.totalHonor;
        existing.paidSessions.push(h);
      } else {
        existing.unpaidHonor += h.totalHonor;
        existing.unpaidIds.push(h.id);
        existing.unpaidSessions.push(h);
      }
      existing.sessions.push(h);
      map.set(coachKey, existing);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.coachName.localeCompare(b.coachName, 'id-ID')
    );
  }, [monthHonors, coachAccounts, coachNameByEmail, coachPhotoByName]);

  const summary = useMemo(() => {
    const totalSessions = monthHonors.length;
    const totalAmount = monthHonors.reduce((s, h) => s + h.totalHonor, 0);
    const paidAmount = monthHonors
      .filter((h) => h.status === 'Sudah Dibayar')
      .reduce((s, h) => s + h.totalHonor, 0);
    const unpaidAmount = totalAmount - paidAmount;
    return {
      totalCoaches: coachCards.length,
      totalSessions,
      totalAmount,
      paidAmount,
      unpaidAmount,
    };
  }, [monthHonors, coachCards.length]);

  const toggleCoachCard = (coachKey: string) => {
    setExpandedCoachKey((prev) => (prev === coachKey ? null : coachKey));
  };

  const handleSyncMonth = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await syncCoachHonorsForMonth({
        monthKey: selectedMonth,
        coachAccounts,
      });
      setFeedback(
        `Sinkronisasi selesai (${res.datesProcessed} tanggal dari database): ${res.synced} sesi diperbarui, ${res.unchanged} sesi sudah sesuai${
          res.locked > 0 ? `, ${res.locked} sesi sudah dibayar tetap aman` : ''
        }. Tidak ada data yang dihapus.`
      );
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyinkronkan honor.');
    } finally {
      setSyncing(false);
    }
  };

  const handleCleanupDuplicates = async () => {
    setCleaningDuplicates(true);
    setFeedback(null);
    try {
      const res = await cleanupDuplicateAttendanceRecords({ coachAccounts });
      setCleanupModalOpen(false);
      if (res.deletedCount === 0) {
        setFeedback(
          `Pemeriksaan selesai (${res.scannedCount} catatan absensi). Tidak ditemukan data duplikat.`
        );
      } else {
        setFeedback(
          `Pembersihan duplikat selesai: ${res.deletedCount} record ganda dihapus dari ${res.duplicateGroups} sesi (menyisakan 1 record terbaik per atlet/tanggal/sesi/kelas), ${res.adjustedMembers} kuota disesuaikan, dan ${res.syncedHonors} sesi honor dihitung ulang. Data non-duplikat tetap aman.`
        );
      }
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal membersihkan data duplikat.');
    } finally {
      setCleaningDuplicates(false);
    }
  };

  const clearOverrides = (ids: string[]) => {
    setStatusOverrides((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      return next;
    });
  };

  const handleMarkCoachPaid = async (coachKey: string, coachName: string, unpaidIds: string[]) => {
    if (unpaidIds.length === 0) return;
    setBusyId(coachKey);
    setFeedback(null);
    setStatusOverrides((prev) => {
      const next = { ...prev };
      for (const id of unpaidIds) next[id] = 'Sudah Dibayar';
      return next;
    });
    try {
      await markCoachHonorsBatchPaid(unpaidIds);
      setFeedback(
        `Honor ${coachName} bulan ${formatMonthKeyID(selectedMonth)} ditandai Lunas.`
      );
      await onRefreshData();
      clearOverrides(unpaidIds);
    } catch (err) {
      clearOverrides(unpaidIds);
      setFeedback(err instanceof Error ? err.message : 'Gagal menandai lunas.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkOnePaid = async (honor: CoachHonor, coachName: string) => {
    setBusyId(honor.id);
    setFeedback(null);
    setStatusOverrides((prev) => ({ ...prev, [honor.id]: 'Sudah Dibayar' }));
    try {
      await markCoachHonorPaid(honor.id);
      setFeedback(
        `Honor sesi ${coachName} (${formatDateID(honor.sessionDate)}) ditandai Lunas.`
      );
      await onRefreshData();
      clearOverrides([honor.id]);
    } catch (err) {
      clearOverrides([honor.id]);
      setFeedback(err instanceof Error ? err.message : 'Gagal menandai lunas.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkOneUnpaid = async (honor: CoachHonor, coachName: string) => {
    setBusyId(honor.id);
    setFeedback(null);
    setStatusOverrides((prev) => ({ ...prev, [honor.id]: 'Belum Dibayar' }));
    try {
      await markCoachHonorUnpaid(honor.id);
      setFeedback(
        `Tanda lunas sesi ${coachName} (${formatDateID(honor.sessionDate)}) dibatalkan.`
      );
      await onRefreshData();
      clearOverrides([honor.id]);
    } catch (err) {
      clearOverrides([honor.id]);
      setFeedback(err instanceof Error ? err.message : 'Gagal membatalkan tanda lunas.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Header matching clean mobile-first card design */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B2A4A] tracking-tight">
            Honor Pelatih
          </h1>
          <div className="w-9 h-1 rounded-full bg-teal-500 mt-1" />
          <p className="text-sm text-slate-500 mt-1.5">
            Ringkasan honor pelatih bulan ini
          </p>
        </div>

        {/* Clean Month Picker Pill */}
        <label className="relative inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:border-teal-400 rounded-xl shadow-sm cursor-pointer w-fit transition-colors">
          <Calendar className="w-4 h-4 text-teal-600 shrink-0" />
          <span className="text-sm font-bold text-[#0B2A4A] whitespace-nowrap">
            {formatMonthKeyID(selectedMonth)}
          </span>
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              if (e.target.value) {
                setSelectedMonth(e.target.value);
                setExpandedCoachKey(null);
              }
            }}
            aria-label="Pilih bulan honor pelatih"
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          />
        </label>
      </div>

      {/* Hero Total Banner Card */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#083464] via-[#0B5A7E] to-[#148E9F] text-white p-5 sm:p-6 shadow-md">
        <svg
          aria-hidden="true"
          viewBox="0 0 600 180"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
        >
          <path
            d="M0,120 C140,70 280,170 440,95 C520,60 560,70 600,55 L600,180 L0,180 Z"
            fill="white"
          />
          <path
            d="M0,145 C180,105 320,185 480,120 C540,95 575,100 600,90 L600,180 L0,180 Z"
            fill="white"
            opacity="0.55"
          />
        </svg>

        <div className="relative flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium text-sky-100">
              Total Honor Bulan Ini
            </p>
            <p className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums tracking-tight mt-1">
              {formatRupiah(summary.totalAmount)}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-medium text-sky-50 mt-2.5">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-200" />
                {summary.totalCoaches} Pelatih · {summary.totalSessions} Sesi
              </span>
              {summary.totalAmount > 0 && (
                <span className="text-xs text-sky-100/90 font-mono tabular-nums">
                  {summary.unpaidAmount === 0
                    ? 'Semua sudah dibayar'
                    : `Dibayar ${formatRupiah(summary.paidAmount)} · Sisa ${formatRupiah(summary.unpaidAmount)}`}
                </span>
              )}
            </div>
          </div>

          <div className="hidden sm:flex w-16 h-16 rounded-2xl bg-white/15 border border-white/20 backdrop-blur-sm items-center justify-center shrink-0">
            <Wallet className="w-8 h-8 text-sky-50" />
          </div>
        </div>
      </div>

      {/* Compact Utility Action Row */}
      <div className="flex flex-wrap items-center gap-2">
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
        <button
          type="button"
          disabled={syncing || cleaningDuplicates}
          onClick={() => setCleanupModalOpen(true)}
          className={
            localDuplicateStats.extraRecords > 0
              ? 'inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl shadow-sm cursor-pointer transition-colors'
              : secondaryBtnClass
          }
        >
          <Trash2 className="w-4 h-4" />
          {localDuplicateStats.extraRecords > 0
            ? `Bersihkan Duplikat (${localDuplicateStats.extraRecords})`
            : 'Bersihkan Duplikat'}
        </button>
        <button type="button" onClick={onGoToCoachAccounts} className={secondaryBtnClass}>
          <Settings2 className="w-4 h-4" />
          Atur Tarif
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {/* One Accordion Card per Coach — NO emails, NO long tables */}
      {coachCards.length === 0 ? (
        <EmptyState
          icon={<Banknote className="w-5 h-5" />}
          title="Belum Ada Catatan Honor Bulan Ini"
          description="Saat absensi disimpan dengan coach pengajar terpilih, kartu honor tiap pelatih akan otomatis tampil di sini tanpa dobel."
          action={
            <button type="button" onClick={onGoToCoachAccounts} className={secondaryBtnClass}>
              Atur Tarif Honor Pelatih
            </button>
          }
        />
      ) : (
        <div className="space-y-3.5">
          {coachCards.map((card, idx) => {
            const isExpanded = expandedCoachKey === card.coachKey;
            const allPaid = card.unpaidIds.length === 0;
            const tone = AVATAR_TONES[idx % AVATAR_TONES.length];

            return (
              <div
                key={card.coachKey}
                className={`bg-white rounded-2xl border overflow-hidden transition-all ${
                  isExpanded
                    ? 'border-teal-400 ring-2 ring-teal-500/15 shadow-md'
                    : 'border-slate-200/90 shadow-sm hover:border-teal-300/80'
                }`}
              >
                {/* Collapsed Coach Card Summary (click anywhere to expand/collapse) */}
                <button
                  type="button"
                  onClick={() => toggleCoachCard(card.coachKey)}
                  aria-expanded={isExpanded}
                  className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 sm:gap-4 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                    <div
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden shrink-0 flex items-center justify-center ${tone.bg} ${tone.fg}`}
                    >
                      {card.photoUrl ? (
                        <img
                          src={card.photoUrl}
                          alt={card.coachName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-6 h-6 sm:w-7 sm:h-7" strokeWidth={2.2} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-extrabold text-[#0B2A4A] truncate leading-tight">
                        {card.coachName}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-sky-50 text-[#0B4A78] border border-sky-100 text-xs font-bold tabular-nums">
                          <CalendarDays className="w-3.5 h-3.5 text-teal-600" />
                          {card.sessionCount} sesi
                        </span>
                        {allPaid && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Lunas
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                    <div className="text-right">
                      <p className="text-[11px] font-semibold text-slate-500">
                        Belum Dibayar
                      </p>
                      <p
                        className={`text-base sm:text-xl font-extrabold font-mono tabular-nums leading-tight ${
                          card.unpaidHonor > 0 ? 'text-teal-600' : 'text-slate-400'
                        }`}
                      >
                        {formatRupiah(card.unpaidHonor)}
                      </p>
                      <p className="text-[11px] font-medium text-emerald-700/90 tabular-nums mt-0.5">
                        Sudah Dibayar: {formatRupiah(card.paidHonor)}
                      </p>
                    </div>

                    <span
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isExpanded
                          ? 'bg-teal-600 text-white'
                          : 'bg-sky-50 text-[#0B3B66]'
                      }`}
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 sm:w-5 sm:h-5" />
                      ) : (
                        <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5" />
                      )}
                    </span>
                  </div>
                </button>

                {/* Expanded Session List (compact 1-line rows, click row to reveal student names) */}
                {isExpanded && (() => {
                  const showPaid = Boolean(showPaidByCoach[card.coachKey]);

                  const renderSessionRow = (h: CoachHonor, isPaidRow: boolean) => {
                    const slot: SessionSlot = h.sessionSlot || 'Sore';
                    const slotStyle = getSlotStyle(slot);
                    const SlotIcon = slotStyle.Icon;
                    const hEmail = resolveCoachEmailByAccount(coachAccounts, h.coachEmail, h.coachName);
                    const fallbackHonorId = hEmail
                      ? makeHonorDocId(hEmail, h.sessionDate, h.programLevel, slot)
                      : '';
                    const participants =
                      sessionParticipantsMap.get(h.id) ||
                      (fallbackHonorId ? sessionParticipantsMap.get(fallbackHonorId) : undefined);
                    const participantText =
                      participants && participants.names.length > 0
                        ? participants.names.join(', ')
                        : `${h.presentCount} peserta hadir`;
                    const hasMismatch =
                      participants &&
                      participants.presentCount > 0 &&
                      participants.presentCount !== h.presentCount;
                    const isRowOpen = expandedSessionId === h.id;

                    return (
                      <div
                        key={h.id}
                        className={`rounded-xl border transition-colors overflow-hidden ${
                          isPaidRow
                            ? 'bg-slate-50/90 border-slate-200/70 opacity-75'
                            : 'bg-white border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                        }`}
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            setExpandedSessionId((prev) => (prev === h.id ? null : h.id))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setExpandedSessionId((prev) => (prev === h.id ? null : h.id));
                            }
                          }}
                          className="px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-2 cursor-pointer hover:bg-slate-50/80"
                        >
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 flex-1 text-xs">
                            <span className="font-bold text-[#0B2A4A] whitespace-nowrap">
                              {formatDateID(h.sessionDate)}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-[11px] font-semibold text-[#0B4A78] whitespace-nowrap">
                              {h.classLabel || h.programLevel}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${slotStyle.classes}`}
                            >
                              <SlotIcon className="w-3 h-3" />
                              {slot}
                            </span>
                            <span className="text-slate-600 font-medium tabular-nums whitespace-nowrap">
                              {h.presentCount} anak
                            </span>
                            {isPaidRow && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold whitespace-nowrap">
                                <CheckCircle2 className="w-3 h-3" />
                                Lunas
                              </span>
                            )}
                          </div>

                          <div
                            className="flex items-center gap-2 shrink-0 ml-auto"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="text-xs sm:text-sm font-extrabold font-mono text-[#0B2A4A] tabular-nums whitespace-nowrap">
                              {formatRupiah(h.totalHonor)}
                            </span>
                            {isPaidRow ? (
                              <button
                                type="button"
                                disabled={busyId === h.id}
                                onClick={() => handleMarkOneUnpaid(h, card.coachName)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                {busyId === h.id ? 'Memproses...' : 'Batalkan Lunas'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyId === h.id}
                                onClick={() => handleMarkOnePaid(h, card.coachName)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                {busyId === h.id ? 'Memproses...' : 'Tandai Lunas'}
                              </button>
                            )}
                          </div>
                        </div>

                        {isRowOpen && (
                          <div className="px-3 py-2.5 border-t border-slate-100 bg-slate-50/70 space-y-1.5 text-xs">
                            <div className="flex items-start gap-1.5 text-slate-700">
                              <User className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                              <p className="leading-relaxed break-words">{participantText}</p>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-mono tabular-nums">
                                  {getHonorFormulaLabel(h)}
                                </span>
                                {hasMismatch && (
                                  <span className="text-amber-700 font-semibold">
                                    · Beda dgn absensi ({participants.presentCount} hadir)
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (
                                    !confirm(
                                      `Hapus catatan honor sesi ${card.coachName} (${formatDateID(h.sessionDate)})?`
                                    )
                                  )
                                    return;
                                  await deleteCoachHonor(h.id);
                                  await onRefreshData();
                                }}
                                title="Hapus catatan honor sesi ini"
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                Hapus
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  };

                  return (
                    <div className="border-t border-slate-100 bg-slate-50/70 p-3.5 sm:p-4 space-y-2">
                      {card.unpaidSessions.length === 0 ? (
                        <p className="text-xs text-slate-500 text-center py-2">
                          Semua sesi bulan ini sudah ditandai lunas.
                        </p>
                      ) : (
                        card.unpaidSessions.map((h) => renderSessionRow(h, false))
                      )}

                      {card.unpaidSessions.length > 0 && (
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            disabled={busyId === card.coachKey}
                            onClick={() =>
                              handleMarkCoachPaid(card.coachKey, card.coachName, card.unpaidIds)
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Tandai Semua Sudah Dibayar ({card.unpaidIds.length} sesi)
                          </button>
                        </div>
                      )}

                      {card.paidSessions.length > 0 && (
                        <div className="pt-2 space-y-2">
                          <button
                            type="button"
                            onClick={() =>
                              setShowPaidByCoach((prev) => ({
                                ...prev,
                                [card.coachKey]: !prev[card.coachKey],
                              }))
                            }
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 bg-slate-100/90 hover:bg-slate-200/70 border border-slate-200 rounded-xl cursor-pointer transition-colors"
                          >
                            <span>
                              {showPaid ? 'Sembunyikan' : 'Lihat'} yang sudah lunas ({card.paidSessions.length} sesi)
                            </span>
                            {showPaid ? (
                              <ChevronUp className="w-4 h-4 text-slate-500" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-500" />
                            )}
                          </button>
                          {showPaid && (
                            <div className="space-y-2">
                              {card.paidSessions.map((h) => renderSessionRow(h, true))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={cleanupModalOpen}
        onClose={() => !cleaningDuplicates && setCleanupModalOpen(false)}
        title="Bersihkan Absensi Duplikat"
        subtitle="Hanya menghapus record ganda dengan tanggal, sesi, kelas, dan atlet yang sama."
      >
        <div className="space-y-4 text-sm text-slate-700">
          <p>
            Sistem akan memindai seluruh data absensi di database menggunakan kunci unik{' '}
            <strong>tanggal + sesi + kelas + atlet</strong>. Jika ditemukan lebih dari 1 record
            untuk kunci yang sama, sistem menyisakan <strong>1 record terbaik</strong> saja,
            menyesuaikan kuota pertemuan yang terpotong ganda, lalu menghitung ulang honor pelatih.
          </p>
          <p className="text-xs text-slate-500">
            Data absensi yang tidak duplikat tidak akan dihapus dan tarif honor tidak berubah.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={cleaningDuplicates}
              onClick={() => setCleanupModalOpen(false)}
              className={secondaryBtnClass}
            >
              Batal
            </button>
            <button
              type="button"
              disabled={cleaningDuplicates}
              onClick={handleCleanupDuplicates}
              className={primaryBtnClass}
            >
              {cleaningDuplicates ? 'Membersihkan...' : 'Ya, Bersihkan Duplikat'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
