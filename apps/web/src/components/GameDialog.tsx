import { useEffect, useId, useRef, type ReactNode } from "react";

export default function GameDialog({
  open,
  title,
  onClose,
  children,
  locked = false,
  status = "選挙本部 · 時計は進行中",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  locked?: boolean;
  status?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="game-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          onClose();
      }}
    >
      <header className="game-dialog-heading">
        <div>
          <small>{status}</small>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button
          type="button"
          className="dialog-close"
          aria-label={`${title}を閉じる`}
          onClick={onClose}
        >
          閉じる <span aria-hidden="true">×</span>
        </button>
      </header>
      {locked && (
        <p className="dialog-connection" role="status">
          再接続を確認するまで操作は停止中です。
        </p>
      )}
      <div className="game-dialog-body" inert={locked}>
        {children}
      </div>
    </dialog>
  );
}
