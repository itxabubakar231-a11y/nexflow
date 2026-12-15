import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckSquare,
  DollarSign,
  Mail,
  Pencil,
  Phone,
  Plus,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  PROJECT_PRIORITY_BADGE,
  PROJECT_STATUSES,
  PROJECT_STATUS_BADGE,
} from './projectConstants';
import {
  formatActivityTimestamp,
  formatCurrency,
  formatShortDate,
} from '../dashboard/formatters';
import {
  TASK_PRIORITY_BADGE,
  TASK_STATUSES,
  TASK_STATUS_BADGE,
} from '../tasks/taskConstants';
import { TaskFormModal } from '../tasks/TaskFormModal';
import {
  createTask,
  fetchProjectDetail,
  updateProject,
  updateTaskStatus,
} from '../../services/api';
import type {
  Project,
  ProjectDetailData,
  ProjectStatus,
  TaskInput,
  TaskPriority,
  TaskStatus,
} from '../../types/api';

interface ProjectDetailDrawerProps {
  projectId: string | null;
  onClose: () => void;
  onEdit: (project: Project) => void;
  onDataChanged: () => void;
}

export function ProjectDetailDrawer({
  projectId,
  onClose,
  onEdit,
  onDataChanged,
}: ProjectDetailDrawerProps) {
  const [detail, setDetail] = useState<ProjectDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);

  const loadDetail = useCallback(
    (signal?: AbortSignal) => {
      if (!projectId) return;
      setIsLoading(true);
      setError(null);
      fetchProjectDetail(projectId, signal)
        .then((res) => setDetail(res))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load project details.'
          );
        })
        .finally(() => {
          if (!signal?.aborted) setIsLoading(false);
        });
    },
    [projectId]
  );

  useEffect(() => {
    if (!projectId) {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    loadDetail(controller.signal);
    return () => controller.abort();
  }, [projectId, loadDetail]);

  if (!projectId) {
    return null;
  }

  const project = detail?.project;
  const customer = detail?.customer;
  const opportunity = detail?.opportunity;

  const handleStatusChange = async (nextStatus: ProjectStatus) => {
    if (!project || project.status === nextStatus) return;
    setIsUpdatingStatus(true);
    try {
      const updated = await updateProject(project.id, { status: nextStatus });
      setDetail((prev) => (prev ? { ...prev, project: updated } : prev));
      onDataChanged();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to update project status.'
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleCreateProjectTask = async (input: TaskInput) => {
    if (!project) return;
    await createTask({
      ...input,
      project_id: project.id,
      customer_id: input.customer_id ?? project.customer_id,
    });
    loadDetail();
    onDataChanged();
  };

  const handleProjectTaskStatusChange = async (
    taskId: string,
    nextStatus: TaskStatus
  ) => {
    setUpdatingTaskId(taskId);
    setError(null);
    try {
      await updateTaskStatus(taskId, nextStatus);
      loadDetail();
      onDataChanged();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to update task status.'
      );
    } finally {
      setUpdatingTaskId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-nf-ink/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-detail-title"
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-nf-muted/15 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="project-detail-title"
                className="text-lg font-semibold text-nf-ink"
              >
                {project?.name ?? 'Project Details'}
              </h2>
              {project?.is_delayed && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                  <AlertCircle className="h-3 w-3" />
                  Delayed
                </span>
              )}
            </div>
            {customer && (
              <p className="mt-0.5 text-xs text-nf-muted">
                {customer.full_name}
                {customer.company_name ? ` • ${customer.company_name}` : ''}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {project && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(project);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-nf-muted/30 px-3 py-1.5 text-xs font-medium text-nf-ink hover:bg-nf-canvas"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Project
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close project details"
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
              <div className="h-28 animate-pulse rounded-lg bg-nf-canvas" />
              <div className="h-28 animate-pulse rounded-lg bg-nf-canvas" />
              <div className="h-36 animate-pulse rounded-lg bg-nf-canvas" />
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              {error}
            </div>
          ) : project && detail ? (
            <>
              {/* Overview Strip */}
              <div className="grid grid-cols-1 gap-4 rounded-lg bg-nf-canvas p-4 sm:grid-cols-3">
                <div>
                  <p className="text-[11px] font-medium text-nf-muted">
                    Status
                  </p>
                  <select
                    aria-label="Update project status"
                    value={project.status}
                    disabled={isUpdatingStatus}
                    onChange={(e) =>
                      handleStatusChange(e.target.value as ProjectStatus)
                    }
                    className={`mt-1 rounded-full border px-2.5 py-1 text-xs font-semibold focus:outline-none ${PROJECT_STATUS_BADGE[project.status]}`}
                  >
                    {PROJECT_STATUSES.map((s) => (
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
                    className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${PROJECT_PRIORITY_BADGE[project.priority]}`}
                  >
                    {project.priority}
                  </span>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-nf-muted">
                    Budget
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-base font-semibold text-nf-ink tabular-nums">
                    <DollarSign className="h-4 w-4 text-nf-muted" />
                    {project.budget !== null
                      ? formatCurrency(project.budget)
                      : 'Not set'}
                  </p>
                </div>
              </div>

              {/* Timeline & Progress */}
              <section className="space-y-3 rounded-lg border border-nf-muted/15 p-4">
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Calendar className="h-4 w-4 text-nf-muted" />
                    <span>Start Date: {formatShortDate(project.start_date)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-nf-ink">
                    <Calendar
                      className={`h-4 w-4 ${
                        project.is_delayed ? 'text-rose-600' : 'text-nf-action'
                      }`}
                    />
                    <span>Deadline: {formatShortDate(project.deadline)}</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-nf-ink">
                      Completion Progress
                      {detail.task_summary.progress_source === 'tasks' && (
                        <span className="ml-1.5 font-normal text-nf-muted">
                          ({detail.task_summary.completed_tasks}/
                          {detail.task_summary.total_tasks} tasks completed)
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-nf-ink tabular-nums">
                      {project.progress_percentage}%
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-nf-canvas">
                    <div
                      className="h-full rounded-full bg-nf-action transition-all"
                      style={{ width: `${project.progress_percentage}%` }}
                    />
                  </div>
                </div>
              </section>

              {/* Description & Notes */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-xs font-semibold text-nf-ink">
                    Description
                  </h3>
                  <p className="mt-1 rounded-lg border border-nf-muted/15 bg-nf-canvas/50 p-3 text-xs leading-relaxed text-nf-ink">
                    {project.description || 'No description provided yet.'}
                  </p>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-nf-ink">
                    Project Notes
                  </h3>
                  <p className="mt-1 rounded-lg border border-nf-muted/15 bg-nf-canvas/50 p-3 text-xs leading-relaxed text-nf-ink">
                    {project.notes || 'No notes recorded yet.'}
                  </p>
                </div>
              </section>

              {/* Customer & Opportunity Links */}
              <section className="rounded-lg border border-nf-muted/15 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-nf-muted">
                  Customer &amp; Sales Origin
                </h3>
                {customer && (
                  <div className="mt-2.5 space-y-1.5 text-xs">
                    <p className="text-sm font-semibold text-nf-ink">
                      {customer.full_name}
                    </p>
                    {customer.company_name && (
                      <p className="flex items-center gap-1.5 text-nf-muted">
                        <Building2 className="h-3.5 w-3.5" />
                        {customer.company_name}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-4 pt-1 text-nf-ink">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-nf-muted" />
                        {customer.email || '—'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-nf-muted" />
                        {customer.phone || '—'}
                      </span>
                    </div>
                  </div>
                )}

                {opportunity && (
                  <div className="mt-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-emerald-900">
                      <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
                      Won Opportunity: {opportunity.title}
                    </span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {formatCurrency(opportunity.estimated_value)}
                    </span>
                  </div>
                )}
              </section>

              {/* Associated Tasks */}
              <section>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckSquare className="h-4 w-4 text-nf-action" />
                    <h3 className="text-sm font-semibold text-nf-ink">
                      Associated Tasks ({detail.task_summary.total_tasks})
                    </h3>
                    <span className="rounded-full bg-nf-canvas px-2.5 py-0.5 text-[11px] font-medium text-nf-muted">
                      {detail.task_summary.progress_source === 'tasks'
                        ? 'Auto-calculated'
                        : 'Manual progress'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTaskModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-nf-action px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-nf-active"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Task
                  </button>
                </div>

                {detail.tasks.length === 0 ? (
                  <div className="mt-2.5 rounded-lg border border-dashed border-nf-muted/30 bg-nf-canvas/50 p-4 text-xs text-nf-muted">
                    <p>
                      No tasks are linked to this project yet. Adding tasks will
                      automatically calculate project progress from task
                      completion.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTaskModalOpen(true)}
                      className="mt-2.5 inline-flex items-center gap-1 font-medium text-nf-action hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Create First Task
                    </button>
                  </div>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {detail.tasks.map((task) => {
                      const statusValue = (
                        TASK_STATUSES.includes(task.status as TaskStatus)
                          ? task.status
                          : 'Todo'
                      ) as TaskStatus;
                      const priorityValue = (
                        task.priority && task.priority in TASK_PRIORITY_BADGE
                          ? task.priority
                          : 'Medium'
                      ) as TaskPriority;
                      const isOverdue = Boolean(task.is_overdue);

                      return (
                        <li
                          key={task.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nf-muted/15 px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-nf-ink">
                              {task.title}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                              <span
                                className={`rounded-full border px-2 py-0.5 font-medium ${TASK_PRIORITY_BADGE[priorityValue]}`}
                              >
                                {priorityValue}
                              </span>
                              {task.due_date && (
                                <span
                                  className={
                                    isOverdue
                                      ? 'font-medium text-rose-600'
                                      : 'text-nf-muted'
                                  }
                                >
                                  Due {formatShortDate(task.due_date)}
                                </span>
                              )}
                            </div>
                          </div>
                          <select
                            aria-label={`Status for ${task.title}`}
                            value={statusValue}
                            disabled={updatingTaskId === task.id}
                            onChange={(e) =>
                              handleProjectTaskStatusChange(
                                task.id,
                                e.target.value as TaskStatus
                              )
                            }
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold focus:outline-none ${TASK_STATUS_BADGE[statusValue]}`}
                          >
                            {TASK_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Team Assignments */}
              <section className="rounded-lg border border-nf-muted/15 p-4">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-nf-teal" />
                  <h3 className="text-xs font-semibold text-nf-ink">
                    Team Assignments
                  </h3>
                </div>
                <p className="mt-2 text-xs text-nf-muted">
                  Team member assignments will appear here once Team Management
                  is enabled.
                </p>
              </section>

              {/* Activity History */}
              <section>
                <h3 className="text-sm font-semibold text-nf-ink">
                  Customer Activity History ({detail.activities.length})
                </h3>
                {detail.activities.length === 0 ? (
                  <p className="mt-2 text-xs text-nf-muted">
                    No recent interactions recorded for this customer yet.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {detail.activities.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-lg border border-nf-muted/15 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-nf-ink">
                            <span className="mr-2 rounded bg-nf-teal/12 px-2 py-0.5 text-[11px] font-medium text-nf-teal">
                              {item.interaction_type}
                            </span>
                            {item.summary}
                          </span>
                          <span className="shrink-0 text-[11px] text-nf-muted">
                            {formatActivityTimestamp(item.occurred_at)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>

      {project && (
        <TaskFormModal
          isOpen={taskModalOpen}
          initialTask={null}
          projects={[project]}
          customers={customer ? [customer] : []}
          defaultProjectId={project.id}
          defaultCustomerId={project.customer_id}
          onSubmit={handleCreateProjectTask}
          onClose={() => setTaskModalOpen(false)}
        />
      )}
    </div>
  );
}
