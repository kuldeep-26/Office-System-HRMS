import pytest
from fastapi import HTTPException

from app.api.routes.employees import employee_list_scope, enforce_employee_self_scope


def test_employee_can_read_own_profile():
    enforce_employee_self_scope(
        {"role_names": ["employee"], "employee_id": "emp-1"},
        "emp-1",
    )


def test_employee_cannot_read_another_profile():
    with pytest.raises(HTTPException) as exc:
        enforce_employee_self_scope(
            {"role_names": ["employee"], "employee_id": "emp-1"},
            "emp-2",
        )

    assert exc.value.status_code == 403


def test_non_employee_roles_keep_existing_detail_read_behavior():
    enforce_employee_self_scope(
        {"role_names": ["org_admin"], "employee_id": None},
        "emp-2",
    )


def test_employee_collection_scope_is_linked_profile_only():
    assert employee_list_scope(
        {"role_names": ["employee"], "employee_id": "emp-1"}
    ) == "emp-1"
    assert employee_list_scope(
        {"role_names": ["org_admin"], "employee_id": None}
    ) is None


def test_employee_collection_scope_requires_linked_profile():
    with pytest.raises(HTTPException) as exc:
        employee_list_scope({"role_names": ["employee"], "employee_id": None})
    assert exc.value.status_code == 403
