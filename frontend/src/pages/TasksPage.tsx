import { useRecordLink } from '../hooks/useRecordLink';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  CheckSquare,
  Clock,
  Eye,
  FolderKanban,
  Kanban,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { KpiCard } from '../components/KpiCard';
import {
  DashboardLayout,
  type ActiveNavSection,
} from '../layouts/DashboardLayout';
import { ConfirmDeleteModal } from '../modules/crm/ConfirmDeleteModal';
import { formatInteger, formatShortDate } from '../modules/dashboard/formatters';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_BADGE,
  TASK_STATUSES,
  TASK_STATUS_BADGE,
} from '../modules/tasks/taskConstants';
import { TaskDetailDrawer } from '../modules/tasks/TaskDetailDrawer';
import { TaskFormModal } from '../modules/tasks/TaskFormModal';
import { TaskKanbanBoard } from '../modules/tasks/TaskKanbanBoard';
import {
  createTask,
  deleteTask,
  fetchCustomers,
  fetchProjects,
  fetchTasks,
  fetchTasksOverview,
  updateTask,
  updateTaskStatus,
} from '../services/api';
import type {
  Customer,
  Project,
  Task,
  TaskInput,
  TasksOverview,
  TaskStatus,
} from '../types/api';

type TaskSortOption =
  | 'created_at:desc'
  | 'due_date:asc'
  | 'due_date:desc'
  | 'priority:desc'
  | 'priority:asc'
  | 'title:asc';

type TaskViewMode = 'board' | 'list';

const LIST_PAGE_SIZE = 15;
const BOARD_PAGE_SIZE = 200;

interface TasksPageProps {
  onNavigate: (section: ActiveNavSection) => void;
  openCreateOnMount?: boolean;
  onHandledInitialAction?: () => void;
}

export function TasksPage({
  onNavigate,
  openCreateOnMount = false,
  onHandledInitialAction,
}: TasksPageProps) {
  const [overview, setOverview] = useState<TasksOverview | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [totalTasksCount, setTotalTasksCount] = useState(0);
  const [projects, setProjects] = useState<Project[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  const [viewMode, setViewMode] = useState<TaskViewMode>('board');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [dueFilter, setDueFilter] = useState('');
  const [sortOption, setSortOption] = useState<TaskSortOption>('created_at:desc');
  const [page, setPage] = useState(1);

  // Modals & Drawers
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [viewingTaskId, setViewingTaskId] = useState<string | null>(null);
  useRecordLink('tasks', setViewingTaskId);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const pageSize = viewMode === 'board' ? BOARD_PAGE_SIZE : LIST_PAGE_SIZE;

  const loadAll = useCallback(
    (signal?: AbortSignal) => {
      const [sort_by, sort_dir] = sortOption.split(':');
      setIsLoading(true);
      setError(null);

      Promise.all([
        fetchTasksOverview(signal),
        fetchTasks(
          {
            search,
            status: statusFilter,
            priority: priorityFilter,
            project_id: projectFilter,
            due_filter: dueFilter,
            sort_by,
            sort_dir,
            page: viewMode === 'board' ? 1 : page,
            per_page: pageSize,
          },
          signal
        ),
        fetchProjects({ per_page: 100 }, signal),
        fetchCustomers({}, signal),
      ])
        .then(([ov, taskRes, projRes, custRes]) => {
          setOverview(ov);
          setTasks(taskRes.data);
          setTotalTasksCount(taskRes.meta.total);
          setProjects(projRes.data);
          setCustomers(custRes);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load task workspace.'
          );
        })
        .finally(() => {
          if (!signal?.aborted) setIsLoading(false);
        });
    },
    [
      search,
      statusFilter,
      priorityFilter,
      projectFilter,
      dueFilter,
      sortOption,
      page,
      pageSize,
      viewMode,
    ]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, priorityFilter, projectFilter, dueFilter, sortOption, viewMode]);

  useEffect(() => {
    if (openCreateOnMount) {
      setEditingTask(null);
      setModalOpen(true);
      onHandledInitialAction?.();
    }
  }, [openCreateOnMount, onHandledInitialAction]);

  const handleSaveTask = async (input: TaskInput) => {
    if (editingTask) {
      await updateTask(editingTask.id, input);
    } else {
      await createTask(input);
    }
    loadAll();
  };

  const handleStatusMove = async (task: Task, nextStatus: TaskStatus) => {
    if (task.status === nextStatus) return;
    setUpdatingTaskId(task.id);
    setActionError(null);
    try {
      await updateTaskStatus(task.id, nextStatus);
      loadAll();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update task status.'
      );
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    setActionError(null);
    try {
      await deleteTask(deleteTarget.id);
      if (viewingTaskId === deleteTarget.id) {
        setViewingTaskId(null);
      }
      setDeleteTarget(null);
      loadAll();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete task.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(
    search || statusFilter || priorityFilter || projectFilter || dueFilter
  );
  const totalPages = Math.max(1, Math.ceil(totalTasksCount / LIST_PAGE_SIZE));

  return (
    <DashboardLayout activeNav="tasks" onNavigate={onNavigate}>
      <div className="space-y-6">
        {/* Header Bar */}
        <section className="flex flex-col justify-between gap-4 nf-section-head md:flex-row md:items-center">
          <div>
            <h1 className="nf-module-title">Tasks</h1>
            <p className="mt-1 text-sm text-nf-muted">Assignments and deadlines</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* View Toggle */}
            <div
              role="group"
              aria-label="Task view mode"
              className="inline-flex rounded-lg border border-nf-muted/25 bg-nf-canvas p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('board')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'board'
                    ? 'bg-white text-nf-ink'
                    : 'text-nf-muted hover:text-nf-ink'
                }`}
              >
                <Kanban className="h-3.5 w-3.5" />
                Board
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'list'
                    ? 'bg-white text-nf-ink'
                    : 'text-nf-muted hover:text-nf-ink'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                List
              </button>
            </div>

            <button
              type="button"
              onClick={() => loadAll()}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-lg border border-nf-muted/30 bg-white px-3.5 py-2 text-xs font-medium text-nf-ink hover:bg-nf-canvas disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-nf-active"
            >
              <Plus className="h-4 w-4" />
              Create Task
            </button>
          </div>
        </section>

        {/* Overview KPIs */}
        <section
          aria-label="Task Overview Metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <KpiCard
            unavailable={!!error}
            title="Total Tasks"
            formattedValue={formatInteger(overview?.total_tasks)}
            hasValue={overview !== null}
            description={
              overview?.completion_rate !== null &&
              overview?.completion_rate !== undefined
                ? `${overview.completion_rate}% completion rate`
                : 'All workspace tasks'
            }
            icon={CheckSquare}
            isLoading={isLoading}
            emptyLabel="No tasks yet"
          />
          <KpiCard
            unavailable={!!error}
            title="Pending Tasks"
            formattedValue={formatInteger(overview?.pending_tasks)}
            hasValue={overview !== null}
            description={`${formatInteger(overview?.todo_tasks)} Todo • ${formatInteger(overview?.in_review_tasks)} In Review`}
            icon={Clock}
            isLoading={isLoading}
            emptyLabel="None pending"
          />
          <KpiCard
            unavailable={!!error}
            title="In Progress"
            formattedValue={formatInteger(overview?.in_progress_tasks)}
            hasValue={overview !== null}
            description="Tasks currently being worked on"
            icon={FolderKanban}
            isLoading={isLoading}
            emptyLabel="None active"
          />
          <KpiCard
            unavailable={!!error}
            title="Completed"
            formattedValue={formatInteger(overview?.completed_tasks)}
            hasValue={overview !== null}
            description="Finished action items"
            icon={CheckCircle2}
            isLoading={isLoading}
            emptyLabel="None completed"
          />
          <KpiCard
            unavailable={!!error}
            title="Overdue Tasks"
            formattedValue={formatInteger(overview?.overdue_tasks)}
            hasValue={overview !== null}
            description="Past due date and still open"
            icon={AlertCircle}
            isLoading={isLoading}
            emptyLabel="None overdue"
          />
        </section>

        {/* Error Banners */}
        {(error || actionError) && (
          <div
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{error || actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                loadAll();
              }}
              className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-medium text-rose-800 hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* Filter & Search Toolbar */}
        <section className="rounded-lg border border-nf-muted/15 bg-white p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
            <div className="relative xl:col-span-2">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-nf-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks, projects, or customers..."
                className="w-full rounded-lg border border-nf-muted/25 bg-nf-canvas/50 py-2 pr-3 pl-9 text-xs text-nf-ink placeholder:text-nf-muted focus:border-nf-action focus:bg-white focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
            >
              <option value="">All Statuses</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
            >
              <option value="">All Priorities</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="rounded-lg border border-nf-muted/25 bg-white px-3 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                aria-label="Filter by due date"
                value={dueFilter}
                onChange={(e) => setDueFilter(e.target.value)}
                className="w-full rounded-lg border border-nf-muted/25 bg-white px-2.5 py-2 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">Any Due Date</option>
                <option value="overdue">Overdue</option>
                <option value="today">Due Today</option>
                <option value="this_week">Next 7 Days</option>
                <option value="this_month">This Month</option>
                <option value="no_date">No Due Date</option>
              </select>

              <div className="relative shrink-0">
                <ArrowUpDown className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-nf-muted" />
                <select
                  aria-label="Sort tasks"
                  value={sortOption}
                  onChange={(e) =>
                    setSortOption(e.target.value as TaskSortOption)
                  }
                  className="rounded-lg border border-nf-muted/25 bg-white py-2 pr-2.5 pl-8 text-xs text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  <option value="created_at:desc">Newest</option>
                  <option value="due_date:asc">Due Soonest</option>
                  <option value="due_date:desc">Due Latest</option>
                  <option value="priority:desc">Highest Priority</option>
                  <option value="priority:asc">Lowest Priority</option>
                  <option value="title:asc">Title (A–Z)</option>
                </select>
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="mt-3 flex items-center justify-between border-t border-nf-muted/15 pt-3 text-xs text-nf-muted">
              <span>Showing {totalTasksCount} matching task(s)</span>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('');
                  setPriorityFilter('');
                  setProjectFilter('');
                  setDueFilter('');
                }}
                className="font-medium text-nf-action hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}
        </section>

        {/* Empty State or Active View */}
        {error && tasks.length === 0 ? <p className="nf-unavailable">Tasks unavailable</p> : !isLoading && tasks.length === 0 && !hasActiveFilters ? (
          <section className="rounded-lg border border-dashed border-nf-muted/30 bg-white px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-nf-action/10 text-nf-action">
              <CheckSquare className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-nf-ink">
              No tasks created yet
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-nf-muted">
              Create your first task and optionally link it to a project. Completing linked tasks automatically updates that project&apos;s progress percentage.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setModalOpen(true);
              }}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white hover:bg-nf-active"
            >
              <Plus className="h-4 w-4" />
              Create Your First Task
            </button>
          </section>
        ) : viewMode === 'board' ? (
          <TaskKanbanBoard
            tasks={tasks}
            isLoading={isLoading}
            updatingTaskId={updatingTaskId}
            onSelectTask={(task) => setViewingTaskId(task.id)}
            onMoveStatus={handleStatusMove}
          />
        ) : (
          /* List View */
          <section className="overflow-hidden rounded-lg border border-nf-muted/15 bg-white">
            {isLoading ? (
              <div className="space-y-3 p-6">
                {[1, 2, 3, 4].map((row) => (
                  <div
                    key={row}
                    className="h-12 animate-pulse rounded-lg bg-nf-canvas"
                  />
                ))}
              </div>
            ) : tasks.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-semibold text-nf-ink">
                  No tasks match your current filters
                </p>
                <p className="mt-1 text-xs text-nf-muted">
                  Try clearing your search or status filters.
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-nf-muted/15 bg-nf-canvas/80 text-[11px] font-semibold uppercase tracking-wide text-nf-muted">
                        <th className="px-4 py-3">Task</th>
                        <th className="px-4 py-3">Project</th>
                        <th className="px-4 py-3">Priority</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Due Date</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nf-muted/15">
                      {tasks.map((task) => (
                        <tr
                          key={task.id}
                          className="transition-colors hover:bg-nf-canvas/60"
                        >
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setViewingTaskId(task.id)}
                              className="text-left font-semibold text-nf-ink hover:text-nf-action"
                            >
                              {task.title}
                            </button>
                            {task.customer_name && (
                              <p className="mt-0.5 text-[11px] text-nf-muted">
                                {task.customer_name}
                                {task.company_name
                                  ? ` • ${task.company_name}`
                                  : ''}
                              </p>
                            )}
                          </td>

                          <td className="px-4 py-3 text-nf-ink">
                            {task.project_name ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-nf-canvas px-2 py-0.5 text-[11px] font-medium">
                                <FolderKanban className="h-3 w-3 text-nf-action" />
                                {task.project_name}
                              </span>
                            ) : (
                              <span className="text-nf-muted">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${TASK_PRIORITY_BADGE[task.priority]}`}
                            >
                              {task.priority}
                            </span>
                          </td>

                          <td className="px-4 py-3">
                            <select
                              aria-label={`Status for ${task.title}`}
                              value={task.status}
                              disabled={updatingTaskId === task.id}
                              onChange={(e) =>
                                handleStatusMove(
                                  task,
                                  e.target.value as TaskStatus
                                )
                              }
                              className={`rounded-md border px-2.5 py-0.5 text-[11px] font-semibold focus:outline-none ${TASK_STATUS_BADGE[task.status]}`}
                            >
                              {TASK_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="px-4 py-3">
                            {task.due_date ? (
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  task.is_overdue
                                    ? 'text-rose-600'
                                    : 'text-nf-ink'
                                }`}
                              >
                                {task.is_overdue && (
                                  <AlertCircle className="h-3.5 w-3.5" />
                                )}
                                {formatShortDate(task.due_date)}
                              </span>
                            ) : (
                              <span className="text-nf-muted">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingTaskId(task.id)}
                                aria-label={`View ${task.title}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTask(task);
                                  setModalOpen(true);
                                }}
                                aria-label={`Edit ${task.title}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-action"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => { setActionError(null); setDeleteTarget(task); }}
                                aria-label={`Delete ${task.title}`}
                                className="rounded-lg p-1.5 text-nf-muted hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between border-t border-nf-muted/15 px-4 py-3 text-xs text-nf-muted">
                    <span>
                      Page {page} of {totalPages} ({totalTasksCount} total tasks)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-nf-muted/30 px-3 py-1 font-medium text-nf-ink hover:bg-nf-canvas disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() =>
                          setPage((p) => Math.min(totalPages, p + 1))
                        }
                        className="rounded-lg border border-nf-muted/30 px-3 py-1 font-medium text-nf-ink hover:bg-nf-canvas disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>

      {/* Create / Edit Modal */}
      <TaskFormModal
        isOpen={modalOpen}
        initialTask={editingTask}
        projects={projects}
        customers={customers}
        onSubmit={handleSaveTask}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
      />

      {/* Detail Drawer */}
      <TaskDetailDrawer
        taskId={viewingTaskId}
        onClose={() => setViewingTaskId(null)}
        onEdit={(task) => {
          setEditingTask(task);
          setModalOpen(true);
        }}
        onDelete={(task) => { setActionError(null); setDeleteTarget(task); }}
        onDataChanged={() => loadAll()}
      />

      {/* Confirm Delete */}
      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Task"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}"? Linked projects and customers will not be affected.`
            : ''
        }
        isDeleting={isDeleting}
        error={actionError}
        onConfirm={handleConfirmDelete}
        onCancel={() => { setDeleteTarget(null); setActionError(null); }}
      />
    </DashboardLayout>
  );
}
