-- Per-unit "review us on Google" link sent to the customer after the service (#267, phase 0).
-- Mirrors parseGoogleReviewUrl (src/domain/utils/google-review.ts): https only, Google hosts only.
ALTER TABLE public.units ADD COLUMN google_review_url text;

ALTER TABLE public.units ADD CONSTRAINT units_google_review_url_valid CHECK (
  google_review_url IS NULL OR (
    char_length(google_review_url) <= 500
    AND google_review_url ~ '^https://(g\.page|maps\.app\.goo\.gl|goo\.gl|((www|search|maps|business)\.)?google\.com(\.br)?)/[^[:space:]]*$'
  )
);

-- Table-level grants already cover authenticated and service_role; anon only has
-- column grants for the public page, so the link stays out of the anonymous API.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.units TO service_role;
