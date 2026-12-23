'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, Search } from 'lucide-react';
import { matchesSellerQuery, type SellerRow } from '@/lib/sellers';
import { timeAgo } from '@/lib/utils';

type Filter = 'all' | 'live' | 'none';
type Sort = 'recent' | 'oldest' | 'name' | 'live';

const PER_PAGE = 15;

const FILTER_LABELS: Record<Filter, string> = {
    all: 'All sellers',
    live: 'Has live listings',
    none: 'No live listings',
};

const SORT_LABELS: Record<Sort, string> = {
    recent: 'Last listed',
    oldest: 'Oldest listed',
    name: 'Name (A to Z)',
    live: 'Live listings',
};

function initials(row: SellerRow) {
    const source = row.full_name?.trim() || row.username;
    return source.slice(0, 2).toUpperCase();
}

function shortDate(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function sortRows(rows: SellerRow[], sort: Sort) {
    const sorted = [...rows];

    switch (sort) {
        case 'name':
            sorted.sort((a, b) => (a.full_name || a.username).localeCompare(b.full_name || b.username));
            break;
        case 'live':
            sorted.sort((a, b) => b.live - a.live || (b.last_listed ?? '').localeCompare(a.last_listed ?? ''));
            break;
        case 'oldest':
            sorted.sort((a, b) => (a.last_listed ?? '').localeCompare(b.last_listed ?? ''));
            break;
        default:
            sorted.sort((a, b) => (b.last_listed ?? '').localeCompare(a.last_listed ?? ''));
    }

    return sorted;
}

export default function AdminSellersClient({ rows }: { rows: SellerRow[] }) {
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('all');
    const [sort, setSort] = useState<Sort>('recent');
    const [page, setPage] = useState(1);
    const [now, setNow] = useState<number | null>(null);

    useEffect(() => {
        setNow(Date.now());
    }, []);

    const visible = useMemo(() => {
        const matched = rows.filter((row) => {
            if (filter === 'live' && row.live === 0) return false;
            if (filter === 'none' && row.live > 0) return false;
            return matchesSellerQuery(row, query);
        });

        return sortRows(matched, sort);
    }, [rows, query, filter, sort]);

    const totalPages = Math.max(1, Math.ceil(visible.length / PER_PAGE));
    const currentPage = Math.min(page, totalPages);
    const start = (currentPage - 1) * PER_PAGE;
    const pageRows = visible.slice(start, start + PER_PAGE);

    const resetPage = () => setPage(1);

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4">
                <div className="flex flex-col lg:flex-row lg:items-end gap-4">
                    <div className="flex-1">
                        <label htmlFor="seller-search" className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">
                            Search sellers
                        </label>
                        <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2">
                            <Search className="h-4 w-4 text-gray-400" />
                            <input
                                id="seller-search"
                                value={query}
                                onChange={(event) => {
                                    setQuery(event.target.value);
                                    resetPage();
                                }}
                                placeholder="Name, username, phone, email or location"
                                className="w-full text-sm text-black placeholder:text-gray-400 focus:outline-none"
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-4">
                        <div>
                            <label htmlFor="seller-filter" className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">
                                Show
                            </label>
                            <select
                                id="seller-filter"
                                value={filter}
                                onChange={(event) => {
                                    setFilter(event.target.value as Filter);
                                    resetPage();
                                }}
                                className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-bold text-black"
                            >
                                {(Object.keys(FILTER_LABELS) as Filter[]).map((value) => (
                                    <option key={value} value={value}>{FILTER_LABELS[value]}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="seller-sort" className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">
                                Sort by
                            </label>
                            <select
                                id="seller-sort"
                                value={sort}
                                onChange={(event) => {
                                    setSort(event.target.value as Sort);
                                    resetPage();
                                }}
                                className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-bold text-black"
                            >
                                {(Object.keys(SORT_LABELS) as Sort[]).map((value) => (
                                    <option key={value} value={value}>{SORT_LABELS[value]}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>
            </div>

            {pageRows.length === 0 ? (
                <div className="rounded-[20px] border border-gray-200 bg-white p-12 text-center">
                    <p className="text-sm font-bold text-gray-400">
                        {rows.length === 0 ? 'No one has listed an item yet.' : 'No sellers matched your search.'}
                    </p>
                </div>
            ) : (
                <div className="rounded-[20px] border border-gray-200 bg-white overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[680px]">
                            <thead>
                                <tr className="bg-gray-50 text-left">
                                    <th scope="col" className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-gray-400">Seller</th>
                                    <th scope="col" className="hidden sm:table-cell px-4 py-3 text-[10px] font-black uppercase tracking-widest text-gray-400">Contact</th>
                                    <th scope="col" className="px-4 py-3 text-right text-[10px] font-black uppercase tracking-widest text-gray-400">Live listings</th>
                                    <th scope="col" className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-gray-400">Last listed</th>
                                    <th scope="col" className="px-4 py-3 text-right text-[10px] font-black uppercase tracking-widest text-gray-400">Seller page</th>
                                </tr>
                            </thead>
                            <tbody>
                                {pageRows.map((row) => (
                                    <tr key={row.id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <span className="h-9 w-9 shrink-0 rounded-full bg-black text-white flex items-center justify-center text-[11px] font-black overflow-hidden">
                                                    {row.avatar_url ? (
                                                        <Image
                                                            src={row.avatar_url}
                                                            alt=""
                                                            width={36}
                                                            height={36}
                                                            className="h-9 w-9 object-cover"
                                                        />
                                                    ) : initials(row)}
                                                </span>
                                                <span className="min-w-0">
                                                    <Link
                                                        href={`/users/${row.id}`}
                                                        className="flex items-center gap-2 text-sm font-black text-black hover:underline underline-offset-2"
                                                    >
                                                        <span className="truncate">{row.full_name || row.username}</span>
                                                        {row.is_verified && (
                                                            <span className="shrink-0 border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-emerald-700">
                                                                Verified
                                                            </span>
                                                        )}
                                                    </Link>
                                                    <span className="block truncate text-xs text-gray-400">
                                                        @{row.username}
                                                        {row.location ? ` · ${row.location}` : ''}
                                                    </span>
                                                </span>
                                            </div>
                                        </td>
                                        <td className="hidden sm:table-cell px-4 py-3">
                                            <p className="text-sm text-black tabular-nums">{row.phone || 'No number saved'}</p>
                                            <p className="max-w-[200px] truncate text-xs text-gray-400">{row.email || 'No email'}</p>
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <p className={`text-lg font-black tabular-nums ${row.live === 0 ? 'text-gray-300' : 'text-black'}`}>{row.live}</p>
                                            <p className="text-[11px] text-gray-400 tabular-nums">of {row.total}</p>
                                        </td>
                                        <td className="px-4 py-3">
                                            {row.last_listed ? (
                                                <>
                                                    <p className="text-sm text-black">{now ? timeAgo(row.last_listed) : shortDate(row.last_listed)}</p>
                                                    <p className="text-xs text-gray-400 tabular-nums">{shortDate(row.last_listed)}</p>
                                                </>
                                            ) : (
                                                <p className="text-sm text-gray-400">Never</p>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <Link
                                                href={`/users/${row.id}`}
                                                className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-700 hover:text-amber-800"
                                            >
                                                Open
                                                <ArrowUpRight className="h-3.5 w-3.5" />
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-gray-100 px-4 py-3">
                        <p className="text-xs text-gray-500">
                            Showing {start + 1} to {Math.min(start + PER_PAGE, visible.length)} of {visible.length} sellers
                        </p>
                        {totalPages > 1 && (
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setPage(Math.max(1, currentPage - 1))}
                                    disabled={currentPage === 1}
                                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold text-black hover:border-gray-400 disabled:opacity-40"
                                >
                                    Previous
                                </button>
                                <span className="px-2 text-xs font-bold text-gray-500">
                                    {currentPage} / {totalPages}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                                    disabled={currentPage === totalPages}
                                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold text-black hover:border-gray-400 disabled:opacity-40"
                                >
                                    Next
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
