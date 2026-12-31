import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  History,
  Link2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatDateID,
  formatRupiah,
  type Attendance,
  type AttendanceDeletionLog,
  type AuditResolvedSession,
  type CoachAccount,
  type CoachHonor,
  type Member,
} from '../types/club';
import {
  cleanupDuplicateAttendanceRecords,
  exportAttendanceBackupJson,
  formatFriendlyError,
  linkOrphanHonorToAdjustmentRow,
  markAuditSessionResolved,
  materializeAdjustmentRowsForMember,
  restoreAttendanceBackupJson,
  syncCoachHonorsForDate,
  unmarkAuditSessionResolved,
  type AttendanceBackupPayload,
} from '../services/clubService';
import {
  buildAttendanceAuditReport,
  type AttendanceWithoutHonorGroup,
  type HonorWithoutAttendanceIssue,
} from '../utils/attendanceAudit';
import {
  FieldLabel,
  inputClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from './UI';

interface AttendanceAuditPanelProps {
  members: Member[];
  attendance: Attendance[];
  coachHonors: CoachHonor[];
  coachAccounts: CoachAccount[];
  deletionLogs?: AttendanceDeletionLog[];
  resolvedAuditSessions?: AuditResolvedSession[];
  actorEmail?: string;
  actorName?: string;
  onOpenSessionCard: (member: Member) => void;
  onRefreshData: () => Promise<void>;
}

export function AttendanceAuditPanel({
  members,
  attendance,
  coachHonors,
  coachAccounts,
  deletionLogs = [],
  resolvedAuditSessions = [],
  actorEmail = '',
  actorName = 'Admin',
  onOpenSessionCard,
  onRefreshData,
}: AttendanceAuditPanelProps) {
  const report = useMemo(
    () =>
      buildAttendanceAuditReport({
        members,
        attendance,
        coachHonors,
        coachAccounts,
        resolvedAuditSessions,
      }),
    [members, attendance, coachHonors, coachAccounts, resolvedAuditSessions]
  );

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Backup & restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    payload: AttendanceBackupPayload;
  } | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);

  // Match orphan honor modal state
  const [matchingIssue, setMatchingIssue] = useState<HonorWithoutAttendanceIssue | null>(null);
  const [matchMemberId, setMatchMemberId] = useState('');
  const [matchAdjId, setMatchAdjId] = useState('');
  const [matchNotes, setMatchNotes] = useState('');
  const [matchBusy, setMatchBusy] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);

  const sortedMembers = useMemo(
    () => [...members].sort((a, b) => a.fullName.localeCompare(b.fullName, 'id-ID')),
    [members]
  );

  const selectedMemberAdjustments = useMemo(() => {
    if (!matchMemberId) return [];
    const issue = report.incompleteAdjustments.find((x) => x.member.id === matchMemberId);
    return issue ? issue.adjustmentDocs : [];
  }, [matchMemberId, report.incompleteAdjustments]);

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    setMessage(null);
    try {
      const payload = await exportAttendanceBackupJson();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      a.href = url;
      a.download = `backup-absensi-basc-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage({
        type: 'success',
        text: `Cadangan berhasil diunduh (${payload.counts.members} siswa, ${payload.counts.attendance} absensi, ${payload.counts.coach_honors} honor). Simpan file ini sebelum melakukan perbaikan data.`,
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal mengunduh cadangan data'),
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AttendanceBackupPayload;
      if (!parsed || parsed.version !== 1 || !parsed.data) {
        setMessage({
          type: 'error',
          text: 'Format file cadangan tidak valid. Gunakan file JSON yang diunduh dari menu ini.',
        });
        return;
      }
      setPendingRestore({ fileName: file.name, payload: parsed });
    } catch {
      setMessage({
        type: 'error',
        text: 'File cadangan tidak bisa dibaca. Pastikan file berformat JSON yang benar.',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoreBusy(true);
    setMessage(null);
    try {
      const res = await restoreAttendanceBackupJson(pendingRestore.payload);
      setPendingRestore(null);
      setMessage({
        type: 'success',
        text: `Pemulihan selesai: ${res.members} siswa, ${res.attendance} absensi, dan ${res.coach_honors} catatan honor dipulihkan dari server.`,
      });
      await onRefreshData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal memulihkan cadangan data'),
      });
    } finally {
      setRestoreBusy(false);
    }
  };

  const openMatchModal = (issue: HonorWithoutAttendanceIssue) => {
    setMatchingIssue(issue);
    const defaultMember =
      sortedMembers.find((m) => m.programLevel === issue.honor.programLevel) ||
      sortedMembers[0];
    setMatchMemberId(defaultMember?.id || '');
    setMatchAdjId('');
    setMatchNotes('');
    setMatchError(null);
  };

  const handleConfirmMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchingIssue) return;
    const member = members.find((m) => m.id === matchMemberId);
    if (!member) {
      setMatchError('Pilih nama siswa terlebih dahulu.');
      return;
    }
    setMatchBusy(true);
    setMatchError(null);
    setMessage(null);
    try {
      const adjRow = selectedMemberAdjustments.find((a) => a.id === matchAdjId) || null;
      await linkOrphanHonorToAdjustmentRow({
        honor: matchingIssue.honor,
        member,
        existingAdjustmentRow: adjRow,
        notes: matchNotes,
      });
      setMatchingIssue(null);
      setMessage({
        type: 'success',
        text: `Honor ${matchingIssue.honor.coachName} (${formatDateID(matchingIssue.honor.sessionDate)}) berhasil dicocokkan ke kartu ${member.fullName} tanpa menambah kuota atau honor baru.`,
      });
      await onRefreshData();
    } catch (err) {
      setMatchError(formatFriendlyError(err, 'Gagal mencocokkan honor lama'));
    } finally {
      setMatchBusy(false);
    }
  };

  const handleSyncHonorDate = async (sessionDate: string) => {
    if (!confirm(`Sinkronkan ulang honor pelatih pada tanggal ${formatDateID(sessionDate)} dari data absensi yang sudah tersimpan?`)) {
      return;
    }
    setBusyKey(`sync_${sessionDate}`);
    setMessage(null);
    try {
      const res = await syncCoachHonorsForDate({
        sessionDate,
        coachAccounts,
        isAdmin: true,
      });
      setMessage({
        type: 'success',
        text: `Honor tanggal ${formatDateID(sessionDate)} disinkronkan dari server (${res.synced} sesi diperbarui${res.locked > 0 ? `, ${res.locked} sudah dibayar tidak diubah` : ''}).`,
      });
      await onRefreshData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal menyinkronkan honor'),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkSessionResolved = async (group: AttendanceWithoutHonorGroup) => {
    setBusyKey(`resolve_${group.sessionKey}`);
    setMessage(null);
    try {
      await markAuditSessionResolved({
        sessionKey: group.sessionKey,
        sessionDate: group.sessionDate,
        sessionSlot: group.sessionSlot,
        programLevel: group.programLevel,
        coachKey: group.coachKey,
        coachName: group.coachName,
        memberCount: group.memberNames.length,
        memberNames: group.memberNames,
        resolvedByEmail: actorEmail,
        resolvedByName: actorName,
      });
      setMessage({
        type: 'success',
        text: `Sesi ${group.coachName} (${formatDateID(group.sessionDate)} · ${group.sessionSlot} · ${group.programLevel}) ditandai sudah selesai. Tidak ada catatan honor baru yang dibuat.`,
      });
      await onRefreshData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal menandai sesi sudah selesai'),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnmarkSessionResolved = async (group: AttendanceWithoutHonorGroup) => {
    setBusyKey(`unresolve_${group.sessionKey}`);
    setMessage(null);
    try {
      await unmarkAuditSessionResolved(group.sessionKey);
      setMessage({
        type: 'success',
        text: `Tanda selesai untuk sesi ${group.coachName} (${formatDateID(group.sessionDate)} · ${group.sessionSlot} · ${group.programLevel}) dibatalkan.`,
      });
      await onRefreshData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal membatalkan tanda selesai'),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCleanupDuplicates = async () => {
    if (!confirm('Hapus record absensi ganda untuk kunci tanggal + sesi + kelas + siswa yang sama? Record non-duplikat tidak akan disentuh.')) {
      return;
    }
    setBusyKey('cleanup_dup');
    setMessage(null);
    try {
      const res = await cleanupDuplicateAttendanceRecords({ coachAccounts });
      setMessage({
        type: 'success',
        text: `Pembersihan selesai: ${res.deletedCount} record duplikat dihapus dari ${res.duplicateGroups} sesi. Data non-duplikat tetap aman.`,
      });
      await onRefreshData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal membersihkan catatan duplikat'),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleMaterialize = async (member: Member, missingCount: number) => {
    if (
      !confirm(
        `Buat ${missingCount} baris penyesuaian "Input manual, detail belum dilengkapi" untuk ${member.fullName}? Kuota siswa dan honor pelatih TIDAK akan berubah.`
      )
    ) {
      return;
    }
    setBusyKey(`mat_${member.id}`);
    setMessage(null);
    try {
      const created = await materializeAdjustmentRowsForMember({
        member,
        existingAttendance: attendance,
        missingCount,
      });
      setMessage({
        type: 'success',
        text: `${created} baris penyesuaian disimpan untuk ${member.fullName} tanpa mengubah kuota atau honor.`,
      });
      await onRefreshData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal menyimpan baris penyesuaian'),
      });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Backup & Restore Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <FileJson className="w-4 h-4 text-sky-700" />
              <h2 className="text-base font-bold text-slate-900">
                Cadangan &amp; Pemulihan Data (JSON)
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Unduh cadangan lengkap (siswa, absensi, honor pelatih, akun pelatih) sebelum mengubah atau mencocokkan data lama.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleDownloadBackup}
              className={primaryBtnClass}
            >
              <Download className="w-4 h-4" />
              {backupBusy ? 'Menyiapkan...' : 'Unduh Cadangan Data (JSON)'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleSelectRestoreFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={secondaryBtnClass}
            >
              <Upload className="w-4 h-4" />
              Pulihkan Cadangan
            </button>
          </div>
        </div>
        <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
          <strong>Cara pemulihan:</strong> Klik <em>Pulihkan Cadangan</em>, pilih file <code>backup-absensi-basc-*.json</code> yang pernah diunduh, cek ringkasan jumlah data pada jendela konfirmasi, lalu klik <em>Konfirmasi Pulihkan</em>. Data saat ini hanya ditimpa oleh ID dokumen yang ada di file cadangan.
        </div>
      </section>

      {message && (
        <div
          role="status"
          className={`p-3 border rounded-lg text-xs font-medium ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : message.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Summary Status */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Honor Tanpa Absensi', count: report.honorsWithoutAttendance.length },
          { label: 'Absensi Tanpa Honor', count: report.attendanceWithoutHonorGroups.length },
          { label: 'Catatan Duplikat', count: report.duplicateGroups.length },
          { label: 'Detail Belum Lengkap', count: report.incompleteAdjustments.length },
          { label: 'Sebelum Tgl Perpanjang', count: report.hiddenBeforeRenewal.length },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`rounded-xl p-3.5 border ${
              stat.count > 0
                ? 'bg-amber-50/60 border-amber-200 text-amber-900'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            <p className="text-[11px] font-medium opacity-80">{stat.label}</p>
            <p className="text-xl font-bold tabular-nums mt-0.5">{stat.count}</p>
          </div>
        ))}
      </div>

      {report.totalIssues === 0 && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-sm text-emerald-900">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>Tidak ditemukan catatan bermasalah. Honor pelatih, absensi siswa, dan kartu pertemuan sudah selaras.</span>
        </div>
      )}

      {/* 1. Honor tanpa pertemuan siswa */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              1. Honor Tanpa Pertemuan Siswa ({report.honorsWithoutAttendance.length})
            </h3>
            <p className="text-xs text-slate-500">
              Honor lama yang jumlah hadirnya melebihi baris absensi siswa. Cocokkan satu per satu ke siswa (tidak menambah pertemuan atau honor baru).
            </p>
          </div>
        </div>
        {report.honorsWithoutAttendance.length === 0 ? (
          <p className="text-xs text-slate-400">Semua catatan honor sudah memiliki baris absensi siswa.</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {report.honorsWithoutAttendance.map((issue) => (
              <div
                key={issue.honor.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">
                    {issue.honor.coachName} · {issue.honor.programLevel} · Sesi {issue.honor.sessionSlot || 'Sore'}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {formatDateID(issue.honor.sessionDate)} · Honor {formatRupiah(issue.honor.totalHonor)} · Tercatat{' '}
                    <strong>{issue.honor.presentCount}</strong> hadir, cocok di kartu{' '}
                    <strong>{issue.matchedPresentCount}</strong> (kurang <strong>{issue.missingCount}</strong>)
                  </p>
                  {issue.matchedNames.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Sudah cocok: {issue.matchedNames.join(', ')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openMatchModal(issue)}
                  className={`${secondaryBtnClass} shrink-0`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Cocokkan ke Siswa
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Pertemuan tanpa honor (grouped by tanggal + sesi + kelas + pelatih) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            2. Pertemuan Siswa Tanpa Honor ({report.attendanceWithoutHonorGroups.length})
          </h3>
          <p className="text-xs text-slate-500">
            Dikelompokkan per sesi (tanggal + sesi + kelas + pelatih). Menandai sudah selesai tidak membuat catatan honor baru.
          </p>
        </div>
        {report.attendanceWithoutHonorGroups.length === 0 ? (
          <p className="text-xs text-slate-400">Semua pertemuan hadir sudah tercatat di honor pelatih atau ditandai selesai.</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {report.attendanceWithoutHonorGroups.map((group) => (
              <div
                key={group.sessionKey}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">
                    {formatDateID(group.sessionDate)} · Sesi {group.sessionSlot} · {group.programLevel} · {group.coachName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {group.memberNames.length} siswa hadir: {group.memberNames.join(', ')}
                  </p>
                  <p className="text-[11px] text-slate-500">{group.detail}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!group.hasMissingEmail && (
                    <button
                      type="button"
                      disabled={busyKey === `sync_${group.sessionDate}`}
                      onClick={() => handleSyncHonorDate(group.sessionDate)}
                      className={secondaryBtnClass}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {busyKey === `sync_${group.sessionDate}` ? 'Menyinkronkan...' : 'Sinkronkan Honor'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyKey === `resolve_${group.sessionKey}`}
                    onClick={() => handleMarkSessionResolved(group)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {busyKey === `resolve_${group.sessionKey}` ? 'Menyimpan...' : 'Tandai Sudah Selesai'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Separate list of sessions marked as resolved by admin */}
        {report.resolvedAttendanceWithoutHonorGroups.length > 0 && (
          <div className="pt-2 space-y-2">
            <h4 className="text-xs font-bold text-slate-600">
              Sudah Ditandai Selesai ({report.resolvedAttendanceWithoutHonorGroups.length})
            </h4>
            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden bg-slate-50/70">
              {report.resolvedAttendanceWithoutHonorGroups.map((group) => (
                <div
                  key={group.sessionKey}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-slate-600"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-semibold text-slate-700">
                      {formatDateID(group.sessionDate)} · Sesi {group.sessionSlot} · {group.programLevel} · {group.coachName}
                    </p>
                    {group.memberNames.length > 0 && (
                      <p className="text-[11px] text-slate-500">
                        {group.memberNames.length} siswa: {group.memberNames.join(', ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busyKey === `unresolve_${group.sessionKey}`}
                    onClick={() => handleUnmarkSessionResolved(group)}
                    className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {busyKey === `unresolve_${group.sessionKey}` ? 'Membatalkan...' : 'Batalkan Tanda'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Catatan Duplikat */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              3. Catatan Duplikat ({report.duplicateGroups.length})
            </h3>
            <p className="text-xs text-slate-500">
              Mendeteksi duplikat di sesi yang sama maupun siswa + tanggal + coach + kelas yang tercatat dua kali di sesi berbeda.
            </p>
          </div>
          {report.duplicateGroups.some((g) => g.kind === 'exact_slot') && (
            <button
              type="button"
              disabled={busyKey === 'cleanup_dup'}
              onClick={handleCleanupDuplicates}
              className={`${secondaryBtnClass} text-amber-900 border-amber-300 bg-amber-50 hover:bg-amber-100 shrink-0`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {busyKey === 'cleanup_dup' ? 'Membersihkan...' : 'Bersihkan Duplikat Persis'}
            </button>
          )}
        </div>
        {report.duplicateGroups.length === 0 ? (
          <p className="text-xs text-slate-400">Tidak ditemukan catatan absensi duplikat.</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {report.duplicateGroups.map((group) => (
              <div key={group.key} className="p-3.5 space-y-1.5 bg-white">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      group.kind === 'exact_slot'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {group.kind === 'exact_slot' ? 'Duplikat Persis' : 'Beda Sesi di Hari Sama'}
                  </span>
                  <p className="text-sm font-semibold text-slate-900">{group.label}</p>
                </div>
                <ul className="text-xs text-slate-600 pl-4 list-disc space-y-0.5">
                  {group.records.map((r) => (
                    <li key={r.id}>
                      Sesi {r.sessionSlot || 'Sore'} · Coach {r.coachName || '-'} · Status {r.status === 'Alfa' ? 'Alpa' : r.status}{' '}
                      <span className="font-mono text-[10px] text-slate-400">({r.id})</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Baris Penyesuaian Belum Dilengkapi */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            4. Baris Penyesuaian Belum Dilengkapi ({report.incompleteAdjustments.length})
          </h3>
          <p className="text-xs text-slate-500">
            Siswa paket yang angka pertemuannya lebih besar dari jumlah baris bertanggal (contoh: input manual lama). Anda bisa menyimpan baris penyesuaian agar bisa dilengkapi satu per satu tanpa mengubah angka atau honor.
          </p>
        </div>
        {report.incompleteAdjustments.length === 0 ? (
          <p className="text-xs text-slate-400">Semua baris kartu siswa paket sudah lengkap dengan tanggal dan coach.</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {report.incompleteAdjustments.map((item) => (
              <div
                key={item.member.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">
                    {item.member.fullName} · {item.member.programLevel}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Ditampilkan <strong>{item.displayedUsed}/{item.totalQuota}</strong> · Baris bertanggal:{' '}
                    <strong>{item.realCount}</strong> · Baris penyesuaian tersimpan:{' '}
                    <strong>{item.materializedAdjCount}</strong> · Selisih belum disimpan:{' '}
                    <strong className={item.virtualAdjCount > 0 ? 'text-amber-800' : 'text-slate-700'}>
                      {item.virtualAdjCount}
                    </strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {item.virtualAdjCount > 0 && (
                    <button
                      type="button"
                      disabled={busyKey === `mat_${item.member.id}`}
                      onClick={() => handleMaterialize(item.member, item.virtualAdjCount)}
                      className={secondaryBtnClass}
                    >
                      {busyKey === `mat_${item.member.id}`
                        ? 'Menyimpan...'
                        : `Simpan ${item.virtualAdjCount} Baris Penyesuaian`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenSessionCard(item.member)}
                    className={primaryBtnClass}
                  >
                    Buka Kartu
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Catatan bertanggal sebelum tanggal perpanjangan */}
      {report.hiddenBeforeRenewal.length > 0 && (
        <section className="bg-amber-50/60 border border-amber-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                Catatan Hadir Sebelum Tanggal Perpanjangan Paket ({report.hiddenBeforeRenewal.length})
              </h3>
              <p className="text-xs text-amber-900/80">
                Catatan ini masih tersimpan aman di server, tetapi tidak dihitung di kartu paket aktif karena tanggalnya lebih lama dari tanggal perpanjangan paket terakhir.
              </p>
            </div>
          </div>
          <div className="divide-y divide-amber-200/70 bg-white border border-amber-200 rounded-xl overflow-hidden">
            {report.hiddenBeforeRenewal.map((item) => (
              <div key={item.member.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">
                    {item.member.fullName} (Tgl perpanjang: {formatDateID(item.renewedDate)})
                  </p>
                  <p className="text-xs text-slate-600">
                    {item.records.length} catatan sebelumnya:{' '}
                    {item.records
                      .slice(0, 5)
                      .map((r) => `${formatDateID(r.sessionDate)} (${r.coachName || '-'})`)
                      .join(', ')}
                    {item.records.length > 5 ? ', ...' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSessionCard(item.member)}
                  className={`${secondaryBtnClass} shrink-0`}
                >
                  Lihat Kartu
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 6. Riwayat Penghapusan Baris Manual */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-start gap-2">
          <History className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Riwayat Penghapusan Baris Manual ({deletionLogs.length})
            </h3>
            <p className="text-xs text-slate-500">
              Catatan permanen setiap kali admin menghapus baris manual atau baris penyesuaian dari Kartu Pertemuan Siswa (tidak bisa diubah atau dihapus).
            </p>
          </div>
        </div>
        {deletionLogs.length === 0 ? (
          <p className="text-xs text-slate-400">Belum ada riwayat penghapusan baris manual.</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {deletionLogs.map((log) => {
              const deletedDateObj = log.deletedAt?.toDate?.();
              const deletedAtText = deletedDateObj
                ? deletedDateObj.toLocaleString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '-';
              const kindLabel =
                log.rowKind === 'manual'
                  ? 'Baris Manual'
                  : log.rowKind === 'adjustment'
                    ? 'Baris Penyesuaian'
                    : 'Selisih Penyesuaian';
              return (
                <div key={log.id} className="p-3.5 bg-white space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {log.memberName}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500">
                        ({log.memberCode})
                      </span>
                    </p>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                      {kindLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">
                    Baris dihapus:{' '}
                    <strong>
                      {log.sessionDate ? formatDateID(log.sessionDate) : 'Tanggal belum diisi'}
                    </strong>
                    {log.sessionSlot ? ` · Sesi ${log.sessionSlot}` : ''} · Coach{' '}
                    <strong>{log.coachName || 'Belum dilengkapi'}</strong>
                    {log.notes ? ` · "${log.notes}"` : ''}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Pertemuan: <strong>{log.prevUsed}/{log.sessionQuota}</strong> →{' '}
                    <strong>{log.nextUsed}/{log.sessionQuota}</strong> · Dihapus oleh{' '}
                    <strong>{log.deletedByName || log.deletedByEmail || 'Admin'}</strong>
                    {log.deletedByEmail ? ` (${log.deletedByEmail})` : ''} pada {deletedAtText}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal: Match Orphan Honor to Student */}
      <Modal
        open={Boolean(matchingIssue)}
        onClose={() => !matchBusy && setMatchingIssue(null)}
        title="Cocokkan Honor Lama ke Siswa"
        subtitle={
          matchingIssue
            ? `${matchingIssue.honor.coachName} · ${formatDateID(matchingIssue.honor.sessionDate)} · ${matchingIssue.honor.programLevel} · Sesi ${matchingIssue.honor.sessionSlot || 'Sore'}`
            : ''
        }
      >
        {matchingIssue && (
          <form onSubmit={handleConfirmMatch} className="space-y-4">
            <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-900 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-sky-700" />
              <span>
                Tindakan ini <strong>tidak menambah jumlah pertemuan</strong> dan <strong>tidak menambah honor pelatih</strong>. Honor lama hanya dihubungkan ke baris detail di kartu siswa.
              </span>
            </div>

            <div>
              <FieldLabel required>Pilih Siswa</FieldLabel>
              <select
                value={matchMemberId}
                onChange={(e) => {
                  setMatchMemberId(e.target.value);
                  setMatchAdjId('');
                }}
                className={inputClass}
              >
                {sortedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.programLevel} · {m.memberCode})
                  </option>
                ))}
              </select>
            </div>

            {selectedMemberAdjustments.length > 0 && (
              <div>
                <FieldLabel>Ganti Baris Penyesuaian (Disarankan)</FieldLabel>
                <select
                  value={matchAdjId}
                  onChange={(e) => setMatchAdjId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Buat baris pencocokan baru (tanpa ubah kuota)</option>
                  {selectedMemberAdjustments.map((adj, idx) => (
                    <option key={adj.id} value={adj.id}>
                      Baris penyesuaian #{idx + 1}: {adj.notes || 'Input manual, detail belum dilengkapi'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <FieldLabel>Catatan (opsional)</FieldLabel>
              <input
                type="text"
                value={matchNotes}
                onChange={(e) => setMatchNotes(e.target.value)}
                placeholder="Contoh: Pencocokan honor lama Coach Angga"
                className={inputClass}
              />
            </div>

            {matchError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-900">
                {matchError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={matchBusy}
                onClick={() => setMatchingIssue(null)}
                className={secondaryBtnClass}
              >
                Batal
              </button>
              <button type="submit" disabled={matchBusy} className={primaryBtnClass}>
                {matchBusy ? 'Mencocokkan...' : 'Simpan Pencocokan'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal: Confirm Restore Backup */}
      <Modal
        open={Boolean(pendingRestore)}
        onClose={() => !restoreBusy && setPendingRestore(null)}
        title="Konfirmasi Pulihkan Cadangan Data"
        subtitle={pendingRestore?.fileName || ''}
      >
        {pendingRestore && (
          <div className="space-y-4 text-xs text-slate-700">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-950 space-y-1">
              <p className="font-bold">File cadangan tanggal {formatDateID(pendingRestore.payload.exportedAt.slice(0, 10))}:</p>
              <p>
                Siswa: <strong>{pendingRestore.payload.counts.members}</strong> · Absensi:{' '}
                <strong>{pendingRestore.payload.counts.attendance}</strong> · Honor pelatih:{' '}
                <strong>{pendingRestore.payload.counts.coach_honors}</strong>
              </p>
            </div>
            <p>
              Apakah Anda yakin ingin memulihkan data dari file ini? Dokumen dengan ID yang sama akan dikembalikan ke isi saat cadangan dibuat.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => setPendingRestore(null)}
                className={secondaryBtnClass}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={handleConfirmRestore}
                className={primaryBtnClass}
              >
                {restoreBusy ? 'Memulihkan...' : 'Konfirmasi Pulihkan'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
