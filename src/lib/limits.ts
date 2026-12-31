/** The free allowances the app lives inside. Modal prices are their sandbox list prices (Dec 2026). */
export const MODAL_PER_SECOND = 32 * 0.00003942 + 48 * 0.00000667; // one render machine: 32 cores, 48 GiB
export const MODAL_CREDIT = 30;
/** New cloud renders stop here, so a month can never turn into a bill. */
export const MODAL_STOP = 27;
export const SUPABASE_DB = 500_000_000;
export const SUPABASE_FILES = 1_000_000_000;

export type Usage = { db: number; storage: number; seconds: number; renders: number };
