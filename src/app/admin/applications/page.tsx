import { redirect } from 'next/navigation';

/**
 * Seller applications are retired: anyone signed in can list, so there is
 * nothing to approve. Old bookmarks land on the sellers directory instead.
 * Existing application records stay in the database; they are just not shown.
 */
export default function AdminApplicationsPage() {
    redirect('/admin/sellers');
}
