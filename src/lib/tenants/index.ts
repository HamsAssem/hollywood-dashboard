// Single-tenant build — this app serves only Hollywood Clinics.
// (The multi-tenant registry/resolver lives in the DASHBOARD-FORGE template.)
export { hollywoodClinics } from './hollywood-clinics'
export { hollywoodClinics as tenant } from './hollywood-clinics'
