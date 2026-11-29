from fastapi import APIRouter, Depends, HTTPException, Header, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
import uuid

from models import get_db, Project, Organization, BlueprintFile, AnalysisVersion, User
from auth.clerk import (
    get_current_user_db,
    check_organization_access,
    require_write_access,
)

router = APIRouter(prefix="/projects", tags=["projects"])


def _get_accessible_project(project_id: str, current_user: User, db: Session) -> Project:
    """Load a non-deleted project or raise 404/403."""
    try:
        project_uuid = uuid.UUID(project_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Project not found")
    project = db.query(Project).filter(
        Project.id == project_uuid,
        Project.deleted_at.is_(None),
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not check_organization_access(str(current_user.id), str(project.organization_id), db):
        raise HTTPException(status_code=403, detail="Access denied to this project")
    return project

class ProjectCreate(BaseModel):
    organization_id: Optional[str] = None
    name: str
    code: Optional[str] = None
    client_name: Optional[str] = None
    location_country: Optional[str] = None
    location_state: Optional[str] = None
    location_city: Optional[str] = None
    building_type: Optional[str] = None
    unit_system: str = "imperial"

class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    client_name: Optional[str] = None
    status: Optional[str] = None
    settings: Optional[dict] = None

class ProjectResponse(BaseModel):
    id: str
    name: str
    floor_count: int
    analysis_count: int
    status: str
    estimated_cost: Optional[int]  # in paise
    updated_at: datetime
    thumbnail_url: Optional[str]

class ProjectDetailResponse(BaseModel):
    id: str
    organization_id: Optional[str]
    name: str
    code: Optional[str]
    client_name: Optional[str]
    location_country: Optional[str]
    location_state: Optional[str]
    location_city: Optional[str]
    building_type: Optional[str]
    unit_system: str
    status: str
    created_at: datetime
    updated_at: Optional[datetime]

@router.post("/", response_model=ProjectDetailResponse)
async def create_project(
    project: ProjectCreate,
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """Create a new project (requires authentication). The project will be created under the user's organization if organization_id is not provided."""

    # Organization: explicit organization_id if given, otherwise the active
    # organization (Clerk org selected in the switcher, or personal workspace).
    if project.organization_id:
        try:
            org_uuid = uuid.UUID(project.organization_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid organization_id format")
        if not db.query(Organization).filter(Organization.id == org_uuid).first():
            raise HTTPException(status_code=404, detail="Organization not found")
    else:
        org_uuid = current_user.active_organization_id

    require_write_access(current_user, org_uuid, db)

    # Create project
    new_project = Project(
        organization_id=org_uuid,
        name=project.name,
        code=project.code,
        client_name=project.client_name,
        location_country=project.location_country,
        location_state=project.location_state,
        location_city=project.location_city,
        building_type=project.building_type,
        unit_system=project.unit_system,
        created_by=current_user.id
    )

    db.add(new_project)
    db.commit()
    db.refresh(new_project)

    return ProjectDetailResponse(
        id=str(new_project.id),
        organization_id=str(new_project.organization_id) if new_project.organization_id else None,
        name=new_project.name,
        code=new_project.code,
        client_name=new_project.client_name,
        location_country=new_project.location_country,
        location_state=new_project.location_state,
        location_city=new_project.location_city,
        building_type=new_project.building_type,
        unit_system=new_project.unit_system,
        status=new_project.status,
        created_at=new_project.created_at,
        updated_at=new_project.updated_at
    )

@router.get("/", response_model=list[ProjectResponse])
async def list_projects(
    limit: int = Query(50, ge=1, le=100),
    sort: str = Query("created_at:desc", pattern="^[a-z_]+:(asc|desc)$"),
    organization_id: Optional[str] = None,
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """List projects for dashboard with limit and sort. Requires authentication and returns projects scoped to the user's organizations."""

    query = db.query(Project).filter(Project.deleted_at.is_(None))

    # Scope to one organization: the requested one (if accessible), otherwise
    # the active organization chosen in the org switcher.
    if organization_id:
        try:
            scope_org = uuid.UUID(organization_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid organization_id format")
        if not check_organization_access(str(current_user.id), str(scope_org), db):
            raise HTTPException(status_code=403, detail="Access denied to this organization")
    else:
        scope_org = current_user.active_organization_id
    query = query.filter(Project.organization_id == scope_org)
    
    # Parse sort parameter
    sort_field, sort_direction = sort.split(":")
    # Prefer created_at — updated_at is often NULL for newly created projects
    if sort_field == "updated_at":
        primary = Project.updated_at
        secondary = Project.created_at
    else:
        primary = Project.created_at
        secondary = Project.updated_at

    if sort_direction == "desc":
        query = query.order_by(primary.desc().nullslast(), secondary.desc().nullslast())
    else:
        query = query.order_by(primary.asc().nullslast(), secondary.asc().nullslast())
    
    # Apply limit
    query = query.limit(limit)
    
    projects = query.all()
    
    # Build response with dashboard fields
    result = []
    for p in projects:
        # Count floors (blueprint files)
        floor_count = db.query(BlueprintFile).filter(
            BlueprintFile.project_id == p.id
        ).count()
        
        # Count analyses
        analysis_count = db.query(AnalysisVersion).filter(
            AnalysisVersion.project_id == p.id
        ).count()
        
        status = p.status or "in_progress"
        
        # Check if any analysis failed
        failed_analysis = db.query(AnalysisVersion).filter(
            AnalysisVersion.project_id == p.id,
            AnalysisVersion.status == "failed"
        ).first()
        
        if failed_analysis:
            status = "failed"
        elif floor_count > 0 and analysis_count == floor_count:
            from config import CONFIDENCE_MEDIUM
            analyses = db.query(AnalysisVersion).filter(
                AnalysisVersion.project_id == p.id
            ).all()
            
            has_low_confidence = False
            for analysis in analyses:
                analysis_payload = getattr(analysis, "raw_result", None) or {}
                rooms = analysis_payload.get("rooms", []) if isinstance(analysis_payload, dict) else []
                for room in rooms:
                    if room.get("confidence", 1.0) < CONFIDENCE_MEDIUM:
                        has_low_confidence = True
                        break
                if has_low_confidence:
                    break
            
            if has_low_confidence:
                status = "needs_review"
            else:
                status = "completed"
        
        estimated_cost = None
        
        thumbnail_url = None
        first_file = db.query(BlueprintFile).filter(
            BlueprintFile.project_id == p.id
        ).first()
        if first_file and first_file.file_path:
            thumbnail_url = first_file.file_path
        
        result.append(ProjectResponse(
            id=str(p.id),
            name=p.name,
            floor_count=floor_count,
            analysis_count=analysis_count,
            status=status,
            estimated_cost=estimated_cost,
            updated_at=p.updated_at or p.created_at,
            thumbnail_url=thumbnail_url
        ))
    
    return result

@router.get("/{project_id}", response_model=ProjectDetailResponse)
async def get_project(
    project_id: str,
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """Get project by ID (requires authentication)"""

    project = _get_accessible_project(project_id, current_user, db)

    return ProjectDetailResponse(
        id=str(project.id),
        organization_id=str(project.organization_id) if project.organization_id else None,
        name=project.name,
        code=project.code,
        client_name=project.client_name,
        location_country=project.location_country,
        location_state=project.location_state,
        location_city=project.location_city,
        building_type=project.building_type,
        unit_system=project.unit_system,
        status=project.status,
        created_at=project.created_at,
        updated_at=project.updated_at
    )

@router.put("/{project_id}", response_model=ProjectDetailResponse)
async def update_project(
    project_id: str,
    project_update: ProjectUpdate,
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """Update project (requires authentication)"""

    project = _get_accessible_project(project_id, current_user, db)
    require_write_access(current_user, project.organization_id, db)

    if project_update.name is not None:
        project.name = project_update.name
    if project_update.client_name is not None:
        project.client_name = project_update.client_name
    if project_update.status is not None:
        project.status = project_update.status
    if project_update.settings is not None:
        project.settings = project_update.settings
    
    project.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(project)
    
    return ProjectDetailResponse(
        id=str(project.id),
        organization_id=str(project.organization_id) if project.organization_id else None,
        name=project.name,
        code=project.code,
        client_name=project.client_name,
        location_country=project.location_country,
        location_state=project.location_state,
        location_city=project.location_city,
        building_type=project.building_type,
        unit_system=project.unit_system,
        status=project.status,
        created_at=project.created_at,
        updated_at=project.updated_at
    )

@router.delete("/{project_id}")
async def delete_project(
    project_id: str,
    current_user: User = Depends(get_current_user_db),
    db: Session = Depends(get_db)
):
    """Delete project (soft delete) (requires authentication)"""

    project = _get_accessible_project(project_id, current_user, db)
    require_write_access(current_user, project.organization_id, db)

    project.deleted_at = datetime.utcnow()
    db.commit()

    return {"success": True}
