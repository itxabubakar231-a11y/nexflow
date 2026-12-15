import { useState, type DragEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  FolderKanban,
  GripVertical,
} from 'lucide-react';
import {
  TASK_COLUMN_ACCENT,
  TASK_PRIORITY_BADGE,
  TASK_STATUSES,
  TASK_STATUS_BADGE,
} from './taskConstants';
import { formatShortDate } from '../dashboard/formatters';
import type { Task, TaskStatus } from '../../types/api';

interface TaskKanbanBoardProps {
  tasks: Task[];
  isLoading: boolean;
  updatingTaskId: string | null;
  onSelectTask: (task: Task) => void;
  onMoveStatus: (task: Task, nextStatus: TaskStatus) => Promise<void>;
}

export function TaskKanbanBoard({
  tasks,
  isLoading,
  updatingTaskId,
  onSelectTask,
  onMoveStatus,
}: TaskKanbanBoardProps) {
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);

  const taskMap = new Map<string, Task>();
  tasks.forEach((t) => taskMap.set(t.id, t));

  const handleDragStart = (e: DragEvent<HTMLDivElement>, task: Task) => {
    setDraggingTaskId(task.id);
    e.dataTransfer.setData('text/plain', task.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: DragEvent<HTMLElement>, status: TaskStatus) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverStatus !== status) {
      setDragOverStatus(status);
    }
  };

  const handleDrop = async (
    e: DragEvent<HTMLElement>,
    targetStatus: TaskStatus
  ) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    setDraggingTaskId(null);
    setDragOverStatus(null);

    if (!taskId) return;
    const task = taskMap.get(taskId);
    if (!task || task.status === targetStatus) return;
    await onMoveStatus(task, targetStatus);
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TASK_STATUSES.map((status) => (
          <div
            key={status}
            className="h-96 animate-pulse rounded-lg border border-nf-muted/15 bg-white p-3"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid min-w-[920px] grid-cols-4 gap-4">
        {TASK_STATUSES.map((columnStatus) => {
          const columnTasks = tasks.filter((t) => t.status === columnStatus);
          const isDropTarget = dragOverStatus === columnStatus;

          return (
            <section
              key={columnStatus}
              aria-label={`${columnStatus} column`}
              onDragOver={(e) => handleDragOver(e, columnStatus)}
              onDragLeave={() => {
                if (dragOverStatus === columnStatus) {
                  setDragOverStatus(null);
                }
              }}
              onDrop={(e) => handleDrop(e, columnStatus)}
              className={`flex min-h-[440px] flex-col rounded-lg border border-t-4 bg-nf-canvas/80 transition-colors ${
                TASK_COLUMN_ACCENT[columnStatus]
              } ${
                isDropTarget
                  ? 'border-nf-action bg-nf-action/5 ring-2 ring-nf-action/20'
                  : 'border-nf-muted/15'
              }`}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between gap-2 rounded-t-lg border-b border-nf-muted/15 bg-white/95 px-3.5 py-3">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${TASK_STATUS_BADGE[columnStatus]}`}
                >
                  {columnStatus}
                </span>
                <span className="rounded-full bg-nf-canvas px-2 py-0.5 text-[11px] font-semibold text-nf-ink tabular-nums">
                  {columnTasks.length}
                </span>
              </div>

              {/* Task Cards */}
              <div className="flex-1 space-y-2.5 p-2.5">
                {columnTasks.length === 0 ? (
                  <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-nf-muted/25 bg-white/50 px-3 text-center text-[11px] text-nf-muted">
                    Drop a task here or create one in {columnStatus}
                  </div>
                ) : (
                  columnTasks.map((task) => {
                    const isUpdating = updatingTaskId === task.id;
                    const isDragging = draggingTaskId === task.id;

                    return (
                      <div
                        key={task.id}
                        draggable={!isUpdating}
                        onDragStart={(e) => handleDragStart(e, task)}
                        onDragEnd={() => {
                          setDraggingTaskId(null);
                          setDragOverStatus(null);
                        }}
                        onClick={() => onSelectTask(task)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectTask(task);
                          }
                        }}
                        className={`group cursor-pointer rounded-lg border border-nf-muted/15 bg-white p-3.5 transition-all hover:border-nf-action/40 hover:shadow-sm ${
                          isDragging ? 'opacity-50' : ''
                        } ${isUpdating ? 'pointer-events-none opacity-60' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold leading-snug text-nf-ink group-hover:text-nf-action">
                            {task.title}
                          </h3>
                          <GripVertical
                            className="mt-0.5 h-4 w-4 shrink-0 text-nf-muted/50 group-hover:text-nf-muted"
                            aria-hidden="true"
                          />
                        </div>

                        {task.project_name && (
                          <p className="mt-2 inline-flex max-w-full items-center gap-1 truncate rounded-md bg-nf-canvas px-2 py-0.5 text-[11px] font-medium text-nf-ink">
                            <FolderKanban className="h-3 w-3 shrink-0 text-nf-action" />
                            <span className="truncate">{task.project_name}</span>
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TASK_PRIORITY_BADGE[task.priority]}`}
                          >
                            {task.priority}
                          </span>

                          {task.due_date && (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                task.is_overdue
                                  ? 'text-rose-600'
                                  : 'text-nf-muted'
                              }`}
                            >
                              {task.is_overdue ? (
                                <AlertCircle className="h-3 w-3" />
                              ) : (
                                <Calendar className="h-3 w-3" />
                              )}
                              {formatShortDate(task.due_date)}
                            </span>
                          )}
                        </div>

                        {/* Accessible non-drag status switcher */}
                        <div
                          className="mt-3 border-t border-nf-muted/15 pt-2.5"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <label className="sr-only" htmlFor={`status-${task.id}`}>
                            Move {task.title} to status
                          </label>
                          <select
                            id={`status-${task.id}`}
                            aria-label={`Change status for ${task.title}`}
                            value={task.status}
                            disabled={isUpdating}
                            onChange={(e) =>
                              onMoveStatus(task, e.target.value as TaskStatus)
                            }
                            className="w-full rounded-lg border border-nf-muted/25 bg-nf-canvas/60 px-2 py-1 text-[11px] font-medium text-nf-ink focus:border-nf-action focus:outline-none"
                          >
                            {TASK_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                Move to: {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
