"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { Star, UserRound, X } from "lucide-react";

const FOCUS_RING =
  "focus:outline-none focus-visible:[outline:2px_solid_#FF9540] focus-visible:[outline-offset:2px]";

/** পদের একটা অনুমোদিত review — server থেকে আসা, client-এ শুধু দেখানো হয়। */
export type ProductReview = {
  id: string;
  rating: number;
  comment: string | null;
  authorName: string;
  authorImage: string | null;
  /** ISO string; null হলে তারিখটা দেখানো হয় না। */
  createdAt: string | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  dishTitle: string;
  /** গড় রেটিং (যেমন 4.7)। */
  rating: number;
  /** মোট অনুমোদিত review — তালিকার দৈর্ঘ্য নয়, কারণ তালিকা ৫০-এ কাটা হয়। */
  reviewCount: number;
  reviews: ProductReview[];
  /**
   * true = এগুলো নমুনা (সত্যিকারের review এখনো নেই)। তখন তারা-ভাগের
   * বারগুলো দেখানো হয় না — নমুনা দুটো থেকে বানানো ভাগ ২০টা review-র
   * সংখ্যার সাথে মিলত না, অর্থাৎ ভুল তথ্য হতো।
   */
  isSample?: boolean;
};

/** একবারে কটা review দেখানো হবে; "Show more" চাপলে আরও এতগুলো। */
const PAGE_SIZE = 5;
/** এর বেশি review থাকলে তবেই বাছাইয়ের বোতামগুলো দেখা যায়। */
const SORT_MIN_REVIEWS = 4;

type SortKey = "newest" | "highest" | "lowest";
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "newest", label: "Newest" },
  { key: "highest", label: "Highest" },
  { key: "lowest", label: "Lowest" },
];

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

function Stars({
  value,
  className = "h-4 w-4",
}: {
  value: number;
  className?: string;
}) {
  return (
    <span className="flex items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((position) => (
        <Star
          key={position}
          className={`${className} ${
            position <= Math.round(value)
              ? "fill-[#FF9540] text-[#FF9540]"
              : "text-black/20"
          }`}
          strokeWidth={1.5}
        />
      ))}
    </span>
  );
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * src/components/menu/ReviewsDialog.tsx
 *
 * "(20 Reviews)"-এ ক্লিক করলে খোলে — পদটার সব অনুমোদিত review একটা
 * জায়গায়: উপরে গড় রেটিং আর তারা-ভাগ, নিচে একে একে review।
 *
 * ⚠️ খোলা না থাকলে কিছুই render হয় না (`return null`), তাই পাতার
 * প্রথম লোডে এর কোনো খরচ নেই, আর `document` নিয়ে server-render সমস্যাও নেই
 * (portal কেবল খোলার পর, অর্থাৎ browser-এ তৈরি হয়)।
 *
 * ⚠️ accessibility: Escape বা বাইরে ক্লিকে বন্ধ, Tab ভেতরেই ঘোরে, খোলার
 * সময় পেছনের পাতা scroll হয় না, আর বন্ধ হলে focus ফিরে যায় যে
 * বোতামটা দিয়ে খোলা হয়েছিল সেখানে।
 */
export default function ReviewsDialog({ open, ...rest }: Props) {
  // ⚠️ বন্ধ থাকলে ভেতরের অংশটা mount-ই হয় না, তাই প্রতিবার খোলার সময়
  // বাছাই আর "Show more" আপনা থেকেই শুরুর অবস্থায় — আগের বার "Lowest"
  // বেছে রাখলে পরেরবার সেটাই দেখে খদ্দের ভাবতেন কিছু হারিয়ে গেছে।
  // (effect-এ setState করে reset করা যেত, কিন্তু React সেটাকে cascading
  // render বলে — আর এই ভাবে কোনো effect-ই লাগে না।)
  if (!open) return null;
  return <ReviewsDialogContent {...rest} />;
}

function ReviewsDialogContent({
  onClose,
  dishTitle,
  rating,
  reviewCount,
  reviews,
  isSample = false,
}: Omit<Props, "open">) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // ⚠️ ref-এর মান render-এর সময় লেখা যায় না (react-hooks/refs) — effect-এ।
  // এতে keydown listener-এর effect-টা `onClose` বদলালেও আবার চলে না, তাই
  // ProductDetail প্রতিবার নতুন inline `onClose` পাঠালেও focus নড়ে না।
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const [sort, setSort] = useState<SortKey>("newest");
  const [visible, setVisible] = useState(PAGE_SIZE);

  // সার্ভার review পাঠায় নতুন থেকে পুরনো। sort() এখন stable, তাই সমান
  // তারার মধ্যে নতুনটাই আগে থাকে।
  const sorted = useMemo(() => {
    if (sort === "newest") return reviews;
    const direction = sort === "highest" ? -1 : 1;
    return [...reviews].sort((a, b) => direction * (a.rating - b.rating));
  }, [reviews, sort]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  // তারা-ভাগ: ৫ থেকে ১।
  const counts = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: reviews.filter((review) => review.rating === stars).length,
  }));
  const countTotal = reviews.length;
  const hiddenCount = Math.max(0, reviewCount - reviews.length);

  return createPortal(
    <div className="fixed inset-0 z-[100]">
      {/* পেছনের ছায়া — ক্লিকে বন্ধ। */}
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reviews-dialog-title"
        className="absolute inset-x-0 bottom-0 flex max-h-[88vh] flex-col overflow-hidden rounded-t-[30px] bg-white md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[80vh] md:w-full md:max-w-[640px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[30px]"
      >
        {/* হেডার */}
        <div className="flex items-start justify-between gap-4 border-b border-black/10 px-5 py-5 md:px-[30px]">
          <div className="min-w-0">
            <h2
              id="reviews-dialog-title"
              className="font-frank-ruhl text-[24px] font-semibold leading-[1.14] tracking-[-0.01em] text-black md:text-[28px]"
            >
              Customer Reviews
            </h2>
            <p className="mt-1 truncate font-sora text-[13px] leading-[1.4] text-black/70 md:text-[14px]">
              {dishTitle}
            </p>
          </div>

          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close reviews"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F9F6F3] text-black transition-opacity hover:opacity-80 ${FOCUS_RING}`}
          >
            <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        {/* স্ক্রল হওয়া অংশ */}
        <div className="flex-1 overflow-y-auto px-5 py-5 md:px-[30px] md:py-6">
          {/* সারাংশ — বড় সংখ্যা + তারা/গণনা পাশাপাশি, ডানে তারা-ভাগ (থাকলে)। */}
          <div className="flex flex-col gap-5 rounded-[20px] bg-[#F9F6F3] p-5 sm:flex-row sm:items-center sm:gap-8">
            <div className="flex shrink-0 items-center gap-4">
              <span className="font-frank-ruhl text-[48px] font-semibold leading-none text-black">
                {rating.toFixed(1)}
              </span>
              <div className="flex flex-col gap-2">
                <Stars value={rating} className="h-5 w-5" />
                <span className="font-sora text-[13px] leading-none text-black/70">
                  {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
                </span>
              </div>
            </div>

            {!isSample && countTotal > 0 && (
              <ul
                className="flex min-w-0 flex-1 flex-col gap-2"
                aria-label="Rating breakdown"
              >
                {counts.map(({ stars, count }) => (
                  <li key={stars} className="flex items-center gap-3">
                    <span className="w-8 shrink-0 font-sora text-[13px] leading-none text-black/70">
                      {stars} ★
                    </span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-white">
                      <span
                        className="block h-full rounded-full bg-[#FF9540]"
                        style={{ width: `${(count / countTotal) * 100}%` }}
                      />
                    </span>
                    <span className="w-6 shrink-0 text-right font-sora text-[13px] leading-none text-black/70">
                      {count}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* বাছাই — ৩টার কম review-তে অর্থহীন, নমুনায় তো নয়ই। */}
          {!isSample && reviews.length >= SORT_MIN_REVIEWS && (
            <div
              className="mt-5 flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Sort reviews"
            >
              {SORT_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => {
                    setSort(option.key);
                    setVisible(PAGE_SIZE);
                  }}
                  aria-pressed={sort === option.key}
                  className={`rounded-full px-4 py-2 font-sora text-[13px] font-medium leading-none transition-colors ${FOCUS_RING} ${
                    sort === option.key
                      ? "bg-black text-white"
                      : "bg-[#F9F6F3] text-black hover:bg-black/10"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}

          {/* review-এর তালিকা — প্রতিটা cream কার্ড, তারা ডানে। */}
          {reviews.length === 0 ? (
            <p className="py-10 text-center font-sora text-[14px] text-black/70">
              No reviews yet.
            </p>
          ) : (
            <>
              <ul className="mt-5 flex flex-col gap-3">
                {sorted.slice(0, visible).map((review) => {
                  const date = formatDate(review.createdAt);
                  const comment = review.comment?.trim();
                  return (
                    <li
                      key={review.id}
                      className="flex flex-col gap-3 rounded-[20px] bg-[#F9F6F3] p-4 md:p-5"
                    >
                      <div className="flex items-center gap-3">
                        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white">
                          {review.authorImage ? (
                            <Image
                              src={review.authorImage}
                              alt=""
                              fill
                              sizes="40px"
                              unoptimized
                              className="object-cover"
                            />
                          ) : (
                            <UserRound
                              className="h-5 w-5 text-black/30"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          )}
                        </span>

                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <p className="truncate font-frank-ruhl text-[18px] font-medium leading-[1.2] text-black">
                            {review.authorName}
                          </p>
                          {date && (
                            <span className="font-sora text-[12px] leading-none text-black/50">
                              {date}
                            </span>
                          )}
                        </div>

                        <div className="shrink-0">
                          <Stars value={review.rating} />
                          <span className="sr-only">
                            {review.rating} out of 5 stars
                          </span>
                        </div>
                      </div>

                      {comment ? (
                        <p className="whitespace-pre-line break-words font-sora text-[14px] leading-[1.6] text-black/80">
                          {comment}
                        </p>
                      ) : (
                        <p className="font-sora text-[13px] leading-[1.6] text-black/50">
                          Rated this dish without a written comment.
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>

              {sorted.length > visible && (
                <button
                  type="button"
                  onClick={() => setVisible((prev) => prev + PAGE_SIZE)}
                  className={`mt-4 flex h-[46px] w-full items-center justify-center rounded-[90px] border border-black px-5 font-sora text-[15px] font-semibold leading-[1.3] text-black transition-colors hover:bg-black hover:text-white ${FOCUS_RING}`}
                >
                  Show more reviews ({sorted.length - visible} left)
                </button>
              )}
            </>
          )}

          {hiddenCount > 0 && !isSample && (
            <p className="mt-5 text-center font-sora text-[13px] text-black/50">
              Showing the latest {reviews.length} of {reviewCount} reviews.
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
