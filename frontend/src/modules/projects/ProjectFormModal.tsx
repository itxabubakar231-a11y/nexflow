import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { PROJECT_PRIORITIES, PROJECT_STATUSES } from './projectConstants';
import type {
  Customer,
  Lead,
  Project,
  ProjectInput,
  ProjectPriority,
  ProjectStatus,
} from '../../types/api';

interface ProjectFormModalProps {
  isOpen: boolean;
  initialProject: Project | null;
  customers: Customer[];
  wonLeads: Lead[];
  onSubmit: (data: ProjectInput) => Promise<void>;
  onClose: () => void;
}

export function ProjectFormModal({
  isOpen,
  initialProject,
  customers,
  wonLeads,
  onSubmit,
  onClose,
}: ProjectFormModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [opportunityId, setOpportunityId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [budget, setBudget] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Planning');
  const [priority, setPriority] = useState<ProjectPriority>('Medium');
  const [progressPercentage, setProgressPercentage] = useState(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialProject?.name ?? '');
    setDescription(initialProject?.description ?? '');
    setCustomerId(initialProject?.customer_id ?? customers[0]?.id ?? '');
    setOpportunityId(initialProject?.opportunity_id ?? '');
    setStartDate(initialProject?.start_date ?? '');
    setDeadline(initialProject?.deadline ?? '');
    setBudget(
      initialProject?.budget !== null && initialProject?.budget !== undefined
        ? String(initialProject.budget)
        : ''
    );
    setStatus(initialProject?.status ?? 'Planning');
    setPriority(initialProject?.priority ?? 'Medium');
    setProgressPercentage(initialProject?.progress_percentage ?? 0);
    setNotes(initialProject?.notes ?? '');
    setError(null);
  }, [isOpen, initialProject, customers]);

  if (!isOpen) {
    return null;
  }

  const handleOpportunityChange = (newOppId: string) => {
    setOpportunityId(newOppId);
    const matched = wonLeads.find((l) => l.id === newOppId);
    if (matched) {
      if (matched.customer_id) setCustomerId(matched.customer_id);
      if (!name.trim()) setName(matched.title);
      if (!budget.trim() && matched.estimated_value) {
        setBudget(String(matched.estimated_value));
      }
      if (!deadline && matched.expected_close_date) {
        setDeadline(matched.expected_close_date);
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }
    if (!customerId) {
      setError('Please select an associated customer.');
      return;
    }
    if (startDate && deadline && deadline < startDate) {
      setError('Deadline cannot be earlier than the start date.');
      return;
    }
    if (budget.trim() && Number(budget) < 0) {
      setError('Budget must be zero or greater.');
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        customer_id: customerId,
        opportunity_id: opportunityId || null,
        start_date: startDate || null,
        deadline: deadline || null,
        budget: budget.trim() || null,
        status,
        priority,
        progress_percentage: progressPercentage,
        notes: notes.trim(),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save project.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nf-ink/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-nf-muted/15 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-nf-muted/15 pb-4">
          <div>
            <h2
              id="project-modal-title"
              className="text-base font-semibold text-nf-ink"
            >
              {initialProject ? 'Edit Project' : 'Create Project'}
            </h2>
            <p className="mt-0.5 text-xs text-nf-muted">
              {initialProject
                ? 'Update project timeline, status, budget, and notes'
                : 'Launch a new client project and link it to CRM records'}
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
                Project Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Website Redesign & Onboarding"
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Associated Customer <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">Select customer...</option>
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
                Won Sales Opportunity (Optional)
              </label>
              <select
                value={opportunityId}
                onChange={(e) => handleOpportunityChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              >
                <option value="">No linked opportunity</option>
                {wonLeads.map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.title} ({lead.contact_name})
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
                Deadline
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nf-ink">
                Budget (USD)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="Optional"
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink tabular-nums focus:border-nf-action focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-nf-ink">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-2.5 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  {PROJECT_STATUSES.map((s) => (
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
                  onChange={(e) => setPriority(e.target.value as ProjectPriority)}
                  className="mt-1.5 w-full rounded-lg border border-nf-muted/30 bg-white px-2.5 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
                >
                  {PROJECT_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between text-xs font-medium text-nf-ink">
                <label htmlFor="project-progress-input">
                  Progress ({progressPercentage}%)
                </label>
                <span className="text-[11px] font-normal text-nf-muted">
                  {initialProject?.task_summary?.progress_source === 'tasks'
                    ? `Auto-calculated from ${initialProject.task_summary.completed_tasks}/${initialProject.task_summary.total_tasks} tasks`
                    : 'Manual progress until tasks are added'}
                </span>
              </div>
              <input
                id="project-progress-input"
                type="range"
                min={0}
                max={100}
                disabled={
                  initialProject?.task_summary?.progress_source === 'tasks'
                }
                value={progressPercentage}
                onChange={(e) => setProgressPercentage(Number(e.target.value))}
                className="mt-2 w-full accent-nf-action disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-nf-ink">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Goals, deliverables, and key scope..."
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-nf-ink">
                Project Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Internal context, risks, or kickoff notes..."
                className="mt-1.5 w-full rounded-lg border border-nf-muted/30 px-3 py-2 text-sm text-nf-ink focus:border-nf-action focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-nf-muted/15 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-nf-muted/30 bg-white px-4 py-2 text-xs font-medium text-nf-ink hover:bg-nf-canvas"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-nf-action px-4 py-2 text-xs font-medium text-white hover:bg-nf-active disabled:opacity-60"
            >
              {isSaving
                ? 'Saving...'
                : initialProject
                  ? 'Save Changes'
                  : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
