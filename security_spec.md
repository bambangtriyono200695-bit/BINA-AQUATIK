# Security Specification — Bina Aquatik SC

## 1. Data Invariants
1. **PII Isolation**: No phone number, email address, home address, or medical note may exist on public athletic records (`/members`, `/pb_records`, `/attendance`, `/evaluations`, `/schedules`, `/events`, `/announcements`, `/coaches`). All parent contact PII lives exclusively in `/members/{memberId}/private/{docId}`.
2. **Role Integrity**: Only the bootstrapped verified admin (`bambangtriyono200695@gmail.com`) or a UID present in `/admins/{uid}` holds admin/coach write privileges. Users cannot self-assign `role: 'admin'` or `role: 'pelatih'` in `/users/{uid}`.
3. **Referential Integrity**: `/pb_records`, `/attendance`, `/evaluations`, `/invoices`, and `/members/{id}/private/{docId}` must reference an existing `/members/{memberId}` document on creation.
4. **Immutable Ownership & Timestamps**: `createdAt`, `ownerId`, and `memberId` cannot be altered after creation. `createdAt` and `updatedAt` must match `request.time`.
5. **Bounded Arrays & Strings**: Every string enforces a `.size()` limit; `categories` on events is capped at `<= 15` items.
6. **Terminal State Protection on Invoices**: Once an invoice reaches `Lunas`, non-admin users cannot alter it. Parents can only transition their own invoice from `Belum Bayar` -> `Menunggu Verifikasi` updating only `status`, `paymentMethod`, `notes`, and `updatedAt`.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated create on `/members/m1` -> DENIED
2. Non-admin verified parent creating `/members/m1` -> DENIED
3. Self-escalation creating `/users/{uid}` with `role: "admin"` -> DENIED
4. Shadow field injection on `/registrations/r1` adding `approvedBy: "spoof"` -> DENIED
5. Spoofed admin email with `email_verified: false` reading `/invoices/inv1` -> DENIED
6. Parent A reading Parent B's `/members/m1/private/contact` -> DENIED
7. Parent A altering invoice `amount` from `350000` to `1000` while confirming payment -> DENIED
8. Parent A flipping invoice status from `Lunas` back to `Belum Bayar` -> DENIED
9. Creating `/pb_records/pb1` referencing non-existent `memberId: "ghost_999"` -> DENIED
10. ID Poisoning with 200-char document ID on `/pb_records/{longId}` -> DENIED
11. Backdated client timestamp `createdAt: "2020-01-01T00:00:00Z"` on `/registrations/r1` -> DENIED
12. Value poisoning on `/events/e1` with `categories` array of 50 elements -> DENIED
