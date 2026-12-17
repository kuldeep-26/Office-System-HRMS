import Modal from "./Modal";

function ConfirmDialog({
  isOpen,
  title = "Confirm action",
  message,
  confirmLabel = "Confirm",
  confirmVariant = "danger",
  isLoading = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      isOpen={isOpen}
      title={title}
      size="sm"
      onClose={isLoading ? () => {} : onCancel}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isLoading}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`btn btn-${confirmVariant}`}
            disabled={isLoading}
            onClick={onConfirm}
          >
            {isLoading ? "Processing..." : confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, color: "#475569", lineHeight: 1.6 }}>{message}</p>
    </Modal>
  );
}

export default ConfirmDialog;
