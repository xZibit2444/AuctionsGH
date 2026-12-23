import { redirect } from 'next/navigation';

/**
 * Applying to sell is retired: every signed-in account can create listings,
 * so anyone landing on the old application page goes straight to their
 * dashboard, where the New listing button lives.
 */
export default function SellerApplyPage() {
    redirect('/dashboard');
}
