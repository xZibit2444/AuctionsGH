import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isMissingBanColumnError } from '@/lib/supabase/banGuards';

export async function updateSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    });

    const pathname = request.nextUrl.pathname;

    // Only protected routes need an auth/session lookup.
    // Doing this work on every navigation can leave normal page transitions
    // waiting on Supabase for routes that are otherwise completely public.
    const protectedPaths = ['/dashboard', '/auctions/create', '/seller-apply', '/admin'];
    const isProtected = protectedPaths.some((path) => pathname.startsWith(path));

    if (!isProtected) {
        return supabaseResponse;
    }

    // Page loads only. A server action (form submit) posts to the page URL, and a
    // redirect or thrown error here replaces the action's response with HTML, which
    // the browser reports as "An unexpected response was received from the server".
    // Server actions and API routes check the user themselves.
    if (request.method !== 'GET') {
        return supabaseResponse;
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    // Allow builds and non-auth routes to proceed even when Supabase env vars
    // are not available in the current execution context.
    if (!supabaseUrl || !supabaseAnonKey) {
        return supabaseResponse;
    }

    const supabase = createServerClient(
        supabaseUrl,
        supabaseAnonKey,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value)
                    );
                    supabaseResponse = NextResponse.next({
                        request,
                    });
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    );
                },
            },
        }
    );

    // Read session purely from cookie — no network call.
    // Using getUser() here would trigger a Supabase Auth network round-trip on
    // every navigation which is the primary cause of slow page loads.
    const {
        data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user ?? null;

    if (!user) {
        const url = request.nextUrl.clone();
        url.pathname = '/login';
        url.searchParams.set('redirectTo', pathname);
        return NextResponse.redirect(url);
    }

    const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('is_banned')
        .eq('id', user.id)
        .maybeSingle();

    if (profileError && !isMissingBanColumnError(profileError)) {
        // Fail open. A transient database or token error must not break the page:
        // the page and every write path check the account themselves.
        console.error('Ban check skipped:', profileError.message);
    }

    if (profile?.is_banned) {
        const url = request.nextUrl.clone();
        url.pathname = '/login';
        url.searchParams.set('error', 'banned');
        return NextResponse.redirect(url);
    }

    return supabaseResponse;
}
