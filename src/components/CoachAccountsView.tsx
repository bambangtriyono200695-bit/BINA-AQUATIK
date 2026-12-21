import React, { useState } from 'react';
import { Plus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import type { CoachAccount } from '../types/club';
import { addCoachAccount, deleteCoachAccount } from '../services/clubService';
import {
  EmptyState,
  FieldLabel,
  inputClass,
  primaryBtnClass,
} from './UI';

interface CoachAccountsViewProps {
  coachAccounts: CoachAccount[];
  adminEmail: string;
  onRefreshData: () => Promise<void>;
}

const EMAIL_REGEX = /^[a-z0-9._\-+]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

export function CoachAccountsView({
  coachAccounts,
  adminEmail,
  onRefreshData,
}: CoachAccountsViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingEmail, setDeletingEmail] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setFeedback({ type: 'error', message: 'Nama pelatih minimal 2 karakter.' });
      return;
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setFeedback({
        type: 'error',
        message: 'Format email tidak valid. Masukkan alamat email Gmail pelatih yang benar.',
      });
      return;
    }
    if (coachAccounts.some((c) => c.email.toLowerCase() === cleanEmail)) {
      setFeedback({
        type: 'error',
        message: `Email ${cleanEmail} sudah terdaftar sebagai pelatih.`,
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await addCoachAccount({
        email: cleanEmail,
        name: cleanName,
        addedBy: adminEmail || 'Admin Bina Aquatik SC',
      });
      setName('');
      setEmail('');
      setFeedback({
        type: 'success',
        message: `Akses pelatih untuk ${cleanName} (${cleanEmail}) berhasil ditambahkan.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menambahkan akun pelatih.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (account: CoachAccount) => {
    if (
      !confirm(
        `Hapus akses pelatih untuk ${account.name} (${account.email})? Akun ini tidak akan bisa mengakses menu pelatih lagi.`
      )
    ) {
      return;
    }
    setDeletingEmail(account.email);
    setFeedback(null);
    try {
      await deleteCoachAccount(account.email);
      setFeedback({
        type: 'success',
        message: `Akses pelatih untuk ${account.name} (${account.email}) telah dihapus.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghapus akses pelatih.',
      });
    } finally {
      setDeletingEmail(null);
    }
  };

  const formatCreatedAt = (account: CoachAccount): string => {
    const ts = account.createdAt;
    if (!ts || typeof ts.toDate !== 'function') return '-';
    return ts.toDate().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Akun Pelatih</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Daftarkan email Gmail pelatih agar mereka dapat login dengan Google dan mengakses jadwal latihan, daftar anggota, absensi, serta penilaian tanpa akses keuangan atau pengaturan klub.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3 border rounded-lg text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Add Coach Account Form */}
      <form
        onSubmit={handleAdd}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-sky-700" />
          <h2 className="text-base font-bold text-slate-900">Tambah Akses Pelatih</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <FieldLabel required>Nama Pelatih</FieldLabel>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Coach Budi Santoso"
              className={inputClass}
            />
          </div>
          <div className="md:col-span-5">
            <FieldLabel required>Email Gmail Pelatih</FieldLabel>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="pelatih@gmail.com"
              className={inputClass}
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={busy}
              className={`${primaryBtnClass} w-full`}
            >
              <Plus className="w-4 h-4" />
              {busy ? 'Menyimpan...' : 'Tambah Pelatih'}
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Pelatih cukup login menggunakan tombol <strong>Login Pelatih</strong> dengan akun Google di atas. Admin dapat mencabut akses kapan saja.
        </p>
      </form>

      {/* List of Registered Coach Accounts */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            Daftar Pelatih Terdaftar
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {coachAccounts.length} akun
          </span>
        </div>

        {coachAccounts.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-5 h-5" />}
            title="Belum Ada Akun Pelatih"
            description="Tambahkan email Gmail dan nama pelatih di formulir atas agar pelatih dapat masuk dan mengisi absensi serta catatan latihan."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left font-semibold px-4 py-3">Nama Pelatih</th>
                    <th className="text-left font-semibold px-4 py-3">Email Gmail</th>
                    <th className="text-left font-semibold px-4 py-3">Ditambahkan</th>
                    <th className="text-left font-semibold px-4 py-3">Hak Akses</th>
                    <th className="text-right font-semibold px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {coachAccounts.map((acc) => (
                    <tr key={acc.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {acc.name}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-slate-700">
                        {acc.email}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatCreatedAt(acc)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        Jadwal, Anggota (lihat), Absensi &amp; Penilaian
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={deletingEmail === acc.email}
                          onClick={() => handleDelete(acc)}
                          title="Hapus Akses Pelatih"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus Akses
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
