"""From backend: python -m scripts.migrate_public_codes [--apply]. Stop writes first."""
import argparse
import asyncio
import re
from collections import Counter
from app.db.connection import mongodb
from app.core.public_codes import PREFIX, field_for, scope_for, sequence, setup_indexes, assign_code


async def migrate(db, apply=False):
    maxima, missing = {}, Counter()
    role = await db.roles.find_one({"scope": "organization", "name": "org_admin", "is_system": True})
    if not role:
        raise ValueError("Initialize the existing HRMS system roles first.")
    # First pass never writes. Check ALL collections before any changes.
    for name, default in PREFIX.items():
        field = field_for(name)
        seen = set()
        async for row in db[name].find({}, {field: 1, "organization_id": 1}):
            scope = scope_for(name, row)
            value = row.get(field)
            if value is None or value == "":
                missing[name] += 1
                continue
            if not isinstance(value, str) or not value.strip() or value != value.strip():
                raise ValueError(f"{name}: invalid code on {row['_id']}")
            key = (scope.get("organization_id"), value.upper())
            if key in seen:
                raise ValueError(f"{name}: duplicate code on {row['_id']}. Resolve before applying.")
            seen.add(key)
            allowed = "ADM|USR" if name == "users" else default
            match = re.fullmatch(rf"({allowed})_?([0-9]{{1,19}})", value.upper())
            if name != "employees" and not re.fullmatch(rf"({allowed})_[0-9]{{3,19}}", value):
                raise ValueError(f"{name}: unexpected existing public code on {row['_id']}")
            if match:
                counter = sequence(name, scope, match[1])
                maxima[counter] = max(maxima.get(counter, 0), int(match[2]))
                if maxima[counter] >= 2**63 - 1:
                    raise ValueError(f"{name}: sequence exceeds database limit")
        print(f"{name}: {missing[name]} missing, {len(seen)} preserved")
    if not apply:
        print("DRY RUN. No writes. Back up MongoDB and pause all HRMS writers before --apply.")
        return
    for key, value in maxima.items():
        await db.public_code_counters.update_one({"_id": key}, {"$max": {"value": value}}, upsert=True)
    changed = 0
    for name in PREFIX:
        field = field_for(name)
        query = {field: {"$in": [None, ""]}}
        async for row in db[name].find(query, {"organization_id": 1, "role_ids": 1}).sort("_id", 1):
            code = await assign_code(db[name], row, admin_role=role["_id"])
            result = await db[name].update_one(
                {"_id": row["_id"], **scope_for(name, row), **query},
                {"$set": {field: code}},
            )
            changed += result.modified_count
    await setup_indexes(db)
    await db.employees.create_index(
        [("organization_id", 1), ("employee_code", 1)],
        unique=True, name="unique_employee_code_per_org",
    )
    print(f"Assigned {changed} codes. Run again without --apply to verify.")


async def main(apply):
    await mongodb.connect()
    try:
        await migrate(mongodb.get_database(), apply)
    finally:
        await mongodb.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    asyncio.run(main(parser.parse_args().apply))
