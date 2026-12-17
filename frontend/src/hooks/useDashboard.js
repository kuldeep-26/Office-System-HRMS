import { useCallback, useEffect, useRef, useState } from "react";
import {
  getAttendanceTodayCount,
  getEmployeeCount,
  getOpenTaskCount,
  getPendingLeaveCount,
} from "../services/dashboardService";

const METRIC_FETCHERS = {
  employees: {
    fetcher: getEmployeeCount,
    fallbackError: "Unable to load employee count.",
  },
  attendance: {
    fetcher: getAttendanceTodayCount,
    fallbackError: "Unable to load attendance count.",
  },
  leave: {
    fetcher: getPendingLeaveCount,
    fallbackError: "Unable to load pending leave requests.",
  },
  tasks: {
    fetcher: getOpenTaskCount,
    fallbackError: "Unable to load open task count.",
  },
};

function createInitialMetrics() {
  return {
    employees: { total: null, loading: false, error: "" },
    attendance: { total: null, loading: false, error: "" },
    leave: { total: null, loading: false, error: "" },
    tasks: { total: null, loading: false, error: "" },
  };
}

export function useDashboard(isAuthenticated) {
  const [metrics, setMetrics] = useState(createInitialMetrics);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState(null);
  const inFlightAllRef = useRef(false);
  const inFlightMetricRef = useRef({});

  const refreshMetric = useCallback(async (key) => {
    const config = METRIC_FETCHERS[key];
    if (!config || !sessionStorage.getItem("access_token")) {
      return;
    }

    if (inFlightMetricRef.current[key]) {
      return;
    }

    inFlightMetricRef.current[key] = true;
    setMetrics((prev) => ({
      ...prev,
      [key]: { ...prev[key], loading: true, error: "" },
    }));

    try {
      const data = await config.fetcher();
      setMetrics((prev) => ({
        ...prev,
        [key]: { total: data?.total ?? 0, loading: false, error: "" },
      }));
    } catch (err) {
      setMetrics((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          loading: false,
          error: err.message || config.fallbackError,
        },
      }));
    } finally {
      inFlightMetricRef.current[key] = false;
    }
  }, []);

  const refreshDashboard = useCallback(async ({ manual = false } = {}) => {
    if (!sessionStorage.getItem("access_token")) {
      return;
    }

    if (inFlightAllRef.current) {
      return;
    }

    inFlightAllRef.current = true;
    setIsRefreshing(true);
    if (manual) {
      setRefreshFeedback(null);
    }

    const keys = Object.keys(METRIC_FETCHERS);
    setMetrics((prev) => {
      const next = { ...prev };
      keys.forEach((key) => {
        next[key] = { ...prev[key], loading: true, error: "" };
      });
      return next;
    });

    const results = await Promise.allSettled(
      keys.map((key) => METRIC_FETCHERS[key].fetcher()),
    );

    let failedCount = 0;

    setMetrics((prev) => {
      const next = { ...prev };
      results.forEach((result, index) => {
        const key = keys[index];
        if (result.status === "fulfilled") {
          next[key] = {
            total: result.value?.total ?? 0,
            loading: false,
            error: "",
          };
        } else {
          failedCount += 1;
          next[key] = {
            ...prev[key],
            loading: false,
            error:
              result.reason?.message || METRIC_FETCHERS[key].fallbackError,
          };
        }
      });
      return next;
    });

    if (manual) {
      if (failedCount === 0) {
        setRefreshFeedback({
          type: "success",
          text: "Dashboard metrics updated.",
        });
      } else if (failedCount < keys.length) {
        setRefreshFeedback({
          type: "warning",
          text: `Updated with ${failedCount} failed metric(s).`,
        });
      } else {
        setRefreshFeedback({
          type: "error",
          text: "Unable to refresh dashboard metrics.",
        });
      }
    }

    setIsRefreshing(false);
    inFlightAllRef.current = false;
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      refreshDashboard({ manual: false });
    } else {
      setMetrics(createInitialMetrics());
      setRefreshFeedback(null);
      setIsRefreshing(false);
      inFlightAllRef.current = false;
      inFlightMetricRef.current = {};
    }
  }, [isAuthenticated, refreshDashboard]);

  return {
    metrics,
    isRefreshing,
    refreshFeedback,
    clearRefreshFeedback: () => setRefreshFeedback(null),
    refreshDashboard,
    refreshMetric,
  };
}
