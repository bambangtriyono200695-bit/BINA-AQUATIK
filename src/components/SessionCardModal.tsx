import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  MessageCircle,
} from 'lucide-react';
import type { Attendance, Member, MemberPrivateContact } from '../types/club';
import { fetchMemberPrivateContact } from '../services/clubService';
import {
  buildSessionCardData,
  buildSessionCardWaPayload,
  downloadSessionCardPng,
  formatShortDayDateID,
} from '../utils/sessionCardExport';
import { FieldLabel, inputClass, Modal, secondaryBtnClass } from './UI';

interface SessionCardModalProps {
  member: Member | null;
  attendance: Attendance[];
  memberContacts?: Record<string, MemberPrivateContact>;
  isCoachOnly?: boolean;
  onClose: () => void;
}

export function SessionCardModal({
  member,
  attendance,
  memberContacts = {},
  isCoachOnly = false,
  onClose,
}: SessionCardModalProps) {
  const [phone, setPhone] = useState('');
  const [loadingPhone, setLoadingPhone] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const cardData = useMemo(
    () => (member ? buildSessionCardData(member, attendance) : null),
    [member, attendance]
  );

  useEffect(() => {
    let cancelled = false;
    setDownloadMsg(null);
    setDownloadErr(null);
    if (!member) {
      setPhone('');
      return;
    }

    const cached = memberContacts[member.id]?.parentPhone || '';
    setPhone(cached);

    // Read-only fetch of parent WA phone for Admin when session is exhausted and not cached yet
    if (!isCoachOnly && !cached && member.sessionQuota > 0 && member.sessionUsed >= member.sessionQuota) {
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

  const { rows, totalQuota, usedCount, remaining, isExhausted, otherStatusLogs } = cardData;
  const waPayload = buildSessionCardWaPayload(phone, member, rows, totalQuota);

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
      maxWidth="max-w-3xl"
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

          {/* Meeting Table (rows count strictly equals package quota) */}
          <div className="overflow-x-auto rounded-xl border border-slate-300">
            <table className="w-full min-w-[600px] text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-[#0B2A59] text-white">
                  <th className="py-2.5 px-2.5 text-center font-bold w-12">No.</th>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Hari / Tanggal</th>
                  <th className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">Waktu</th>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Coach</th>
                  <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 text-left font-bold">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr
                    key={row.number}
                    className={`${
                      idx % 2 === 0 ? 'bg-white' : 'bg-[#F2F7FC]'
                    } border-t border-slate-200`}
                  >
                    <td className="py-2.5 px-2.5 text-center font-bold text-slate-900 tabular-nums border-r border-slate-100">
                      {row.number}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 font-medium whitespace-nowrap border-r border-slate-100">
                      {row.dayDateText}
                    </td>
                    <td className="py-2.5 px-2.5 text-center text-slate-800 font-medium whitespace-nowrap border-r border-slate-100">
                      {row.slotText}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 font-medium whitespace-nowrap border-r border-slate-100">
                      {row.coachText}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap border-r border-slate-100">
                      {row.statusText === 'Hadir' && (
                        <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-600 text-white shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                          Hadir
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 text-xs">
                      {row.notesText}
                    </td>
                  </tr>
                ))}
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
        </div>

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
