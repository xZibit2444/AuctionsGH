import { describe, it, expect } from 'vitest';
import {
    buildSellerRows,
    matchesSellerQuery,
    summariseSellers,
    type SellerListingFacts,
    type SellerProfileFacts,
    type SellerRow,
} from '@/lib/sellers';

const sellerA: SellerProfileFacts = {
    id: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
    username: 'kwamemensah',
    full_name: 'Kwame Mensah',
    avatar_url: null,
    location: 'Circle, Accra',
    is_verified: true,
    phone_number: '0244118830',
};

const sellerB: SellerProfileFacts = {
    id: 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb',
    username: 'adwoa',
    full_name: null,
    avatar_url: null,
    location: null,
    is_verified: false,
    phone_number: null,
};

const listing = (seller_id: string | null, status: string, created_at: string): SellerListingFacts => ({
    seller_id,
    status,
    created_at,
});

describe('buildSellerRows', () => {
    it('collapses a seller with several listings into one row', () => {
        const rows = buildSellerRows(
            [
                listing(sellerA.id, 'active', '2026-12-20T10:00:00Z'),
                listing(sellerA.id, 'active', '2026-12-22T10:00:00Z'),
                listing(sellerA.id, 'sold', '2026-12-18T10:00:00Z'),
            ],
            [sellerA]
        );

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ live: 2, total: 3, last_listed: '2026-12-22T10:00:00Z' });
    });

    it('keeps a seller with no live listings, so the view can show them', () => {
        const rows = buildSellerRows(
            [listing(sellerB.id, 'sold', '2026-11-18T10:00:00Z')],
            [sellerB]
        );

        expect(rows[0]).toMatchObject({ live: 0, total: 1, last_listed: '2026-11-18T10:00:00Z' });
    });

    it('orders by most recent listing first', () => {
        const rows = buildSellerRows(
            [
                listing(sellerA.id, 'active', '2026-12-01T10:00:00Z'),
                listing(sellerB.id, 'active', '2026-12-19T10:00:00Z'),
            ],
            [sellerA, sellerB]
        );

        expect(rows.map((row) => row.id)).toEqual([sellerB.id, sellerA.id]);
    });

    it('attaches the contact email when one was found', () => {
        const rows = buildSellerRows(
            [listing(sellerA.id, 'active', '2026-12-20T10:00:00Z')],
            [sellerA],
            { [sellerA.id]: 'kwame@example.com' }
        );

        expect(rows[0].email).toBe('kwame@example.com');
    });

    it('leaves out profiles that have never listed and listings with no seller', () => {
        const rows = buildSellerRows(
            [listing(null, 'active', '2026-12-20T10:00:00Z'), listing(sellerA.id, 'active', '2026-12-21T10:00:00Z')],
            [sellerA, sellerB]
        );

        expect(rows).toHaveLength(1);
        expect(rows[0].id).toBe(sellerA.id);
    });
});

describe('summariseSellers', () => {
    const now = Date.parse('2026-12-23T12:00:00Z');
    const rows: SellerRow[] = [
        {
            id: 'a', username: 'a', full_name: 'A', avatar_url: null, location: null, is_verified: false,
            phone: null, email: null, live: 4, total: 6, last_listed: '2026-12-22T10:00:00Z',
        },
        {
            id: 'b', username: 'b', full_name: 'B', avatar_url: null, location: null, is_verified: false,
            phone: null, email: null, live: 2, total: 2, last_listed: '2026-12-01T10:00:00Z',
        },
        {
            id: 'c', username: 'c', full_name: 'C', avatar_url: null, location: null, is_verified: false,
            phone: null, email: null, live: 0, total: 3, last_listed: '2026-11-01T10:00:00Z',
        },
    ];

    it('counts sellers, live listings, recent activity and dormant sellers', () => {
        expect(summariseSellers(rows, now)).toEqual({
            sellers: 3,
            live: 6,
            listedThisWeek: 1,
            noLive: 1,
        });
    });

    it('treats a seller who never listed as having no live listings', () => {
        const totals = summariseSellers(
            [{ ...rows[2], live: 0, total: 0, last_listed: null }],
            now
        );

        expect(totals).toEqual({ sellers: 1, live: 0, listedThisWeek: 0, noLive: 1 });
    });
});

describe('matchesSellerQuery', () => {
    const row: SellerRow = {
        id: 'a',
        username: 'kwamemensah',
        full_name: 'Kwame Mensah',
        avatar_url: null,
        location: 'Circle, Accra',
        is_verified: true,
        phone: '0244118830',
        email: 'kwame@example.com',
        live: 1,
        total: 1,
        last_listed: '2026-12-22T10:00:00Z',
    };

    it('matches on name, username, email and location', () => {
        expect(matchesSellerQuery(row, 'kwame')).toBe(true);
        expect(matchesSellerQuery(row, 'KWAMEMENSAH')).toBe(true);
        expect(matchesSellerQuery(row, 'kwame@example')).toBe(true);
        expect(matchesSellerQuery(row, 'accra')).toBe(true);
    });

    it('matches a phone number typed with or without spaces', () => {
        expect(matchesSellerQuery(row, '0244 118 830')).toBe(true);
        expect(matchesSellerQuery(row, '411883')).toBe(true);
    });

    it('ignores an empty query and rejects a miss', () => {
        expect(matchesSellerQuery(row, '   ')).toBe(true);
        expect(matchesSellerQuery(row, 'yaw')).toBe(false);
    });
});
