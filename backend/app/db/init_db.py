from datetime import datetime, timezone

from app.db.indexes import create_database_indexes
from app.core.role_permissions import ROLE_PERMISSION_MAPPING


async def seed_system_roles(db):
    """
    Create required system roles if they do not exist.
    """

    now = datetime.now(timezone.utc)

    await db.roles.update_one(
        {
            "scope": "organization",
            "name": "org_admin"
        },
        {
            "$setOnInsert": {
                "scope": "organization",
                "name": "org_admin",
                "description": "Organization Administrator",
                "permission_keys": [],
                "is_system": True,
                "created_at": now,
                "updated_at": now
            }
        },
        upsert=True
    )

    print("System roles initialized successfully.")


async def seed_system_permissions(db):
    """
    Create the centralized HRMS permission catalog.
    """

    now = datetime.now(timezone.utc)

    permissions = [
        # Employees
        ("employee:create", "employees", "Create employees"),
        ("employee:read", "employees", "View employees"),
        ("employee:update", "employees", "Update employees"),
        ("employee:delete", "employees", "Delete employees"),

        # Departments
        ("department:create", "departments", "Create departments"),
        ("department:read", "departments", "View departments"),
        ("department:update", "departments", "Update departments"),
        ("department:delete", "departments", "Delete departments"),

        # Designations
        ("designation:create", "designations", "Create designations"),
        ("designation:read", "designations", "View designations"),
        ("designation:update", "designations", "Update designations"),
        ("designation:delete", "designations", "Delete designations"),

        # Branches
        ("branch:create", "branches", "Create branches"),
        ("branch:read", "branches", "View branches"),
        ("branch:update", "branches", "Update branches"),
        ("branch:delete", "branches", "Delete branches"),

        # Attendance
        ("attendance:read", "attendance", "View permitted attendance records"),
        ("attendance:organization_read", "attendance", "View organization-wide attendance"),
        ("attendance:self_service", "attendance", "Check in and check out for oneself"),
        ("attendance:manage", "attendance", "Manage organization attendance"),

        ("attendance:correction_create", "attendance", "Submit attendance correction requests"),
        ("attendance:correction_read", "attendance", "View attendance correction requests"),
        ("attendance:correction_review", "attendance", "Approve or reject attendance correction requests"),

        # Leave Type Management
        ("leave_type:create", "leave_types", "Create leave types"),
        ("leave_type:read", "leave_types", "View leave types"),
        ("leave_type:update", "leave_types", "Update leave types"),

        # Holiday Management
        ("holiday:create", "holidays", "Create organization holidays"),
        ("holiday:read", "holidays", "View organization holidays"),
        ("holiday:update", "holidays", "Update and manage organization holidays"),

        # Leave Request Management
        ("leave_request:create", "leave_requests", "Submit leave requests"),
        ("leave_request:self_read", "leave_requests", "View own leave requests"),
        ("leave_request:update", "leave_requests", "Update pending leave requests"),
        ("leave_request:review", "leave_requests", "Approve or reject leave requests"),
        ("leave_request:cancel", "leave_requests", "Cancel pending leave requests"),

        # Leave Policy Management
        ("leave_policy:create", "leave_policies", "Create leave policies"),
        ("leave_policy:read", "leave_policies", "View leave policies"),
        ("leave_policy:update", "leave_policies", "Update leave policies"),

        # Leave Balance Management
        ("leave_balance:initialize", "leave_balances", "Initialize employee leave balances"),
        ("leave_balance:self_read", "leave_balances", "View own leave balances"),
        ("leave_balance:read", "leave_balances", "View employee leave balances"),

        ("leave_balance:transaction_create", "leave_balances", "Create leave balance transactions"),
        ("leave_balance:transaction_read", "leave_balances", "View leave balance transaction history"),

        # Salary Structures
        ("salary_structure:create", "salary_structures", "Create salary structures"),
        ("salary_structure:read", "salary_structures", "View salary structures"),
        ("salary_structure:update", "salary_structures", "Update salary structures"),
        ("salary_structure:delete", "salary_structures", "Delete salary structures"),

        # Payroll
        ("payroll:read", "payroll", "View payroll"),
        ("payroll:manage", "payroll", "Manage payroll"),

        # Documents
        ("document:upload", "documents", "Upload documents"),
        ("document:read", "documents", "View documents"),
        ("document:delete", "documents", "Delete documents"),

        # Tasks
        ("task:create", "tasks", "Create tasks"),
        ("task:read", "tasks", "View tasks"),
        ("task:update", "tasks", "Update tasks"),
        ("task:delete", "tasks", "Delete tasks"),

        # Projects
        ("project:create", "projects", "Create projects"),
        ("project:read", "projects", "View projects"),
        ("project:update", "projects", "Update projects"),
        ("project:delete", "projects", "Delete projects"),

        # Notifications
        ("notification:read", "notifications", "View notifications"),
        ("notification:update", "notifications", "Mark notifications as read"),
    ]

    for permission_key, module, description in permissions:

        await db.permissions.update_one(
            {"permission_key": permission_key},
            {
                "$setOnInsert": {
                    "permission_key": permission_key,
                    "module": module,
                    "description": description,
                    "is_system": True,
                    "created_at": now,
                    "updated_at": now
                }
            },
            upsert=True
        )

    print("System permissions initialized successfully.")



async def seed_role_permissions(db):
    """
    Assign predefined permissions to system roles.
    """

    now = datetime.now(timezone.utc)

    for role_name, permission_keys in ROLE_PERMISSION_MAPPING.items():

        role = await db.roles.find_one({
            "scope": "organization",
            "name": role_name
        })

        if not role:
            await db.roles.insert_one({
                "scope": "organization",
                "name": role_name,
                "description": role_name.replace("_", " ").title(),
                "permission_keys": permission_keys,
                "is_system": True,
                "created_at": now,
                "updated_at": now
            })

        else:
            await db.roles.update_one(
                {"_id": role["_id"]},
                {
                    "$set": {
                        "permission_keys": permission_keys,
                        "updated_at": now
                    }
                }
            )

    print("Role permissions initialized successfully.")




async def initialize_database(db):

    print("Initializing Office System HRMS database...")

    from app.core.public_codes import setup_indexes
    await create_database_indexes(db)
    await setup_indexes(db)
    await db.payroll_runs.create_index(
        [("organization_id", 1), ("attendance_ot_keys", 1)],
        unique=True, name="unique_attendance_ot",
        partialFilterExpression={"attendance_ot_keys.0": {"$exists": True}},
    )
    await db.shifts.create_index(
        [("organization_id", 1), ("name_key", 1)],
        unique=True, name="shift_name_per_organization",
    )

    await seed_system_permissions(db)

    await seed_system_roles(db)

    await seed_role_permissions(db)

    print("Database initialization completed.")
