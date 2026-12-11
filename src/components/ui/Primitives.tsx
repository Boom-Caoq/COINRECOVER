import React from "react";
import type { DataOrigin, TaskStatus } from "../../types/recovery";

interface CardProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  icon,
  right,
  children,
  className = "",
}) => {
  return (
    <section className={`card ${className}`.trim()}>
      {(title || right) && (
        <div className="card-header">
          <div>
            {title && (
              <div className="card-title-row">
                {icon && <span className="card-icon">{icon}</span>}
                <span>{title}</span>
              </div>
            )}
            {subtitle && (
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", marginTop: 2 }}>
                {subtitle}
              </div>
            )}
          </div>
          {right && <div>{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
};

export const ProgressBar: React.FC<{ value: number }> = ({ value }) => {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="progress-track">
      <div className="progress-fill" style={{ width: `${clamped}%` }} />
    </div>
  );
};

export const DataSourceTag: React.FC<{
  origin: DataOrigin;
  liveLabel: string;
  demoLabel: string;
}> = ({ origin, liveLabel, demoLabel }) => {
  return (
    <span className={`pill ${origin === "demo" ? "pill-warn" : "pill-mint"}`}>
      {origin === "demo" ? demoLabel : liveLabel}
    </span>
  );
};

export const StatusBadge: React.FC<{
  status: TaskStatus;
  label: string;
}> = ({ status, label }) => {
  const cls =
    status === "found" || status === "running"
      ? "pill-mint"
      : status === "paused"
      ? "pill-warn"
      : status === "error" || status === "stopped"
      ? "pill-err"
      : "pill-info";
  return <span className={`pill ${cls}`}>{label}</span>;
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => {
  return (
    <div
      className="card-inset"
      style={{
        padding: "32px 20px",
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div style={{ color: "var(--accent-mint)", opacity: 0.85 }}>{icon}</div>
      <div style={{ fontSize: 14, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 12.5, color: "var(--text-secondary)", maxWidth: 460 }}>{description}</div>
      {action && <div style={{ marginTop: 4 }}>{action}</div>}
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, message, confirmLabel, cancelLabel, danger, onConfirm, onCancel }) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card" style={{ maxWidth: 440 }}>
        <div className="card-header" style={{ padding: "14px 18px", marginBottom: 0, borderBottom: "1px solid var(--border-subtle)" }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>{title}</span>
        </div>
        <div className="modal-body" style={{ color: "var(--text-secondary)", fontSize: 13 }}>
          {message}
        </div>
        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
          }}
        >
          <button className="btn" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
