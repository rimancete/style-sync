# Progress tracking

## 🎯 Backend Implementation Phases

### Phase 1 (Foundation) Completion Checklist
- [x] Database schema implemented
- [x] Health endpoints working
- [x] Swagger documentation setup
- [x] Development environment configured


### Phase 2 (Core Modules) Completion Checklist
- [X] Customer-scoped
- [X] Authentication module (JWT)
    - [X] Customer-Linked Registration
    - [X] Two-step registration flow with HTTP 428
    - [X] Login with customer associations
    - [X] Refresh token support
- [X] Branch management

### Phase 3 (Business Logic)
- [X] Professional management
- [X] Service catalog ✅ COMPLETE (November 2025)
- [X] **Booking system** ✅ COMPLETE (December 2025)
    - [X] CRUD operations (create, read, update, cancel)
    - [X] Availability checking with timezone-aware time slot generation
    - [X] Auto-assignment for "any professional" bookings
    - [X] Dual endpoint pattern (Admin + Customer-scoped)
    - [X] **Token-based confirmation flow** (PENDING → CONFIRMED)
    - [X] **Timezone support** (branch-specific IANA timezones)
    - [X] **Race condition prevention** (double-check at confirmation)
    - [X] **User conflict prevention** (no overlapping bookings)
    - [X] Professional schedule management (time slots, breaks)
    - [X] Branch operating hours configuration
    - [X] **Contract tests** (4 test suites, all endpoints covered)

### Client bookings home (Issue #25)
- [X] Salon `DELETE /api/salon/:slug/bookings/:id` cancels only the caller's future PENDING or CONFIRMED booking (404 otherwise, 409 when it cannot be cancelled)
- [X] Admin `DELETE /api/bookings/:id` stays unrestricted
- [X] Booking responses include additive IANA `branchTimezone`

### Booking schedule validation (Issue #22)
- [X] Create, reschedule, and auto-assign use one slot evaluator (branch hours, professional hours, break, duration, conflict)
- [X] Closed day or outside branch hours → 400. Professional off, on break, or overlapping → 409
- [X] `GET /api/salon/:slug/availability` 404s for an unknown or inactive slug and for a branch from another salon
- [X] Salon branch responses include IANA `timezone`
- [X] Existing rows are not revalidated. Status-only updates skip the schedule check. Messages stay English

### Tenant context & branding (Issue #19)
- [X] Customer light palette gains foreground, surface, border and muted tokens; dark palette added as `dark*` columns (migration `add_theme_palettes_to_customer`)
- [X] Branding response exposes `theme.light` and `theme.dark`; config DTOs validate hex colors (422)
- [X] `POST /api/salon/:customerSlug/auth/login` for linked CLIENTs (401 / 403 / 404)
- [X] `POST /api/auth/login` rejects CLIENT with 403
- [X] `customers[].logoUrl` in auth and `my-customers` responses resolved to absolute URLs
- [X] Seed: Acme gold/cream and Elite pink palettes, logos and favicons copied from `prisma/seed-assets/`; `admin@stylesync.com` → Acme + Elite, `staff@stylesync.com` → Acme
- [X] Contract tests for salon login, neutral login and both palettes

### Phase 4 (Advanced Business Features)
- [ ] Enhanced booking features
    - [ ] Buffer times between appointments
    - [ ] Property-based tests for complex scenarios
    - [ ] Email notification service integration
    - [ ] Booking reminder system

### Pending
- Appointment management workflows
- Suggestion: Analytics endpoints (service performance metrics, booking counts)

## Known Issues
- None currently