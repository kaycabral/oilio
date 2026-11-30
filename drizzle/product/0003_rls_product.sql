-- RLS on the product catalog (#90). Global table, no tenant scope: the policy
-- grants the oilio_app runtime role the DML it already holds (0002); any other
-- role without BYPASSRLS gets no rows. FORCE off: the owner keeps working.
ALTER TABLE "product" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "product_app_all" ON "product" FOR ALL TO oilio_app USING (true) WITH CHECK (true);
