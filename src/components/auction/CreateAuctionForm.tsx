'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useImageUpload } from '@/hooks/useImageUpload';
import { useVideoUpload } from '@/hooks/useVideoUpload';
import { finalizeListingVideo } from '@/app/actions/listingVideo';
import { createListingAction } from '@/app/actions/createListing';
import { PHONE_REQUIRED_MESSAGE } from '@/lib/phone';
import { createAuctionSchema, type CreateAuctionInput } from '@/lib/validators';
import {
    ITEM_CATEGORIES,
    CONDITION_LABELS,
    MAX_IMAGES_PER_AUCTION,
    MAX_VIDEO_SIZE,
    MAX_VIDEO_DURATION_SECONDS,
    ALLOWED_VIDEO_TYPES,
    GHANA_REGIONS,
    getLocationsForRegion,
} from '@/lib/constants';
import { formatAuctionLocation } from '@/lib/utils';
import { SIM_TYPE_OPTIONS, NETWORK_LOCK_OPTIONS, TRANSMISSION_OPTIONS, FUEL_TYPE_OPTIONS, specFieldsForCategory, placeholdersForCategory } from '@/lib/listingEdit';
import {
    Upload, X, Check, ArrowRight, ArrowLeft, AlertTriangle, ImagePlus, CheckCircle2, Clock, Infinity, Video
} from 'lucide-react';
import Link from 'next/link';
import { prepareImage } from '@/lib/prepareImage';
import { isPermanentListing } from '@/lib/listings';

const STEPS = ['Item Details', 'Photos', 'Pricing'];

// How long the form waits for the server before it tells the seller something went wrong.
const SUBMIT_TIMEOUT_MS = 60000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
    return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

function newRequestId(): string {
    const c = typeof crypto !== 'undefined' ? crypto : undefined;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
        const r = (Math.random() * 16) | 0;
        return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
}

function FieldLabel({ children, optional }: { children: React.ReactNode; optional?: boolean }) {
    return (
        <label className="block text-[11px] font-black text-black uppercase tracking-widest mb-1.5">
            {children}
            {optional && <span className="font-medium text-gray-400 normal-case ml-1">(optional)</span>}
        </label>
    );
}

function SelectInput({ value, onChange, children }: {
    value: string | number; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void; children: React.ReactNode;
}) {
    return (
        <div className="relative">
            <select
                value={value}
                onChange={onChange}
                className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-black bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors appearance-none cursor-pointer"
            >
                {children}
            </select>
            <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
            </div>
        </div>
    );
}

export default function CreateAuctionForm({ copyFromId }: { copyFromId?: string }) {
    const router = useRouter();
    const supabase = createClient();
    const { user, profile } = useAuth();
    const { uploadImage, uploading } = useImageUpload();
    const { uploadVideo } = useVideoUpload();

    const [step, setStep] = useState(1);
    const [formData, setFormData] = useState<CreateAuctionInput>({
        title: '',
        description: '',
        brand: 'Phones & Tablets',
        model: '',
        storage_gb: undefined,
        condition: 'unspecified',
        starting_price: 0,
        price_on_request: false,
        min_increment: 50,
        duration_hours: 72,
        duration_minutes: 0,
        listing_city: 'Greater Accra',
        meetup_area: getLocationsForRegion('Greater Accra')[0] ?? '',
        delivery_available: true,
        inspection_available: true,
        winner_note: '',
    });
    const [specs, setSpecs] = useState({ storage: '', battery: '', sim: '', lock: '', faults: '', year: '', mileage: '', transmission: '', fuel: '' });
    const [images, setImages] = useState<File[]>([]);
    const [previews, setPreviews] = useState<string[]>([]);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [submitting, setSubmitting] = useState(false);
    const [priceOnRequest, setPriceOnRequest] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const [publishedAuctionId, setPublishedAuctionId] = useState<string | null>(null);
    // WhatsApp contact opt-in. null = still resolving. New sellers (no listings
    // yet) default ON with disclosure; existing sellers see their saved setting.
    const [whatsappOptIn, setWhatsappOptIn] = useState<boolean | null>(null);

    useEffect(() => {
        if (whatsappOptIn !== null || !user || !profile) return;
        if (profile.whatsapp_enabled) {
            setWhatsappOptIn(true);
            return;
        }
        supabase
            .from('auctions')
            .select('id', { count: 'exact', head: true })
            .eq('seller_id', user.id)
            .limit(1)
            .then(({ count }) => {
                const isNewSeller = (count ?? 0) === 0;
                setWhatsappOptIn(isNewSeller && !!profile.phone_number);
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, profile, whatsappOptIn]);
    const [isPermanent, setIsPermanent] = useState(true);
    const [isCustomDuration, setIsCustomDuration] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    // Kept for the whole visit to this form so a retried submit finishes the same listing.
    const submitTokenRef = useRef<string | null>(null);
    const videoInputRef = useRef<HTMLInputElement>(null);
    const [videoFile, setVideoFile] = useState<File | null>(null);
    const [videoPreview, setVideoPreview] = useState<string | null>(null);
    const [videoDuration, setVideoDuration] = useState<number | null>(null);
    const [videoError, setVideoError] = useState<string | null>(null);
    const [videoWarning, setVideoWarning] = useState<string | null>(null);
    const [copiedFrom, setCopiedFrom] = useState<string | null>(null);

    // Duplicate: prefill the form from one of the seller's own listings. Nothing is published
    // and photos are not copied, so the seller reviews everything and adds photos first.
    useEffect(() => {
        if (!copyFromId || !user) return;
        let cancelled = false;
        (async () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const { data } = await (supabase.from('auctions') as any)
                .select('title, description, brand, model, storage_gb, battery_health, sim_type, network_lock, faults, vehicle_year, vehicle_mileage_km, vehicle_transmission, vehicle_fuel, condition, starting_price, price_on_request, min_increment, ends_at, listing_city, meetup_area, delivery_available, inspection_available, seller_id')
                .eq('id', copyFromId)
                .eq('seller_id', user.id)
                .maybeSingle();
            if (cancelled || !data) return;
            setFormData((prev) => ({
                ...prev,
                title: data.title ?? '',
                description: data.description ?? '',
                brand: data.brand ?? prev.brand,
                model: data.model ?? '',
                condition: data.condition ?? prev.condition,
                starting_price: Number(data.starting_price) || 0,
                price_on_request: Boolean(data.price_on_request),
                min_increment: Number(data.min_increment) || prev.min_increment,
                listing_city: data.listing_city ?? prev.listing_city,
                meetup_area: data.meetup_area ?? prev.meetup_area,
                delivery_available: data.delivery_available ?? prev.delivery_available,
                inspection_available: data.inspection_available ?? prev.inspection_available,
            }));
            setSpecs({
                storage: data.storage_gb != null ? String(data.storage_gb) : '',
                battery: data.battery_health != null ? String(data.battery_health) : '',
                sim: data.sim_type ?? '',
                lock: data.network_lock ?? '',
                faults: data.faults ?? '',
                year: data.vehicle_year != null ? String(data.vehicle_year) : '',
                mileage: data.vehicle_mileage_km != null ? String(data.vehicle_mileage_km) : '',
                transmission: data.vehicle_transmission ?? '',
                fuel: data.vehicle_fuel ?? '',
            });
            setIsPermanent(isPermanentListing(data.ends_at));
            setPriceOnRequest(Boolean(data.price_on_request));
            setCopiedFrom(data.title ?? 'your listing');
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [copyFromId, user?.id]);
    const locationOptions = getLocationsForRegion(formData.listing_city);

    const update = <K extends keyof CreateAuctionInput>(field: K, value: CreateAuctionInput[K]) =>
        setFormData((prev) => ({ ...prev, [field]: value }));

    // Only the spec fields that apply to the selected category are shown and saved.
    const specFields = specFieldsForCategory(formData.brand);
    const placeholders = placeholdersForCategory(formData.brand);

    const handleCategoryChange = (category: string) => {
        update('brand', category as CreateAuctionInput['brand']);
        const visible = specFieldsForCategory(category);
        setSpecs((p) => ({
            storage: visible.storage ? p.storage : '',
            battery: visible.battery ? p.battery : '',
            sim: visible.sim ? p.sim : '',
            lock: visible.lock ? p.lock : '',
            faults: p.faults,
            year: visible.year ? p.year : '',
            mileage: visible.mileage ? p.mileage : '',
            transmission: visible.transmission ? p.transmission : '',
            fuel: visible.fuel ? p.fuel : '',
        }));
    };

    const handleImageAdd = async (files: FileList | File[]) => {
        const arr = Array.from(files);
        const remaining = MAX_IMAGES_PER_AUCTION - images.length;
        const prepared = await Promise.all(arr.slice(0, remaining).map(prepareImage));
        // A HEIC that is still HEIC here could not be converted. Do not add a photo nobody can see.
        const toAdd = prepared.filter((f) => !/^image\/hei[cf]$/i.test(f.type) && !/\.hei[cf]$/i.test(f.name));
        if (toAdd.length < prepared.length) {
            setErrors({ submit: "We couldn't convert an iPhone HEIC photo in this browser. Check your connection and try again, or choose it as JPG/PNG (on iPhone: Settings > Camera > Formats > Most Compatible)." });
        }
        if (toAdd.length === 0) return;
        setImages((prev) => [...prev, ...toAdd]);
        setPreviews((prev) => [...prev, ...toAdd.map((f) => URL.createObjectURL(f))]);
    };

    const removeImage = (index: number) => {
        URL.revokeObjectURL(previews[index]);
        setImages(images.filter((_, i) => i !== index));
        setPreviews(previews.filter((_, i) => i !== index));
    };

    const readVideoDuration = (file: File): Promise<number | null> =>
        new Promise((resolve) => {
            const url = URL.createObjectURL(file);
            const el = document.createElement('video');
            el.preload = 'metadata';
            el.onloadedmetadata = () => { const d = el.duration; URL.revokeObjectURL(url); resolve(Number.isFinite(d) ? d : null); };
            el.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
            el.src = url;
        });

    const handleVideoAdd = async (files: FileList | File[]) => {
        const file = Array.from(files)[0];
        if (!file) return;
        setVideoError(null);
        if (!(ALLOWED_VIDEO_TYPES as readonly string[]).includes(file.type)) {
            setVideoError('Videos must be MP4 or WebM. If your video is a .mov or iPhone HEVC file, convert it to MP4 first.');
            return;
        }
        if (file.size > MAX_VIDEO_SIZE) {
            setVideoError('The video is over 20MB. Please use a shorter or smaller video.');
            return;
        }
        const duration = await readVideoDuration(file);
        if (duration !== null && duration > MAX_VIDEO_DURATION_SECONDS) {
            setVideoError(`Please keep the video under ${MAX_VIDEO_DURATION_SECONDS} seconds.`);
            return;
        }
        if (videoPreview) URL.revokeObjectURL(videoPreview);
        setVideoFile(file);
        setVideoDuration(duration);
        setVideoPreview(URL.createObjectURL(file));
    };

    const removeVideo = () => {
        if (videoPreview) URL.revokeObjectURL(videoPreview);
        setVideoFile(null);
        setVideoPreview(null);
        setVideoDuration(null);
        setVideoError(null);
        if (videoInputRef.current) videoInputRef.current.value = '';
    };

    const handleSubmit = async () => {
        setErrors({});
        const result = createAuctionSchema.safeParse(formData);

        const specErrors: Record<string, string> = {};
        if (specFields.storage && specs.storage !== '' && !(Number.isInteger(Number(specs.storage)) && Number(specs.storage) >= 1 && Number(specs.storage) <= 8192)) {
            specErrors.spec_storage = 'Storage must be a whole number of GB between 1 and 8192.';
        }
        if (specFields.year && specs.year !== '' && !(Number.isInteger(Number(specs.year)) && Number(specs.year) >= 1950 && Number(specs.year) <= new Date().getFullYear() + 1)) {
            setErrors({ spec_year: 'Enter a valid year' });
            setStep(1);
            return;
        }
        if (specFields.mileage && specs.mileage !== '' && !(Number.isInteger(Number(specs.mileage)) && Number(specs.mileage) >= 0)) {
            setErrors({ spec_mileage: 'Mileage must be a whole number of kilometres' });
            setStep(1);
            return;
        }
        if (specFields.battery && specs.battery !== '' && !(Number.isInteger(Number(specs.battery)) && Number(specs.battery) >= 0 && Number(specs.battery) <= 100)) {
            specErrors.spec_battery = 'Battery health must be a whole number from 0 to 100.';
        }

        // Zod Validation Check
        if (!result.success || Object.keys(specErrors).length > 0) {
            const fieldErrors: Record<string, string> = { ...specErrors };
            if (!result.success) {
                result.error.issues.forEach((issue) => {
                    fieldErrors[issue.path[0] as string] = issue.message;
                });
            }
            setErrors(fieldErrors);

            // If validation fails on step 3 but the error is on step 1/2, jump back to it
            if (fieldErrors.spec_storage || fieldErrors.spec_battery || fieldErrors.title || fieldErrors.brand || fieldErrors.listing_city || fieldErrors.meetup_area) setStep(1);
            else if (fieldErrors.images) setStep(2);

            return;
        }

        if (!user) {
            setErrors({ submit: 'You must be logged in to post an auction.' });
            return;
        }

        if (images.length === 0) {
            setErrors({ submit: 'Please add at least one photo of the item.' });
            setStep(2);
            return;
        }

        setSubmitting(true);

        if (!isPermanent && (formData.duration_hours || 0) + (formData.duration_minutes || 0) / 60 === 0) {
            setErrors({ duration_hours: 'Please set a duration or choose a permanent listing.' });
            setSubmitting(false);
            return;
        }

        const listingId = submitTokenRef.current ?? (submitTokenRef.current = newRequestId());

        let result2: Awaited<ReturnType<typeof createListingAction>> | null = null;
        try {
            result2 = await withTimeout(
                createListingAction({ form: formData, specs, isPermanent, listingId }),
                SUBMIT_TIMEOUT_MS
            );
        } catch {
            // A dropped or unanswered request used to leave the button on "Publishing…"
            // with no message. Say what happened and let the seller retry.
            setErrors({
                submit: 'The site did not answer, so we could not confirm the listing. Press Publish again - it finishes the same listing instead of making a duplicate.',
            });
            setSubmitting(false);
            return;
        }
        if (!result2 || !result2.success || !result2.auctionId) {
            if (result2?.error === PHONE_REQUIRED_MESSAGE) {
                router.push(`/complete-profile?next=${encodeURIComponent('/auctions/create')}`);
            }
            setErrors({
                submit: result2?.error === 'Not authenticated'
                    ? 'Your sign-in has expired. Reload the page, sign in again, then press Publish - it finishes the same listing instead of making a duplicate.'
                    : (result2?.error ?? 'Failed to create auction'),
            });
            setSubmitting(false);
            return;
        }
        const auctionId = result2.auctionId;

        try {
            // Persist the WhatsApp contact choice shown on the publish screen.
            if (whatsappOptIn !== null && whatsappOptIn !== !!profile?.whatsapp_enabled) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const { error: waError } = await (supabase.from('profiles') as any)
                    .update({ whatsapp_enabled: whatsappOptIn })
                    .eq('id', user.id);
                if (waError) console.error('Failed to save WhatsApp preference:', waError.message);
            }

            // Upload all images in parallel with a 30-second timeout per image
            const uploadResults = await Promise.all(
                images.map((img, i) =>
                    withTimeout(uploadImage(img, user.id, auctionId), 30000)
                        .then(res => ({ res, i }))
                        .catch(() => ({ res: null, i }))
                )
            );

            const imageInserts = uploadResults
                .filter(({ res }) => res !== null)
                .map(({ res, i }) => ({
                    auction_id: auctionId,
                    url: res!.url,
                    position: i,
                }));

            if (imageInserts.length > 0) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const { error: imgError } = await (supabase.from('auction_images') as any).insert(imageInserts);
                if (imgError) console.error('Failed to save image records:', imgError.message);
            }

            if (videoFile) {
                try {
                    const uploaded = await withTimeout(uploadVideo(videoFile, user.id, auctionId), 90000);
                    if (!uploaded) {
                        setVideoWarning('Your listing is live, but the video upload failed. Edit the listing or delete and relist to add it again.');
                    } else {
                        const fin = await finalizeListingVideo(auctionId, uploaded.path, videoDuration ?? undefined);
                        if (!fin.success) {
                            setVideoWarning(`Your listing is live, but the video was not added: ${fin.error}`);
                        }
                    }
                } catch {
                    setVideoWarning('Your listing is live, but the video upload failed. You can delete and relist to try again.');
                }
            }

            setPublishedAuctionId(auctionId);
        } catch (err) {
            setErrors({ submit: 'An unexpected error occurred during publishing. Please try again.' });
        } finally {
            setSubmitting(false);
        }

        // Refresh router data immediately so homepage cache updates before user clicks "View Listing" or "Home"
        router.refresh();
    };

    if (publishedAuctionId) {
        return (
            <div className="max-w-md mx-auto text-center py-16 animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="w-16 h-16 bg-emerald-500 text-white rounded-full flex items-center justify-center mx-auto mb-6">
                    <CheckCircle2 className="h-8 w-8" />
                </div>
                <h2 className="text-3xl font-black text-black tracking-tight mb-2">
                    {isPermanent ? 'Permanent Listing Published!' : 'Auction Published!'}
                </h2>
                <p className="text-gray-500 mb-8">
                    {isPermanent
                        ? 'Your listing is now live and ready to receive offers.'
                        : 'Your listing is now live and accepting bids.'}
                </p>
                {videoWarning && (
                    <p className="text-sm text-red-600 rounded-xl border border-red-200 bg-red-50 px-4 py-3 mb-6 text-left">
                        {videoWarning}
                    </p>
                )}

                <div className="space-y-3">
                    <Link
                        href={`/auctions/${publishedAuctionId}`}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-400 text-black py-3.5 text-sm font-extrabold hover:bg-amber-500 transition-colors"
                    >
                        View Live Listing <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                        href="/"
                        className="w-full flex items-center justify-center border border-gray-200 py-3 text-sm font-bold text-black hover:border-black transition-colors"
                    >
                        Back to Home
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto">
            {copiedFrom && (
                <div className="mb-6 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-black">
                    Copied from &quot;{copiedFrom}&quot;. Nothing is published yet. Add your photos and check the details and price before you publish.
                </div>
            )}
            {/* Step indicator */}
            <div className="flex items-center mb-10">
                {STEPS.map((label, i) => (
                    <div key={label} className="flex items-center flex-1 last:flex-none">
                        <div className="flex items-center gap-2.5">
                            <div className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-black shrink-0 transition-colors duration-300 ${step > i + 1
                                ? 'bg-black text-white'
                                : step === i + 1
                                    ? 'bg-black text-white ring-4 ring-black/10'
                                    : 'bg-gray-100 text-gray-400'
                                }`}>
                                {step > i + 1 ? <Check className="h-3.5 w-3.5" /> : i + 1}
                            </div>
                            <span className={`text-xs font-semibold hidden sm:block transition-colors duration-200 ${step === i + 1 ? 'text-black' : 'text-gray-400'
                                }`}>{label}</span>
                        </div>
                        {i < STEPS.length - 1 && (
                            <div className={`flex-1 h-px mx-3 transition-colors duration-500 ${step > i + 1 ? 'bg-black' : 'bg-gray-200'}`} />
                        )}
                    </div>
                ))}
            </div>

            {errors.submit && (
                <div className="flex items-center gap-2 mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-600 text-sm">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {errors.submit}
                </div>
            )}

            {/* ── Step 1: Item Details ── */}
            {step === 1 && (
                <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                    {/* Title */}
                    <div>
                        <FieldLabel>Listing Title</FieldLabel>
                        <input
                            value={formData.title}
                            onChange={(e) => update('title', e.target.value)}
                            placeholder={placeholders.title}
                            className={`w-full rounded-xl border px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors ${errors.title ? 'border-red-400' : 'border-gray-200'}`}
                        />
                        {errors.title && <p className="text-[11px] text-red-500 mt-1">{errors.title}</p>}
                    </div>

                    {/* Category + Type/Variant */}
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Category</FieldLabel>
                            <SelectInput value={formData.brand} onChange={(e) => handleCategoryChange(e.target.value)}>
                                {ITEM_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </SelectInput>
                        </div>
                        <div>
                            <FieldLabel optional>{formData.brand === 'Vehicles' ? 'Make / Model' : 'Brand / Model'}</FieldLabel>
                            <input
                                value={formData.model ?? ''}
                                onChange={(e) => update('model', e.target.value)}
                                placeholder={placeholders.model}
                                className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors"
                            />
                        </div>
                    </div>

                    {/* Condition */}
                    <div>
                        <FieldLabel>Condition</FieldLabel>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {(Object.entries(CONDITION_LABELS) as Array<[CreateAuctionInput['condition'], string]>).map(([key, label]) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => update('condition', key)}
                                    className={`px-3 py-2.5 text-sm font-semibold border rounded-full transition-all duration-150 ${formData.condition === key
                                        ? 'border-black bg-black text-white'
                                        : 'border-gray-200 text-gray-600 hover:border-gray-400'
                                        }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Optional specs - only the fields that fit the category */}
                    {(specFields.storage || specFields.battery || specFields.sim || specFields.lock || specFields.year || specFields.mileage || specFields.transmission || specFields.fuel) && (
                    <div className="grid grid-cols-2 gap-4">
                        {specFields.storage && (
                        <div>
                            <FieldLabel optional>Storage (GB)</FieldLabel>
                            <input type="number" min={1} max={8192} value={specs.storage} onChange={(e) => setSpecs((p) => ({ ...p, storage: e.target.value }))} placeholder="e.g. 256" className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors" />
                            {errors.spec_storage && <p className="text-[11px] text-red-500 mt-1">{errors.spec_storage}</p>}
                        </div>
                        )}
                        {specFields.battery && (
                        <div>
                            <FieldLabel optional>{placeholders.batteryLabel}</FieldLabel>
                            <input type="number" min={0} max={100} value={specs.battery} onChange={(e) => setSpecs((p) => ({ ...p, battery: e.target.value }))} placeholder="e.g. 92" className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors" />
                            {errors.spec_battery && <p className="text-[11px] text-red-500 mt-1">{errors.spec_battery}</p>}
                        </div>
                        )}
                        {specFields.sim && (
                        <div>
                            <FieldLabel optional>SIM type</FieldLabel>
                            <SelectInput value={specs.sim} onChange={(e) => setSpecs((p) => ({ ...p, sim: e.target.value }))}>
                                <option value="">Not specified</option>
                                {SIM_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </SelectInput>
                        </div>
                        )}
                        {specFields.lock && (
                        <div>
                            <FieldLabel optional>Network lock</FieldLabel>
                            <SelectInput value={specs.lock} onChange={(e) => setSpecs((p) => ({ ...p, lock: e.target.value }))}>
                                <option value="">Not specified</option>
                                {NETWORK_LOCK_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </SelectInput>
                        </div>
                        )}
                        {specFields.year && (
                        <div>
                            <FieldLabel optional>Year</FieldLabel>
                            <input type="number" min={1950} max={new Date().getFullYear() + 1} value={specs.year} onChange={(e) => setSpecs((p) => ({ ...p, year: e.target.value }))} placeholder="e.g. 2016" className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors" />
                            {errors.spec_year && <p className="text-[11px] text-red-500 mt-1">{errors.spec_year}</p>}
                        </div>
                        )}
                        {specFields.mileage && (
                        <div>
                            <FieldLabel optional>Mileage (km)</FieldLabel>
                            <input type="number" min={0} value={specs.mileage} onChange={(e) => setSpecs((p) => ({ ...p, mileage: e.target.value }))} placeholder="e.g. 85000" className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors" />
                            {errors.spec_mileage && <p className="text-[11px] text-red-500 mt-1">{errors.spec_mileage}</p>}
                        </div>
                        )}
                        {specFields.transmission && (
                        <div>
                            <FieldLabel optional>Transmission</FieldLabel>
                            <SelectInput value={specs.transmission} onChange={(e) => setSpecs((p) => ({ ...p, transmission: e.target.value }))}>
                                <option value="">Not specified</option>
                                {TRANSMISSION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </SelectInput>
                        </div>
                        )}
                        {specFields.fuel && (
                        <div>
                            <FieldLabel optional>Fuel type</FieldLabel>
                            <SelectInput value={specs.fuel} onChange={(e) => setSpecs((p) => ({ ...p, fuel: e.target.value }))}>
                                <option value="">Not specified</option>
                                {FUEL_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </SelectInput>
                        </div>
                        )}
                    </div>
                    )}
                    <div>
                        <FieldLabel optional>Known faults</FieldLabel>
                        <textarea rows={2} maxLength={500} value={specs.faults} onChange={(e) => setSpecs((p) => ({ ...p, faults: e.target.value }))} placeholder="Cracks, faults or missing parts. Leave empty if none." className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors resize-none" />
                    </div>

                    {/* Description */}
                    <div>
                        <FieldLabel optional>Description</FieldLabel>
                        <textarea
                            rows={3}
                            value={formData.description ?? ''}
                            onChange={(e) => update('description', e.target.value)}
                            placeholder="Describe the item's condition, what's included, reason for selling…"
                            className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors resize-none"
                        />
                    </div>

                    <div>
                        <FieldLabel optional>Winner-Only Note</FieldLabel>
                        <textarea
                            rows={3}
                            value={formData.winner_note ?? ''}
                            onChange={(e) => update('winner_note', e.target.value)}
                            placeholder="Private note only the winning buyer can see (e.g. best contact hours, pickup instruction)."
                            className={`w-full rounded-xl border px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/30 transition-colors resize-none ${errors.winner_note ? 'border-red-400' : 'border-gray-200'}`}
                        />
                        {errors.winner_note && <p className="text-[11px] text-red-500 mt-1">{errors.winner_note}</p>}
                    </div>

                    {/* Location */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <FieldLabel>Region</FieldLabel>
                            <SelectInput
                                value={formData.listing_city}
                                onChange={(e) => {
                                    const nextRegion = e.target.value;
                                    update('listing_city', nextRegion as CreateAuctionInput['listing_city']);
                                    update('meetup_area', (getLocationsForRegion(nextRegion)[0] ?? '') as CreateAuctionInput['meetup_area']);
                                }}
                            >
                                {GHANA_REGIONS.map((region) => <option key={region} value={region}>{region}</option>)}
                            </SelectInput>
                            {errors.listing_city && <p className="text-[11px] text-red-500 mt-1">{errors.listing_city}</p>}
                        </div>
                        <div>
                            <FieldLabel>Location</FieldLabel>
                            <SelectInput
                                value={formData.meetup_area}
                                onChange={(e) => update('meetup_area', e.target.value as CreateAuctionInput['meetup_area'])}
                            >
                                {locationOptions.map((area) => <option key={area} value={area}>{area}</option>)}
                            </SelectInput>
                            {errors.meetup_area && <p className="text-[11px] text-red-500 mt-1">{errors.meetup_area}</p>}
                        </div>
                    </div>

                    {/* Buyer-facing logistics options */}
                    <div>
                        <FieldLabel>Handover Options</FieldLabel>
                        <p className="text-xs text-gray-500 mb-2">Select all that apply — buyers will see these on your listing.</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Delivery */}
                            <button
                                type="button"
                                onClick={() => update('delivery_available', !formData.delivery_available)}
                                className={`flex items-center gap-3 px-4 py-3 border-2 rounded-xl text-left transition-all duration-150 ${
                                    formData.delivery_available
                                        ? 'border-black bg-black text-white'
                                        : 'border-gray-200 text-gray-600 bg-white hover:border-gray-400'
                                }`}
                            >
                                <div className={`shrink-0 h-5 w-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                                    formData.delivery_available ? 'border-white bg-white' : 'border-gray-300 bg-transparent'
                                }`}>
                                    {formData.delivery_available && <Check className="h-3 w-3 text-black" strokeWidth={3} />}
                                </div>
                                <div>
                                    <p className="text-sm font-bold">Delivery Available</p>
                                    <p className={`text-xs mt-0.5 ${formData.delivery_available ? 'text-white/70' : 'text-gray-400'}`}>
                                        {formData.delivery_available ? 'ON - you arrange delivery with the buyer in chat' : 'OFF - tap to enable'}
                                    </p>
                                </div>
                            </button>

                            {/* Inspection */}
                            <button
                                type="button"
                                onClick={() => update('inspection_available', !formData.inspection_available)}
                                className={`flex items-center gap-3 px-4 py-3 border-2 rounded-xl text-left transition-all duration-150 ${
                                    formData.inspection_available
                                        ? 'border-black bg-black text-white'
                                        : 'border-gray-200 text-gray-600 bg-white hover:border-gray-400'
                                }`}
                            >
                                <div className={`shrink-0 h-5 w-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                                    formData.inspection_available ? 'border-white bg-white' : 'border-gray-300 bg-transparent'
                                }`}>
                                    {formData.inspection_available && <Check className="h-3 w-3 text-black" strokeWidth={3} />}
                                </div>
                                <div>
                                    <p className="text-sm font-bold">Meet &amp; Inspect</p>
                                    <p className={`text-xs mt-0.5 ${formData.inspection_available ? 'text-white/70' : 'text-gray-400'}`}>
                                        {formData.inspection_available ? 'ON — buyer can inspect before paying' : 'OFF — tap to enable'}
                                    </p>
                                </div>
                            </button>
                        </div>
                    </div>

                    <button
                        onClick={() => setStep(2)}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-400 text-black py-3 text-sm font-extrabold hover:bg-amber-500 transition-colors"
                    >
                        Next: Add Photos <ArrowRight className="h-4 w-4" />
                    </button>
                </div>
            )}

            {/* ── Step 2: Images ── */}
            {step === 2 && (
                <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                    {/* Drop zone */}
                    <div
                        onClick={() => fileInputRef.current?.click()}
                        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleImageAdd(e.dataTransfer.files); }}
                        className={`border-2 border-dashed p-10 text-center cursor-pointer transition-all duration-200 ${dragOver
                            ? 'border-black bg-gray-50 scale-[1.01]'
                            : 'border-gray-300 hover:border-black hover:bg-gray-50/50'
                            }`}
                    >
                        <div className="w-12 h-12 border border-gray-200 flex items-center justify-center mx-auto mb-3">
                            <ImagePlus className="h-5 w-5 text-gray-400" strokeWidth={1.5} />
                        </div>
                        <p className="text-sm font-semibold text-black">
                            {dragOver ? 'Drop to upload' : 'Click or drag photos here'}
                        </p>
                        <p className="text-xs text-gray-400 mt-1">
                            {images.length}/{MAX_IMAGES_PER_AUCTION} photos · JPG, PNG, WebP or iPhone HEIC · Large photos are shrunk for you
                        </p>
                    </div>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                        multiple
                        className="hidden"
                        onChange={(e) => handleImageAdd(e.target.files!)}
                    />

                    {previews.length > 0 && (
                        <div className="grid grid-cols-3 gap-2">
                            {previews.map((src, i) => (
                                <div key={i} className="relative group aspect-square overflow-hidden bg-gray-100">
                                    <img
                                        src={src}
                                        alt=""
                                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                    />
                                    <button
                                        onClick={() => removeImage(i)}
                                        className="absolute top-2 right-2 h-6 w-6 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                    {i === 0 && (
                                        <span className="absolute bottom-2 left-2 rounded-full bg-black/70 text-white text-[10px] font-black px-2 py-0.5 uppercase tracking-widest">
                                            Cover
                                        </span>
                                    )}
                                </div>
                            ))}
                            {images.length < MAX_IMAGES_PER_AUCTION && (
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    className="aspect-square border-2 border-dashed border-gray-200 flex items-center justify-center text-gray-300 hover:border-black hover:text-black transition-colors duration-200"
                                >
                                    <Upload className="h-5 w-5" strokeWidth={1.5} />
                                </button>
                            )}
                        </div>
                    )}

                    {/* Optional video */}
                    <div>
                        <FieldLabel optional>Video</FieldLabel>
                        {videoPreview ? (
                            <div className="relative overflow-hidden rounded-xl border border-gray-200 bg-black">
                                <video
                                    src={videoPreview}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    className="w-full max-h-64 object-contain"
                                />
                                <button
                                    onClick={removeVideo}
                                    className="absolute top-2 right-2 h-6 w-6 bg-black/70 text-white flex items-center justify-center"
                                    aria-label="Remove video"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        ) : (
                            <button
                                onClick={() => videoInputRef.current?.click()}
                                className="w-full border-2 border-dashed border-gray-200 px-4 py-5 text-center text-xs text-gray-400 hover:border-black hover:text-black transition-colors duration-200 flex items-center justify-center gap-2"
                            >
                                <Video className="h-4 w-4" strokeWidth={1.5} />
                                Add a video - MP4 or WebM, up to 20MB and {MAX_VIDEO_DURATION_SECONDS} seconds
                            </button>
                        )}
                        <input
                            ref={videoInputRef}
                            type="file"
                            accept="video/mp4,video/webm"
                            className="hidden"
                            onChange={(e) => { if (e.target.files) handleVideoAdd(e.target.files); e.target.value = ''; }}
                        />
                        {videoError && <p className="text-[11px] text-red-500 mt-1">{videoError}</p>}
                    </div>

                    <div className="flex gap-3">
                        <button
                            onClick={() => setStep(1)}
                            className="flex-1 flex items-center justify-center gap-2 border border-gray-200 py-3 text-sm font-semibold text-black hover:border-black transition-colors"
                        >
                            <ArrowLeft className="h-4 w-4" /> Back
                        </button>
                        <button
                            onClick={() => setStep(3)}
                            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-amber-400 text-black py-3 text-sm font-extrabold hover:bg-amber-500 transition-colors"
                        >
                            Next: Set Price <ArrowRight className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            )}

            {/* ── Step 3: Pricing ── */}
            {step === 3 && (
                <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">

                    {/* Listing duration choice */}
                    <div>
                        <FieldLabel>Listing Duration</FieldLabel>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => setIsPermanent(true)}
                                className={`flex items-start gap-3 px-4 py-3.5 border-2 rounded-xl text-left transition-all ${
                                    isPermanent ? 'border-black bg-black text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400'
                                }`}
                            >
                                <Infinity className={`h-5 w-5 shrink-0 mt-0.5 ${isPermanent ? 'text-white' : 'text-gray-400'}`} />
                                <div>
                                    <p className="text-sm font-bold">Permanent</p>
                                    <p className={`text-xs mt-0.5 ${isPermanent ? 'text-white/65' : 'text-gray-400'}`}>Stays live until you take it down.</p>
                                </div>
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsPermanent(false)}
                                className={`flex items-start gap-3 px-4 py-3.5 border-2 rounded-xl text-left transition-all ${
                                    !isPermanent ? 'border-black bg-black text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400'
                                }`}
                            >
                                <Clock className={`h-5 w-5 shrink-0 mt-0.5 ${!isPermanent ? 'text-white' : 'text-gray-400'}`} />
                                <div>
                                    <p className="text-sm font-bold">Set a Timer</p>
                                    <p className={`text-xs mt-0.5 ${!isPermanent ? 'text-white/65' : 'text-gray-400'}`}>Closes automatically after a set time</p>
                                </div>
                            </button>
                        </div>

                        {/* Duration picker — only shown when timer is selected */}
                        {!isPermanent && (
                            <div className="mt-3 space-y-2">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {[{ label: '1 Day', hours: 24 }, { label: '3 Days', hours: 72 }, { label: '5 Days', hours: 120 }, { label: '7 Days', hours: 168 }].map(({ label, hours }) => (
                                        <button
                                            key={hours}
                                            type="button"
                                            onClick={() => { update('duration_hours', hours); update('duration_minutes', 0); setIsCustomDuration(false); }}
                                            className={`px-3 py-2 text-sm font-semibold border rounded-xl transition-colors ${
                                                !isCustomDuration && formData.duration_hours === hours
                                                    ? 'border-black bg-black text-white'
                                                    : 'border-gray-200 text-gray-600 hover:border-gray-400'
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsCustomDuration(true)}
                                    className={`w-full px-3 py-2 text-sm font-semibold border rounded-xl transition-colors ${
                                        isCustomDuration ? 'border-black bg-black text-white' : 'border-gray-200 text-gray-600 hover:border-gray-400'
                                    }`}
                                >
                                    Custom time
                                </button>
                                {isCustomDuration && (
                                    <div className="flex gap-2">
                                        <div className="flex flex-1 border border-gray-200 focus-within:border-black transition-colors rounded">
                                            <input
                                                type="number" min="0"
                                                value={formData.duration_hours || ''}
                                                onChange={(e) => update('duration_hours', Number(e.target.value))}
                                                placeholder="0"
                                                className="flex-1 px-3 py-2.5 text-sm text-black bg-white focus:outline-none"
                                            />
                                            <span className="flex items-center px-3 bg-gray-50 border-l border-gray-200 text-xs font-semibold text-gray-500">hrs</span>
                                        </div>
                                        <div className="flex flex-1 border border-gray-200 focus-within:border-black transition-colors rounded">
                                            <input
                                                type="number" min="0" max="59"
                                                value={formData.duration_minutes || ''}
                                                onChange={(e) => update('duration_minutes', Number(e.target.value))}
                                                placeholder="0"
                                                className="flex-1 px-3 py-2.5 text-sm text-black bg-white focus:outline-none"
                                            />
                                            <span className="flex items-center px-3 bg-gray-50 border-l border-gray-200 text-xs font-semibold text-gray-500">min</span>
                                        </div>
                                    </div>
                                )}
                                {errors.duration_hours && <p className="text-[11px] text-red-500">{errors.duration_hours}</p>}
                            </div>
                        )}
                    </div>
                    {/* Starting price */}
                    <div>
                        <FieldLabel>{isPermanent ? 'Price' : 'Starting Price'}</FieldLabel>
                        <div className={`flex border focus-within:border-black transition-colors ${errors.starting_price ? 'border-red-400' : 'border-gray-200'}`}>
                            <div className="flex items-center px-4 bg-gray-50 border-r border-gray-200 shrink-0">
                                <span className="text-sm font-semibold text-gray-500">GHS</span>
                            </div>
                            <input
                                type="number"
                                value={priceOnRequest ? '' : formData.starting_price || ''}
                                onChange={(e) => update('starting_price', Number(e.target.value))}
                                disabled={priceOnRequest}
                                placeholder={priceOnRequest ? 'On request' : '100.00'}
                                className="flex-1 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none disabled:bg-gray-50 disabled:cursor-not-allowed"
                            />
                        </div>
                        <label className="flex items-start gap-2 mt-3 text-sm text-gray-800 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={priceOnRequest}
                                onChange={(e) => {
                                    const on = e.target.checked;
                                    setPriceOnRequest(on);
                                    update('price_on_request', on);
                                }}
                                className="mt-1"
                            />
                            <span>
                                <span className="font-semibold">Price on request</span>
                                <span className="block text-[11px] text-gray-500">Hide the amount on your listing. Buyers see "On request" and message you to agree the amount.</span>
                            </span>
                        </label>
                        {isPermanent && <p className="text-[11px] text-gray-500 mt-1">Buyers see this as the listing price and can send you offers.</p>}
                        {errors.starting_price && <p className="text-[11px] text-red-500 mt-1">{errors.starting_price}</p>}
                    </div>

                    {!isPermanent && (
                        <div>
                            <FieldLabel>Minimum Bid Increment</FieldLabel>
                            <div className={`flex border focus-within:border-black transition-colors ${errors.min_increment ? 'border-red-400' : 'border-gray-200'}`}>
                                <div className="flex items-center px-4 bg-gray-50 border-r border-gray-200 shrink-0">
                                    <span className="text-sm font-semibold text-gray-500">GHS</span>
                                </div>
                                <input
                                    type="number"
                                    value={formData.min_increment || ''}
                                    onChange={(e) => update('min_increment', Number(e.target.value))}
                                    placeholder="50.00"
                                    className="flex-1 px-4 py-3 text-sm text-black placeholder-gray-400 bg-white focus:outline-none"
                                />
                            </div>
                            {errors.min_increment && <p className="text-[11px] text-red-500 mt-1">{errors.min_increment}</p>}
                        </div>
                    )}

                    {/* Summary box */}
                    <div className="border border-gray-200 p-4 space-y-2 bg-gray-50">
                        <p className="text-[11px] font-black text-black uppercase tracking-widest mb-3">Listing Summary</p>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Type</span>
                            <span className="font-semibold text-black">{isPermanent ? 'Permanent Listing' : 'Auction'}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Phone</span>
                            <span className="font-semibold text-black">{formData.brand} {formData.model || '—'}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Condition</span>
                            <span className="font-semibold text-black">{CONDITION_LABELS[formData.condition] ?? formData.condition}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">{isPermanent ? 'Price' : 'Starting at'}</span>
                            <span className="font-semibold text-black">{priceOnRequest ? 'On request' : `GHS ${formData.starting_price || '0'}`}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Photos</span>
                            <span className="font-semibold text-black">{images.length}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Location</span>
                            <span className="font-semibold text-black">{formatAuctionLocation(formData.listing_city, formData.meetup_area)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Delivery</span>
                            <span className="font-semibold text-black">{formData.delivery_available ? 'Yes' : 'No'}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Inspection</span>
                            <span className="font-semibold text-black">{formData.inspection_available ? 'Yes' : 'No'}</span>
                        </div>
                    </div>

                    {profile?.phone_number && whatsappOptIn !== null && (
                        <label className="flex items-start gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={whatsappOptIn}
                                onChange={(e) => setWhatsappOptIn(e.target.checked)}
                                className="mt-0.5 h-4 w-4 shrink-0 accent-[#25D366]"
                            />
                            <span>
                                <span className="block text-sm font-semibold text-black">
                                    Add a WhatsApp chat button to this listing
                                </span>
                                <span className="block text-xs text-gray-500 mt-0.5">
                                    Buyers will see a WhatsApp button that opens a chat with your saved number {profile.phone_number}, with a prewritten message they can review before sending. This makes your number visible to buyers. You can turn it off anytime in Settings &gt; Profile.
                                </span>
                            </span>
                        </label>
                    )}

                    {errors.submit && (
                        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-600 text-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            {errors.submit}
                        </div>
                    )}

                    <div className="flex gap-3">
                        <button
                            onClick={() => setStep(2)}
                            className="flex-1 flex items-center justify-center gap-2 border border-gray-200 py-3 text-sm font-semibold text-black hover:border-black transition-colors"
                        >
                            <ArrowLeft className="h-4 w-4" /> Back
                        </button>
                        <button
                            onClick={handleSubmit}
                            disabled={submitting}
                            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-amber-400 text-black py-3 text-sm font-extrabold hover:bg-amber-500 transition-colors disabled:opacity-60"
                        >
                            {submitting
                                ? 'Publishing…'
                                : <><span>{isPermanent ? 'Publish Listing' : 'Publish Auction'}</span><ArrowRight className="h-4 w-4" /></>
                            }
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
                    }
