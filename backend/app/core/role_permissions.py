
ROLE_PERMISSION_MAPPING = {

    "org_admin": [
        # All organization-level permissions
        "employee:create",
        "employee:read",
        "employee:update",
        "employee:delete",

        "department:create",
        "department:read",
        "department:update",
        "department:delete",

        "designation:create",
        "designation:read",
        "designation:update",
        "designation:delete",

        "branch:create",
        "branch:read",
        "branch:update",
        "branch:delete",

        "attendance:read",
        "attendance:organization_read",
        "attendance:manage",
        "attendance:self_service",

        "attendance:correction_read",
        "attendance:correction_review",

        # Leave Request Management
        "leave_request:create",
        "leave_request:self_read",
        "leave_request:update",
        "leave_request:review",
        "leave_request:cancel",

        "leave_type:create",
        "leave_type:read",
        "leave_type:update",

        # Holiday Management
        "holiday:create",
        "holiday:read",
        "holiday:update",

        "leave_policy:create",
        "leave_policy:read",
        "leave_policy:update",

        "leave_balance:initialize",
        "leave_balance:self_read",
        "leave_balance:read",

        "leave_balance:transaction_create",
        "leave_balance:transaction_read",

        # Salary Structure Management
        "salary_structure:create",
        "salary_structure:read",
        "salary_structure:update",
        "salary_structure:delete",

        "payroll:read",
        "payroll:manage",

        "document:upload",
        "document:read",
        "document:delete",

        "task:create",
        "task:read",
        "task:update",
        "task:delete",

        "project:create",
        "project:read",
        "project:update",
        "project:delete",

        "face_enrollment:read",

        "notification:read",
        "notification:update",
    ],

    "hr_manager": [
        "employee:create",
        "employee:read",
        "employee:update",

        "department:read",
        "designation:read",
        "branch:read",

        "attendance:read",
        "attendance:organization_read",
        "attendance:manage",
        "attendance:self_service",

        "attendance:correction_read",
        "attendance:correction_review",

        # Leave Request Management
        "leave_request:create",
        "leave_request:self_read",
        "leave_request:update",
        "leave_request:review",
        "leave_request:cancel",

        "leave_type:create",
        "leave_type:read",
        "leave_type:update",

        # Holiday Management
        "holiday:create",
        "holiday:read",
        "holiday:update",

        "leave_policy:create",
        "leave_policy:read",
        "leave_policy:update",

        "leave_balance:initialize",
        "leave_balance:self_read",
        "leave_balance:read",

        "leave_balance:transaction_create",
        "leave_balance:transaction_read",

        "document:upload",
        "document:read",

        "face_enrollment:read",

        "notification:read",
        "notification:update",
    ],

    "manager": [
        "employee:read",
        "department:read",
        "designation:read",
        "branch:read",

        "attendance:read",
        "attendance:organization_read",
        "attendance:self_service",
        
        # Leave Request Management
        "leave_request:self_read",
        "leave_request:review",

        "leave_type:read",

        "leave_policy:read",

        "leave_balance:self_read",

        "task:create",
        "task:read",
        "task:update",

        "project:create",
        "project:read",
        "project:update",

        "notification:read",
        "notification:update",
    ],

    "employee": [
        "employee:read",
        "attendance:read",
        "attendance:self_service",
        "attendance:correction_create",
        "attendance:correction_read",
        
        # Leave Request Management
        "leave_request:create",
        "leave_request:self_read",
        "leave_request:update",
        "leave_request:cancel",

        "leave_balance:self_read",
        "leave_type:read",
        "holiday:read",
        "document:upload",
        "document:read",
        "task:read",
        "project:read",

        "notification:read",
        "notification:update",
    ]
}
