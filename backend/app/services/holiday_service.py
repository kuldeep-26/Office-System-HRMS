
from datetime import date, datetime
from bson import ObjectId

from app.repositories.holiday_repository import HolidayRepository


class HolidayService:

    def __init__(self, db):
        self.db = db
        self.holiday_repository = HolidayRepository(db)

    # VALIDATE ORGANIZATION
    async def _validate_organization(self, organization_id: str):
        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active"
        })

        if not organization:
            raise ValueError("Active organization not found")

        return organization

    # SERIALIZE HOLIDAY
    @staticmethod
    def _serialize(holiday: dict):
        if not holiday:
            return None

        return {
            "id": str(holiday["_id"]),
            "organization_id": str(holiday["organization_id"]),
            "kind": holiday.get("kind", "company"),
            "branch_ids": holiday.get("branch_ids", []),
            "name": holiday["name"],
            "holiday_date": date.fromisoformat(
                holiday["holiday_date"]
            ),
            "description": holiday.get("description"),
            "status": holiday["status"],
            "created_at": holiday["created_at"].isoformat(),
            "updated_at": holiday["updated_at"].isoformat()
        }

    async def scope(self, org, data):
        ids = data.get("branch_ids", [])
        if data.get("kind") != "regional":
            if ids:
                raise ValueError("Only regional holidays can select branches")
            return
        if not ids or not all(ObjectId.is_valid(i) for i in ids):
            raise ValueError("Choose active branches")
        keys = [ObjectId(i) for i in ids]
        count = await self.db.branches.count_documents({
            "organization_id": ObjectId(org), "_id": {"$in": keys}, "status": "active"})
        if count != len(ids):
            raise ValueError("Invalid or duplicate branch")
        data["branch_ids"] = list(map(str, keys))

    # CREATE HOLIDAY
    async def create_holiday(
        self,
        organization_id: str,
        holiday_data: dict
    ):
        await self._validate_organization(organization_id)

        await self.scope(organization_id, holiday_data)
        holiday_date = holiday_data["holiday_date"]

        if isinstance(holiday_date, str):
            holiday_date = date.fromisoformat(holiday_date)

        existing = await self.holiday_repository.get_by_date(
            organization_id,
            holiday_date
        )

        if existing:
            raise ValueError(
                "A holiday already exists on this date"
            )

        holiday = await self.holiday_repository.create(
            organization_id,
            holiday_data
        )

        return self._serialize(holiday)

    # GET HOLIDAY BY ID
    async def get_holiday(
        self,
        organization_id: str,
        holiday_id: str
    ):
        await self._validate_organization(organization_id)

        holiday = await self.holiday_repository.get_by_id(
            organization_id,
            holiday_id
        )

        if not holiday:
            raise ValueError("Holiday not found")

        return self._serialize(holiday)

    # GET ALL HOLIDAYS
    async def get_holidays(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        status: str | None = None,
        year: int | None = None
    ):
        await self._validate_organization(organization_id)

        if skip < 0 or limit < 1 or limit > 100:
            raise ValueError("Invalid pagination parameters")

        if status is not None and status not in ("active", "inactive"):
            raise ValueError("Invalid holiday status")

        if year is not None and not 2000 <= year <= 2100:
            raise ValueError("Year must be between 2000 and 2100")

        holidays = await self.holiday_repository.get_all(
            organization_id=organization_id,
            skip=skip,
            limit=limit,
            status=status,
            year=year
        )

        return [
            self._serialize(holiday)
            for holiday in holidays
        ]

    # UPDATE HOLIDAY
    async def update_holiday(
        self,
        organization_id: str,
        holiday_id: str,
        update_data: dict
    ):
        await self._validate_organization(organization_id)

        existing = await self.holiday_repository.get_by_id(
            organization_id,
            holiday_id
        )

        if not existing:
            raise ValueError("Holiday not found")

        merged = {**existing, **update_data}
        await self.scope(organization_id, merged)
        update_data["branch_ids"] = merged.get("branch_ids", [])
        if "holiday_date" in update_data:
            new_date = update_data["holiday_date"]

            if isinstance(new_date, str):
                new_date = date.fromisoformat(new_date)

            duplicate = await self.holiday_repository.get_by_date(
                organization_id,
                new_date
            )

            if duplicate and str(duplicate["_id"]) != holiday_id:
                raise ValueError(
                    "A holiday already exists on this date"
                )

        holiday = await self.holiday_repository.update(
            organization_id,
            holiday_id,
            update_data
        )

        if not holiday:
            raise ValueError("Holiday update failed")

        return self._serialize(holiday)

    # UPDATE HOLIDAY STATUS
    async def update_holiday_status(
        self,
        organization_id: str,
        holiday_id: str,
        new_status: str
    ):
        await self._validate_organization(organization_id)

        if new_status not in ("active", "inactive"):
            raise ValueError("Invalid holiday status")

        holiday = await self.holiday_repository.update_status(
            organization_id,
            holiday_id,
            new_status
        )

        if not holiday:
            raise ValueError("Holiday not found")

        return self._serialize(holiday)
