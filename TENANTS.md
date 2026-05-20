# How tenants work

This dashboard is configuration-driven. Everything brand- and data-source-specific lives in a `TenantConfig` object. Swapping the active tenant rebrands the dashboard and re-sources its data — no code changes needed.

## Routes

| Path         | What it does                                                            |
| ------------ | ----------------------------------------------------------------------- |
| `/`          | Marketing landing page with a Get Started button                        |
| `/onboard`   | 4-step wizard that builds a `TenantConfig` and outputs a TypeScript file |
| `/dashboard` | The actual command center for the currently-active tenant               |

## File map

```
src/lib/
  tenant-config.ts          # TenantConfig type + active tenant export
  tenants/
    hollywood-clinics.ts    # Tenant #1 (default — Supabase backend)
    smile-dental.ts         # Example tenant (REST backend, different palette)
    index.ts                # convenience re-exports
  connectors/
    appointments.ts                # canonical Appointment type + factory
    appointments-supabase.ts       # Supabase adapter
    appointments-rest.ts           # generic REST adapter
    appointments-mock.ts           # mock data adapter

src/app/
  page.tsx                  # Landing
  dashboard/page.tsx        # The dashboard
  onboard/page.tsx          # Wizard
  api/tenants/onboard/      # Wizard submit endpoint (Phase 3 will persist)

supabase_tenants_table.sql  # Future tenants table schema
```

## How a customer onboards (Phase 2 — current)

1. Visit `/onboard`
2. Step through the wizard:
   - **Step 1 — Company:** name, slug, tagline, timezone, currency
   - **Step 2 — Brand colors:** 5 colors + wordmark font, with a live preview of the header on the right
   - **Step 3 — Tabs:** check which of Campaigns / Inbox / Appointments to enable
   - **Step 4 — Connectors:** for each enabled tab, pick REST API (with base URL, list path, optional bearer token) or Mock data
   - **Step 5 — Review:** generated TypeScript file shown with Copy and Download buttons
3. Save the file to `src/lib/tenants/<slug>.ts`
4. Edit `src/lib/tenant-config.ts` to import and export your new tenant:

   ```ts
   // before
   import { hollywoodClinics } from './tenants/hollywood-clinics'
   export const tenant: TenantConfig = hollywoodClinics

   // after
   import { mycompany } from './tenants/mycompany'
   export const tenant: TenantConfig = mycompany
   ```

5. Restart `npm run dev` — the dashboard rebrands.

Wizard state persists in `localStorage` between visits, so customers can pick up where they left off.

## Canonical fields the dashboard expects

For appointments (the most generic tab):

| Canonical          | Example REST source field |
| ------------------ | ------------------------- |
| `id`               | `booking_id`              |
| `reference`        | `booking_ref`             |
| `customer_name`    | `patient_full_name`       |
| `customer_phone`   | `patient_phone`           |
| `status`           | `booking_status`          |
| `appointment_date` | `scheduled_for_date`      |
| `appointment_time` | `scheduled_for_time`      |
| `branch`           | `clinic_name`             |
| `created_at`       | `created_at`              |

Valid `status` values: `confirmed`, `date_selected`, `time_selected`, `completed`, `delivered` (→ "Attended"), `canceled`, `paid`, `fulfilled` (→ "Checked Out").

## REST adapter contract

The REST connector calls:

```
GET   {baseUrl}{listPath}?page=&per_page=&status=&q=&date_from=&date_to=
PATCH {baseUrl}{updatePath}   ({id} in the path is replaced)
```

Expected list response:

```json
{
  "data": [ /* rows with the field names you configured */ ],
  "total": 123,
  "status_counts": { "confirmed": 40, "completed": 30 }
}
```

`total` and `status_counts` are optional — if missing, the dashboard falls back to counting what it received.

## Phase 3 — multi-tenant runtime routing (not yet built)

The wizard already POSTs to `/api/tenants/onboard`. When you're ready:

1. Run `supabase_tenants_table.sql` against your Supabase project to create the `tenants` table.
2. Uncomment the Supabase insert in `src/app/api/tenants/onboard/route.ts`.
3. Replace the static singleton in `src/lib/tenant-config.ts` with a per-request resolver that reads the tenant by slug from a URL parameter (e.g. `/[slug]/dashboard`).
4. Migrate components from `import { tenant }` → reading from a `TenantProvider` React context.

After Phase 3, a customer can submit the wizard and land directly on `/<their-slug>/dashboard` — no manual file copy.
