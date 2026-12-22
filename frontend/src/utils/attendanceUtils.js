const IST_OFFSET = 330 * 60000;

export function parseAttendanceTime(value) {
  if (!value) return NaN;

  const text = String(value);

  const normalized =
    /(?:Z|[+-]\d{2}:\d{2})$/i.test(text)
      ? text
      : `${text}Z`;

  return Date.parse(normalized);
}

export function attendanceDay(value) {
  const timestamp =
    typeof value === "number"
      ? value
      : parseAttendanceTime(value);

  if (!Number.isFinite(timestamp)) {
    return "";
  }

  return new Date(timestamp + IST_OFFSET)
    .toISOString()
    .slice(0, 10);
}

export function formatAttendanceTime(value) {
  const timestamp = parseAttendanceTime(value);

  if (!Number.isFinite(timestamp)) {
    return "—";
  }

  return new Date(timestamp).toLocaleTimeString(
    "en-IN",
    {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    },
  );
}

export function formatAttendanceDateTime(value) {
  const timestamp = parseAttendanceTime(value);

  if (!Number.isFinite(timestamp)) {
    return "—";
  }

  return new Date(timestamp).toLocaleString(
    "en-IN",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    },
  );
}

export function formatWorkingHours(minutes) {
  if (
    minutes === null ||
    minutes === undefined ||
    !Number.isFinite(minutes)
  ) {
    return "—";
  }

  const rounded = Math.max(
    0,
    Math.floor(minutes),
  );

  const hours = Math.floor(rounded / 60);
  const remaining = rounded % 60;

  return `${hours}h ${remaining}m`;
}

export function buildAttendanceSessions(records) {
  const groups = new Map();

  for (const record of records) {
    if (
      record.event_type !== "check_in" &&
      record.event_type !== "check_out"
    ) {
      continue;
    }

    if (!record.employee_id) {
      throw new Error(
        "Attendance record is missing an employee ID.",
      );
    }

    const timestamp = parseAttendanceTime(
      record.event_time,
    );

    if (!Number.isFinite(timestamp)) {
      throw new Error(
        "An attendance record contains an invalid time.",
      );
    }

    const sessionId =
      record.session_id ||
      `unmatched-${record.id}`;

    const key =
      `${record.employee_id}:${sessionId}`;

    if (!groups.has(key)) {
      groups.set(key, {
        id: key,
        employee_id: record.employee_id,
        session_id: sessionId,
        checkIns: [],
        checkOuts: [],
      });
    }

    const session = groups.get(key);

    const event = {
      time: record.event_time,
      timestamp,
      source: record.source,
    };

    if (record.event_type === "check_in") {
      session.checkIns.push(event);
    } else {
      session.checkOuts.push(event);
    }
  }

  return [...groups.values()]
    .map((session) => {
      const checkIns = session.checkIns.sort(
        (a, b) => a.timestamp - b.timestamp,
      );

      const checkOuts = session.checkOuts.sort(
        (a, b) => a.timestamp - b.timestamp,
      );

      const checkIn = checkIns[0] || null;
      const checkOut = checkOuts[0] || null;

      let status = "incomplete";
      let workingMinutes = null;

      if (
        checkIns.length === 1 &&
        checkOuts.length === 1 &&
        checkOut.timestamp > checkIn.timestamp
      ) {
        status = "completed";

        workingMinutes =
          (checkOut.timestamp - checkIn.timestamp) /
          60000;
      } else if (
        checkIns.length > 1 ||
        checkOuts.length > 1 ||
        (checkIn && checkOut)
      ) {
        status = "invalid";
      }

      return {
        id: session.id,
        employee_id: session.employee_id,
        session_id: session.session_id,

        date: attendanceDay(
          checkIn?.time || checkOut?.time,
        ),

        check_in: checkIn?.time || null,
        check_out: checkOut?.time || null,

        source:
          checkIn?.source ||
          checkOut?.source ||
          "unknown",

        working_minutes: workingMinutes,
        status,
      };
    })
    .sort((a, b) => {
      return (
        parseAttendanceTime(
          b.check_in || b.check_out,
        ) -
        parseAttendanceTime(
          a.check_in || a.check_out,
        )
      );
    });
}

export function getMonthDays(month) {
  const [year, monthNumber] =
    month.split("-").map(Number);

  const firstDate = new Date(
    Date.UTC(year, monthNumber - 1, 1),
  );

  const daysInMonth = new Date(
    Date.UTC(year, monthNumber, 0),
  ).getUTCDate();

  const offset =
    (firstDate.getUTCDay() + 6) % 7;

  return [
    ...Array.from(
      { length: offset },
      (_, index) => ({
        key: `empty-${index}`,
        date: null,
      }),
    ),

    ...Array.from(
      { length: daysInMonth },
      (_, index) => {
        const day = index + 1;

        return {
          key: `${month}-${day}`,
          day,
          date: `${month}-${String(day).padStart(2, "0")}`,
        };
      },
    ),
  ];
}

function csvCell(value) {
  let text = String(value ?? "");

  // Prevent formula injection when opening CSV
  // files in spreadsheet applications.
  if (/^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replaceAll('"', '""')}"`;
}

export function exportAttendanceCSV(
  sessions,
  employeeMap,
  month,
) {
  const headers = [
    "Employee",
    "Employee Code",
    "Attendance Date (IST)",
    "Check In (IST)",
    "Check Out (IST)",
    "Working Minutes",
    "Working Hours",
    "Status",
    "Source",
  ];

  const rows = sessions.map((session) => {
    const employee = employeeMap.get(
      session.employee_id,
    );

    return [
      employee?.full_name ||
        employee?.employee_code ||
        "Unknown employee",

      employee?.employee_code || "",

      session.date,

      formatAttendanceDateTime(
        session.check_in,
      ),

      formatAttendanceDateTime(
        session.check_out,
      ),

      session.working_minutes === null
        ? ""
        : Math.floor(session.working_minutes),

      formatWorkingHours(
        session.working_minutes,
      ),

      session.status,
      session.source,
    ];
  });

  const csv = [headers, ...rows]
    .map((row) =>
      row.map(csvCell).join(","),
    )
    .join("\r\n");

  const blob = new Blob(
    ["\uFEFF", csv],
    { type: "text/csv;charset=utf-8;" },
  );

  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = `attendance-report-${month}.csv`;

  document.body.appendChild(link);

  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}