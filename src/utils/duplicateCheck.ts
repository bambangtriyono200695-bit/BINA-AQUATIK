import {
  normalizeWhatsAppNumber,
  type Member,
  type MemberPrivateContact,
  type Registration,
} from '../types/club';

export function normalizePersonName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,'"`\-_()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePhoneKey(phone: string): string {
  const normalized = normalizeWhatsAppNumber(phone || '');
  return normalized.length >= 8 ? normalized : '';
}

export interface DuplicateFlag {
  reasons: string[];
}

/**
 * Detect potential duplicate entries inside the existing members list.
 * Flags a member when another member shares the same normalized child name
 * or the same normalized parent WhatsApp number.
 */
export function detectDuplicateMembers(
  members: Member[],
  contactsByMemberId: Record<string, MemberPrivateContact | null | undefined> = {}
): Map<string, DuplicateFlag> {
  const nameCounts = new Map<string, number>();
  const phoneCounts = new Map<string, number>();

  for (const m of members) {
    const nk = normalizePersonName(m.fullName);
    if (nk.length >= 3) {
      nameCounts.set(nk, (nameCounts.get(nk) || 0) + 1);
    }
    const pk = normalizePhoneKey(contactsByMemberId[m.id]?.parentPhone || '');
    if (pk) {
      phoneCounts.set(pk, (phoneCounts.get(pk) || 0) + 1);
    }
  }

  const result = new Map<string, DuplicateFlag>();
  for (const m of members) {
    const reasons: string[] = [];
    const nk = normalizePersonName(m.fullName);
    if (nk.length >= 3 && (nameCounts.get(nk) || 0) > 1) {
      reasons.push('Nama anak sama');
    }
    const pk = normalizePhoneKey(contactsByMemberId[m.id]?.parentPhone || '');
    if (pk && (phoneCounts.get(pk) || 0) > 1) {
      reasons.push('No. WA sama');
    }
    if (reasons.length > 0) {
      result.set(m.id, { reasons });
    }
  }
  return result;
}

/**
 * Detect potential duplicate entries in online registrations by checking
 * against existing members (name / parent WA) and other non-rejected registrations.
 */
export function detectDuplicateRegistrations(
  registrations: Registration[],
  members: Member[],
  contactsByMemberId: Record<string, MemberPrivateContact | null | undefined> = {}
): Map<string, DuplicateFlag> {
  const memberNames = new Set<string>();
  const memberPhones = new Set<string>();

  for (const m of members) {
    const nk = normalizePersonName(m.fullName);
    if (nk.length >= 3) memberNames.add(nk);
    const pk = normalizePhoneKey(contactsByMemberId[m.id]?.parentPhone || '');
    if (pk) memberPhones.add(pk);
  }

  const activeRegs = registrations.filter((r) => r.status !== 'Ditolak');
  const regNameCounts = new Map<string, number>();
  const regPhoneCounts = new Map<string, number>();

  for (const r of activeRegs) {
    const nk = normalizePersonName(r.swimmerName);
    if (nk.length >= 3) regNameCounts.set(nk, (regNameCounts.get(nk) || 0) + 1);
    const pk = normalizePhoneKey(r.phone || '');
    if (pk) regPhoneCounts.set(pk, (regPhoneCounts.get(pk) || 0) + 1);
  }

  const result = new Map<string, DuplicateFlag>();
  for (const r of registrations) {
    const reasons: string[] = [];
    const nk = normalizePersonName(r.swimmerName);
    const pk = normalizePhoneKey(r.phone || '');

    // For Tautan Wali / Daftar Lomba, matching an existing member by name is expected
    // only check member collision on 'Anggota Baru' or cross-registration duplicates.
    if (r.requestType === 'Anggota Baru') {
      if (nk.length >= 3 && memberNames.has(nk)) {
        reasons.push('Nama sudah terdaftar');
      }
      if (pk && memberPhones.has(pk)) {
        reasons.push('No. WA sudah terdaftar');
      }
    }

    if (r.status !== 'Ditolak') {
      if (nk.length >= 3 && (regNameCounts.get(nk) || 0) > 1 && !reasons.includes('Nama sudah terdaftar')) {
        reasons.push('Nama sama di pendaftaran');
      }
      if (pk && (regPhoneCounts.get(pk) || 0) > 1 && !reasons.includes('No. WA sama di pendaftaran')) {
        reasons.push('No. WA sama di pendaftaran');
      }
    }

    if (reasons.length > 0) {
      result.set(r.id, { reasons });
    }
  }
  return result;
}
