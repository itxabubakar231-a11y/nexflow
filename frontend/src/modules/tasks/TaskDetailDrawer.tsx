import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  FolderKanban,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  TASK_PRIORITY_BADGE,
  TASK_STATUSES,
  TASK_STATUS_BADGE,
} from './taskConstants';
import {
  formatActivityTimestamp,
  formatShortDate,
} from '../dashboard/formatters';
import { fetchTaskDetail, updateTaskStatus } from '../../services/api';
import type { Task, TaskDetailData, TaskStatus } from '../../types/api';

interface TaskDetailDrawerProps {
  taskId: string | null;
  onClose: () => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onDataChanged: () => void;
}

export function TaskDetailDrawer({
  taskId,
  onClose,
  onEdit,
  onDelete,
  onDataChanged,
}: TaskDetailDrawerProps) {
  const [detail, setDetail] = useState<TaskDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const loadDetail = useCallback(
    (signal?: AbortSignal) => {
      if (!taskId) return;
      setIsLoading(true);
      setError(null);
      fetchTaskDetail(taskId, signal)
        .then((res) => setDetail(res))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setError(
            err instanceof Error ? err.message : 'Unable to load task details.'
          );
        })
        .finally(() => {
          if (!signal?.aborted) setIsLoading(false);
        });
    },
    [taskId]
  );

  useEffect(() => {
    if (!taskId) {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    loadDetail(controller.signal);
    return () => controller.abort();
  }, [taskId, loadDetail]);

  if (!taskId) {
    return null;
  }

  const task = detail?.task;
  const project = detail?.project;
  const customer = detail?.customer;

  const handleStatusChange = async (nextStatus: TaskStatus) => {
    if (!task || task.status === nextStatus) return;
    setIsUpdatingStatus(true);
    setError(null);
    try {
      const res = await updateTaskStatus(task.id, nextStatus);
      setDetail((prev) => (prev ? { ...prev, task: res.data } : prev));
      onDataChanged();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to update task status.'
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-nf-ink/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-detail-title"
    >
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-nf-muted/15 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="task-detail-title"
                className="text-lg font-semibold text-nf-ink"
              >
                {task?.title ?? 'Task Details'}
              </h2>
              {task?.is_overdue && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                  <AlertCircle className="h-3 w-3" />
                  Overdue
                </span>
              )}
            </div>
            {(task?.project_name || task?.customer_name) && (
              <p className="mt-0.5 text-xs text-nf-muted">
                {task.project_name || 'Standalone Task'}
                {task.customer_name ? ` • ${task.customer_name}` : ''}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {task && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(task);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-nf-muted/30 px-3 py-1.5 text-xs font-medium text-nf-ink hover:bg-nf-canvas"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDelete(task);
                  }}
                  aria-label="Delete task"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close task details"
              className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {isLoading ? (
            <div className="space-y-4">
              <div className="h-24 animate-pulse rounded-lg bg-nf-canvas" />
              <div className="h-28 animate-pulse rounded-lg bg-nf-canvas" />
              <div className="h-28 animate-pulse rounded-lg bg-nf-canvas" />
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              {error}
            </div>
          ) : task && detail ? (
            <>
              {/* Status & Priority Strip */}
              <div className="grid grid-cols-1 gap-4 rounded-lg bg-nf-canvas p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-medium text-nf-muted">
                    Status
                  </p>
                  <select
                    aria-label="Update task status"
                    value={task.status}
                    disabled={isUpdatingStatus}
                    onChange={(e) =>
                      handleStatusChange(e.target.value as TaskStatus)
                    }
                    className={`mt-1 rounded-full border px-2.5 py-1 text-xs font-semibold focus:outline-none ${TASK_STATUS_BADGE[task.status]}`}
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-nf-muted">
                    Priority
                  </p>
                  <span
                    className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TASK_PRIORITY_BADGE[task.priority]}`}
                  >
                    {task.priority}
                  </span>
                </div>
              </div>

              {/* Timeline */}
              <section className="space-y-2.5 rounded-lg border border-nf-muted/15 p-4 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Calendar className="h-4 w-4 text-nf-muted" />
                    <span>Start Date: {formatShortDate(task.start_date)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Calendar
                      className={`h-4 w-4 ${
                        task.is_overdue ? 'text-rose-600' : 'text-nf-action'
                      }`}
                    />
                    <span className={task.is_overdue ? 'font-semibold text-rose-700' : ''}>
                      Due Date: {formatShortDate(task.due_date)}
                    </span>
                  </div>
                </div>
                {task.completed_at && (
                  <div className="flex items-center gap-2 pt-1 text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      Completed on {formatActivityTimestamp(task.completed_at)}
                    </span>
                  </div>
                )}
              </section>

              {/* Description */}
              <section>
                <h3 className="text-xs font-semibold text-nf-ink">
                  Description
                </h3>
                <p className="mt-1.5 rounded-lg border border-nf-muted/15 bg-nf-canvas/50 p-3 text-xs leading-relaxed text-nf-ink">
                  {task.description || 'No description provided yet.'}
                </p>
              </section>

              {/* Linked Project & Customer */}
              <section className="space-y-3 rounded-lg border border-nf-muted/15 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-nf-muted">
                  Project &amp; Customer Context
                </h3>

                {project ? (
                  <div className="rounded-lg border border-nf-action/20 bg-nf-action/5 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-nf-ink">
                        <FolderKanban className="h-4 w-4 text-nf-action" />
                        {project.name}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-nf-action">
                        {project.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-nf-muted">
                      Deadline: {formatShortDate(project.deadline)}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-nf-muted">
                    Not linked to a project yet.
                  </p>
                )}

                {customer && (
                  <div className="flex items-center justify-between rounded-lg border border-nf-muted/15 bg-nf-canvas/50 p-3 text-xs">
                    <div>
                      <p className="font-semibold text-nf-ink">
                        {customer.full_name}
                      </p>
                      {customer.company_name && (
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-nf-muted">
                          <Building2 className="h-3 w-3" />
                          {customer.company_name}
                        </p>
                      )}
                    </div>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-nf-muted">
                      {customer.status}
                    </span>
                  </div>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
