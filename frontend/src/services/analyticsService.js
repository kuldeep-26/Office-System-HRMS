import { apiRequest, buildQueryString } from "./api";

const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const DAY_MS = 86400000;
const IST_OFFSET = 330 * 60000;

export function timestamp(value) {
  if (!value) return NaN;

  const text = String(value);

  const normalized =
    /(?:Z|[+-]\d{2}:\d{2})$/i.test(text)
      ? text
      : `${text}Z`;

  return Date.parse(normalized);
}

export function dateKey(value) {
  const time =
    typeof value === "number"
      ? value
      : timestamp(value);

  if (!Number.isFinite(time)) return "";

  return new Date(time + IST_OFFSET)
    .toISOString()
    .slice(0, 10);
}

export function getDateRange(days, now) {
  return Array.from({ length: days }, (_, index) =>
    dateKey(now - (days - index - 1) * DAY_MS),
  );
}

async function fetchRows(
  path,
  { signal, stopWhen } = {},
) {
  const records = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const query = buildQueryString({
      skip: page * PAGE_SIZE,
      limit: PAGE_SIZE,
    });

    const rows = await apiRequest(`${path}${query}`, {
      signal,
    });

    if (!Array.isArray(rows)) {
      throw new Error("Unexpected API response.");
    }

    records.push(...rows);

    if (
      rows.length < PAGE_SIZE ||
      stopWhen?.(rows)
    ) {
      return records;
    }
  }

  throw new Error(
    "Too many records. Server-side analytics are required.",
  );
}

export async function getDashboardAnalytics(signal) {
  const now = Date.now();
  const dates = getDateRange(30, now);
  const oldestDate = dates[0];

  const results = await Promise.allSettled([
    fetchRows("/attendance/organization", {
      signal,
      stopWhen: (rows) =>
        dateKey(rows.at(-1)?.event_time) < oldestDate,
    }),

    fetchRows("/employees/", { signal }),

    fetchRows("/departments/", { signal }),

    apiRequest(
      `/leave-requests/${buildQueryString({
        skip: 0,
        limit: 20,
      })}`,
      { signal },
    ),
  ]);

  function unwrap(result) {
    if (result.status === "fulfilled") {
      return {
        data: result.value,
        error: null,
      };
    }

    return {
      data: [],
      error:
        result.reason?.message ||
        "Unable to load records.",
    };
  }

  return {
    now,
    attendance: unwrap(results[0]),
    employees: unwrap(results[1]),
    departments: unwrap(results[2]),
    leaves: unwrap(results[3]),
  };
}

export function buildAttendanceTrend(
  records,
  days,
  now,
) {
  const dates = getDateRange(days, now);

  const groups = new Map(
    dates.map((date) => [date, new Set()]),
  );

  for (const record of records) {
    if (record.event_type !== "check_in") continue;
    if (!record.employee_id) continue;

    const date = dateKey(record.event_time);

    groups.get(date)?.add(record.employee_id);
  }

  return dates.map((date) => ({
    date,
    count: groups.get(date).size,
  }));
}

export function buildDepartmentDistribution(
  employees,
  departments,
) {
  const groups = new Map(
    departments.map((department) => [
      department.id,
      {
        id: department.id,
        name: department.department_name,
        count: 0,
      },
    ]),
  );

  for (const employee of employees) {
    const id =
      employee.department_id || "unassigned";

    if (!groups.has(id)) {
      groups.set(id, {
        id,
        name: employee.department_id
          ? "Unknown department"
          : "Unassigned",
        count: 0,
      });
    }

    groups.get(id).count++;
  }

  return [...groups.values()].sort(
    (a, b) =>
      b.count - a.count ||
      a.name.localeCompare(b.name),
  );
}