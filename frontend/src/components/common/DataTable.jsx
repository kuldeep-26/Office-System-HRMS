import Loading from "./Loading";
import EmptyState from "./EmptyState";

function DataTable({
  columns,
  rows,
  rowKey = (row) => row.id || row._id,
  loading = false,
  loadingMessage = "Loading records...",
  emptyTitle = "No records found",
  emptyDescription,
  emptyAction,
}) {
  if (loading) {
    return <Loading message={loadingMessage} />;
  }

  if (!rows || rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div className="data-table-wrapper">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={rowKey(row, index)}>
              {columns.map((column) => (
                <td key={column.key}>
                  {column.render
                    ? column.render(row)
                    : (row[column.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default DataTable;
