/**
 * Sellers directory: turns listing facts into one row per distinct seller.
 *
 * Kept free of Supabase and React so it can be unit tested.
 */

export type SellerListingFacts = {
    seller_id: string | null;
    status: string;
    created_at: string;
};

export type SellerProfileFacts = {
    id: string;
    username: string;
    full_name: string | null;
    avatar_url: string | null;
    location: string | null;
    is_verified: boolean;
    phone_number: string | null;
};

export type SellerRow = {
    id: string;
    username: string;
    full_name: string | null;
    avatar_url: string | null;
    location: string | null;
    is_verified: boolean;
    phone: string | null;
    email: string | null;
    /** Listings currently live (status active). */
    live: number;
    /** Every listing the seller has ever posted. */
    total: number;
    /** Newest listing date, ISO string, or null when they have none. */
    last_listed: string | null;
};

export type SellerTotals = {
    sellers: number;
    live: number;
    listedThisWeek: number;
    noLive: number;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function buildSellerRows(
    listings: SellerListingFacts[],
    profiles: SellerProfileFacts[],
    emails: Record<string, string | null> = {}
): SellerRow[] {
    const facts = new Map<string, { live: number; total: number; last: string | null }>();

    for (const listing of listings) {
        if (!listing.seller_id) continue;

        const current = facts.get(listing.seller_id) ?? { live: 0, total: 0, last: null };
        current.total += 1;
        if (listing.status === 'active') current.live += 1;
        if (!current.last || listing.created_at > current.last) current.last = listing.created_at;
        facts.set(listing.seller_id, current);
    }

    const rows: SellerRow[] = [];

    for (const profile of profiles) {
        const fact = facts.get(profile.id);
        if (!fact) continue;

        rows.push({
            id: profile.id,
            username: profile.username,
            full_name: profile.full_name,
            avatar_url: profile.avatar_url,
            location: profile.location,
            is_verified: profile.is_verified,
            phone: profile.phone_number,
            email: emails[profile.id] ?? null,
            live: fact.live,
            total: fact.total,
            last_listed: fact.last,
        });
    }

    return rows.sort((a, b) => {
        const byDate = (b.last_listed ?? '').localeCompare(a.last_listed ?? '');
        if (byDate !== 0) return byDate;
        return b.live - a.live;
    });
}

export function summariseSellers(rows: SellerRow[], now: number = Date.now()): SellerTotals {
    return {
        sellers: rows.length,
        live: rows.reduce((total, row) => total + row.live, 0),
        listedThisWeek: rows.filter((row) => {
            if (!row.last_listed) return false;
            const at = new Date(row.last_listed).getTime();
            return Number.isFinite(at) && now - at <= WEEK_MS;
        }).length,
        noLive: rows.filter((row) => row.live === 0).length,
    };
}

/** Search across the details a seller can be found by, phone matched on digits alone. */
export function matchesSellerQuery(row: SellerRow, query: string): boolean {
    const value = query.trim().toLowerCase();
    if (!value) return true;

    const haystack = [row.full_name, row.username, row.email, row.phone, row.location];
    if (haystack.some((field) => field?.toLowerCase().includes(value))) return true;

    const digits = value.replace(/[^0-9]/g, '');
    if (digits.length < 3) return false;

    return (row.phone ?? '').replace(/[^0-9]/g, '').includes(digits);
}
