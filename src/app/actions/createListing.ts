'use server';

import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createAuctionSchema } from '@/lib/validators';
import { specFieldsForCategory, vehicleSpecsSchema } from '@/lib/listingEdit';
import { userMayWrite, PHONE_REQUIRED_MESSAGE } from '@/lib/phoneRequirement';

function adminClient() {
    return createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { autoRefreshToken: false, persistSession: false } }
    );
}

export type CreateListingPayload = {
    form: unknown; // validated here with createAuctionSchema
    specs: { storage: string; battery: string; sim: string; lock: string; faults: string; year?: string; mileage?: string; transmission?: string; fuel?: string };
    isPermanent: boolean;
    // Chosen by the form before the first submit and reused on every retry, so a
    // submit whose response was lost cannot create a second listing.
    listingId?: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function numOrNull(raw: string): number | null {
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
}

// Listing creation runs server-side so the phone requirement cannot be skipped
// by calling Supabase directly from the browser.
export async function createListingAction(
    payload: CreateListingPayload
}): Promise<{ success: boolean; error?: string; auctionId?: string; recovered?: boolean }> {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };
    if (!(await userMayWrite(user.id))) return { success: false, error: PHONE_REQUIRED_MESSAGE };

    const parsed = createAuctionSchema.safeParse(payload.form);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid listing details' };
    }
    const formData = parsed.data;
    const { specs, isPermanent } = payload;
    const specFields = specFieldsForCategory(formData.brand);

    const vehicle = vehicleSpecsSchema.safeParse(specFields.year ? {
        vehicle_year: specs.year,
        vehicle_mileage_km: specs.mileage,
        vehicle_transmission: specs.transmission,
        vehicle_fuel: specs.fuel,
    } : {});
    if (!vehicle.success) return { success: false, error: vehicle.error.issues[0]?.message ?? 'Invalid vehicle details' };

    let endsAt: string;
    if (isPermanent) {
        endsAt = new Date('2099-12-31T23:59:59Z').toISOString();
    } else {
        const totalHours = (formData.duration_hours || 0) + (formData.duration_minutes || 0) / 60;
        if (totalHours === 0) {
            return { success: false, error: 'Please set a duration or choose a permanent listing.' };
        }
        endsAt = new Date(Date.now() + totalHours * 60 * 60 * 1000).toISOString();
    }

    const listingFields = {
        seller_id: user.id,
        title: formData.title,
        description: formData.description || null,
        brand: formData.brand,
        model: formData.model,
        storage_gb: specFields.storage ? (formData.storage_gb || numOrNull(specs.storage)) : null,
        battery_health: specFields.battery ? numOrNull(specs.battery) : null,
        sim_type: specFields.sim ? specs.sim || null : null,
        network_lock: specFields.lock ? specs.lock || null : null,
        faults: (specs.faults ?? '').trim() || null,
        vehicle_year: vehicle.data.vehicle_year ?? null,
        vehicle_mileage_km: vehicle.data.vehicle_mileage_km ?? null,
        vehicle_transmission: vehicle.data.vehicle_transmission ?? null,
        vehicle_fuel: vehicle.data.vehicle_fuel ?? null,
        condition: formData.condition,
        starting_price: formData.price_on_request ? 0 : formData.starting_price,
        current_price: formData.price_on_request ? 0 : formData.starting_price,
        price_on_request: formData.price_on_request ?? false,
        min_increment: formData.min_increment,
        ends_at: endsAt,
        listing_city: formData.listing_city,
        meetup_area: formData.meetup_area,
        delivery_available: formData.delivery_available,
        inspection_available: formData.inspection_available,
        // Buy now is retired: every listing is enquiry/offer-only, so no
        // listing may be recorded as directly purchasable.
        allow_buy_now: false,
    };

    const admin = adminClient();
    const requestedId = typeof payload.listingId === 'string' && UUID_RE.test(payload.listingId)
        ? payload.listingId
        : null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: auction, error: auctionError } = await (admin.from('auctions') as any)
        .insert(requestedId ? { id: requestedId, ...listingFields } : listingFields)
        .select()
        .single();

    if (auctionError && requestedId && auctionError.code === '23505') {
        // This submit is a retry: the first attempt created the listing but the
        // browser never saw the answer. Finish that listing instead of duplicating it.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: existing } = await (admin.from('auctions') as any)
            .update(listingFields)
            .eq('id', requestedId)
            .eq('seller_id', user.id)
            .select()
            .single();
        if (existing) return { success: true, auctionId: existing.id, recovered: true };
    }

    if (auctionError || !auction) {
        return { success: false, error: auctionError?.message ?? 'Failed to create auction' };
    }

    const auctionId = (auction as { id: string }).id;

    const winnerNote = (formData.winner_note ?? '').trim();
    if (winnerNote) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error: noteError } = await (admin.from('auction_winner_notes') as any).insert({
            auction_id: auctionId,
            seller_id: user.id,
            note: winnerNote,
        });
        if (noteError) console.error('Failed to save winner-only note:', noteError.message);
    }

    return { success: true, auctionId };
}
