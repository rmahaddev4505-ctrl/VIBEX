# Vibex Firestore Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Strict User Ownership & PII Isolation**: `/users/{userId}` stores `email`, `displayName`, and `photoURL`. Only the verified owner (`request.auth.uid == userId` with `request.auth.token.email_verified == true` on writes) may `get`, `create`, or `update` their own profile. Blanket `list` on `/users` is forbidden (`allow list: if false`).
2. **Master Gate Parent Existence**: No session (`/users/{userId}/sessions/{sessionId}`) or custom RAG note (`/users/{userId}/ragDocs/{docId}`) may be created or updated unless the parent `/users/{userId}` document exists and belongs to `request.auth.uid`.
3. **100-Phone Access Pass Capacity & Atomicity**:
   - `/accessPasses/{passCode}` enforces `maxDevices` between `1` and `100` and `activeDevices` between `0` and `maxDevices`.
   - Enrolling a new phone at `/accessPasses/{passCode}/devices/{deviceId}` requires the parent pass to exist and have `status == 'active'`, requires `slotNumber <= maxDevices`, and uses `getAfter(...)` to enforce atomic increment of `activeDevices` by `+1` in the same batch.
   - Revoking a phone slot by the pass owner/admin uses `getAfter(...)` to keep `activeDevices` synchronized (or decremented by `1`).
4. **Path Variable Hardening**: Every single-document `get`, `create`, `update`, and `delete` enforces `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars) on `{userId}`, `{sessionId}`, `{docId}`, `{passCode}`, and `{deviceId}`.
5. **Strict Keys & No Shadow Fields**: Every `create` enforces `hasAll(...) && hasOnly(...)`; every `update` enforces `isValid[Entity](incoming())` plus action-based `incoming().diff(existing()).affectedKeys().hasOnly([...])`.
6. **Immutable Identity & Temporal Integrity**: `uid`, `id`, `ownerId`, `code`, `passCode`, `deviceId`, `userId`, `slotNumber`, and `createdAt` cannot change after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
7. **Bounded Arrays & Strings**: Every string has an explicit `.size()` bound matching `firebase-blueprint.json`; `messages` is bounded to `<= 80` elements and validates the first element structure when non-empty.
8. **Secure List Queries**: `allow list` on subcollections explicitly validates `resource.data.ownerId == request.auth.uid` or pass ownership / `resource.data.userId == request.auth.uid` (no client trust delegation).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Be Rejected)
1. **Unauthenticated Profile Read**: `GET /users/uid_alice` with `auth = null` -> `PERMISSION_DENIED`.
2. **Cross-User PII Read**: `GET /users/uid_alice` as `uid_bob` -> `PERMISSION_DENIED`.
3. **Blanket Users List Scrape**: `LIST /users` as `uid_alice` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: `CREATE /users/uid_alice` with `email_verified = false` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Profile**: `CREATE /users/uid_alice` with ghost field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Spoofed Owner on Session Create**: `CREATE /users/uid_alice/sessions/sess-1` with `ownerId: "uid_bob"` -> `PERMISSION_DENIED`.
7. **Orphaned Session Without Parent User**: `CREATE /users/uid_alice/sessions/sess-1` when `/users/uid_alice` does not exist -> `PERMISSION_DENIED`.
8. **ID Poisoning**: `CREATE /users/uid_alice/sessions/bad$id/..` (invalid chars or >128 chars) -> `PERMISSION_DENIED`.
9. **Client-Forged Timestamp**: `CREATE /users/uid_alice/sessions/sess-1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immortal Field Mutation**: `UPDATE /users/uid_alice/sessions/sess-1` modifying `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
11. **Oversized Array / String DoW Attack**: `CREATE /users/uid_alice/sessions/sess-1` with `messages.size() == 81` or `title.size() == 500` -> `PERMISSION_DENIED`.
12. **Value Poisoning & 100-Phone Limit Bypass**: `CREATE /accessPasses/PASS100` with `maxDevices: 101`, or enrolling a device without atomically incrementing `activeDevices` (`getAfter`), or enrolling when `status == 'paused'` -> `PERMISSION_DENIED`.
