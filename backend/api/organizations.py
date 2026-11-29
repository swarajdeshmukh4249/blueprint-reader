from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
import uuid

from models import get_db, Organization, User, OrganizationMember
from auth.clerk import (
    get_current_user_db,
    check_organization_access,
    accessible_organization_ids,
    ADMIN_ROLES,
    WRITE_ROLES,
)

router = APIRouter(prefix="/organizations", tags=["organizations"])


class CurrentOrganizationResponse(BaseModel):
    id: str
    name: str
    slug: str
    is_personal: bool
    role: str
    can_edit: bool
    can_manage: bool


@router.get("/current", response_model=CurrentOrganizationResponse)
async def get_current_organization(
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """The organization this request is scoped to, and the caller's role in it.

    This is the Clerk organization picked in the org switcher, or the user's
    personal workspace when none is selected. The UI uses `can_edit` to hide
    upload/edit controls from viewers.
    """
    org = db.query(Organization).filter(Organization.id == current_user.active_organization_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    role = current_user.active_organization_role
    return CurrentOrganizationResponse(
        id=str(org.id),
        name=org.name,
        slug=org.slug,
        is_personal=org.clerk_org_id is None,
        role=role,
        can_edit=role in WRITE_ROLES,
        can_manage=role in ADMIN_ROLES,
    )

class OrganizationCreate(BaseModel):
    name: str
    slug: Optional[str] = None
    logo_url: Optional[str] = None
    brand_color: Optional[str] = None

class OrganizationUpdate(BaseModel):
    name: Optional[str] = None
    logo_url: Optional[str] = None
    brand_color: Optional[str] = None
    settings: Optional[dict] = None

class OrganizationResponse(BaseModel):
    id: str
    name: str
    slug: str
    logo_url: Optional[str]
    brand_color: Optional[str]
    plan_tier: str
    max_users: int
    max_projects: int
    max_storage_gb: int
    created_at: datetime

@router.post("/", response_model=OrganizationResponse)
async def create_organization(
    org: OrganizationCreate,
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """Create a new organization"""

    user = current_user

    # Auto-generate slug if not provided
    slug = org.slug
    if not slug:
        slug = org.name.lower().replace(' ', '-').replace('_', '-')
    
    # Check if slug is available
    existing = db.query(Organization).filter(Organization.slug == slug).first()
    if existing:
        raise HTTPException(status_code=400, detail="Slug already taken")
    
    # Create organization
    new_org = Organization(
        name=org.name,
        slug=slug,
        logo_url=org.logo_url,
        brand_color=org.brand_color
    )
    
    db.add(new_org)
    db.commit()
    db.refresh(new_org)
    
    # Add creator as admin
    if user:
        member = OrganizationMember(
            organization_id=new_org.id,
            user_id=user.id,
            role='admin',
            invited_by=user.id
        )
        db.add(member)
        db.commit()
    
    return OrganizationResponse(
        id=str(new_org.id),
        name=new_org.name,
        slug=new_org.slug,
        logo_url=new_org.logo_url,
        brand_color=new_org.brand_color,
        plan_tier=new_org.plan_tier,
        max_users=new_org.max_users,
        max_projects=new_org.max_projects,
        max_storage_gb=new_org.max_storage_gb,
        created_at=new_org.created_at
    )

@router.get("/", response_model=list[OrganizationResponse])
async def list_organizations(
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """List organizations for current user"""

    user_org_ids = accessible_organization_ids(current_user, db)
    organizations = db.query(Organization).filter(Organization.id.in_(user_org_ids)).all()

    return [
        OrganizationResponse(
            id=str(org.id),
            name=org.name,
            slug=org.slug,
            logo_url=org.logo_url,
            brand_color=org.brand_color,
            plan_tier=org.plan_tier,
            max_users=org.max_users,
            max_projects=org.max_projects,
            max_storage_gb=org.max_storage_gb,
            created_at=org.created_at
        )
        for org in organizations
    ]

@router.get("/{org_id}", response_model=OrganizationResponse)
async def get_organization(
    org_id: str,
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """Get organization by ID"""

    org = db.query(Organization).filter(Organization.id == uuid.UUID(org_id)).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")

    if not check_organization_access(str(current_user.id), org_id, db):
        raise HTTPException(status_code=403, detail="Access denied to this organization")

    return OrganizationResponse(
        id=str(org.id),
        name=org.name,
        slug=org.slug,
        logo_url=org.logo_url,
        brand_color=org.brand_color,
        plan_tier=org.plan_tier,
        max_users=org.max_users,
        max_projects=org.max_projects,
        max_storage_gb=org.max_storage_gb,
        created_at=org.created_at
    )

@router.put("/{org_id}", response_model=OrganizationResponse)
async def update_organization(
    org_id: str,
    org_update: OrganizationUpdate,
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """Update organization (admin only)"""

    org = db.query(Organization).filter(Organization.id == uuid.UUID(org_id)).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")

    from auth.clerk import get_user_role_in_organization
    role = get_user_role_in_organization(str(current_user.id), org_id, db)
    if role not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Admin role required to update this organization")
    if org.clerk_org_id and org_update.name is not None:
        # Company org names are managed in Clerk (Team page) so they stay in sync.
        raise HTTPException(status_code=400, detail="Rename company organizations from the Team page")

    if org_update.name is not None:
        org.name = org_update.name
    if org_update.logo_url is not None:
        org.logo_url = org_update.logo_url
    if org_update.brand_color is not None:
        org.brand_color = org_update.brand_color
    if org_update.settings is not None:
        org.settings = org_update.settings
    
    org.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(org)
    
    return OrganizationResponse(
        id=str(org.id),
        name=org.name,
        slug=org.slug,
        logo_url=org.logo_url,
        brand_color=org.brand_color,
        plan_tier=org.plan_tier,
        max_users=org.max_users,
        max_projects=org.max_projects,
        max_storage_gb=org.max_storage_gb,
        created_at=org.created_at
    )
