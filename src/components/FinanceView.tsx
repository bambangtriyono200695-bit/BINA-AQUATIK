import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Plus, RefreshCw, Trash2, Wallet } from 'lucide-react';
import {
  buildMemberMap,
  formatDateID,
  formatRupiah,
  getEffectiveInvoiceStatus,
  getGraceEndDate,
  INVOICE_CATEGORIES,
  isMonthlySppLevel,
  isPackageLevel,
  resolveMemberIdentity,
  SPP_MONTHLY_AMOUNT,
  type Invoice,
  type InvoiceCategory,
  type InvoiceStatus,
  type Member,
} from '../types/club';
import {
  deleteInvoice,
  ensureMonthlySppInvoices,
  saveInvoice,
} from '../services/clubService';
import { exportInvoicesCsv } from '../utils/exportCsv';
import {
  EmptyState,
  FieldLabel,
  inputClass,
  levelTextColor,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  statusTextColor,
} from './UI';

interface FinanceViewProps {
  members: Member[];
  invoices: Invoice[];
  onRefreshData: () => Promise<void>;
}

export function FinanceView({ members, invoices, onRefreshData }: FinanceViewProps) {
  const [statusFilter, setStatusFilter] = useState<'Semua' | InvoiceStatus>('Semua');
  const [modalOpen, setModalOpen] = useState(false);

  const [memberId, setMemberId] = useState(members[0]?.id || '');
  const [parentEmail, setParentEmail] = useState('');
  const [title, setTitle] = useState('SPP Bulanan');
  const [category, setCategory] = useState<InvoiceCategory>('SPP Bulanan');
  const [period, setPeriod] = useState('Januari 2027');
  const [amount, setAmount] = useState(SPP_MONTHLY_AMOUNT);
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncingSpp, setSyncingSpp] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const memberMap = useMemo(() => buildMemberMap(members), [members]);

  const filtered = useMemo(
    () =>
      invoices.filter(
        (i) => statusFilter === 'Semua' || getEffectiveInvoiceStatus(i) === statusFilter
      ),
    [invoices, statusFilter]
  );

  const totals = useMemo(() => {
    const lunas = invoices
      .filter((i) => getEffectiveInvoiceStatus(i) === 'Lunas')
      .reduce((s, i) => s + i.amount, 0);
    const verif = invoices
      .filter((i) => getEffectiveInvoiceStatus(i) === 'Menunggu Verifikasi')
      .reduce((s, i) => s + i.amount, 0);
    const belum = invoices
      .filter((i) => getEffectiveInvoiceStatus(i) === 'Belum Bayar')
      .reduce((s, i) => s + i.amount, 0);
    const terlambat = invoices
      .filter((i) => getEffectiveInvoiceStatus(i) === 'Terlambat')
      .reduce((s, i) => s + i.amount, 0);
    return { lunas, verif, belum, terlambat };
  }, [invoices]);

  const handleSyncSpp = async () => {
    setSyncingSpp(true);
    setFeedback(null);
    try {
      const res = await ensureMonthlySppInvoices(members, invoices);
      if (res.createdCount === 0 && res.markedLateCount === 0) {
        setFeedback('Semua tagihan SPP bulanan (Rp250.000) sudah mutakhir.');
      } else {
        setFeedback(
          `Sinkronisasi selesai: ${res.createdCount} tagihan SPP baru dibuat, ${res.markedLateCount} tagihan diperbarui ke Terlambat.`
        );
      }
      await onRefreshData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyinkronkan SPP otomatis.');
    } finally {
      setSyncingSpp(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = members.find((m) => m.id === memberId);
    if (!member) return;
    setBusy(true);
    try {
      const seq = String(invoices.length + 1).padStart(3, '0');
      const ym = dueDate.slice(0, 7).replace('-', '');
      await saveInvoice({
        invoiceNumber: `INV-BA-${ym}-${seq}`,
        memberId: member.id,
        memberCode: member.memberCode,
        memberName: member.fullName,
        programLevel: member.programLevel,
        parentUserId: '',
        parentEmail: parentEmail.trim().toLowerCase(),
        title,
        category,
        period,
        amount,
        dueDate,
        status: 'Belum Bayar',
        paymentMethod: '',
        paidDate: '',
        notes,
      });
      setModalOpen(false);
      setNotes('');
      setFeedback(`Tagihan ${member.fullName} berhasil dibuat.`);
      await onRefreshData();
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPaid = async (inv: Invoice) => {
    const resolved = resolveMemberIdentity(memberMap, inv);
    await saveInvoice(
      {
        invoiceNumber: inv.invoiceNumber,
        memberId: inv.memberId,
        memberCode: resolved.memberCode,
        memberName: resolved.memberName,
        programLevel: resolved.programLevel,
        parentUserId: inv.parentUserId,
        parentEmail: inv.parentEmail,
        title: inv.title,
        category: inv.category,
        period: inv.period,
        amount: inv.amount,
        dueDate: inv.dueDate,
        status: 'Lunas',
        paymentMethod: inv.paymentMethod || 'Transfer Bank / Tunai',
        paidDate: new Date().toISOString().slice(0, 10),
        notes: inv.notes || 'Pembayaran terverifikasi oleh admin.',
      },
      inv.id
    );
    setFeedback(`Tagihan ${inv.invoiceNumber} ditandai Lunas.`);
    await onRefreshData();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Keuangan, SPP &amp; Paket Sesi</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kelola tagihan SPP bulanan, paket pertemuan kelas Pemula, biaya lomba, dan verifikasi pembayaran orang tua.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportInvoicesCsv(filtered, memberMap)}
            disabled={filtered.length === 0}
            className={secondaryBtnClass}
          >
            <Download className="w-4 h-4" />
            Export Excel/CSV
          </button>
          <button
            type="button"
            onClick={handleSyncSpp}
            disabled={syncingSpp || members.length === 0}
            className={secondaryBtnClass}
          >
            <RefreshCw className={`w-4 h-4 ${syncingSpp ? 'animate-spin' : ''}`} />
            {syncingSpp ? 'Menyinkronkan...' : 'Sinkronkan SPP Otomatis'}
          </button>
          <button
            type="button"
            onClick={() => {
              const first = members[0];
              setMemberId(first?.id || '');
              if (first && isMonthlySppLevel(first.programLevel)) {
                setCategory('SPP Bulanan');
                setTitle(`SPP Bulanan Kelas ${first.programLevel}`);
                setAmount(SPP_MONTHLY_AMOUNT);
              }
              setModalOpen(true);
            }}
            disabled={members.length === 0}
            className={primaryBtnClass}
          >
            <Plus className="w-4 h-4" />
            Buat Tagihan
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs font-medium text-sky-900">
          {feedback}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Total Lunas</p>
          <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {formatRupiah(totals.lunas)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Menunggu Verifikasi</p>
          <p className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-1">
            {formatRupiah(totals.verif)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Belum Bayar</p>
          <p className="text-xl font-bold text-sky-700 font-mono tabular-nums mt-1">
            {formatRupiah(totals.belum)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Terlambat</p>
          <p className="text-xl font-bold text-rose-700 font-mono tabular-nums mt-1">
            {formatRupiah(totals.terlambat)}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full overflow-x-auto">
        {(['Semua', 'Belum Bayar', 'Terlambat', 'Menunggu Verifikasi', 'Lunas'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Wallet className="w-5 h-5" />}
          title="Belum Ada Tagihan"
          description="Buat tagihan SPP bulanan atau paket pertemuan kelas Pemula untuk mulai memantau pemasukan klub."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">No. Invoice</th>
                  <th className="text-left font-semibold px-4 py-3">Perenang</th>
                  <th className="text-left font-semibold px-4 py-3">Keterangan</th>
                  <th className="text-right font-semibold px-4 py-3">Nominal</th>
                  <th className="text-left font-semibold px-4 py-3">Batas Pembayaran</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => {
                  const effectiveStatus = getEffectiveInvoiceStatus(inv);
                  const deadline = getGraceEndDate(inv.dueDate);
                  const id = resolveMemberIdentity(memberMap, inv);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{id.memberName}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{id.memberCode}</span> ·{' '}
                          <span className={levelTextColor(id.programLevel)}>{id.programLevel}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-900 font-medium">{inv.title}</p>
                        <p className="text-xs text-slate-500">
                          {inv.category} · {inv.period}
                          {inv.parentEmail ? ` · Wali: ${inv.parentEmail}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatRupiah(inv.amount)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                        {effectiveStatus === 'Lunas'
                          ? `Lunas ${formatDateID(inv.paidDate || inv.dueDate)}`
                          : `silakan dibayar paling lambat ${formatDateID(deadline || inv.dueDate)}`}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                        <span className={statusTextColor(effectiveStatus)}>{effectiveStatus}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {effectiveStatus !== 'Lunas' && (
                            <button
                              type="button"
                              onClick={() => handleMarkPaid(inv)}
                              title="Verifikasi Lunas"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Lunas
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Hapus tagihan ${inv.invoiceNumber}?`)) return;
                            await deleteInvoice(inv.id);
                            await onRefreshData();
                          }}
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
      )}

      {/* Modal Buat Tagihan */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Buat Tagihan SPP / Paket Sesi"
        subtitle="Isi email Google orang tua agar tagihan ini tampil otomatis di Portal Orang Tua mereka."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Pilih Perenang</FieldLabel>
              <select
                value={memberId}
                onChange={(e) => {
                  const id = e.target.value;
                  setMemberId(id);
                  const found = members.find((m) => m.id === id);
                  if (found && isPackageLevel(found.programLevel)) {
                    setCategory('Paket Pertemuan');
                    setTitle(`Paket 8x Pertemuan Kelas ${found.programLevel}`);
                    setAmount(450000);
                  } else {
                    setCategory('SPP Bulanan');
                    setTitle(`SPP Bulanan Kelas ${found?.programLevel || ''}`);
                    setAmount(SPP_MONTHLY_AMOUNT);
                  }
                }}
                className={inputClass}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.memberCode} — {m.fullName} ({m.programLevel})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>Email Google Orang Tua (opsional)</FieldLabel>
              <input
                type="email"
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                className={inputClass}
                placeholder="orangtua@gmail.com"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Kategori</FieldLabel>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as InvoiceCategory)}
                className={inputClass}
              >
                {INVOICE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>Periode</FieldLabel>
              <input
                type="text"
                required
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className={inputClass}
                placeholder="Januari 2027"
              />
            </div>
          </div>

          <div>
            <FieldLabel required>Judul Tagihan</FieldLabel>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Nominal (Rp)</FieldLabel>
              <input
                type="number"
                required
                min={0}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <FieldLabel required>Tanggal Rutin SPP (toleransi +5 hari)</FieldLabel>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel>Catatan Tambahan</FieldLabel>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Batal
            </button>
            <button type="submit" disabled={busy} className={primaryBtnClass}>
              {busy ? 'Menyimpan...' : 'Buat Tagihan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
