from app.core.security import (
    verify_password,
    create_access_token
)
from bson import ObjectId
from app.core.public_codes import resolve_org
import re
from app.repositories.user_repository import UserRepository


class InvalidCredentialsError(Exception):
    """Raised when login credentials are invalid."""
    pass


class InactiveAccountError(Exception):
    """Raised when the user account is inactive."""
    pass


class AuthService:

    def __init__(self, db):
        self.db = db
        self.user_repository = UserRepository(db)

    # -----------------------------------------
    # USER LOGIN
    # -----------------------------------------

    async def login(
        self,
        organization_id: str,
        email: str,
        password: str
    ) -> dict:

        # 1. Find user within the specified organization
        org = await resolve_org(self.db, organization_id)
        if org is None:
            raise InvalidCredentialsError("Invalid email or password")
        if "@" in email:
            user = await self.user_repository.get_by_email(
                organization_id=str(org), email=email.strip().lower()
            )
        else:
            employee = await self.db.employees.find_one(
                {"organization_id": org, "employee_code": {"$regex": "^" + re.escape(email.strip()) + "$", "$options": "i"},
                 "status": "active"}, {"user_id": 1}
            )
            if not employee or not employee.get("user_id"):
                raise InvalidCredentialsError("Invalid email or password")
            user = await self.db.users.find_one({
                "_id": employee["user_id"], "organization_id": org,
                "employee_id": employee["_id"],
            })

        # 2. Reject invalid credentials
        if not user:
            raise InvalidCredentialsError(
                "Invalid email or password"
            )

        # 3. Verify password
        password_hash = user.get("password_hash")

        if not password_hash or not verify_password(
            password,
            password_hash
        ):
            raise InvalidCredentialsError(
                "Invalid email or password"
            )

        # 4. Check account status
        if user.get("status") != "active":
            raise InactiveAccountError(
                "Your account is inactive"
            )

        # Reject login for disabled or removed organizations too.
        organization = await self.db.organizations.find_one({
            "_id": ObjectId(str(user["organization_id"])),
            "status": "active",
        }, {"_id": 1, "organization_code": 1})
        if not organization:
            raise InactiveAccountError("Organization is inactive")

        # 5. Extract identifiers
        user_id = str(user["_id"])

        actual_organization_id = str(
            user["organization_id"]
        )

        # 6. Generate access token
        access_token = create_access_token(
            user_id=user_id,
            organization_id=actual_organization_id,
            token_version=int(user.get("token_version", 0)),
        )

        # 7. Update last login
        await self.user_repository.update_last_login(
            user_id=user_id,
            organization_id=actual_organization_id
        )

        # 8. Prepare safe user response
        role_ids = [
            str(role_id)
            for role_id in user.get("role_ids", [])
        ]

        roles = await self.db.roles.find({
            "_id": {
                "$in": [
                    ObjectId(role_id)
                    for role_id in role_ids
                    if ObjectId.is_valid(role_id)
                ]
            },
            "scope": "organization"
        }).to_list(length=None)

        role_names = [
            role["name"]
            for role in roles
            if role.get("name")
        ]

        safe_user = {
            "id": user_id,
            "organization_id": actual_organization_id,
            "organization_code": organization.get("organization_code"),
            "public_code": user.get("public_code"),
            "email": user["email"],
            "role_ids": role_ids,
            "role_names": role_names,
            "employee_id": (
                str(user["employee_id"])
                if user.get("employee_id")
                else None
            ),
            "status": user["status"]
        }

        return {
            "access_token": access_token,
            "token_type": "bearer",
            "user": safe_user
        }
