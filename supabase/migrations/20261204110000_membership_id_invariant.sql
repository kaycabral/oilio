-- Membership ids are org_id || '_' || user_id: the app looks memberships up by
-- that id (membershipDocId) and member_operations.member_id points at it. A row
-- whose user_id changed without its id leaves the member locked out of the org.

ALTER TABLE public.memberships
  ADD CONSTRAINT memberships_id_matches_user CHECK (id = org_id || '_' || user_id);

ALTER TABLE public.member_operations
  ADD CONSTRAINT member_operations_member_id_matches_user CHECK (member_id = org_id || '_' || user_id);
