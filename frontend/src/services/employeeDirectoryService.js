import { apiRequest, buildQueryString } from "./api";

const LIMIT = 100;
const MAX_PAGES = 50;

async function fetchAll(path, signal) {
  const records = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const query = buildQueryString({
      skip: page * LIMIT,
      limit: LIMIT,
    });

    const result = await apiRequest(
      `${path}${query}`,
      { signal },
    );

    if (!Array.isArray(result)) {
      throw new Error(
        `Invalid response received from ${path}`,
      );
    }

    records.push(...result);

    if (result.length < LIMIT) {
      return records;
    }
  }

  throw new Error(
    "Directory is too large. Server-side filtering is required.",
  );
}

export async function loadEmployeeDirectory(signal) {
  const [
    employees,
    departments,
    designations,
    branches,
  ] = await Promise.all([
    fetchAll("/employees/", signal),
    fetchAll("/departments/", signal),
    fetchAll("/designations/", signal),
    fetchAll("/branches/", signal),
  ]);

  return {
    employees,
    departments,
    designations,
    branches,
  };
}