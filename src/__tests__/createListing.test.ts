import { describe, it, expect, vi, beforeEach } from 'vitest';

const db: {
    inserted: any; updated: any; notes: any[]; failInsert: boolean; duplicate: boolean; existing: any;
} = { inserted: null, updated: null, notes: [], failInsert: false, duplicate: false, existing: null };
let currentUser: { id: string } | null = null;
let mayWrite = true;

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        from: (name: string) => {
            if (name === 'auction_winner_notes') {
                return { insert: async (row: any) => { db.notes.push(row); return { error: null }; } };
            }
            return {
                insert: (row: any) => {
                    db.inserted = row;
                    return {
                        select: () => ({
                            single: async () => {
                                if (db.duplicate) {
                                    return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "auctions_pkey"' } };
                                }
                                if (db.failInsert) return { data: null, error: { message: 'db down' } };
                                return { data: { id: row.id ?? 'a1', ...row }, error: null };
                            },
                        }),
                    };
                },
                update: (row: any) => {
                    db.updated = row;
                    const eq2 = { select: () => ({ single: async () => ({ data: db.existing, error: null }) }) };
                    return { eq: () => ({ eq: () => eq2 }) };
                },
            };
        },
    }),
}));
vi.mock('@/lib/supabase/server', () => ({
    createClient: async () => ({ auth: { getUser: async () => ({ data: { user: currentUser } }) } }),
}));
vi.mock('@/lib/phoneRequirement', () => ({
    userMayWrite: async () => mayWrite,
    PHONE_REQUIRED_MESSAGE: 'Add your phone number to your account to continue.',
}));

import { createListingAction } from '@/app/actions/createListing';
import { ITEM_CATEGORIES, GHANA_REGIONS, getLocationsForRegion } from '@/lib/constants';

const brand = ITEM_CATEGORIES[0];
const region = GHANA_REGIONS[0];
const area = getLocationsForRegion(region)[0];
const baseForm = {
    title: 'Apple iPhone 13 Pro Max',
    description: '',
    brand, model: 'iPhone 13 Pro Max', storage_gb: 256,
    condition: 'good', starting_price: 5000, min_increment: 5,
    duration_hours: 0, duration_minutes: 0,
    listing_city: region, meetup_area: area,
    delivery_available: true, inspection_available: true, winner_note: '',
};
const specs = { storage: '', battery: '', sim: '', lock: '', faults: '' };

beforeEach(() => {
    db.inserted = null; db.updated = null; db.notes = [];
    db.failInsert = false; db.duplicate = false; db.existing = null;
    currentUser = { id: 'u1' }; mayWrite = true;
});

describe('createListingAction', () => {
    it('rejects when the account has no phone number, before any insert', async () => {
        mayWrite = false;
        const r = await createListingAction({ form: baseForm, specs, isPermanent: true });
        expect(r.success).toBe(false);
        expect(r.error).toMatch(/phone number/);
        expect(db.inserted).toBeNull();
    });
    it('rejects logged-out and invalid payloads', async () => {
        currentUser = null;
        expect((await createListingAction({ form: baseForm, specs, isPermanent: true })).error).toBe('Not authenticated');
        currentUser = { id: 'u1' };
        const r = await createListingAction({ form: { ...baseForm, title: 'no' }, specs, isPermanent: true });
        expect(r.success).toBe(false);
        expect(db.inserted).toBeNull();
    });
    it('inserts a permanent listing owned by the caller', async () => {
        const r = await createListingAction({ form: baseForm, specs, isPermanent: true });
        expect(r).toEqual({ success: true, auctionId: 'a1' });
        expect(db.inserted).toMatchObject({
            seller_id: 'u1', title: 'Apple iPhone 13 Pro Max',
            ends_at: '2099-12-31T23:59:59.000Z', current_price: 5000, allow_buy_now: false,
        });
    });
    it('computes ends_at from duration for timed auctions and keeps buy-now retired', async () => {
        const r = await createListingAction({ form: { ...baseForm, duration_hours: 24 }, specs, isPermanent: false });
        expect(r.success).toBe(true);
        expect(db.inserted.allow_buy_now).toBe(false);
        expect(new Date(db.inserted.ends_at).getTime()).toBeGreaterThan(Date.now() + 23 * 3600 * 1000);
    });
    it('rejects a timed auction with zero duration', async () => {
        const r = await createListingAction({ form: baseForm, specs, isPermanent: false });
        expect(r.success).toBe(false);
        expect(r.error).toMatch(/duration/);
    });
    it('saves vehicle spec fields for vehicle listings and nulls phone fields', async () => {
        const vehicleForm = { ...baseForm, brand: 'Vehicles', model: 'Toyota Corolla', storage_gb: undefined };
        const vehicleSpecs = { storage: '', battery: '', sim: '', lock: '', faults: '', year: '2016', mileage: '85000', transmission: 'automatic', fuel: 'petrol' };
        const r = await createListingAction({ form: vehicleForm, specs: vehicleSpecs, isPermanent: true });
        expect(r.success).toBe(true);
        expect(db.inserted).toMatchObject({
            vehicle_year: 2016, vehicle_mileage_km: 85000, vehicle_transmission: 'automatic', vehicle_fuel: 'petrol',
            storage_gb: null, battery_health: null, sim_type: null, network_lock: null,
        });
    });
    it('rejects invalid vehicle specs on the server before insert', async () => {
        for (const invalid of [{ year: '0' }, { mileage: '-1' }, { mileage: '1.5' }, { transmission: 'robot' }, { fuel: 'unknown' }]) {
            db.inserted = null;
            const r = await createListingAction({ form: { ...baseForm, brand: 'Vehicles' }, specs: { ...specs, ...invalid }, isPermanent: true });
            expect(r.success).toBe(false);
            expect(db.inserted).toBeNull();
        }
    });
    it('nulls vehicle fields for phone listings', async () => {
        const r = await createListingAction({ form: baseForm, specs: { ...specs, year: '2016', mileage: '100', transmission: 'automatic', fuel: 'petrol' }, isPermanent: true });
        expect(r.success).toBe(true);
        expect(db.inserted).toMatchObject({ vehicle_year: null, vehicle_mileage_km: null, vehicle_transmission: null, vehicle_fuel: null });
    });
    it('surfaces insert failures', async () => {
        db.failInsert = true;
        const r = await createListingAction({ form: baseForm, specs, isPermanent: true });
        expect(r).toEqual({ success: false, error: 'db down' });
    });
    it('creates the listing under the id the form chose, so a retry cannot duplicate it', async () => {
        const listingId = '3f1c9a2e-0b7d-4c58-9a11-5d6e7f8a9b0c';
        const r = await createListingAction({ form: baseForm, specs, isPermanent: true, listingId });
        expect(r).toEqual({ success: true, auctionId: listingId });
        expect(db.inserted.id).toBe(listingId);
    });
    it('ignores a listing id that is not a uuid', async () => {
        const r = await createListingAction({ form: baseForm, specs, isPermanent: true, listingId: 'not-a-uuid' });
        expect(r.success).toBe(true);
        expect(db.inserted.id).toBeUndefined();
    });
    it('finishes the listing a lost response left behind instead of duplicating it', async () => {
        const listingId = '3f1c9a2e-0b7d-4c58-9a11-5d6e7f8a9b0c';
        db.duplicate = true;
        db.existing = { id: listingId };
        const r = await createListingAction({ form: baseForm, specs, isPermanent: true, listingId });
        expect(r).toEqual({ success: true, auctionId: listingId, recovered: true });
        expect(db.updated).toMatchObject({ seller_id: 'u1', title: 'Apple iPhone 13 Pro Max' });
    });
    it('still reports a duplicate-key error when no listing of ours holds that id', async () => {
        db.duplicate = true;
        db.existing = null;
        const r = await createListingAction({
            form: baseForm, specs, isPermanent: true, listingId: '3f1c9a2e-0b7d-4c58-9a11-5d6e7f8a9b0c',
        });
        expect(r.success).toBe(false);
        expect(r.error).toMatch(/duplicate key/);
    });
});
