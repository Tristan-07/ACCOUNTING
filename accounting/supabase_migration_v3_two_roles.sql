-- ==============================================================================
-- PHILIPPINE GOVERNMENT ACCOUNTING SYSTEM (COA / GAM)
-- FORWARD MIGRATION v3.0: TWO-ROLE SYSTEM (ADMIN & USER), SINGLE-ADMIN LOCK,
-- ADMIN USER APPROVAL, AND USER-OWN-DATA ISOLATION
-- ==============================================================================

-- 1. Allow 'user' role in profiles_role_check (keeping legacy values valid)
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('admin', 'user', 'accounting_staff', 'reviewer', 'approver', 'accountant', 'auditor')) NOT VALID;

-- 2. Enforce ONLY ONE Admin account in the entire database
-- (If multiple admins existed from another project, demote extras before creating index)
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_admin_profile
    ON public.profiles ((role))
    WHERE role = 'admin';

-- 3. Update handle_new_user() so new signups (Email or Google) default to 'user'
--    and require Admin approval (is_active = false) before accessing workspace
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_name TEXT;
BEGIN
    v_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1)
    );

    INSERT INTO public.profiles (id, email, full_name, role, agency, department, is_active)
    VALUES (
        NEW.id,
        NEW.email,
        v_name,
        'user',
        COALESCE(NEW.raw_user_meta_data->>'agency', 'Government Agency / State University'),
        COALESCE(NEW.raw_user_meta_data->>'department', 'Accounting Division'),
        false
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

-- 4. Update RBAC helper so 'user' has standard data-entry permissions
CREATE OR REPLACE FUNCTION public.has_any_role(p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND is_active = true
          AND (
              role = ANY(p_roles)
              OR (role = 'user' AND 'accounting_staff' = ANY(p_roles))
          )
    );
$$;

-- 5. Tighten Transactions RLS: Admin sees all; User sees & manages ONLY their own data
DROP POLICY IF EXISTS "Transactions: authenticated read" ON public.transactions;
CREATE POLICY "Transactions: owner or admin read"
    ON public.transactions FOR SELECT TO authenticated
    USING (
        public.has_any_role(ARRAY['admin'])
        OR (
            created_by = auth.uid()
            AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_active = true)
        )
    );

DROP POLICY IF EXISTS "Transactions: authorized create" ON public.transactions;
CREATE POLICY "Transactions: authorized create"
    ON public.transactions FOR INSERT TO authenticated
    WITH CHECK (
        public.has_any_role(ARRAY['admin', 'user', 'accounting_staff'])
        AND created_by = auth.uid()
        AND status = 'Draft'
    );

-- 6. Tighten Profiles RLS: Users can update their own name/agency/department ONLY (not role/is_active)
DROP POLICY IF EXISTS "Profiles: self update" ON public.profiles;
CREATE POLICY "Profiles: admin full update"
    ON public.profiles FOR UPDATE TO authenticated
    USING (public.has_any_role(ARRAY['admin']))
    WITH CHECK (public.has_any_role(ARRAY['admin']));

CREATE POLICY "Profiles: self profile info update"
    ON public.profiles FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (
        id = auth.uid()
        AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
        AND is_active = (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid())
    );
