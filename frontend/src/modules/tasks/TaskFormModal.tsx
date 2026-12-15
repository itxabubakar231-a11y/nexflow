import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { TASK_PRIORITIES, TASK_STATUSES } from './taskConstants';
import type {
  Customer,
  Project,
  Task,
  TaskInput,
  TaskPriority,
  TaskStatus,
} from '../../types/api';

interface TaskFormModalProps {
  isOpen: boolean;
  initialTask: Task | null;
  projects: Project[];
  customers: Customer[];
  defaultProjectId?: string;
  defaultCustomerId?: string;
  defaultStatus?: TaskStatus;
  onSubmit: (data: TaskInput) => Promise<void>;
  onClose: () => void;
}

export function TaskFormModal({
  isOpen,
  initialTask,
  projects,
  customers,
  defaultProjectId = '',
  defaultCustomerId = '',
  defaultStatus = 'Todo',
  onSubmit,
  onClose,
}: TaskFormModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [status, setStatus] = useState<TaskStatus>('Todo');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(initialTask?.title ?? '');
    setDescription(initialTask?.description ?? '');
    const initialPid = initialTask?.project_id ?? defaultProjectId ?? '';
    setProjectId(initialPid);

    let initialCid = initialTask?.customer_id ?? defaultCustomerId ?? '';
    if (!initialCid && initialPid) {
      const matchedProject = projects.find((p) => p.id === initialPid);
      if (matchedProject?.customer_id) {
        initialCid = matchedProject.customer_id;
      }
    }
    setCustomerId(initialCid);
    setStatus(initialTask?.status ?? defaultStatus);
    setPriority(initialTask?.priority ?? 'Medium');
    setStartDate(initialTask?.start_date ?? '');
    setDueDate(initialTask?.due_date ?? '');
    setError(null);
  }, [
    isOpen,
    initialTask,
    projects,
    defaultProjectId,
    defaultCustomerId,
    defaultStatus,
  ]);

  if (!isOpen) {
    return null;
  }

  const handleProjectChange = (nextProjectId: string) => {
    setProjectId(nextProjectId);
    if (nextProjectId) {
      const matched = projects.find((p) => p.id === nextProjectId);
      if (matched?.customer_id) {
        setCustomerId(matched.customer_id);
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }
    if (startDate && dueDate && dueDate < startDate) {
      setError('Due date cannot be earlier than the start date.');
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        project_id: projectId || null,
        customer_id: customerId || null,
        status,
        priority,
        start_date: startDate || null,
        due_date: dueDate || null,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nf-ink/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-nf-muted/15 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-nf-muted/15 pb-4">
          <div>
            <h2
              id="task-modal-title"
              className="text-base font-semibold text-nf-ink"
            >
              {initialTask ? 'Edit Task' : 'Create Task'}
            </h2>
            <p className="mt-0.5 text-xs text-nf-muted">
              {initialTask
                ? 'Update task priority, due date, status, and linked project'
                : 'Add a new action item and track execution across your projects'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-nf-muted hover:bg-nf-canvas hover:text-nf-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-nf-ink">
                Task Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Finalize onboarding checklist for client"
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Project (Optional)
              </label>
              <select
                value={projectId}
                onChange={(e) => handleProjectChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">No linked project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Customer (Optional)
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">No linked customer</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.full_name}
                    {customer.company_name ? ` — ${customer.company_name}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-nf-ink">
                Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Clear action steps, acceptance criteria, or context..."
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-nf-muted/15 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-nf-muted/30 px-4 py-2 text-xs font-medium text-nf-ink hover:bg-nf-canvas"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-nf-active disabled:opacity-60"
            >
              {isSaving
                ? 'Saving...'
                : initialTask
                  ? 'Save Changes'
                  : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
