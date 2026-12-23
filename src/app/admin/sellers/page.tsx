import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import AdminSellersClient from '@/components/admin/AdminSellersClient';
import {
    buildSellerRows,
    summariseSellers,
    type SellerListingFacts,
    type SellerProfileFacts,
} from '@/lib/sellers';

const LISTING_PAGE_SIZE = 1000;
const PROFILE_CHUNK_SIZE = 150;
const AUTH_USER_PAGE_SIZE = 1000;

async function loadListingFacts(): Promise<SellerListingFacts[]> {
    const admin = createAdminClient();
    const facts: SellerListingFacts[] = [];

    for (let from = 0; from < 200_000; from += LISTING_PAGE_SIZE) {
        const { data, error } = await admin
            .from('auctions')
            .select('seller_id, status, created_at')
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, from + LISTING_PAGE_SIZE - 1);

        if (error || !data || data.length === 0) break;
        facts.push(...data);
        if (data.length < LISTING_PAGE_SIZE) break;
    }

    return facts;
}

async function loadProfiles(ids: string[]): Promise<SellerProfileFacts[]> {
    const admin = createAdminClient();
    const profiles: SellerProfileFacts[] = [];

    for (let index = 0; index < ids.length; index += PROFILE_CHUNK_SIZE) {
        const chunk = ids.slice(index, index + PROFILE_CHUNK_SIZE);
        const { data } = await admin
            .from('profiles')
            .select('id, username, full_name, avatar_url, location, is_verified, phone_number')
            .in('id', chunk);

        if (data) profiles.push(...data);
    }

    return profiles;
}

/** Contact email lives in auth.users, which only the service role can read. */
async function loadEmails(): Promise<Record<string, string | null>> {
    const admin = createAdminClient();
    const emails: Record<string, string | null> = {};

    for (let page = 1; page <= 50; page += 1) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: AUTH_USER_PAGE_SIZE });
        if (error || !data?.users?.length) break;

        for (const user of data.users) emails[user.id] = user.email ?? null;
        if (data.users.length < AUTH_USER_PAGE_SIZE) break;
    }

    return emails;
}

function Tile({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">{label}</p>
            <p className="mt-2 text-3xl font-black text-black">{value}</p>
        </div>
    );
}

export default async function AdminSellersPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect('/login');

    const { data: profile } = await supabase
        .from('profiles')
        .select('is_super_admin')
        .eq('id', user.id)
        .single();

    if (!(profile as { is_super_admin?: boolean } | null)?.is_super_admin) redirect('/');

    const listings = await loadListingFacts();
    const sellerIds = [...new Set(
        listings
            .map((listing) => listing.seller_id)
            .filter((id): id is string => Boolean(id))
    )];

    const [profiles, emails] = await Promise.all([loadProfiles(sellerIds), loadEmails()]);
    const rows = buildSellerRows(listings, profiles, emails);
    const totals = summariseSellers(rows);

    return (
        <div className="bg-gray-50 min-h-screen">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 pb-24 sm:pb-12">
                <div className="mb-8 sm:mb-10">
                    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-5">
                        <div className="max-w-2xl">
                            <p className="text-[11px] font-black uppercase tracking-[0.24em] text-amber-700">Store management</p>
                            <h1 className="mt-2.5 text-3xl sm:text-4xl font-black tracking-tight text-black">Sellers</h1>
                            <p className="mt-2.5 text-sm sm:text-[15px] text-gray-500 leading-6">
                                Every account that has listed an item on AuctionsGH, with what is live now, when they last listed, and how to reach them.
                            </p>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                            <Link
                                href="/dashboard"
                                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-gray-200 bg-white text-sm font-bold text-black hover:border-gray-400 transition-colors"
                            >
                                Dashboard
                            </Link>
                            <Link
                                href="/admin/analytics"
                                className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl bg-amber-400 text-black text-sm font-extrabold hover:bg-amber-500 transition-colors"
                            >
                                <span>Analytics</span>
                                <ArrowUpRight className="h-4 w-4" />
                            </Link>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
                    <Tile label="Sellers" value={totals.sellers.toLocaleString('en-GH')} />
                    <Tile label="Live listings" value={totals.live.toLocaleString('en-GH')} />
                    <Tile label="Listed in last 7 days" value={totals.listedThisWeek.toLocaleString('en-GH')} />
                    <Tile label="No live listings" value={totals.noLive.toLocaleString('en-GH')} />
                </div>

                <AdminSellersClient rows={rows} />
            </div>
        </div>
    );
}
