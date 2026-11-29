-- Link local organizations to Clerk Organizations.
-- Membership and roles for Clerk-linked orgs are read from the user's Clerk session
-- token on every request; organization_members is kept in sync as a cache for
-- analytics/audit. Personal workspaces keep clerk_org_id = NULL.

ALTER TABLE organizations
ADD COLUMN IF NOT EXISTS clerk_org_id VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_clerk_org_id
ON organizations(clerk_org_id)
WHERE clerk_org_id IS NOT NULL;
