import asyncio
from contextlib import redirect_stdout
from io import StringIO
from types import SimpleNamespace
from bson import ObjectId
from app.core.public_codes import assign_code, resolve_org, valid_org
from scripts.migrate_public_codes import migrate


class Cursor(list):
    def sort(self, *args):
        return Cursor(sorted(self, key=lambda r: str(r["_id"])))

    async def __aiter__(self):
        for row in self:
            yield row.copy()


class Collection:
    def __init__(self, db, name):
        self.database, self.name, self.rows = db, name, []

    def find(self, query, projection=None):
        def match(row):
            return all(row.get(k) in v["$in"] if isinstance(v, dict) else row.get(k) == v
                       for k, v in query.items())
        return Cursor(r for r in self.rows if match(r))

    async def find_one(self, query, projection=None):
        return next(iter(self.find(query)), None)

    async def create_index(self, *args, **kwargs):
        self.database.writes += 1

    async def update_one(self, query, update, upsert=False):
        self.database.writes += 1
        row = await self.find_one(query)
        if row is None and upsert:
            row = query.copy()
            self.rows.append(row)
        assert row is not None
        row.update(update.get("$set", {}))
        for key, value in update.get("$max", {}).items():
            row[key] = max(row.get(key, 0), value)
        return SimpleNamespace(modified_count=1)

    async def find_one_and_update(self, query, update, **kwargs):
        self.database.writes += 1
        row = await self.find_one(query)
        if row is None:
            row = dict(query, value=0)
            self.rows.append(row)
        row["value"] += update["$inc"]["value"]
        return row.copy()


class DB(dict):
    writes = 0

    def __missing__(self, name):
        self[name] = Collection(self, name)
        return self[name]

    def __getattr__(self, name):
        return self[name]


def test_codes():
    async def run():
        db = DB()
        org1, org2, role = ObjectId(), ObjectId(), ObjectId()
        db.roles.rows = [dict(_id=role, scope="organization", name="org_admin", is_system=True)]
        db.organizations.rows = [dict(_id=org1, organization_code="ORG_001"), dict(_id=org2)]
        db.employees.rows = [
            dict(_id=ObjectId(), organization_id=org1, employee_code="EMP004"),
            dict(_id=ObjectId(), organization_id=org1),
            dict(_id=ObjectId(), organization_id=org2),
        ]
        db.users.rows = [dict(_id=ObjectId(), organization_id=org1, role_ids=[role])]
        await migrate(db)
        assert db.writes == 0
        await migrate(db, True)
        assert [e["employee_code"] for e in db.employees.rows] == ["EMP004", "EMP_005", "EMP_001"]
        assert db.users.rows[0]["public_code"] == "ADM_001"
        assert await resolve_org(db, "org_002") == org2
        assert await resolve_org(db, str(org1)) == org1
        assert await resolve_org(db, "ORG_999") is None
        assert not valid_org("EMP_001")
        await migrate(db, True)
        assert await assign_code(db.employees, {"organization_id": org1}) == "EMP_006"
        assert await assign_code(db.departments, {"organization_id": org1}) == "DEPT_001"
        assert await assign_code(db.departments, {"organization_id": org2}) == "DEPT_001"
        db.employees.rows.append(dict(_id=ObjectId(), organization_id=org1, employee_code="emp004"))
        writes = db.writes
        try:
            await migrate(db, True)
        except ValueError as exc:
            assert "duplicate" in str(exc)
        else:
            raise AssertionError("duplicate passed")
        assert db.writes == writes
    with redirect_stdout(StringIO()):
        asyncio.run(run())
