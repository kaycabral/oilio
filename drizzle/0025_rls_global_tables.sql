-- RLS on the tables that were left without it (#90). These are global by
-- contract (no org_id scope: identity, event logs, public directory, Stripe
-- indexes, funnels), so the policies do not filter rows: they grant the
-- oilio_app runtime role exactly the commands it already holds and nothing
-- else. Every other role without BYPASSRLS (anon, authenticated, service_role
-- via the Data API) has no policy and therefore sees and writes zero rows, on
-- top of the privilege revocation in 0023. FORCE stays off: tenant isolation
-- is not at stake here, and the owner (migrations, seed resets) keeps working.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "users_app_all" ON "users" FOR ALL TO oilio_app USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "projections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "projections_app_all" ON "projections" FOR ALL TO oilio_app USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "public_org_directory" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "public_org_directory_app_all" ON "public_org_directory" FOR ALL TO oilio_app USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "stripe_webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "stripe_webhook_events_app_all" ON "stripe_webhook_events" FOR ALL TO oilio_app USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "org_billing_stripe_index" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "org_billing_stripe_index_app_all" ON "org_billing_stripe_index" FOR ALL TO oilio_app USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "client_funnel_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "client_funnel_events_app_all" ON "client_funnel_events" FOR ALL TO oilio_app USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "member_funnel_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "member_funnel_events_app_all" ON "member_funnel_events" FOR ALL TO oilio_app USING (true) WITH CHECK (true);--> statement-breakpoint
-- Append-only event logs (0024): oilio_app only reads and inserts.
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "events_app_select" ON "events" FOR SELECT TO oilio_app USING (true);--> statement-breakpoint
CREATE POLICY "events_app_insert" ON "events" FOR INSERT TO oilio_app WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "pii_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "pii_events_app_select" ON "pii_events" FOR SELECT TO oilio_app USING (true);--> statement-breakpoint
CREATE POLICY "pii_events_app_insert" ON "pii_events" FOR INSERT TO oilio_app WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "product_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "product_events_app_select" ON "product_events" FOR SELECT TO oilio_app USING (true);--> statement-breakpoint
CREATE POLICY "product_events_app_insert" ON "product_events" FOR INSERT TO oilio_app WITH CHECK (true);
