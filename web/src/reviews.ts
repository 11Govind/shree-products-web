import { useEffect, useState } from "react";
import type { Review } from "../../shared/orders";
import { fetchReviews } from "./api";

let loaded: Review[] | null = null;

/** Approved reviews of delivered orders. Empty until loaded, and if loading fails. */
export function useReviews(): Review[] {
  const [reviews, setReviews] = useState<Review[]>(loaded ?? []);
  useEffect(() => {
    if (loaded) return;
    const controller = new AbortController();
    fetchReviews(controller.signal).then(
      (data) => setReviews((loaded = data.reviews)),
      () => undefined,
    );
    return () => controller.abort();
  }, []);
  return reviews;
}
