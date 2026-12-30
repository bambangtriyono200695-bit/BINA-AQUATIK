import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  MessageCircle,
  Pencil,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  ATTENDANCE_STATUSES,
  getDayNameID,
  SESSION_SLOTS,
  type Attendance,
  type AttendanceStatus,
  type Coach,
  type Member,
  type MemberPrivateContact,
  type SessionSlot,
} from '../types/club';
import {
  deleteManualSessionCardEntry,
  fetchMemberPrivateContact,
  formatFriendlyError,
  materializeAdjustmentRowsForMember,
  saveManualSessionCardEntry,
} from '../services/clubService';
import {
  buildSessionCardData,
  buildSessionCardWaPayload,
  downloadSessionCardPng,
  formatShortDayDateID,
  type SessionCardRow,
} from '../utils/sessionCardExport';
import { FieldLabel, inputClass, Modal, primaryBtnClass, secondaryBtnClass } from './UI';

interface SessionCardModalProps {
  member: Member | null;
  attendance: Attendance[];
  coaches?: Coach[];
  memberContacts?: Record<string, MemberPrivateContact>;
  isCoachOnly?: boolean;
  actorEmail?: string;
  actorName?: string;
  actorUid?: string;
  onSaved?: () => Promise<void>;
  onClose: () => void;
}

export function SessionCardModal({
  member,
  attendance,
  coaches = [],
  memberContacts = {},
  isCoachOnly = false,
  actorEmail = '',
  actorName = 'Admin',
  actorUid = '',
  onSaved,
  onClose,
}: SessionCardModalProps) {
  const [phone, setPhone] = useState('');
  const [loadingPhone, setLoadingPhone] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);
  const [materializing, setMaterializing] = useState(false);

  // Admin-only inline row edit state
  const [editingRow, setEditingRow] = useState<SessionCardRow | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editSlot, setEditSlot] = useState<SessionSlot>('Sore');
  const [editCoachName, setEditCoachName] = useState('');
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('Hadir');
  const [editNotes, setEditNotes] = useState('');
  const [savingRow, setSavingRow] = useState(false);
  const [editMsg, setEditMsg] = useState<string | null>(null);
  const [editErr, setEditErr] = useState<string | null>(null);

  // Admin-only delete confirmation state
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<SessionCardRow | null>(null);
  const [deletingRow, setDeletingRow] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);

  const cardData = useMemo(
    () => (member ? buildSessionCardData(member, attendance) : null),
    [member, attendance]
  );

  useEffect(() => {
    let cancelled = false;
    setDownloadMsg(null);
    setDownloadErr(null);
    setEditingRow(null);
    setConfirmDeleteRow(null);
    setDeleteErr(null);
    setEditMsg(null);
    setEditErr(null);
    if (!member) {
      setPhone('');
      return;
    }

    const cached = memberContacts[member.id]?.parentPhone || '';
    setPhone(cached);

    // Read-only fetch of parent WA phone for Admin when session is exhausted and not cached yet
    const exhaustedNow =
      member.sessionQuota > 0 &&
      (cardData ? cardData.isExhausted : member.sessionUsed >= member.sessionQuota);
    if (!isCoachOnly && !cached && exhaustedNow) {
      setLoadingPhone(true);
      fetchMemberPrivateContact(member.id)
        .then((contact) => {
          if (!cancelled && contact?.parentPhone) {
            setPhone(contact.parentPhone);
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingPhone(false);
        });
    } else {
      setLoadingPhone(false);
    }

    return () => {
      cancelled = true;
    };
  }, [member, memberContacts, isCoachOnly]);

  if (!member || !cardData) return null;

  const {
    rows,
    totalQuota,
    usedCount,
    remaining,
    isExhausted,
    virtualAdjustmentCount,
    otherStatusLogs,
    hiddenBeforeRenewalLogs,
  } = cardData;
  const waPayload = buildSessionCardWaPayload(phone, member, rows, totalQuota);

  const openEditRow = (row: SessionCardRow) => {
    if (isCoachOnly) return;
    setEditingRow(row);
    const defaultDate =
      row.attendance && !row.isAdjustment && row.attendance.sessionDate
        ? row.attendance.sessionDate
        : new Date().toISOString().slice(0, 10);
    setEditDate(defaultDate);
    setEditSlot((row.attendance?.sessionSlot as SessionSlot) || 'Sore');
    setEditCoachName(
      row.isAdjustment
        ? member.coachName || coaches[0]?.name || ''
        : row.attendance?.coachName || member.coachName || coaches[0]?.name || ''
    );
    setEditStatus(row.attendance?.status || 'Hadir');
    setEditNotes(row.isAdjustment ? '' : row.attendance?.notes || '');
    setEditMsg(null);
    setEditErr(null);
  };

  const handleMaterializeAdjustments = async () => {
    if (isCoachOnly || virtualAdjustmentCount <= 0 || materializing) return;
    setMaterializing(true);
    setEditMsg(null);
    setEditErr(null);
    try {
      const created = await materializeAdjustmentRowsForMember({
        member,
        existingAttendance: attendance,
        missingCount: virtualAdjustmentCount,
      });
      setEditMsg(
        `${created} baris penyesuaian tersimpan sebagai "Input manual, detail belum dilengkapi". Kuota dan honor tidak berubah.`
      );
      if (onSaved) {
        await onSaved();
      }
    } catch (err) {
      setEditErr(`Gagal menyimpan, coba lagi. (${formatFriendlyError(err, 'Gagal menyimpan baris penyesuaian')})`);
    } finally {
      setMaterializing(false);
    }
  };

  const handleSaveRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCoachOnly || !editingRow) return;
    if (!editDate) {
      setEditErr('Pilih hari dan tanggal latihan.');
      return;
    }
    setSavingRow(true);
    setEditMsg(null);
    setEditErr(null);
    try {
      await saveManualSessionCardEntry({
        member,
        existing: editingRow.attendance,
        rowNumber: editingRow.number,
        sessionDate: editDate,
        sessionSlot: editSlot,
        coachName: editCoachName,
        status: editStatus,
        notes: editNotes,
      });
      setEditingRow(null);
      setEditMsg(
        'Catatan pertemuan tersimpan & terkonfirmasi server tanpa mengubah kuota siswa atau honor pelatih. Baris otomatis diurutkan dari tanggal paling lama.'
      );
      if (onSaved) {
        await onSaved();
      }
    } catch (err) {
      setEditErr(`Gagal menyimpan, coba lagi. (${formatFriendlyError(err, 'Gagal menyimpan catatan pertemuan')})`);
    } finally {
      setSavingRow(false);
    }
  };

  const handleConfirmDeleteRow = async () => {
    if (isCoachOnly || !confirmDeleteRow || !confirmDeleteRow.isDeletable || deletingRow) return;
    setDeletingRow(true);
    setDeleteErr(null);
    setEditErr(null);
    setEditMsg(null);
    try {
      const res = await deleteManualSessionCardEntry({
        member,
        existing: confirmDeleteRow.attendance,
        isVirtualAdjustment: confirmDeleteRow.isVirtualAdjustment,
        deletedByEmail: actorEmail,
        deletedByName: actorName,
        deletedByUid: actorUid,
      });
      setConfirmDeleteRow(null);
      setEditingRow(null);
      setEditMsg(
        `Baris manual berhasil dihapus & tercatat di Audit Bermasalah. Jumlah pertemuan ${member.fullName} menjadi ${res.nextUsed} dari ${totalQuota}. Honor pelatih tidak berubah.`
      );
      if (onSaved) {
        await onSaved();
      }
    } catch (err) {
      setDeleteErr(
        `Gagal menghapus catatan, data tidak berubah. (${formatFriendlyError(err, 'Coba lagi beberapa saat')})`
      );
    } finally {
      setDeletingRow(false);
    }
  };

  const handleDownloadPng = async () => {
    setDownloading(true);
    setDownloadMsg(null);
    setDownloadErr(null);
    try {
      await downloadSessionCardPng({
        member,
        rows,
        totalQuota,
        usedCount,
        remaining,
        isExhausted,
      });
      setDownloadMsg('Gambar kartu PNG berhasil diunduh. Siap dikirim ke WhatsApp orang tua.');
    } catch (err) {
      setDownloadErr(err instanceof Error ? err.message : 'Gagal mengunduh gambar kartu.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal
      open={Boolean(member)}
      onClose={onClose}
      title="Kartu Catatan Pertemuan"
      subtitle={`${member.fullName} · Paket ${member.programLevel} (${totalQuota}x pertemuan)`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Session Card Box matching reference layout */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          {/* Card Header with real BASC logo */}
          <div className="flex items-center gap-4 sm:gap-5">
            <img
              src="/basc-logo.png"
              alt="Logo Bina Aquatic SC"
              className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h3 className="text-xl sm:text-2xl font-extrabold text-[#0B2A59] tracking-tight leading-tight">
                Bina Aquatic SC
              </h3>
              <div className="w-full max-w-[300px] h-1 rounded-full bg-sky-300 mt-1.5" />
              <p className="text-sm sm:text-base text-slate-600 mt-2 truncate">
                Nama:{' '}
                <strong className="font-bold text-slate-900">
                  {member.fullName}, {member.programLevel}
                </strong>
              </p>
            </div>
          </div>

          {/* Meeting Table (rows count strictly equals package quota, sorted oldest first) */}
          <div className="overflow-x-auto rounded-xl border border-slate-300">
            <table className="w-full min-w-[640px] text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-[#0B2A59] text-white">
                  <th className="py-2.5 px-2.5 text-center font-bold w-11">No.</th>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Hari / Tanggal</th>
                  <th className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">Waktu</th>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Coach</th>
                  <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 text-left font-bold">Keterangan</th>
                  {!isCoachOnly && (
                    <th className="py-2.5 px-2 text-center font-bold w-14">Edit</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const isEditingThis = editingRow?.number === row.number;
                  return (
                    <tr
                      key={row.number}
                      className={`${
                        isEditingThis
                          ? 'bg-sky-50'
                          : row.isAdjustment
                            ? 'bg-amber-50/70'
                            : idx % 2 === 0
                              ? 'bg-white'
                              : 'bg-[#F2F7FC]'
                      } border-t border-slate-200`}
                    >
                      <td className="py-2.5 px-2.5 text-center font-bold text-slate-900 tabular-nums border-r border-slate-100">
                        {row.number}
                      </td>
                      <td
                        className={`py-2.5 px-3 whitespace-nowrap border-r border-slate-100 ${
                          row.isAdjustment
                            ? 'italic text-amber-800'
                            : 'text-slate-800 font-medium'
                        }`}
                      >
                        {row.dayDateText}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-center whitespace-nowrap border-r border-slate-100 ${
                          row.isAdjustment
                            ? 'italic text-amber-700'
                            : 'text-slate-800 font-medium'
                        }`}
                      >
                        {row.slotText}
                      </td>
                      <td
                        className={`py-2.5 px-3 whitespace-nowrap border-r border-slate-100 ${
                          row.isAdjustment
                            ? 'italic text-amber-800'
                            : 'text-slate-800 font-medium'
                        }`}
                      >
                        {row.coachText}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap border-r border-slate-100">
                        {row.rawStatus === 'Hadir' ? (
                          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-600 text-white shrink-0">
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                            Hadir
                          </span>
                        ) : row.statusText ? (
                          <span
                            className={`font-bold ${
                              row.rawStatus === 'Izin'
                                ? 'text-amber-700'
                                : row.rawStatus === 'Sakit'
                                  ? 'text-sky-700'
                                  : 'text-rose-700'
                            }`}
                          >
                            {row.statusText}
                          </span>
                        ) : null}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-xs border-r border-slate-100 ${
                          row.isAdjustment ? 'text-amber-900 font-medium' : 'text-slate-600'
                        }`}
                      >
                        {row.notesText}
                      </td>
                      {!isCoachOnly && (
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => openEditRow(row)}
                            title={
                              row.isAdjustment
                                ? `Lengkapi detail pertemuan ${row.number}`
                                : row.attendance
                                  ? `Edit catatan pertemuan ${row.number}`
                                  : `Isi manual baris pertemuan ${row.number}`
                            }
                            aria-label={`Edit catatan baris ${row.number}`}
                            className="inline-flex items-center justify-center p-1.5 rounded-md text-slate-500 hover:text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Card Footer: remaining sessions or red exhausted badge */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs text-slate-500 tabular-nums">
              Terpakai {usedCount} dari {totalQuota} pertemuan
            </p>
            {isExhausted ? (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-100 border border-rose-300 text-rose-700 text-xs sm:text-sm font-bold tabular-nums">
                <AlertCircle className="w-4 h-4 shrink-0" />
                Sesi Habis {totalQuota} dari {totalQuota}
              </span>
            ) : (
              <span className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-xs sm:text-sm font-bold tabular-nums">
                Sisa {remaining} sesi
              </span>
            )}
          </div>

          {otherStatusLogs.length > 0 && (
            <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              Catatan tidak hadir (tidak memotong paket):{' '}
              {otherStatusLogs
                .slice(0, 6)
                .map((l) => `${formatShortDayDateID(l.sessionDate)} (${l.status === 'Alfa' ? 'Alpa' : l.status})`)
                .join(', ')}
            </p>
          )}

          {hiddenBeforeRenewalLogs.length > 0 && member.packageRenewedDate && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
              Terdapat <strong>{hiddenBeforeRenewalLogs.length}</strong> catatan hadir lama sebelum tanggal perpanjangan paket ({formatShortDayDateID(member.packageRenewedDate)}). Data tetap tersimpan aman di server dan tidak dihapus.
            </div>
          )}

          {!isCoachOnly && virtualAdjustmentCount > 0 && (
            <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <p className="text-xs text-amber-950">
                Ada <strong>{virtualAdjustmentCount}</strong> pertemuan lama tanpa detail tanggal/coach. Anda bisa langsung klik ikon pensil pada baris kuning, atau simpan sebagai baris penyesuaian dulu tanpa mengubah kuota/honor.
              </p>
              <button
                type="button"
                disabled={materializing}
                onClick={handleMaterializeAdjustments}
                className={`${secondaryBtnClass} shrink-0 border-amber-300 text-amber-950 bg-white hover:bg-amber-100`}
              >
                {materializing ? 'Menyimpan...' : 'Simpan Baris Penyesuaian'}
              </button>
            </div>
          )}
        </div>

        {/* Admin-only Edit Catatan Form */}
        {!isCoachOnly && editingRow && (
          <form
            onSubmit={handleSaveRow}
            className="bg-sky-50/70 border border-sky-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#0B2A59]">
                  {editingRow.attendance
                    ? `Edit Catatan Pertemuan #${editingRow.number}`
                    : `Isi Manual Pertemuan #${editingRow.number}`}
                </h4>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Hanya untuk melengkapi kartu. Tidak memotong kuota siswa, tidak menambah honor pelatih, dan tidak menjalankan sinkronisasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                aria-label="Tutup form edit catatan"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <FieldLabel required>Hari &amp; Tanggal</FieldLabel>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className={inputClass}
                />
                {editDate && (
                  <p className="text-[11px] text-sky-800 mt-0.5 font-medium">
                    {getDayNameID(editDate)}
                  </p>
                )}
              </div>
              <div>
                <FieldLabel required>Waktu / Sesi</FieldLabel>
                <select
                  value={editSlot}
                  onChange={(e) => setEditSlot(e.target.value as SessionSlot)}
                  className={inputClass}
                >
                  {SESSION_SLOTS.map((sl) => (
                    <option key={sl} value={sl}>
                      {sl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <FieldLabel required>Nama Coach</FieldLabel>
                <input
                  type="text"
                  required
                  list="session-card-coach-list"
                  value={editCoachName}
                  onChange={(e) => setEditCoachName(e.target.value)}
                  placeholder="Nama coach"
                  className={inputClass}
                />
                <datalist id="session-card-coach-list">
                  {coaches.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <FieldLabel required>Status Kehadiran</FieldLabel>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                  className={inputClass}
                >
                  {ATTENDANCE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st === 'Alfa' ? 'Alpa' : st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <FieldLabel>Keterangan</FieldLabel>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder={
                  !editingRow.attendance || editingRow.isManual
                    ? 'manual (otomatis jika dikosongkan)'
                    : 'Catatan tambahan (opsional)'
                }
                className={inputClass}
              />
            </div>

            {editErr && (
              <p className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {editErr}
              </p>
            )}

            {!editingRow.isDeletable && editingRow.attendance && (
              <p className="text-[11px] text-slate-500 bg-white/80 border border-slate-200 rounded-lg px-3 py-2">
                Baris ini adalah catatan absensi pelatih atau hasil pencocokan honor lama, sehingga tidak bisa dihapus dari kartu siswa.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div>
                {editingRow.isDeletable && (
                  <button
                    type="button"
                    disabled={savingRow || deletingRow}
                    onClick={() => {
                      setDeleteErr(null);
                      setConfirmDeleteRow(editingRow);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Catatan
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingRow || deletingRow}
                  onClick={() => setEditingRow(null)}
                  className={secondaryBtnClass}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingRow || deletingRow}
                  className={primaryBtnClass}
                >
                  <Save className="w-4 h-4" />
                  {savingRow ? 'Menyimpan...' : 'Simpan Catatan'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Admin-only Delete Confirmation Box */}
        {!isCoachOnly && confirmDeleteRow && (
          <div className="bg-rose-50 border border-rose-300 rounded-xl p-4 space-y-3">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-rose-900">
                Konfirmasi Hapus Baris Manual
              </h4>
              <p className="text-xs text-rose-900/90">
                Periksa detail baris berikut sebelum menghapus. Tindakan ini akan dicatat di tab <strong>Audit Bermasalah</strong> dan <strong>tidak mengubah honor pelatih</strong>.
              </p>
            </div>
            <div className="bg-white border border-rose-200 rounded-lg p-3 text-xs text-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <p>
                <span className="text-slate-500">Nama siswa:</span>{' '}
                <strong>{member.fullName}</strong>
              </p>
              <p>
                <span className="text-slate-500">Tanggal:</span>{' '}
                <strong>{confirmDeleteRow.dayDateText || 'Belum diisi'}</strong>
              </p>
              <p>
                <span className="text-slate-500">Sesi:</span>{' '}
                <strong>{confirmDeleteRow.slotText || '-'}</strong>
              </p>
              <p>
                <span className="text-slate-500">Nama pelatih:</span>{' '}
                <strong>{confirmDeleteRow.coachText || 'Belum dilengkapi'}</strong>
              </p>
              {confirmDeleteRow.notesText && (
                <p className="sm:col-span-2">
                  <span className="text-slate-500">Keterangan:</span>{' '}
                  <strong>{confirmDeleteRow.notesText}</strong>
                </p>
              )}
            </div>
            {deleteErr && (
              <p className="text-xs font-medium text-rose-900 bg-rose-100 border border-rose-300 rounded-lg px-3 py-2">
                {deleteErr}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingRow}
                onClick={() => {
                  setConfirmDeleteRow(null);
                  setDeleteErr(null);
                }}
                className={secondaryBtnClass}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingRow}
                onClick={handleConfirmDeleteRow}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingRow ? 'Menghapus...' : 'Ya, Hapus Baris Ini'}
              </button>
            </div>
          </div>
        )}

        {editMsg && (
          <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            {editMsg}
          </p>
        )}

        {/* Exhausted Package Actions: Download PNG Card + Send Text to Parent WA */}
        {isExhausted && (
          <div className="bg-rose-50/60 border border-rose-200 rounded-xl p-4 space-y-3">
            {!isCoachOnly && (
              <div>
                <FieldLabel>Nomor WhatsApp Orang Tua</FieldLabel>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={loadingPhone ? 'Mengambil nomor WA...' : '0812xxxxxxxx'}
                  className={inputClass}
                />
                {!loadingPhone && !phone && (
                  <p className="text-[11px] text-amber-800 mt-1">
                    Nomor WA belum tersimpan. Ketik manual nomor WA orang tua atau langsung buka WhatsApp untuk memilih kontak.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPng}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-[#0B2A59] hover:bg-[#081F44] rounded-xl transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <Download className="w-4 h-4 shrink-0" />
                {downloading ? 'Menyiapkan PNG...' : 'Unduh Gambar Kartu'}
              </button>

              <a
                href={waPayload.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                Kirim Teks ke WA Orang Tua
              </a>
            </div>

            {downloadMsg && (
              <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {downloadMsg}
              </p>
            )}
            {downloadErr && (
              <p className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {downloadErr}
              </p>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button type="button" onClick={onClose} className={secondaryBtnClass}>
            Tutup
          </button>
        </div>
      </div>
    </Modal>
  );
}
