import asyncio

from bson import ObjectId

from app.repositories.project_repository import ProjectRepository


class FakeCursor:
    def sort(self, *_args):
        return self

    def skip(self, *_args):
        return self

    def limit(self, *_args):
        return self

    async def to_list(self, **_kwargs):
        return []


class FakeCollection:
    def __init__(self):
        self.query = None

    def find(self, query):
        self.query = query
        return FakeCursor()


class FakeDatabase:
    def __init__(self):
        self.projects = FakeCollection()


def test_project_list_filters_employee_to_ownership_or_membership():
    organization_id = str(ObjectId())
    employee_id = str(ObjectId())
    db = FakeDatabase()

    asyncio.run(
        ProjectRepository(db).get_all(
            organization_id,
            employee_id=employee_id,
        )
    )

    assert db.projects.query == {
        "organization_id": ObjectId(organization_id),
        "$or": [
            {"owner_id": ObjectId(employee_id)},
            {"member_ids": ObjectId(employee_id)},
        ],
    }
