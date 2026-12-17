export function normalizeList(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.items)) return data.items;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export function getRecordId(record) {
  return record?.id || record?._id || "";
}

export function toLookupMap(records, labelKey) {
  const map = new Map();
  normalizeList(records).forEach((item) => {
    const id = getRecordId(item);
    if (id) {
      map.set(id, item[labelKey] || id);
    }
  });
  return map;
}

export function formatDate(value) {
  if (!value) return "—";
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const date = new Date(str);
  if (Number.isNaN(date.getTime())) return str;
  return date.toLocaleDateString();
}

export function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
}

export function paginateItems(items, page, pageSize) {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function isValidObjectId(value) {
  return /^[0-9a-fA-F]{24}$/.test(String(value || "").trim());
}
