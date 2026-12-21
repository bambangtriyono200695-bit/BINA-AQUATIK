import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  clampStr,
  sanitizeMemberCode,
  type Announcement,
  type Attendance,
  type ClubMeta,
  type Coach,
  type CoachAccount,
  type Evaluation,
  type Invoice,
  type Member,
  type MemberPrivateContact,
  type PbRecord,
  type ProgramLevel,
  type Registration,
  type Schedule,
  type SwimEvent,
} from '../types/club';

const PUBLIC_LIMIT = 200;

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function checkIsAdminUser(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function checkIsCoachAccount(email: string): Promise<CoachAccount | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;
  try {
    const snap = await getDoc(doc(db, 'coach_accounts', cleanEmail));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<CoachAccount, 'id'>) };
  } catch {
    return null;
  }
}

export async function fetchCoachAccounts(): Promise<CoachAccount[]> {
  try {
    const q = query(collection(db, 'coach_accounts'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CoachAccount, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coach_accounts');
  }
}

export async function addCoachAccount(input: {
  email: string;
  name: string;
  addedBy: string;
}): Promise<string> {
  const cleanEmail = clampStr(input.email.toLowerCase(), 160);
  const cleanName = clampStr(input.name, 100);
  const cleanAddedBy = clampStr(input.addedBy, 160);
  try {
    await setDoc(doc(db, 'coach_accounts', cleanEmail), {
      email: cleanEmail,
      name: cleanName,
      addedBy: cleanAddedBy,
      createdAt: serverTimestamp(),
    });
    return cleanEmail;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `coach_accounts/${cleanEmail}`);
  }
}

export async function deleteCoachAccount(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  try {
    await deleteDoc(doc(db, 'coach_accounts', cleanEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coach_accounts/${cleanEmail}`);
  }
}

export async function upsertUserProfile(user: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<void> {
  const ref = doc(db, 'users', user.uid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: clampStr(user.email, 160),
        displayName: clampStr(user.displayName || 'Orang Tua', 100),
        role: 'parent',
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clampStr(user.displayName || existing.data().displayName || 'Orang Tua', 100),
        email: clampStr(user.email, 160),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

// --- Public Non-PII Data Loaders (Online Parent Portal & Club Views) ---
export async function fetchPublicMembers(): Promise<Member[]> {
  try {
    const q = query(
      collection(db, 'members'),
      where('visibility', '==', 'public'),
      limit(PUBLIC_LIMIT)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Member, 'id'>) }))
      .sort((a, b) => a.memberCode.localeCompare(b.memberCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'members');
  }
}

export async function fetchPublicPbRecords(): Promise<PbRecord[]> {
  try {
    const q = query(
      collection(db, 'pb_records'),
      where('visibility', '==', 'public'),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PbRecord, 'id'>) }))
      .sort((a, b) => b.meetDate.localeCompare(a.meetDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'pb_records');
  }
}

export async function fetchPublicAttendance(): Promise<Attendance[]> {
  try {
    const q = query(
      collection(db, 'attendance'),
      where('visibility', '==', 'public'),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Attendance, 'id'>) }))
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.sessionNumber - a.sessionNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'attendance');
  }
}

export async function fetchPublicEvaluations(): Promise<Evaluation[]> {
  try {
    const q = query(
      collection(db, 'evaluations'),
      where('visibility', '==', 'public'),
      limit(PUBLIC_LIMIT)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Evaluation, 'id'>) }))
      .sort((a, b) => b.evaluatedDate.localeCompare(a.evaluatedDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'evaluations');
  }
}

export async function fetchPublicSchedules(): Promise<Schedule[]> {
  try {
    const q = query(
      collection(db, 'schedules'),
      where('visibility', '==', 'public'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Schedule, 'id'>) }))
      .sort((a, b) => a.programLevel.localeCompare(b.programLevel) || a.startTime.localeCompare(b.startTime));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'schedules');
  }
}

export async function fetchPublicEvents(): Promise<SwimEvent[]> {
  try {
    const q = query(
      collection(db, 'events'),
      where('visibility', '==', 'public'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SwimEvent, 'id'>) }))
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'events');
  }
}

export async function fetchPublicAnnouncements(): Promise<Announcement[]> {
  try {
    const q = query(
      collection(db, 'announcements'),
      where('visibility', '==', 'public'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Announcement, 'id'>) }))
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.publishedDate.localeCompare(a.publishedDate);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'announcements');
  }
}

export async function fetchPublicCoaches(): Promise<Coach[]> {
  try {
    const q = query(
      collection(db, 'coaches'),
      where('visibility', '==', 'public'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Coach, 'id'>) }))
      .sort((a, b) => b.experienceYears - a.experienceYears);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coaches');
  }
}

export async function fetchClubMeta(): Promise<ClubMeta | null> {
  try {
    const snap = await getDoc(doc(db, 'club_meta', 'main'));
    if (!snap.exists()) return null;
    return snap.data() as ClubMeta;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'club_meta/main');
  }
}

// --- Protected Private / Admin / Parent Scoped Loaders ---
export async function fetchMemberPrivateContact(
  memberId: string
): Promise<MemberPrivateContact | null> {
  try {
    const snap = await getDoc(doc(db, 'members', memberId, 'private', 'contact'));
    if (!snap.exists()) return null;
    return snap.data() as MemberPrivateContact;
  } catch {
    return null;
  }
}

export async function fetchInvoices(options: {
  isAdmin: boolean;
  userEmail?: string | null;
  userId?: string | null;
}): Promise<Invoice[]> {
  try {
    let q;
    if (options.isAdmin) {
      q = query(collection(db, 'invoices'), limit(PUBLIC_LIMIT));
    } else if (options.userEmail) {
      q = query(
        collection(db, 'invoices'),
        where('parentEmail', '==', options.userEmail),
        limit(100)
      );
    } else if (options.userId) {
      q = query(
        collection(db, 'invoices'),
        where('parentUserId', '==', options.userId),
        limit(100)
      );
    } else {
      return [];
    }
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }))
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'invoices');
  }
}

export async function fetchRegistrations(options: {
  isAdmin: boolean;
  userId?: string | null;
}): Promise<Registration[]> {
  try {
    let q;
    if (options.isAdmin) {
      q = query(collection(db, 'registrations'), limit(150));
    } else if (options.userId) {
      q = query(
        collection(db, 'registrations'),
        where('ownerId', '==', options.userId),
        limit(50)
      );
    } else {
      return [];
    }
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
      .sort((a, b) => a.status.localeCompare(b.status));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'registrations');
  }
}

// --- CRUD Mutations (Admin) ---
export async function saveMember(
  input: Omit<Member, 'id' | 'visibility' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('mbr');
  const payload = {
    memberCode: sanitizeMemberCode(input.memberCode),
    fullName: clampStr(input.fullName, 100),
    nickname: clampStr(input.nickname, 40),
    birthYear: Number(input.birthYear),
    gender: input.gender,
    programLevel: input.programLevel,
    groupName: clampStr(input.groupName, 60),
    coachName: clampStr(input.coachName, 80),
    joinDate: clampStr(input.joinDate, 20),
    status: input.status,
    sessionQuota: Math.max(0, Math.min(1000, Number(input.sessionQuota) || 0)),
    sessionUsed: Math.max(0, Math.min(1000, Number(input.sessionUsed) || 0)),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'members', id), payload);
    } else {
      await setDoc(doc(db, 'members', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `members/${id}`
    );
  }
}

export async function promoteMemberLevel(memberId: string, nextLevel: ProgramLevel): Promise<void> {
  try {
    await updateDoc(doc(db, 'members', memberId), {
      programLevel: nextLevel,
      groupName:
        nextLevel === 'Pemula'
          ? 'Pemula Dasar'
          : nextLevel === 'Lanjutan'
            ? 'Lanjutan Reguler'
            : nextLevel === 'Pra-Atlet'
              ? 'Pra-Atlet KU'
              : 'Skuad Atlet Utama',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${memberId}`);
  }
}

export async function extendMemberSessionQuota(
  memberId: string,
  currentQuota: number,
  addSessions: number
): Promise<void> {
  try {
    await updateDoc(doc(db, 'members', memberId), {
      sessionQuota: Math.min(1000, currentQuota + addSessions),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${memberId}`);
  }
}

export async function deleteMemberRecord(memberId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'members', memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `members/${memberId}`);
  }
}

export async function saveMemberPrivateContact(
  memberId: string,
  contact: Omit<MemberPrivateContact, 'memberId' | 'updatedAt'>
): Promise<void> {
  const ref = doc(db, 'members', memberId, 'private', 'contact');
  try {
    await setDoc(ref, {
      memberId,
      parentName: clampStr(contact.parentName, 100),
      parentPhone: clampStr(contact.parentPhone, 30),
      parentEmail: clampStr(contact.parentEmail.toLowerCase(), 160),
      parentUserId: clampStr(contact.parentUserId, 128),
      address: clampStr(contact.address, 250),
      emergencyContact: clampStr(contact.emergencyContact, 120),
      medicalNotes: clampStr(contact.medicalNotes, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `members/${memberId}/private/contact`);
  }
}

export async function savePbRecord(
  input: Omit<PbRecord, 'id' | 'visibility' | 'createdAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('pb');
  const payload = {
    memberId: input.memberId,
    memberCode: sanitizeMemberCode(input.memberCode),
    memberName: clampStr(input.memberName, 100),
    programLevel: input.programLevel,
    stroke: input.stroke,
    distance: Number(input.distance),
    eventName: clampStr(input.eventName, 80),
    course: input.course,
    timeStr: clampStr(input.timeStr, 16),
    timeMs: Math.round(Number(input.timeMs)),
    isOfficialPB: Boolean(input.isOfficialPB),
    meetName: clampStr(input.meetName, 120),
    meetDate: clampStr(input.meetDate, 20),
    notes: clampStr(input.notes, 250),
    visibility: 'public' as const,
  };
  try {
    if (existingId) {
      const { memberId: _omit, ...updatePayload } = payload;
      await updateDoc(doc(db, 'pb_records', id), updatePayload);
    } else {
      await setDoc(doc(db, 'pb_records', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `pb_records/${id}`
    );
  }
}

export async function deletePbRecord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'pb_records', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `pb_records/${id}`);
  }
}

export async function logAttendanceWithQuotaUpdate(
  input: Omit<Attendance, 'id' | 'visibility' | 'createdAt'>,
  incrementMemberSession: boolean,
  newSessionUsedValue: number
): Promise<string> {
  const id = makeId('att');
  const batch = writeBatch(db);
  batch.set(doc(db, 'attendance', id), {
    memberId: input.memberId,
    memberCode: sanitizeMemberCode(input.memberCode),
    memberName: clampStr(input.memberName, 100),
    programLevel: input.programLevel,
    sessionNumber: Number(input.sessionNumber),
    totalSessions: Number(input.totalSessions),
    sessionDate: clampStr(input.sessionDate, 20),
    status: input.status,
    materialCovered: clampStr(input.materialCovered, 160),
    coachName: clampStr(input.coachName, 80),
    notes: clampStr(input.notes, 250),
    visibility: 'public',
    createdAt: serverTimestamp(),
  });
  if (incrementMemberSession) {
    batch.update(doc(db, 'members', input.memberId), {
      sessionUsed: Math.max(0, Math.min(1000, newSessionUsedValue)),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendance/${id}`);
  }
}

export async function deleteAttendanceRecord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'attendance', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `attendance/${id}`);
  }
}

export async function saveEvaluation(
  input: Omit<Evaluation, 'id' | 'visibility' | 'createdAt'>
): Promise<string> {
  const id = makeId('evl');
  try {
    await setDoc(doc(db, 'evaluations', id), {
      memberId: input.memberId,
      memberCode: sanitizeMemberCode(input.memberCode),
      memberName: clampStr(input.memberName, 100),
      programLevel: input.programLevel,
      period: clampStr(input.period, 60),
      techniqueScore: Math.max(0, Math.min(100, Number(input.techniqueScore))),
      enduranceScore: Math.max(0, Math.min(100, Number(input.enduranceScore))),
      breathingScore: Math.max(0, Math.min(100, Number(input.breathingScore))),
      disciplineScore: Math.max(0, Math.min(100, Number(input.disciplineScore))),
      startTurnScore: Math.max(0, Math.min(100, Number(input.startTurnScore))),
      recommendation: input.recommendation,
      coachNotes: clampStr(input.coachNotes, 500),
      coachName: clampStr(input.coachName, 80),
      evaluatedDate: clampStr(input.evaluatedDate, 20),
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `evaluations/${id}`);
  }
}

export async function deleteEvaluation(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'evaluations', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `evaluations/${id}`);
  }
}

export async function saveInvoice(
  input: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('inv');
  const payload = {
    invoiceNumber: clampStr(input.invoiceNumber, 40),
    memberId: input.memberId,
    memberCode: sanitizeMemberCode(input.memberCode),
    memberName: clampStr(input.memberName, 100),
    programLevel: input.programLevel,
    parentUserId: clampStr(input.parentUserId, 128),
    parentEmail: clampStr(input.parentEmail.toLowerCase(), 160),
    title: clampStr(input.title, 120),
    category: input.category,
    period: clampStr(input.period, 40),
    amount: Math.max(0, Math.min(100000000, Number(input.amount))),
    dueDate: clampStr(input.dueDate, 20),
    status: input.status,
    paymentMethod: clampStr(input.paymentMethod, 60),
    paidDate: clampStr(input.paidDate, 20),
    notes: clampStr(input.notes, 300),
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      const { memberId: _omit, ...updatePayload } = payload;
      await updateDoc(doc(db, 'invoices', id), updatePayload);
    } else {
      await setDoc(doc(db, 'invoices', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `invoices/${id}`
    );
  }
}

export async function parentConfirmInvoicePayment(
  invoiceId: string,
  paymentMethod: string,
  notes: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'invoices', invoiceId), {
      status: 'Menunggu Verifikasi',
      paymentMethod: clampStr(paymentMethod, 60),
      notes: clampStr(notes, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invoices/${invoiceId}`);
  }
}

export async function deleteInvoice(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'invoices', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `invoices/${id}`);
  }
}

export async function saveSchedule(
  input: Omit<Schedule, 'id' | 'visibility' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('sch');
  const payload = {
    title: clampStr(input.title, 100),
    programLevel: input.programLevel,
    dayOfWeek: clampStr(input.dayOfWeek, 40),
    startTime: clampStr(input.startTime, 10),
    endTime: clampStr(input.endTime, 10),
    poolLocation: clampStr(input.poolLocation, 100),
    laneInfo: clampStr(input.laneInfo, 60),
    coachName: clampStr(input.coachName, 80),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'schedules', id), payload);
    } else {
      await setDoc(doc(db, 'schedules', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `schedules/${id}`);
  }
}

export async function deleteSchedule(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'schedules', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `schedules/${id}`);
  }
}

export async function saveEvent(
  input: Omit<SwimEvent, 'id' | 'visibility' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('evt');
  const payload = {
    title: clampStr(input.title, 120),
    organizer: clampStr(input.organizer, 100),
    location: clampStr(input.location, 120),
    eventDate: clampStr(input.eventDate, 20),
    registrationDeadline: clampStr(input.registrationDeadline, 20),
    course: input.course,
    status: input.status,
    entryFee: Math.max(0, Math.min(50000000, Number(input.entryFee) || 0)),
    categories: input.categories.map((c) => clampStr(c, 50)).filter(Boolean).slice(0, 15),
    notes: clampStr(input.notes, 400),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'events', id), payload);
    } else {
      await setDoc(doc(db, 'events', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `events/${id}`);
  }
}

export async function deleteEvent(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'events', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `events/${id}`);
  }
}

export async function saveAnnouncement(
  input: Omit<Announcement, 'id' | 'visibility' | 'createdAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('ann');
  const payload = {
    title: clampStr(input.title, 120),
    category: input.category,
    content: clampStr(input.content, 1500),
    authorName: clampStr(input.authorName, 80),
    isPinned: Boolean(input.isPinned),
    targetLevel: input.targetLevel,
    publishedDate: clampStr(input.publishedDate, 20),
    visibility: 'public' as const,
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'announcements', id), payload);
    } else {
      await setDoc(doc(db, 'announcements', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `announcements/${id}`);
  }
}

export async function deleteAnnouncement(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${id}`);
  }
}

export async function saveCoach(
  input: Omit<Coach, 'id' | 'visibility' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('cch');
  const payload = {
    name: clampStr(input.name, 80),
    role: clampStr(input.role, 80),
    license: clampStr(input.license, 100),
    specialization: clampStr(input.specialization, 120),
    experienceYears: Math.max(0, Math.min(60, Number(input.experienceYears) || 0)),
    bio: clampStr(input.bio, 300),
    visibility: 'public' as const,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'coaches', id), payload);
    } else {
      await setDoc(doc(db, 'coaches', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coaches/${id}`);
  }
}

export async function deleteCoach(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coaches', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coaches/${id}`);
  }
}

export async function submitRegistration(
  input: Omit<Registration, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('reg');
  const birthDate = clampStr(input.birthDate || '', 20);
  try {
    await setDoc(doc(db, 'registrations', id), {
      ownerId: input.ownerId,
      requestType: input.requestType,
      applicantName: clampStr(input.applicantName, 100),
      swimmerName: clampStr(input.swimmerName, 100),
      memberCode: sanitizeMemberCode(input.memberCode),
      programLevel: input.programLevel,
      eventTitle: clampStr(input.eventTitle, 120),
      ...(birthDate ? { birthDate } : {}),
      phone: clampStr(input.phone, 30),
      email: clampStr(input.email.toLowerCase(), 160),
      notes: clampStr(input.notes, 500),
      status: 'Menunggu',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `registrations/${id}`);
  }
}

export async function updateRegistrationStatus(
  id: string,
  status: Registration['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'registrations', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `registrations/${id}`);
  }
}

function generateNextMemberCode(existingMembers: Member[]): string {
  const year = new Date().getFullYear();
  const prefix = `BA-${year}-`;
  let maxNum = 0;
  for (const m of existingMembers) {
    const match = m.memberCode.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

/**
 * Approve an "Anggota Baru" registration idempotently:
 * uses deterministic member ID `mbr_${reg.id}` so approving again never creates a duplicate member.
 */
export async function approveNewMemberRegistration(
  reg: Registration,
  existingMembers: Member[],
  coaches: Coach[]
): Promise<{ created: boolean; memberCode: string }> {
  const memberId = `mbr_${reg.id}`;
  const memberRef = doc(db, 'members', memberId);

  try {
    const existingSnap = await getDoc(memberRef);
    if (existingSnap.exists()) {
      const existingCode = String(existingSnap.data()?.memberCode || reg.memberCode || '');
      if (reg.status !== 'Disetujui') {
        await updateDoc(doc(db, 'registrations', reg.id), {
          status: 'Disetujui',
          memberCode: existingCode,
          updatedAt: serverTimestamp(),
        });
      }
      return { created: false, memberCode: existingCode };
    }

    const memberCode = sanitizeMemberCode(generateNextMemberCode(existingMembers));
    const birthDate = clampStr(reg.birthDate || '', 20);
    const parsedYear = birthDate ? parseInt(birthDate.slice(0, 4), 10) : NaN;
    const birthYear =
      Number.isFinite(parsedYear) && parsedYear >= 1990 && parsedYear <= 2026
        ? parsedYear
        : 2016;
    const fullName = clampStr(reg.swimmerName, 100);
    const nickname = clampStr(fullName.split(/\s+/)[0] || fullName, 40);
    const level = reg.programLevel;
    const groupName =
      level === 'Pemula'
        ? 'Pemula Dasar'
        : level === 'Lanjutan'
          ? 'Lanjutan Reguler'
          : level === 'Pra-Atlet'
            ? 'Pra-Atlet KU'
            : 'Skuad Atlet Utama';
    const coachName = clampStr(coaches[0]?.name || 'Coach Rina Sari', 80);
    const joinDate = new Date().toISOString().slice(0, 10);
    const sessionQuota = level === 'Pemula' ? 8 : level === 'Lanjutan' ? 12 : 0;

    await setDoc(memberRef, {
      memberCode,
      fullName,
      nickname,
      birthYear,
      ...(birthDate ? { birthDate } : {}),
      gender: 'Putra',
      programLevel: level,
      groupName,
      coachName,
      joinDate,
      status: 'Aktif',
      sessionQuota,
      sessionUsed: 0,
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'members', memberId, 'private', 'contact'), {
      memberId,
      parentName: clampStr(reg.applicantName, 100),
      parentPhone: clampStr(reg.phone, 30),
      parentEmail: clampStr(reg.email.toLowerCase(), 160),
      parentUserId: clampStr(reg.ownerId, 128),
      address: '',
      emergencyContact: clampStr(reg.phone, 120),
      medicalNotes: '',
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'registrations', reg.id), {
      status: 'Disetujui',
      memberCode,
      updatedAt: serverTimestamp(),
    });

    return { created: true, memberCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `registrations/${reg.id}`);
  }
}

export async function saveClubMeta(
  meta: Omit<ClubMeta, 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'club_meta', 'main'), {
      clubName: clampStr(meta.clubName, 100),
      poolAddress: clampStr(meta.poolAddress, 200),
      bankInfo: clampStr(meta.bankInfo, 160),
      adminContact: clampStr(meta.adminContact, 100),
      seeded: Boolean(meta.seeded),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'club_meta/main');
  }
}

export async function grantStaffRole(input: {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'pelatih';
}): Promise<void> {
  const cleanUid = clampStr(input.uid, 128);
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      email: clampStr(input.email.toLowerCase(), 160),
      displayName: clampStr(input.displayName, 100),
      role: input.role,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admins/${cleanUid}`);
  }
}

/**
 * Explicit one-click starter data loader (Admin only, guarded by club_meta/main sentinel).
 */
export async function seedSampleClubData(): Promise<boolean> {
  const metaSnap = await getDoc(doc(db, 'club_meta', 'main'));
  if (metaSnap.exists() && metaSnap.data()?.seeded === true) {
    return false;
  }

  // Batch 1: Core club meta, members, coaches
  const batch1 = writeBatch(db);
  batch1.set(doc(db, 'club_meta', 'main'), {
    clubName: 'Bina Aquatik SC',
    poolAddress: 'Kolam Renang Tirta Kencana, Jl. Sport Center No. 12',
    bankInfo: 'BCA 7420-8819-20 a/n Club Bina Aquatik SC',
    adminContact: '0812-3456-7890 (Admin Bina Aquatik)',
    seeded: true,
    updatedAt: serverTimestamp(),
  });

  const sampleMembers = [
    {
      id: 'mbr_seed_1',
      memberCode: 'BA-2026-001',
      fullName: 'Raka Pratama Wijaya',
      nickname: 'Raka',
      birthYear: 2018,
      gender: 'Putra',
      programLevel: 'Pemula',
      groupName: 'Pemula Dasar Pagi',
      coachName: 'Coach Rina Sari',
      joinDate: '2026-10-05',
      status: 'Aktif',
      sessionQuota: 8,
      sessionUsed: 6,
    },
    {
      id: 'mbr_seed_2',
      memberCode: 'BA-2026-002',
      fullName: 'Nadia Azzahra Putri',
      nickname: 'Nadia',
      birthYear: 2017,
      gender: 'Putri',
      programLevel: 'Pemula',
      groupName: 'Pemula Dasar Sore',
      coachName: 'Coach Rina Sari',
      joinDate: '2026-09-12',
      status: 'Aktif',
      sessionQuota: 8,
      sessionUsed: 7,
    },
    {
      id: 'mbr_seed_3',
      memberCode: 'BA-2026-003',
      fullName: 'Daffa Alfarizi Rahman',
      nickname: 'Daffa',
      birthYear: 2015,
      gender: 'Putra',
      programLevel: 'Lanjutan',
      groupName: 'Lanjutan Teknik',
      coachName: 'Coach Hendra Gunawan',
      joinDate: '2025-11-18',
      status: 'Aktif',
      sessionQuota: 12,
      sessionUsed: 8,
    },
    {
      id: 'mbr_seed_4',
      memberCode: 'BA-2026-004',
      fullName: 'Kirana Dewi Larasati',
      nickname: 'Kirana',
      birthYear: 2013,
      gender: 'Putri',
      programLevel: 'Pra-Atlet',
      groupName: 'Pra-Atlet KU III',
      coachName: 'Coach Bambang Triyono',
      joinDate: '2024-06-03',
      status: 'Aktif',
      sessionQuota: 0,
      sessionUsed: 0,
    },
    {
      id: 'mbr_seed_5',
      memberCode: 'BA-2026-005',
      fullName: 'Alvino Mahendra Kusuma',
      nickname: 'Vino',
      birthYear: 2011,
      gender: 'Putra',
      programLevel: 'Atlet',
      groupName: 'Skuad Atlet Utama',
      coachName: 'Coach Bambang Triyono',
      joinDate: '2023-01-14',
      status: 'Aktif',
      sessionQuota: 0,
      sessionUsed: 0,
    },
    {
      id: 'mbr_seed_6',
      memberCode: 'BA-2026-006',
      fullName: 'Alya Salsabila Hakim',
      nickname: 'Alya',
      birthYear: 2010,
      gender: 'Putri',
      programLevel: 'Atlet',
      groupName: 'Skuad Atlet Utama',
      coachName: 'Coach Bambang Triyono',
      joinDate: '2022-08-20',
      status: 'Aktif',
      sessionQuota: 0,
      sessionUsed: 0,
    },
  ];

  for (const m of sampleMembers) {
    batch1.set(doc(db, 'members', m.id), {
      ...m,
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleCoaches = [
    {
      id: 'cch_seed_1',
      name: 'Coach Bambang Triyono',
      role: 'Pelatih Kepala (Head Coach)',
      license: 'Lisensi Pelatih Renang Nasional (PB PRSI)',
      specialization: 'Program Atlet, Gaya Bebas & Sprint',
      experienceYears: 9,
      bio: 'Memimpin pembinaan jangka panjang atlet Bina Aquatik SC menuju kejuaraan provinsi dan nasional.',
    },
    {
      id: 'cch_seed_2',
      name: 'Coach Hendra Gunawan',
      role: 'Pelatih Teknik & Pra-Atlet',
      license: 'Lisensi Pelatih Level Daerah (PRSI)',
      specialization: 'Gaya Dada, Kupu-Kupu & Turn',
      experienceYears: 6,
      bio: 'Fokus pada transisi teknik kelas Lanjutan menuju kesiapan kompetisi kelompok umur.',
    },
    {
      id: 'cch_seed_3',
      name: 'Coach Rina Sari',
      role: 'Pelatih Kelas Pemula & Anak',
      license: 'Sertifikasi Water Safety & Learn-to-Swim',
      specialization: 'Pengenalan Air, Keseimbangan & Gaya Dasar',
      experienceYears: 5,
      bio: 'Mendampingi anak-anak belajar berenang secara aman, menyenangkan, dan terukur per pertemuan.',
    },
  ];

  for (const c of sampleCoaches) {
    batch1.set(doc(db, 'coaches', c.id), {
      ...c,
      visibility: 'public',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch1.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed_1');
  }

  // Batch 2: PB Records, Attendance, Evaluations
  const batch2 = writeBatch(db);
  const samplePbs = [
    {
      id: 'pb_seed_1',
      memberId: 'mbr_seed_5',
      memberCode: 'BA-2026-005',
      memberName: 'Alvino Mahendra Kusuma',
      programLevel: 'Atlet',
      stroke: 'Bebas',
      distance: 50,
      eventName: '50m Gaya Bebas',
      course: 'LCM (50m)',
      timeStr: '00:26.45',
      timeMs: 26450,
      isOfficialPB: true,
      meetName: 'Kejurda Renang 2026',
      meetDate: '2026-11-14',
      notes: 'Rekor PB baru, turun 0.65 detik dari bulan Agustus.',
    },
    {
      id: 'pb_seed_2',
      memberId: 'mbr_seed_5',
      memberCode: 'BA-2026-005',
      memberName: 'Alvino Mahendra Kusuma',
      programLevel: 'Atlet',
      stroke: 'Bebas',
      distance: 50,
      eventName: '50m Gaya Bebas',
      course: 'LCM (50m)',
      timeStr: '00:27.10',
      timeMs: 27100,
      isOfficialPB: false,
      meetName: 'Invitasi Walikota Cup 2026',
      meetDate: '2026-08-22',
      notes: 'Start sangat baik, finish sedikit lambat.',
    },
    {
      id: 'pb_seed_3',
      memberId: 'mbr_seed_5',
      memberCode: 'BA-2026-005',
      memberName: 'Alvino Mahendra Kusuma',
      programLevel: 'Atlet',
      stroke: 'Bebas',
      distance: 100,
      eventName: '100m Gaya Bebas',
      course: 'LCM (50m)',
      timeStr: '00:57.82',
      timeMs: 57820,
      isOfficialPB: true,
      meetName: 'Kejurda Renang 2026',
      meetDate: '2026-11-15',
      notes: 'Split 50m pertama 27.60.',
    },
    {
      id: 'pb_seed_4',
      memberId: 'mbr_seed_6',
      memberCode: 'BA-2026-006',
      memberName: 'Alya Salsabila Hakim',
      programLevel: 'Atlet',
      stroke: 'Dada',
      distance: 100,
      eventName: '100m Gaya Dada',
      course: 'LCM (50m)',
      timeStr: '01:18.40',
      timeMs: 78400,
      isOfficialPB: true,
      meetName: 'Kejurda Renang 2026',
      meetDate: '2026-11-14',
      notes: 'Medali Perak KU I Putri.',
    },
    {
      id: 'pb_seed_5',
      memberId: 'mbr_seed_4',
      memberCode: 'BA-2026-004',
      memberName: 'Kirana Dewi Larasati',
      programLevel: 'Pra-Atlet',
      stroke: 'Punggung',
      distance: 50,
      eventName: '50m Gaya Punggung',
      course: 'SCM (25m)',
      timeStr: '00:35.90',
      timeMs: 35900,
      isOfficialPB: true,
      meetName: 'Time Trial Internal Bina Aquatik',
      meetDate: '2026-12-06',
      notes: 'Flip turn sudah jauh lebih rapat.',
    },
    {
      id: 'pb_seed_6',
      memberId: 'mbr_seed_3',
      memberCode: 'BA-2026-003',
      memberName: 'Daffa Alfarizi Rahman',
      programLevel: 'Lanjutan',
      stroke: 'Bebas',
      distance: 50,
      eventName: '50m Gaya Bebas',
      course: 'SCM (25m)',
      timeStr: '00:41.20',
      timeMs: 41200,
      isOfficialPB: true,
      meetName: 'Time Trial Internal Bina Aquatik',
      meetDate: '2026-12-06',
      notes: 'Napas samping kanan sudah konsisten.',
    },
  ];

  for (const p of samplePbs) {
    batch2.set(doc(db, 'pb_records', p.id), {
      ...p,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
  }

  const sampleAtt = [
    {
      id: 'att_seed_1',
      memberId: 'mbr_seed_1',
      memberCode: 'BA-2026-001',
      memberName: 'Raka Pratama Wijaya',
      programLevel: 'Pemula',
      sessionNumber: 4,
      totalSessions: 8,
      sessionDate: '2026-12-06',
      status: 'Hadir',
      materialCovered: 'Koordinasi Tangan & Napas Gaya Bebas',
      coachName: 'Coach Rina Sari',
      notes: 'Sudah berani mengambil napas miring dengan bantuan papan.',
    },
    {
      id: 'att_seed_2',
      memberId: 'mbr_seed_1',
      memberCode: 'BA-2026-001',
      memberName: 'Raka Pratama Wijaya',
      programLevel: 'Pemula',
      sessionNumber: 5,
      totalSessions: 8,
      sessionDate: '2026-12-13',
      status: 'Hadir',
      materialCovered: 'Pengenalan Gaya Punggung & Luncur Terlentang',
      coachName: 'Coach Rina Sari',
      notes: 'Posisi badan mulai stabil, tidak tegang di air.',
    },
    {
      id: 'att_seed_3',
      memberId: 'mbr_seed_1',
      memberCode: 'BA-2026-001',
      memberName: 'Raka Pratama Wijaya',
      programLevel: 'Pemula',
      sessionNumber: 6,
      totalSessions: 8,
      sessionDate: '2026-12-19',
      status: 'Hadir',
      materialCovered: 'Dasar Kaki Gaya Dada (Breaststroke Kick)',
      coachName: 'Coach Rina Sari',
      notes: 'Sisa 2 pertemuan sebelum evaluasi akhir paket.',
    },
    {
      id: 'att_seed_4',
      memberId: 'mbr_seed_2',
      memberCode: 'BA-2026-002',
      memberName: 'Nadia Azzahra Putri',
      programLevel: 'Pemula',
      sessionNumber: 7,
      totalSessions: 8,
      sessionDate: '2026-12-19',
      status: 'Hadir',
      materialCovered: 'Koordinasi Renang 25m Tanpa Berhenti',
      coachName: 'Coach Rina Sari',
      notes: 'Berhasil menyelesaikan 25m pertama! Sisa 1 pertemuan paket.',
    },
  ];

  for (const a of sampleAtt) {
    batch2.set(doc(db, 'attendance', a.id), {
      ...a,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
  }

  batch2.set(doc(db, 'evaluations', 'evl_seed_1'), {
    memberId: 'mbr_seed_1',
    memberCode: 'BA-2026-001',
    memberName: 'Raka Pratama Wijaya',
    programLevel: 'Pemula',
    period: 'Evaluasi Paket Q4 2026',
    techniqueScore: 76,
    enduranceScore: 72,
    breathingScore: 80,
    disciplineScore: 92,
    startTurnScore: 68,
    recommendation: 'Lanjutkan Level Saat Ini',
    coachNotes: 'Raka sangat antusias dan cepat beradaptasi. Target 2 pertemuan berikutnya menyelesaikan 25m gaya bebas stabil.',
    coachName: 'Coach Rina Sari',
    evaluatedDate: '2026-12-19',
    visibility: 'public',
    createdAt: serverTimestamp(),
  });

  batch2.set(doc(db, 'evaluations', 'evl_seed_2'), {
    memberId: 'mbr_seed_2',
    memberCode: 'BA-2026-002',
    memberName: 'Nadia Azzahra Putri',
    programLevel: 'Pemula',
    period: 'Evaluasi Paket Q4 2026',
    techniqueScore: 86,
    enduranceScore: 82,
    breathingScore: 88,
    disciplineScore: 95,
    startTurnScore: 78,
    recommendation: 'Siap Naik Kelas',
    coachNotes: 'Luar biasa! Sudah mampu berenang 25m gaya bebas dengan ritme napas stabil. Direkomendasikan naik ke kelas Lanjutan.',
    coachName: 'Coach Rina Sari',
    evaluatedDate: '2026-12-19',
    visibility: 'public',
    createdAt: serverTimestamp(),
  });

  try {
    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed_2');
  }

  // Batch 3: Schedules, Events, Announcements, Invoices
  const batch3 = writeBatch(db);
  const sampleSchedules = [
    {
      id: 'sch_seed_1',
      title: 'Kelas Pemula Dasar (Pagi)',
      programLevel: 'Pemula',
      dayOfWeek: 'Sabtu & Minggu',
      startTime: '08:00',
      endTime: '09:30',
      poolLocation: 'Kolam Tirta Kencana (Dangkal)',
      laneInfo: 'Lintasan 1–2',
      coachName: 'Coach Rina Sari',
    },
    {
      id: 'sch_seed_2',
      title: 'Kelas Lanjutan Teknik',
      programLevel: 'Lanjutan',
      dayOfWeek: 'Selasa, Kamis & Sabtu',
      startTime: '15:30',
      endTime: '17:00',
      poolLocation: 'Kolam Tirta Kencana (25m)',
      laneInfo: 'Lintasan 3–4',
      coachName: 'Coach Hendra Gunawan',
    },
    {
      id: 'sch_seed_3',
      title: 'Latihan Pra-Atlet Kelompok Umur',
      programLevel: 'Pra-Atlet',
      dayOfWeek: 'Senin, Rabu & Jumat',
      startTime: '15:30',
      endTime: '17:30',
      poolLocation: 'Kolam Tirta Kencana (50m)',
      laneInfo: 'Lintasan 5–6',
      coachName: 'Coach Bambang Triyono',
    },
    {
      id: 'sch_seed_4',
      title: 'Program Skuad Atlet Utama',
      programLevel: 'Atlet',
      dayOfWeek: 'Senin – Sabtu',
      startTime: '05:30',
      endTime: '07:30',
      poolLocation: 'Kolam Tirta Kencana (50m)',
      laneInfo: 'Lintasan 6–8',
      coachName: 'Coach Bambang Triyono',
    },
  ];
  for (const s of sampleSchedules) {
    batch3.set(doc(db, 'schedules', s.id), {
      ...s,
      visibility: 'public',
      updatedAt: serverTimestamp(),
    });
  }

  const sampleEvents = [
    {
      id: 'evt_seed_1',
      title: 'Time Trial Awal Tahun Bina Aquatik SC',
      organizer: 'Internal Bina Aquatik SC',
      location: 'Kolam Renang Tirta Kencana',
      eventDate: '2027-01-17',
      registrationDeadline: '2027-01-10',
      course: 'SCM (25m)',
      status: 'Buka Pendaftaran',
      entryFee: 75000,
      categories: ['25m Bebas Pemula', '50m Bebas', '50m Dada', '50m Punggung', '100m Bebas'],
      notes: 'Wajib diikuti seluruh perenang kelas Lanjutan, Pra-Atlet, dan Atlet untuk pembaruan catatan PB resmi klub.',
    },
    {
      id: 'evt_seed_2',
      title: 'Invitasi Renang Antar Klub Nusantara 2027',
      organizer: 'Pengprov PRSI',
      location: 'Gelanggang Renang Aquatic Arena',
      eventDate: '2027-02-21',
      registrationDeadline: '2027-02-05',
      course: 'LCM (50m)',
      status: 'Segera',
      entryFee: 150000,
      categories: ['50m Bebas', '100m Bebas', '200m Bebas', '100m Dada', '50m Kupu-Kupu', '200m IM'],
      notes: 'Seleksi kontingen Bina Aquatik SC berdasarkan limit PB Time Trial Januari.',
    },
  ];
  for (const e of sampleEvents) {
    batch3.set(doc(db, 'events', e.id), {
      ...e,
      visibility: 'public',
      updatedAt: serverTimestamp(),
    });
  }

  const sampleAnnouncements = [
    {
      id: 'ann_seed_1',
      title: 'Jadwal Time Trial & Pembaruan PB Januari 2027',
      category: 'Kejuaraan',
      content:
        'Kepada seluruh orang tua dan atlet Bina Aquatik SC, Time Trial internal akan dilaksanakan pada 17 Januari 2027 pukul 07.00 WIB. Pendaftaran dibuka online melalui menu Portal Orang Tua paling lambat 10 Januari 2027.',
      authorName: 'Coach Bambang Triyono',
      isPinned: true,
      targetLevel: 'Semua Level',
      publishedDate: '2026-12-20',
    },
    {
      id: 'ann_seed_2',
      title: 'Pengingat Kuota Pertemuan Kelas Pemula',
      category: 'Administrasi',
      content:
        'Mohon orang tua kelas Pemula memantau sisa pertemuan anak di Portal Orang Tua. Bagi yang tersisa 1–2 pertemuan, perpanjangan paket 8x sesi dapat dilakukan agar jadwal latihan tidak terputus.',
      authorName: 'Admin Bina Aquatik',
      isPinned: false,
      targetLevel: 'Pemula',
      publishedDate: '2026-12-18',
    },
  ];
  for (const ann of sampleAnnouncements) {
    batch3.set(doc(db, 'announcements', ann.id), {
      ...ann,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
  }

  batch3.set(doc(db, 'invoices', 'inv_seed_1'), {
    invoiceNumber: 'INV-BA-202612-001',
    memberId: 'mbr_seed_1',
    memberCode: 'BA-2026-001',
    memberName: 'Raka Pratama Wijaya',
    programLevel: 'Pemula',
    parentUserId: '',
    parentEmail: '',
    title: 'Paket 8x Pertemuan Kelas Pemula',
    category: 'Paket Pertemuan',
    period: 'Desember 2026',
    amount: 450000,
    dueDate: '2026-12-28',
    status: 'Belum Bayar',
    paymentMethod: '',
    paidDate: '',
    notes: 'Perpanjangan paket berikutnya setelah pertemuan ke-8.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch3.set(doc(db, 'invoices', 'inv_seed_2'), {
    invoiceNumber: 'INV-BA-202612-002',
    memberId: 'mbr_seed_5',
    memberCode: 'BA-2026-005',
    memberName: 'Alvino Mahendra Kusuma',
    programLevel: 'Atlet',
    parentUserId: '',
    parentEmail: '',
    title: 'SPP Bulanan Skuad Atlet Utama',
    category: 'SPP Bulanan',
    period: 'Desember 2026',
    amount: 550000,
    dueDate: '2026-12-10',
    status: 'Lunas',
    paymentMethod: 'Transfer BCA',
    paidDate: '2026-12-08',
    notes: 'Terima kasih, pembayaran terverifikasi.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch3.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed_3');
  }
}
