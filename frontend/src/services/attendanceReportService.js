import {
  apiRequest,
  buildQueryString,
} from "./api";

import {
  buildAttendanceSessions,
} from "../utils/attendanceUtils";

const PAGE_SIZE = 100;
const MAX_RECORDS = 5000;

export async function fetchAttendanceRows(
  path,
  signal,
) {
  const records = [];

  for (
    let skip = 0;
    skip <= MAX_RECORDS;
    skip += PAGE_SIZE
  ) {
    const query = buildQueryString({
      skip,
      limit: PAGE_SIZE,
    });

    const result = await apiRequest(
      `${path}${query}`,
      { signal },
    );

    if (!Array.isArray(result)) {
      throw new Error(
        "Unexpected attendance API response.",
      );
    }

    if (
      records.length + result.length >
      MAX_RECORDS
    ) {
      throw new Error(
        "Record limit exceeded. Server-side reporting is required.",
      );
    }

    records.push(...result);

    if (result.length < PAGE_SIZE) {
      const unique = new Map(
        records.map((record) => [
          record.id || record._id,
          record,
        ]),
      );

      return [...unique.values()];
    }
  }

  throw new Error(
    "Unable to retrieve the complete attendance history.",
  );
}

export async function getAttendanceReport(signal) {
  const [attendance, employees] =
    await Promise.all([
      fetchAttendanceRows(
        "/attendance/organization",
        signal,
      ),

      fetchAttendanceRows(
        "/employees/",
        signal,
      ),
    ]);

  return {
    sessions: buildAttendanceSessions(
      attendance,
    ),
    employees,
  };
}