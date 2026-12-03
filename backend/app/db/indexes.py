async def create_database_indexes(db):
    """
    Create indexes required by the Office System HRMS.
    """

    # 1. Organizations
    await db.organizations.create_index(
        [("slug", 1)],
        unique=True,
        name="unique_organization_slug"
    )

    # 2. Users
    await db.users.create_index(
        [
            ("organization_id", 1),
            ("email", 1)
        ],
        unique=True,
        name="unique_user_email_per_org"
    )

    await db.users.create_index(
        [
            ("organization_id", 1),
            ("status", 1)
        ],
        name="users_by_org_status"
    )

    # 3. Platform Admins
    await db.platform_admins.create_index(
        [("email", 1)],
        unique=True,
        name="unique_platform_admin_email"
    )

    await db.platform_admins.create_index(
        [("status", 1)],
        name="platform_admins_by_status"
    )


    # 4. Employees
    await db.employees.create_index(
        [
            ("organization_id", 1),
            ("employee_code", 1)
        ],
        unique=True,
        name="unique_employee_code_per_org"
    )

    await db.employees.create_index(
        [
            ("organization_id", 1),
            ("status", 1)
        ],
        name="employees_by_org_status"
    )

    # 5. Departments
    await db.departments.create_index(
        [
            ("organization_id", 1),
            ("normalized_name", 1)
        ],
        unique=True,
        name="unique_department_name_per_org"
    )

    # 6. Designations
    await db.designations.create_index(
        [
            ("organization_id", 1),
            ("normalized_name", 1)
        ],
        unique=True,
        name="unique_designation_name_per_org"
    )

    # 7. Branches
    await db.branches.create_index(
        [
            ("organization_id", 1),
            ("normalized_name", 1)
        ],
        unique=True,
        name="unique_branch_name_per_org"
    )

    # 8. Roles
    await db.roles.create_index(
        [
            ("scope", 1),
            ("name", 1)
        ],
        unique=True,
        name="unique_role_per_scope"
    )

    # 9. Permissions
    await db.permissions.create_index(
        [("permission_key", 1)],
        unique=True,
        name="unique_permission_key"
    )

    # 10. Attendance
    await db.attendance_records.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1),
            ("event_time", 1)
        ],
        name="attendance_by_org_employee_time"
    )

    # Employee attendance history with deterministic ordering
    await db.attendance_records.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1),
            ("event_time", -1),
            ("_id", -1)
        ],
        name="attendance_employee_history_order"
    )

    # Organization attendance history with deterministic ordering
    await db.attendance_records.create_index(
        [
            ("organization_id", 1),
            ("event_time", -1),
            ("_id", -1)
        ],
        name="attendance_org_history_order"
    )

    # Prevent multiple open attendance sessions
    await db.attendance_records.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1)
        ],
        unique=True,
        partialFilterExpression={
            "session_open": True
        },
        name="unique_open_attendance_session_per_employee"
    )

    await db.attendance_records.create_index(
        [
            ("organization_id", 1),
            ("idempotency_key", 1)
        ],
        unique=True,
        partialFilterExpression={
            "idempotency_key": {"$type": "string"}
        },
        name="unique_attendance_idempotency"
    )

    # Ensure one attendance event per applied correction request
    await db.attendance_records.create_index(
        [
            ("organization_id", 1),
            ("correction_id", 1)
        ],
        unique=True,
        partialFilterExpression={
            "correction_id": {"$type": "objectId"}
        },
        name="unique_attendance_event_per_correction"
    )


    # 11. Attendance corrections

    # Employee correction history
    await db.attendance_corrections.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1),
            ("created_at", -1),
            ("_id", -1)
        ],
        name="attendance_corrections_by_employee"
    )

    # HR correction review queue
    await db.attendance_corrections.create_index(
        [
            ("organization_id", 1),
            ("status", 1),
            ("created_at", -1),
            ("_id", -1)
        ],
        name="attendance_corrections_by_org_status"
    )

    # Original attendance event lookup
    await db.attendance_corrections.create_index(
        [
            ("organization_id", 1),
            ("original_event_id", 1)
        ],
        name="attendance_corrections_by_original_event"
    )

    # 12. Leave Types

    # Prevent duplicate leave codes within an organization
    await db.leave_types.create_index(
        [
            ("organization_id", 1),
            ("normalized_code", 1)
        ],
        unique=True,
        name="unique_leave_code_per_org"
    )

    # Prevent duplicate leave names within an organization
    await db.leave_types.create_index(
        [
            ("organization_id", 1),
            ("normalized_name", 1)
        ],
        unique=True,
        name="unique_leave_name_per_org"
    )

    # Leave Policies

    # Policy lookup and effective-date validation
    await db.leave_policies.create_index(
        [
            ("organization_id", 1),
            ("leave_type_id", 1),
            ("status", 1),
            ("effective_from", 1)
        ],
        name="leave_policies_by_type_status_date"
    )

    # Organization policy listing
    await db.leave_policies.create_index(
        [
            ("organization_id", 1),
            ("created_at", -1),
            ("_id", -1)
        ],
        name="leave_policies_by_org_created"
    )

    # Organization policy listing by status
    await db.leave_policies.create_index(
        [
            ("organization_id", 1),
            ("status", 1),
            ("created_at", -1),
            ("_id", -1)
        ],
        name="leave_policies_by_org_status"
    )

    await db.leave_balances.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1),
            ("leave_type_id", 1),
            ("year", 1)
        ],
        unique=True,
        name="unique_employee_leave_balance_per_year"
    )

    # Leave Balance Transactions

    await db.leave_balance_transactions.create_index(
        [
            ("organization_id", 1),
            ("idempotency_key", 1)
        ],
        unique=True,
        name="unique_leave_balance_transaction_idempotency"
    )

    await db.leave_balance_transactions.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1),
            ("year", 1),
            ("created_at", -1)
        ],
        name="leave_balance_transaction_employee_history"
    )

    # Prevent the same original leave transaction from being reversed twice
    await db.leave_balance_transactions.create_index(
        [
            ("organization_id", 1),
            ("reference_id", 1)
        ],
        unique=True,
        partialFilterExpression={
            "transaction_type": "reversal",
            "reference_id": {"$type": "objectId"}
        },
        name="unique_leave_transaction_reversal"
    )

        # 13. Face enrollments

    await db.face_enrollments.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1)
        ],
        unique=True,
        name="unique_face_enrollment_per_employee"
    )

    # Organization enrollment status filtering
    await db.face_enrollments.create_index(
        [
            ("organization_id", 1),
            ("enrollment_status", 1)
        ],
        name="face_enrollment_by_org_enrollment_status"
    )

    # Organization enrollment listing and sorting
    await db.face_enrollments.create_index(
        [
            ("organization_id", 1),
            ("updated_at", -1)
        ],
        name="face_enrollment_by_org_updated_at"
    )

    # 14. Leave requests
    await db.leave_requests.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1),
            ("start_date", 1),
            ("end_date", 1)
        ],
        name="leave_by_employee_period"
    )

    await db.leave_requests.create_index(
        [
            ("organization_id", 1),
            ("status", 1)
        ],
        name="leave_by_org_status"
    )

    # 15. Holiday Management

    # Prevent duplicate holiday dates within an organization
    await db.holidays.create_index(
        [
            ("organization_id", 1),
            ("holiday_date", 1)
        ],
        unique=True,
        name="unique_holiday_date_per_org"
    )

    # Efficient organization holiday calendar lookup
    await db.holidays.create_index(
        [
            ("organization_id", 1),
            ("status", 1),
            ("holiday_date", 1)
        ],
        name="holidays_by_org_status_date"
    )

    # 16. Salary structures
    await db.salary_structures.create_index(
        [
            ("organization_id", 1),
            ("employee_id", 1),
            ("effective_from", 1),
            ("effective_to", 1),
        ],
        name="salary_structures_by_employee_effective_date",
    )

    await db.salary_structures.create_index(
        [
            ("organization_id", 1),
            ("grade_id", 1),
            ("effective_from", 1),
            ("effective_to", 1),
        ],
        name="salary_structures_by_grade_effective_date",
    )

    # 17. Payroll
    await db.payroll_runs.create_index(
        [
            ("organization_id", 1),
            ("period", 1),
            ("status", 1)
        ],
        name="payroll_by_org_period_status"
    )

    # Payroll run lookup by organization and period
    await db.payroll_runs.create_index(
        [
            ("organization_id", 1),
            ("period_start", 1),
            ("period_end", 1),
        ],
        name="payroll_by_org_period_dates",
    )

    # Prevent duplicate payroll runs for the same organization and period
    await db.payroll_runs.create_index(
        [
            ("organization_id", 1),
            ("period_start", 1),
            ("period_end", 1),
        ],
        unique=True,
        name="unique_payroll_run_per_org_period",
    )

    # 18. Documents
    await db.documents.create_index(
        [
            ("organization_id", 1),
            ("owner_id", 1),
            ("category", 1)
        ],
        name="documents_by_owner_category"
    )

    # 19. Tasks
    await db.tasks.create_index(
        [
            ("organization_id", 1),
            ("assignee_id", 1),
            ("due_date", 1)
        ],
        name="tasks_by_assignee_due_date"
    )

    # 20. Projects
    await db.projects.create_index(
        [
            ("organization_id", 1),
            ("status", 1)
        ],
        name="projects_by_org_status"
    )

    # 21. Notifications
    await db.notifications.create_index(
        [
            ("organization_id", 1),
            ("recipient_id", 1),
            ("created_at", -1)
        ],
        name="notifications_by_recipient"
    )

    # 22. Refresh token sessions
    await db.refresh_token_sessions.create_index(
        [("token_hash", 1)],
        unique=True,
        name="unique_refresh_token_hash"
    )

    await db.refresh_token_sessions.create_index(
        [
            ("user_id", 1),
            ("expires_at", 1)
        ],
        name="refresh_sessions_by_user_expiry"
    )

    # 23. Audit logs
    await db.audit_logs.create_index(
        [
            ("organization_id", 1),
            ("timestamp", -1)
        ],
        name="audit_by_org_timestamp"
    )

    print("All MongoDB indexes created successfully.")
