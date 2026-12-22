import React from 'react';
import { MessageCircle } from 'lucide-react';
import { normalizeWhatsAppNumber } from '../types/club';

interface FloatingWhatsAppProps {
  phone?: string;
  clubName?: string;
}

export function FloatingWhatsApp({ phone, clubName = 'Bina Aquatik SC' }: FloatingWhatsAppProps) {
  const waNum = normalizeWhatsAppNumber(phone || '');
  if (!waNum) return null;

  const message = `Halo Admin ${clubName}, saya ingin bertanya informasi latihan renang.`;
  const href = `https://wa.me/${waNum}?text=${encodeURIComponent(message)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Hubungi Admin ${clubName} via WhatsApp`}
      title={`Chat WhatsApp ${clubName}`}
      className="no-print fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-3 shadow-lg hover:shadow-xl transition-all cursor-pointer"
    >
      <MessageCircle className="w-5 h-5 shrink-0" />
      <span className="text-xs font-bold whitespace-nowrap hidden sm:inline">WhatsApp Admin</span>
    </a>
  );
}
