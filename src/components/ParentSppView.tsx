import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Send,
  Upload,
} from 'lucide-react';
import {
  CLUB_IMAGES,
  formatDateID,
  formatRupiah,
  getEffectiveInvoiceStatus,
  getGraceEndDate,
  normalizeWhatsAppNumber,
  type ClubMeta,
  type Invoice,
  type Member,
} from '../types/club';
import { Modal, primaryBtnClass, secondaryBtnClass, statusTextColor } from './UI';

interface ParentSppViewProps {
  member: Member;
  invoices: Invoice[];
  clubMeta: ClubMeta | null;
  currentUser: {
    uid: string;
    email: string | null;
    displayName: string | null;
    emailVerified: boolean;
  } | null;
  onRequestSignIn: () => void;
  onOpenLinkRequest: () => void;
  onOpenConfirmPay: (inv: Invoice) => void;
}

export function ParentSppView({
  member,
  invoices,
  clubMeta,
  currentUser,
  onRequestSignIn,
  onOpenLinkRequest,
  onOpenConfirmPay,
}: ParentSppViewProps) {
  const [payingInfo, setPayingInfo] = useState<Invoice | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopyBank = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in some iframes
    }
  };

  const resolveInvoiceMember = (inv: Invoice) =>
    inv.memberId === member.id
      ? { memberName: member.fullName, programLevel: member.programLevel }
      : { memberName: inv.memberName, programLevel: inv.programLevel };

  const buildWaProofUrl = (inv: Invoice) => {
    const waAdmin = normalizeWhatsAppNumber(clubMeta?.adminContact || '');
    const deadline = formatDateID(getGraceEndDate(inv.dueDate));
    const resolved = resolveInvoiceMember(inv);
    const message =
      `Halo Admin *Bina Aquatik SC*, saya orang tua dari *${resolved.memberName}* (Kelas ${resolved.programLevel}).\n\n` +
      `Saya ingin mengirimkan *bukti pembayaran SPP*:\n` +
      `• Periode: ${inv.period}\n` +
      `• Nominal: ${formatRupiah(inv.amount)}\n` +
      `• Batas pembayaran: silakan dibayar paling lambat ${deadline}\n\n` +
      `Berikut saya lampirkan foto bukti transfernya. Terima kasih.`;
    return waAdmin
      ? `https://wa.me/${waAdmin}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
  };

  return (
    <div className="space-y-5">
      {/* Aquatic Blue Branded Header */}
      <div className="rounded-2xl bg-gradient-to-br from-sky-700 via-sky-600 to-cyan-500 p-5 sm:p-6 text-white shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={CLUB_IMAGES.logo}
              alt="Logo BASC"
              className="w-12 h-12 object-contain drop-shadow-sm shrink-0"
            />
            <div>
              <p className="text-xs font-medium text-sky-100">Pembayaran SPP · Bina Aquatik SC</p>
              <h4 className="text-lg font-bold tracking-tight text-white">{member.fullName}</h4>
              <p className="text-xs text-sky-100">Kelas {member.programLevel}</p>
            </div>
          </div>
          {clubMeta?.bankInfo && (
            <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-xl px-4 py-2.5 text-xs text-white max-w-xs">
              <p className="text-sky-100 font-medium">Rekening Resmi BASC</p>
              <p className="font-semibold mt-0.5">{clubMeta.bankInfo}</p>
            </div>
          )}
        </div>
      </div>

      {/* Auth Gate */}
      {!currentUser ? (
        <div className="p-8 bg-sky-50/70 border border-sky-200 rounded-2xl text-center space-y-3">
          <img
            src={CLUB_IMAGES.logo}
            alt="Logo BASC"
            className="w-16 h-16 object-contain mx-auto drop-shadow-sm"
          />
          <p className="text-base font-bold text-slate-900">
            Masuk untuk Melihat Tagihan SPP
          </p>
          <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
            Login memakai akun Google orang tua yang terdaftar agar rincian SPP dan bukti pembayaran tetap aman.
          </p>
          <button type="button" onClick={onRequestSignIn} className={primaryBtnClass}>
            Masuk dengan Google
          </button>
        </div>
      ) : invoices.length === 0 ? (
        <div className="p-8 bg-sky-50/60 border border-dashed border-sky-200 rounded-2xl text-center space-y-3">
          <p className="text-sm font-bold text-slate-900">Belum Ada Tagihan SPP</p>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            Saat ini belum ada tagihan SPP yang tertaut ke email{' '}
            <span className="font-mono text-slate-800">{currentUser.email}</span> untuk {member.fullName}.
          </p>
          <button type="button" onClick={onOpenLinkRequest} className={secondaryBtnClass}>
            Ajukan Tautan Akun Wali
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {invoices.map((inv) => {
            const effectiveStatus = getEffectiveInvoiceStatus(inv);
            const graceEnd = getGraceEndDate(inv.dueDate);
            const isPaid = effectiveStatus === 'Lunas';
            const isLate = effectiveStatus === 'Terlambat';
            const isVerifying = effectiveStatus === 'Menunggu Verifikasi';

            return (
              <div
                key={inv.id}
                className={`rounded-2xl border p-5 sm:p-6 transition-colors ${
                  isPaid
                    ? 'bg-emerald-50/40 border-emerald-200'
                    : isLate
                      ? 'bg-rose-50/40 border-rose-200'
                      : 'bg-white border-sky-200 shadow-sm'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-3 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <img
                        src={CLUB_IMAGES.logo}
                        alt="Logo BASC"
                        className="w-7 h-7 object-contain shrink-0"
                      />
                      <span className="text-xs font-bold text-sky-800 tracking-wide">BASC SPP</span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          isPaid
                            ? 'bg-emerald-100 text-emerald-800'
                            : isLate
                              ? 'bg-rose-100 text-rose-800'
                              : isVerifying
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {isPaid && <CheckCircle2 className="w-3.5 h-3.5" />}
                        <span className={statusTextColor(effectiveStatus)}>{effectiveStatus}</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2.5 text-sm">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">Nama Atlet</p>
                        <p className="font-bold text-slate-900">{resolveInvoiceMember(inv).memberName}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">Kelas</p>
                        <p className="font-semibold text-sky-800">{resolveInvoiceMember(inv).programLevel}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">Periode</p>
                        <p className="font-semibold text-slate-800">{inv.period}</p>
                      </div>
                    </div>

                    <p
                      className={`text-xs font-medium ${
                        isPaid ? 'text-emerald-700' : isLate ? 'text-rose-700' : 'text-sky-800'
                      }`}
                    >
                      {isPaid
                        ? `Sudah dibayar pada ${formatDateID(inv.paidDate || inv.dueDate)}. Terima kasih!`
                        : `silakan dibayar paling lambat ${formatDateID(graceEnd || inv.dueDate)}`}
                    </p>
                  </div>

                  <div className="sm:text-right shrink-0 space-y-1">
                    <p className="text-[11px] font-medium text-slate-500">Nominal SPP</p>
                    <p className="text-2xl font-extrabold font-mono text-sky-900 tabular-nums">
                      {formatRupiah(inv.amount)}
                    </p>
                  </div>
                </div>

                {!isPaid && (
                  <div className="mt-5 pt-4 border-t border-slate-200/80 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCopied(false);
                        setPayingInfo(inv);
                      }}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      Bayar Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenConfirmPay(inv)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-xl transition-colors cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Kirim Bukti Pembayaran
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Detail Bayar Sekarang */}
      <Modal
        open={Boolean(payingInfo)}
        onClose={() => setPayingInfo(null)}
        title="Bayar SPP Sekarang"
        subtitle={
          payingInfo
            ? `${resolveInvoiceMember(payingInfo).memberName} · ${payingInfo.period}`
            : ''
        }
      >
        {payingInfo && (
          <div className="space-y-4">
            <div className="rounded-xl bg-gradient-to-br from-sky-600 to-cyan-500 p-4 text-white flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-sky-100">Total Pembayaran</p>
                <p className="text-2xl font-extrabold font-mono tabular-nums mt-0.5">
                  {formatRupiah(payingInfo.amount)}
                </p>
                <p className="text-xs text-sky-100 mt-1">
                  silakan dibayar paling lambat {formatDateID(getGraceEndDate(payingInfo.dueDate))}
                </p>
              </div>
              <img
                src={CLUB_IMAGES.logo}
                alt="Logo BASC"
                className="w-12 h-12 object-contain drop-shadow-sm shrink-0"
              />
            </div>

            <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-2">
              <p className="text-xs font-semibold text-sky-900">Rekening Transfer Resmi Bina Aquatik SC</p>
              <p className="text-sm font-bold text-slate-900 font-mono">
                {clubMeta?.bankInfo || 'Silakan hubungi admin Bina Aquatik SC untuk info rekening.'}
              </p>
              {clubMeta?.bankInfo && (
                <button
                  type="button"
                  onClick={() => handleCopyBank(clubMeta.bankInfo)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? 'Berhasil disalin!' : 'Salin info rekening'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <a
                href={buildWaProofUrl(payingInfo)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                Kirim Bukti via WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  const inv = payingInfo;
                  setPayingInfo(null);
                  onOpenConfirmPay(inv);
                }}
                className={primaryBtnClass}
              >
                <Upload className="w-4 h-4" />
                Kirim Bukti Pembayaran
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
