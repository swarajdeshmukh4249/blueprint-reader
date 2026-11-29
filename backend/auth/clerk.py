import contextvars
import logging
import os
import re
import uuid
from typing import Optional

from clerk_backend_api import Clerk
from clerk_backend_api.security import verify_token
from clerk_backend_api.security.types import VerifyTokenOptions
from fastapi import HTTPException, Depends, Header
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models import get_db, OrganizationMember, User, Organization

logger = logging.getLogger(__name__)

CLERK_SECRET_KEY = os.getenv("CLERK_SECRET_KEY")
CLERK_JWT_KEY = os.getenv("CLERK_JWT_KEY")  # optional PEM for networkless verify

clerk = Clerk(bearer_auth=CLERK_SECRET_KEY)

# Optional azp allow-list. Leave unset unless CLERK_AUTHORIZED_PARTIES is configured,
# so local/dev hosts don't get false "Invalid token" failures.
_AUTHORIZED_PARTIES = None
_raw_parties = os.getenv("CLERK_AUTHORIZED_PARTIES")
if _raw_parties:
    _AUTHORIZED_PARTIES = [origin.strip() for origin in _raw_parties.split(",") if origin.strip()]


# ── Organization roles ───────────────────────────────────────────────────────
#
# Two kinds of organization exist in the database:
#   * Personal workspaces (clerk_org_id IS NULL): membership lives in
#     organization_members, exactly as before.
#   * Company organizations mirrored from Clerk Organizations (clerk_org_id set):
#     Clerk is the source of truth. Access and role are read from the *current*
#     session token's active-organization claim, so removing someone in Clerk
#     revokes access as soon as their short-lived token refreshes (~60s), with no
#     webhook needed. organization_members is kept in sync as a cache only.
#
# App roles: admin (manage org + everything), estimator (upload/analyze/edit),
# viewer (read-only).

ADMIN_ROLES = {"admin", "owner"}
WRITE_ROLES = {"admin", "owner", "estimator", "editor", "member"}

_CLERK_ROLE_MAP = {
    "admin": "admin",
    "estimator": "estimator",
    "member": "estimator",  # Clerk's default non-admin role
    "viewer": "viewer",
}

# Active org for the current request, set by get_current_user_db.
# Shape: {"clerk_org_id": str, "role": str, "slug": str|None, "org_id": str}
_request_active_org: contextvars.ContextVar[Optional[dict]] = contextvars.ContextVar(
    "clerk_active_org", default=None
)


def _map_clerk_role(raw: Optional[str]) -> str:
    role = str(raw or "").strip().lower()
    if role.startswith("org:"):
        role = role[4:]
    return _CLERK_ROLE_MAP.get(role, "viewer")


def active_org_from_claims(claims: dict) -> Optional[dict]:
    """Extract the active Clerk organization from session claims (v2 or v1 format)."""
    if not isinstance(claims, dict):
        return None
    compact = claims.get("o")
    if isinstance(compact, dict) and compact.get("id"):
        return {
            "clerk_org_id": str(compact["id"]),
            "role": _map_clerk_role(compact.get("rol")),
            "slug": compact.get("slg"),
        }
    if claims.get("org_id"):
        return {
            "clerk_org_id": str(claims["org_id"]),
            "role": _map_clerk_role(claims.get("org_role")),
            "slug": claims.get("org_slug"),
        }
    return None


def _as_uuid(value) -> Optional[uuid.UUID]:
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError):
        return None


async def verify_jwt(token: str) -> dict:
    """Verify Clerk session JWT and return claims (includes `sub` user id)."""
    if not token:
        raise HTTPException(status_code=401, detail="No token provided")

    if not CLERK_SECRET_KEY and not CLERK_JWT_KEY:
        logger.error("CLERK_SECRET_KEY / CLERK_JWT_KEY not configured")
        raise HTTPException(status_code=401, detail="Invalid token")

    try:
        options = VerifyTokenOptions(
            secret_key=CLERK_SECRET_KEY if not CLERK_JWT_KEY else None,
            jwt_key=CLERK_JWT_KEY,
            authorized_parties=_AUTHORIZED_PARTIES,
        )
        decoded = verify_token(token, options)
        logger.debug("Token verified successfully for user: %s", decoded.get("sub"))
        return decoded
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Token verification failed: %s: %s", type(e).__name__, e)
        raise HTTPException(status_code=401, detail="Invalid token")

async def get_user_from_clerk(user_id: str) -> dict:
    """Fetch user data from Clerk"""
    try:
        user = clerk.users.get(user_id=user_id)
        # Normalize SDK response to a plain dict the rest of the app expects
        if hasattr(user, "model_dump"):
            return user.model_dump()
        if hasattr(user, "dict"):
            return user.dict()
        if isinstance(user, dict):
            return user
        # Fallback: attribute access used by get_current_user_db
        email_addresses = getattr(user, "email_addresses", None) or []
        emails = []
        for e in email_addresses:
            if isinstance(e, dict):
                emails.append(e)
            else:
                emails.append({
                    "email_address": getattr(e, "email_address", None),
                })
        return {
            "email_addresses": emails,
            "first_name": getattr(user, "first_name", None),
            "last_name": getattr(user, "last_name", None),
            "profile_image_url": getattr(user, "image_url", None) or getattr(user, "profile_image_url", None),
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to fetch Clerk user %s: %s", user_id, e)
        raise HTTPException(status_code=404, detail="User not found")

async def get_current_user(
    authorization: str = Header(..., alias="Authorization")
) -> dict:
    """Get current user from JWT token"""
    if not authorization:
        raise HTTPException(status_code=401, detail="No authorization header")

    token = authorization.replace("Bearer ", "")
    user_data = await verify_jwt(token)
    return user_data


async def get_current_user_with_org(
    authorization: str = Header(..., alias="Authorization"),
    db: Session = Depends(get_db)
) -> tuple:
    """Get current user and the organization ids they can access."""
    user = await get_current_user_db(authorization=authorization, db=db)
    user_data = getattr(user, "_claims", {}) or {}
    org_ids = [str(org_id) for org_id in accessible_organization_ids(user, db)]
    return user_data, org_ids


def _ensure_personal_org(db: Session, existing_user: User) -> Organization:
    """Return the user's personal workspace, creating it on first use."""
    personal = (
        db.query(Organization)
        .join(OrganizationMember, OrganizationMember.organization_id == Organization.id)
        .filter(
            OrganizationMember.user_id == existing_user.id,
            Organization.clerk_org_id.is_(None),
        )
        .first()
    )
    if personal:
        return personal

    org_name = (
        f"{existing_user.first_name}'s Workspace"
        if existing_user.first_name
        else "Personal Workspace"
    )
    base_slug = (
        f"{existing_user.email.split('@')[0]}-org"
        if existing_user.email
        else f"user-{existing_user.id}"
    )
    slug = base_slug
    if db.query(Organization).filter(Organization.slug == slug).first():
        slug = f"{base_slug}-{str(existing_user.id)[:8]}"

    org = Organization(name=org_name, slug=slug)
    db.add(org)
    db.commit()
    db.refresh(org)

    db.add(OrganizationMember(
        id=uuid.uuid4(),
        user_id=existing_user.id,
        organization_id=org.id,
        role='admin',
        invited_by=existing_user.id,
    ))
    db.commit()
    return org


def _fetch_clerk_org_name(clerk_org_id: str, fallback_slug: Optional[str]) -> tuple:
    """Best-effort lookup of a Clerk organization's display name and slug."""
    try:
        org = clerk.organizations.get(organization_id=clerk_org_id)
        name = getattr(org, "name", None) or (org.get("name") if isinstance(org, dict) else None)
        slug = getattr(org, "slug", None) or (org.get("slug") if isinstance(org, dict) else None)
        if name:
            return name, slug or fallback_slug
    except Exception as e:  # network/permission problems must not block sign-in
        logger.warning("Could not fetch Clerk organization %s: %s", clerk_org_id, e)
    return (fallback_slug or "Organization").replace("-", " ").title(), fallback_slug


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", str(value or "").lower()).strip("-")
    return slug[:80] or "org"


def sync_clerk_organization(db: Session, user: User, active: dict) -> Organization:
    """Mirror the token's active Clerk organization + this user's role into the DB."""
    clerk_org_id = active["clerk_org_id"]
    org = db.query(Organization).filter(Organization.clerk_org_id == clerk_org_id).first()

    if not org:
        name, clerk_slug = _fetch_clerk_org_name(clerk_org_id, active.get("slug"))
        slug = _slugify(clerk_slug or name)
        if db.query(Organization).filter(Organization.slug == slug).first():
            slug = f"{slug}-{_slugify(clerk_org_id)[-8:]}"
        org = Organization(
            name=name,
            slug=slug,
            clerk_org_id=clerk_org_id,
            plan_tier='team',
            max_users=100,
            max_projects=1000,
            max_storage_gb=100,
        )
        db.add(org)
        try:
            db.commit()
        except IntegrityError:
            # Another request created it concurrently.
            db.rollback()
            org = db.query(Organization).filter(Organization.clerk_org_id == clerk_org_id).first()
            if org is None:
                raise
        db.refresh(org)

    member = db.query(OrganizationMember).filter(
        OrganizationMember.organization_id == org.id,
        OrganizationMember.user_id == user.id,
    ).first()
    if member is None:
        db.add(OrganizationMember(
            id=uuid.uuid4(),
            organization_id=org.id,
            user_id=user.id,
            role=active["role"],
        ))
        db.commit()
    elif member.role != active["role"]:
        member.role = active["role"]
        db.commit()

    return org


async def get_current_user_db(
    authorization: str = Header(..., alias="Authorization"),
    db: Session = Depends(get_db)
) -> User:
    """Get current user from JWT token and return database User object.

    Also resolves the request's active organization:
      * the Clerk organization selected in the org switcher, if any, or
      * the user's personal workspace otherwise.
    The resolved id is exposed as ``user.active_organization_id``.
    """
    if not authorization:
        raise HTTPException(status_code=401, detail="No authorization header")

    token = authorization.replace("Bearer ", "")
    user_data = await verify_jwt(token)

    clerk_user_id = user_data.get('sub')
    user = db.query(User).filter(User.clerk_user_id == clerk_user_id).first()

    if not user:
        clerk_user = await get_user_from_clerk(clerk_user_id)
        user = User(
            clerk_user_id=clerk_user_id,
            email=clerk_user.get('email_addresses', [{}])[0].get('email_address') if clerk_user.get('email_addresses') else '',
            first_name=clerk_user.get('first_name'),
            last_name=clerk_user.get('last_name'),
            avatar_url=clerk_user.get('profile_image_url')
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    personal_org = _ensure_personal_org(db, user)

    active = active_org_from_claims(user_data)
    if active:
        org = sync_clerk_organization(db, user, active)
        _request_active_org.set({**active, "org_id": str(org.id)})
        user.active_organization_id = org.id
        user.active_organization_role = active["role"]
    else:
        _request_active_org.set(None)
        user.active_organization_id = personal_org.id
        user.active_organization_role = "admin"

    user._claims = user_data
    return user


def get_user_role_in_organization(user_id: str, organization_id: str, db: Session) -> Optional[str]:
    """Return the user's role in an organization, or None if they have no access."""
    org_uuid = _as_uuid(organization_id)
    user_uuid = _as_uuid(user_id)
    if org_uuid is None or user_uuid is None:
        return None

    org = db.query(Organization).filter(Organization.id == org_uuid).first()
    if org is None:
        return None

    if org.clerk_org_id:
        active = _request_active_org.get()
        if active and active["clerk_org_id"] == org.clerk_org_id:
            return active["role"]
        return None

    member = db.query(OrganizationMember).filter(
        OrganizationMember.user_id == user_uuid,
        OrganizationMember.organization_id == org_uuid
    ).first()
    return member.role if member else None


def accessible_organization_ids(user, db: Session) -> list:
    """Organization ids the user may read in this request.

    Personal workspaces from the membership table, plus the active Clerk
    organization. Stale cached memberships of other Clerk orgs are excluded.
    Accepts a User or a user id.
    """
    user_uuid = _as_uuid(getattr(user, "id", user))
    ids = [
        org_id for (org_id,) in (
            db.query(Organization.id)
            .join(OrganizationMember, OrganizationMember.organization_id == Organization.id)
            .filter(
                OrganizationMember.user_id == user_uuid,
                Organization.clerk_org_id.is_(None),
            )
            .all()
        )
    ]
    active = _request_active_org.get()
    if active:
        active_id = _as_uuid(active["org_id"])
        if active_id and active_id not in ids:
            ids.append(active_id)
    return ids


def require_organization_role(required_roles: list[str]):
    """Dependency to require specific role(s) in organization"""
    async def role_dependency(
        organization_id: str,
        current_user: User = Depends(get_current_user_db),
        db: Session = Depends(get_db)
    ):
        user_role = get_user_role_in_organization(str(current_user.id), organization_id, db)

        if user_role is None:
            raise HTTPException(
                status_code=403,
                detail="User is not a member of this organization"
            )

        if user_role not in required_roles:
            raise HTTPException(
                status_code=403,
                detail=f"User role '{user_role}' does not have required permissions. Required: {required_roles}"
            )

        return current_user
    return role_dependency

def require_role(required_role: str):
    """Dependency to require specific role (legacy - use require_organization_role)"""
    return require_organization_role([required_role])


def check_organization_access(user_id: str, organization_id: str, db: Session) -> bool:
    """Check if user has (at least read) access to organization."""
    return get_user_role_in_organization(user_id, organization_id, db) is not None


def check_organization_write_access(user_id: str, organization_id: str, db: Session) -> bool:
    """Check if user may create/modify data in the organization (not a viewer)."""
    return get_user_role_in_organization(user_id, organization_id, db) in WRITE_ROLES


def require_write_access(user: User, organization_id, db: Session) -> None:
    """Raise 403 unless the user can modify data in this organization."""
    role = get_user_role_in_organization(str(user.id), str(organization_id), db)
    if role is None:
        raise HTTPException(status_code=403, detail="Access denied to this organization")
    if role not in WRITE_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Your role in this organization is view-only. Ask an admin for Estimator access.",
        )


def check_project_access(user_id: str, project_id: str, db: Session) -> bool:
    """Check if user has access to project through organization membership"""
    from models import Project

    project_uuid = _as_uuid(project_id)
    if project_uuid is None:
        return False
    project = db.query(Project).filter(Project.id == project_uuid).first()
    if not project:
        return False

    return check_organization_access(user_id, str(project.organization_id), db)


def check_project_write_access(user_id: str, project_id: str, db: Session) -> bool:
    """Check if user may upload/analyze/delete within a project (not a viewer)."""
    from models import Project

    project_uuid = _as_uuid(project_id)
    if project_uuid is None:
        return False
    project = db.query(Project).filter(Project.id == project_uuid).first()
    if not project:
        return False

    return check_organization_write_access(user_id, str(project.organization_id), db)
