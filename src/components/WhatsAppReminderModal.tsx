import React, { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import {
  buildSessionReminderWaUrl,
  type Member,
} from '../types/club';
import { fetchMemberPrivateContact } from '../services/clubService';
import { FieldLabel, inputClass, Modal, secondaryBtnClass } from './UI';

interface WhatsAppReminderModalProps {
  member: Member | null;
  onClose: () => void;
}

export function WhatsAppReminderModal({ member, onClose }: WhatsAppReminderModalProps) {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!member) return;
    setPhone('');
    setLoading(true);
    fetchMemberPrivateContact(member.id)
      .then((contact) => {
        if (!cancelled && contact?.parentPhone) {
          setPhone(contact.parentPhone);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [member]);

  if (!member) return null;

  const { url, message } = buildSessionReminderWaUrl(phone, member);
  const rem = Math.max(0, member.sessionQuota - member.sessionUsed);

  return (
    <Modal
      open={Boolean(member)}
      onClose={onClose}
      title="Kirim Pengingat WA Paket Pertemuan"
      subtitle={`${member.fullName} · Kelas ${member.programLevel} · ${
        rem === 0 ? 'Kuota habis' : `Sisa ${rem} sesi`
      }`}
    >
      <div className="space-y-4">
        <div>
          <FieldLabel required>Nomor WhatsApp Orang Tua</FieldLabel>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={loading ? 'Mengambil nomor WA...' : '0812xxxxxxxx'}
            className={inputClass}
          />
          {!loading && !phone && (
            <p className="text-[11px] text-amber-700 mt-1">
              Nomor WA orang tua belum tersimpan. Ketik manual nomor WA tujuan di atas lalu buka WhatsApp.
            </p>
          )}
        </div>

        <div>
          <FieldLabel>Pesan Otomatis</FieldLabel>
          <textarea
            readOnly
            rows={6}
            value={message}
            className={`${inputClass} bg-slate-50 text-slate-700 text-xs leading-relaxed`}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtnClass}>
            Tutup
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-4 h-4" />
            Buka WhatsApp
          </a>
        </div>
      </div>
    </Modal>
  );
}
