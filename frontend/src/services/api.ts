import type {
  AnalyticsOverviewResponse,
  AnalyticsRangePreset,
  ApiErrorPayload,
  ApiItemResponse,
  ApiListResponse,
  AuthMeResponse,
  AutomationExecution,
  AutomationOverviewResponse,
  AutomationTemplatesResponse,
  AutomationWorkflow,
  AutomationWorkflowInput,
  CopilotChatResponse,
  CopilotSuggestionsResponse,
  CrmOverview,
  Customer,
  CustomerInput,
  CustomerInteraction,
  CustomerProfileData,
  DashboardOverviewResponse,
  Expense,
  ExpenseInput,
  ExpensesListResponse,
  FinanceOverview,
  FollowUp,
  FollowUpInput,
  HealthResponse,
  InteractionInput,
  Invoice,
  InvoiceDetailData,
  InvoiceInput,
  InvoicesListResponse,
  Lead,
  LeadDetailData,
  LeadInput,
  LeadStatus,
  OpportunityDetailData,
  PaymentInput,
  Project,
  ProjectDetailData,
  ProjectInput,
  ProjectsListResponse,
  ProjectsOverview,
  PulseAlertStatus,
  PulseAlertStatusUpdateResponse,
  PulseAlertsListResponse,
  PulseOverviewResponse,
  RecordPaymentResponse,
  WorkflowStatus,
  SalesPipelineAnalytics,
  SalesPipelineResponse,
  StageUpdateResult,
  Task,
  TaskDetailData,
  TaskInput,
  TasksListResponse,
  TasksOverview,
  TaskStatus,
  TaskStatusUpdateResult,
  TeamActivityLog,
  TeamDepartment,
  TeamInvitation,
  TeamMember,
  TeamOverviewResponse,
  TeamPermissionsResponse,
  WonActionsRequest,
  WonActionsResponse,
  WorkspaceRole,
} from '../types/api';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiHttpError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiAuthContext {
  accessToken?: string | null;
  workspaceId?: string | null;
}

let apiAuthProvider: (() => ApiAuthContext) | null = null;

export function configureApiAuthProvider(
  provider: (() => ApiAuthContext) | null
): void {
  apiAuthProvider = provider;
}

async function parseErrorBody(
  response: Response,
  fallback: string
): Promise<{ message: string; code?: string }> {
  try {
    const body = (await response.json()) as ApiErrorPayload;
    if (body?.error?.message) {
      return {
        message: body.error.message,
        code: body.error.code,
      };
    }
  } catch {
    // Ignore non-JSON error responses and use fallback message.
  }
  return { message: fallback };
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  fallbackError = 'Request failed.'
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const auth = apiAuthProvider?.();
  if (auth?.accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${auth.accessToken}`);
  }
  if (auth?.workspaceId && !headers.has('X-Workspace-Id')) {
    headers.set('X-Workspace-Id', auth.workspaceId);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const parsed = await parseErrorBody(
      response,
      `${fallbackError} (HTTP ${response.status})`
    );
    throw new ApiHttpError(parsed.message, response.status, parsed.code);
  }

  return response.json() as Promise<T>;
}

function buildQuery(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value && value.trim()) {
      search.set(key, value.trim());
    }
  });
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}

export async function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health', {}, 'Health check failed');
}

export async function fetchDashboardOverview(
  signal?: AbortSignal
): Promise<DashboardOverviewResponse> {
  return requestJson<DashboardOverviewResponse>(
    '/api/dashboard/overview',
    { method: 'GET', signal },
    'Unable to load dashboard data'
  );
}

// ============================================================================
// CRM Endpoints (Module 02)
// ============================================================================

export async function fetchCrmOverview(signal?: AbortSignal): Promise<CrmOverview> {
  return requestJson<CrmOverview>(
    '/api/crm/overview',
    { method: 'GET', signal },
    'Unable to load CRM overview'
  );
}

export async function fetchCustomers(
  filters: { search?: string; customer_type?: string; status?: string } = {},
  signal?: AbortSignal
): Promise<Customer[]> {
  const qs = buildQuery(filters);
  const res = await requestJson<ApiListResponse<Customer>>(
    `/api/customers${qs}`,
    { method: 'GET', signal },
    'Unable to load customers'
  );
  return res.data;
}

export async function fetchCustomerProfile(
  customerId: string,
  signal?: AbortSignal
): Promise<CustomerProfileData> {
  const res = await requestJson<ApiItemResponse<CustomerProfileData>>(
    `/api/customers/${customerId}`,
    { method: 'GET', signal },
    'Unable to load customer profile'
  );
  return res.data;
}

export async function createCustomer(input: CustomerInput): Promise<Customer> {
  const res = await requestJson<ApiItemResponse<Customer>>(
    '/api/customers',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create customer'
  );
  return res.data;
}

export async function updateCustomer(
  customerId: string,
  input: Partial<CustomerInput>
): Promise<Customer> {
  const res = await requestJson<ApiItemResponse<Customer>>(
    `/api/customers/${customerId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update customer'
  );
  return res.data;
}

export async function deleteCustomer(customerId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/customers/${customerId}`,
    { method: 'DELETE' },
    'Unable to delete customer'
  );
}

export async function fetchLeads(
  filters: { search?: string; status?: string; customer_id?: string } = {},
  signal?: AbortSignal
): Promise<Lead[]> {
  const qs = buildQuery(filters);
  const res = await requestJson<ApiListResponse<Lead>>(
    `/api/leads${qs}`,
    { method: 'GET', signal },
    'Unable to load leads'
  );
  return res.data;
}

export async function fetchLeadDetail(
  leadId: string,
  signal?: AbortSignal
): Promise<LeadDetailData> {
  const res = await requestJson<ApiItemResponse<LeadDetailData>>(
    `/api/leads/${leadId}`,
    { method: 'GET', signal },
    'Unable to load lead details'
  );
  return res.data;
}

export async function createLead(input: LeadInput): Promise<Lead> {
  const res = await requestJson<ApiItemResponse<Lead>>(
    '/api/leads',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create lead'
  );
  return res.data;
}

export async function updateLead(
  leadId: string,
  input: Partial<LeadInput>
): Promise<Lead> {
  const res = await requestJson<ApiItemResponse<Lead>>(
    `/api/leads/${leadId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update lead'
  );
  return res.data;
}

export async function deleteLead(leadId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/leads/${leadId}`,
    { method: 'DELETE' },
    'Unable to delete lead'
  );
}

export async function fetchAllInteractions(
  filters: { customer_id?: string; lead_id?: string } = {},
  signal?: AbortSignal
): Promise<CustomerInteraction[]> {
  const qs = buildQuery(filters);
  const res = await requestJson<ApiListResponse<CustomerInteraction>>(
    `/api/interactions${qs}`,
    { method: 'GET', signal },
    'Unable to load interactions'
  );
  return res.data;
}

export async function createCustomerInteraction(
  customerId: string,
  input: InteractionInput
): Promise<CustomerInteraction> {
  const res = await requestJson<ApiItemResponse<CustomerInteraction>>(
    `/api/customers/${customerId}/interactions`,
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to record interaction'
  );
  return res.data;
}

export async function fetchFollowUps(
  filters: { status?: string; customer_id?: string; lead_id?: string } = {},
  signal?: AbortSignal
): Promise<FollowUp[]> {
  const qs = buildQuery(filters);
  const res = await requestJson<ApiListResponse<FollowUp>>(
    `/api/follow-ups${qs}`,
    { method: 'GET', signal },
    'Unable to load follow-ups'
  );
  return res.data;
}

export async function createFollowUp(input: FollowUpInput): Promise<FollowUp> {
  const res = await requestJson<ApiItemResponse<FollowUp>>(
    '/api/follow-ups',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to schedule follow-up'
  );
  return res.data;
}

export async function updateFollowUp(
  followUpId: string,
  input: Partial<FollowUpInput>
): Promise<FollowUp> {
  const res = await requestJson<ApiItemResponse<FollowUp>>(
    `/api/follow-ups/${followUpId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update follow-up'
  );
  return res.data;
}

export async function deleteFollowUp(followUpId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/follow-ups/${followUpId}`,
    { method: 'DELETE' },
    'Unable to delete follow-up'
  );
}

// ============================================================================
// Sales Pipeline Endpoints (Module 03)
// ============================================================================

export async function fetchSalesPipeline(
  filters: {
    search?: string;
    status?: string;
    close_from?: string;
    close_to?: string;
    closing_window?: string;
    sort_by?: string;
    sort_dir?: string;
  } = {},
  signal?: AbortSignal
): Promise<SalesPipelineResponse> {
  const qs = buildQuery(filters);
  return requestJson<SalesPipelineResponse>(
    `/api/sales/pipeline${qs}`,
    { method: 'GET', signal },
    'Unable to load sales pipeline'
  );
}

export async function fetchSalesAnalytics(
  signal?: AbortSignal
): Promise<SalesPipelineAnalytics> {
  return requestJson<SalesPipelineAnalytics>(
    '/api/sales/analytics',
    { method: 'GET', signal },
    'Unable to load sales analytics'
  );
}

export async function fetchOpportunityDetail(
  leadId: string,
  signal?: AbortSignal
): Promise<OpportunityDetailData> {
  const res = await requestJson<ApiItemResponse<OpportunityDetailData>>(
    `/api/sales/opportunities/${leadId}`,
    { method: 'GET', signal },
    'Unable to load opportunity details'
  );
  return res.data;
}

export async function updateOpportunityStage(
  leadId: string,
  status: LeadStatus
): Promise<StageUpdateResult> {
  const res = await requestJson<ApiItemResponse<StageUpdateResult>>(
    `/api/sales/opportunities/${leadId}/stage`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
    'Unable to update opportunity stage'
  );
  return res.data;
}

export async function updateOpportunity(
  leadId: string,
  input: Partial<LeadInput>
): Promise<Lead> {
  const res = await requestJson<ApiItemResponse<Lead>>(
    `/api/sales/opportunities/${leadId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update opportunity'
  );
  return res.data;
}

export async function submitWonDealActions(
  leadId: string,
  input: WonActionsRequest
): Promise<WonActionsResponse> {
  const res = await requestJson<ApiItemResponse<WonActionsResponse>>(
    `/api/sales/opportunities/${leadId}/won-actions`,
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to process won deal actions'
  );
  return res.data;
}

// ============================================================================
// Project Management Endpoints (Module 04)
// ============================================================================

export async function fetchProjectsOverview(
  signal?: AbortSignal
): Promise<ProjectsOverview> {
  return requestJson<ProjectsOverview>(
    '/api/projects/overview',
    { method: 'GET', signal },
    'Unable to load projects overview'
  );
}

export async function fetchProjects(
  filters: {
    search?: string;
    status?: string;
    customer_id?: string;
    deadline_filter?: string;
    sort_by?: string;
    sort_dir?: string;
    page?: number;
    per_page?: number;
  } = {},
  signal?: AbortSignal
): Promise<ProjectsListResponse> {
  const qs = buildQuery({
    search: filters.search,
    status: filters.status,
    customer_id: filters.customer_id,
    deadline_filter: filters.deadline_filter,
    sort_by: filters.sort_by,
    sort_dir: filters.sort_dir,
    page: filters.page !== undefined ? String(filters.page) : undefined,
    per_page: filters.per_page !== undefined ? String(filters.per_page) : undefined,
  });
  return requestJson<ProjectsListResponse>(
    `/api/projects${qs}`,
    { method: 'GET', signal },
    'Unable to load projects'
  );
}

export async function fetchProjectDetail(
  projectId: string,
  signal?: AbortSignal
): Promise<ProjectDetailData> {
  const res = await requestJson<ApiItemResponse<ProjectDetailData>>(
    `/api/projects/${projectId}`,
    { method: 'GET', signal },
    'Unable to load project details'
  );
  return res.data;
}

export async function createProject(input: ProjectInput): Promise<Project> {
  const res = await requestJson<ApiItemResponse<Project>>(
    '/api/projects',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create project'
  );
  return res.data;
}

export async function updateProject(
  projectId: string,
  input: Partial<ProjectInput>
): Promise<Project> {
  const res = await requestJson<ApiItemResponse<Project>>(
    `/api/projects/${projectId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update project'
  );
  return res.data;
}

export async function deleteProject(projectId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/projects/${projectId}`,
    { method: 'DELETE' },
    'Unable to delete project'
  );
}

// ============================================================================
// Task Management Endpoints (Module 05)
// ============================================================================

export async function fetchTasksOverview(
  signal?: AbortSignal
): Promise<TasksOverview> {
  return requestJson<TasksOverview>(
    '/api/tasks/overview',
    { method: 'GET', signal },
    'Unable to load tasks overview'
  );
}

export async function fetchTasks(
  filters: {
    search?: string;
    status?: string;
    priority?: string;
    project_id?: string;
    customer_id?: string;
    due_filter?: string;
    sort_by?: string;
    sort_dir?: string;
    page?: number;
    per_page?: number;
  } = {},
  signal?: AbortSignal
): Promise<TasksListResponse> {
  const qs = buildQuery({
    search: filters.search,
    status: filters.status,
    priority: filters.priority,
    project_id: filters.project_id,
    customer_id: filters.customer_id,
    due_filter: filters.due_filter,
    sort_by: filters.sort_by,
    sort_dir: filters.sort_dir,
    page: filters.page !== undefined ? String(filters.page) : undefined,
    per_page: filters.per_page !== undefined ? String(filters.per_page) : undefined,
  });
  return requestJson<TasksListResponse>(
    `/api/tasks${qs}`,
    { method: 'GET', signal },
    'Unable to load tasks'
  );
}

export async function fetchTaskDetail(
  taskId: string,
  signal?: AbortSignal
): Promise<TaskDetailData> {
  const res = await requestJson<ApiItemResponse<TaskDetailData>>(
    `/api/tasks/${taskId}`,
    { method: 'GET', signal },
    'Unable to load task details'
  );
  return res.data;
}

export async function createTask(input: TaskInput): Promise<Task> {
  const res = await requestJson<ApiItemResponse<Task>>(
    '/api/tasks',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create task'
  );
  return res.data;
}

export async function updateTask(
  taskId: string,
  input: Partial<TaskInput>
): Promise<Task> {
  const res = await requestJson<ApiItemResponse<Task>>(
    `/api/tasks/${taskId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update task'
  );
  return res.data;
}

export async function updateTaskStatus(
  taskId: string,
  status: TaskStatus
): Promise<TaskStatusUpdateResult> {
  return requestJson<TaskStatusUpdateResult>(
    `/api/tasks/${taskId}/status`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
    'Unable to update task status'
  );
}

export async function deleteTask(taskId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/tasks/${taskId}`,
    { method: 'DELETE' },
    'Unable to delete task'
  );
}

// ============================================================================
// Financial Management Endpoints (Module 06)
// ============================================================================

export async function fetchFinanceOverview(
  signal?: AbortSignal
): Promise<FinanceOverview> {
  return requestJson<FinanceOverview>(
    '/api/finance/overview',
    { method: 'GET', signal },
    'Unable to load financial overview'
  );
}

export async function fetchInvoices(
  filters: {
    search?: string;
    status?: string;
    customer_id?: string;
    project_id?: string;
    overdue_only?: boolean;
    sort_by?: string;
    sort_dir?: string;
    page?: number;
    per_page?: number;
  } = {},
  signal?: AbortSignal
): Promise<InvoicesListResponse> {
  const qs = buildQuery({
    search: filters.search,
    status: filters.status,
    customer_id: filters.customer_id,
    project_id: filters.project_id,
    overdue_only: filters.overdue_only ? 'true' : undefined,
    sort_by: filters.sort_by,
    sort_dir: filters.sort_dir,
    page: filters.page !== undefined ? String(filters.page) : undefined,
    per_page: filters.per_page !== undefined ? String(filters.per_page) : undefined,
  });
  return requestJson<InvoicesListResponse>(
    `/api/finance/invoices${qs}`,
    { method: 'GET', signal },
    'Unable to load invoices'
  );
}

export async function fetchInvoiceDetail(
  invoiceId: string,
  signal?: AbortSignal
): Promise<InvoiceDetailData> {
  const res = await requestJson<ApiItemResponse<InvoiceDetailData>>(
    `/api/finance/invoices/${invoiceId}`,
    { method: 'GET', signal },
    'Unable to load invoice details'
  );
  return res.data;
}

export async function createInvoice(input: InvoiceInput): Promise<Invoice> {
  const res = await requestJson<ApiItemResponse<Invoice>>(
    '/api/finance/invoices',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create invoice'
  );
  return res.data;
}

export async function updateInvoice(
  invoiceId: string,
  input: Partial<InvoiceInput>
): Promise<Invoice> {
  const res = await requestJson<ApiItemResponse<Invoice>>(
    `/api/finance/invoices/${invoiceId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update invoice'
  );
  return res.data;
}

export async function deleteInvoice(invoiceId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/finance/invoices/${invoiceId}`,
    { method: 'DELETE' },
    'Unable to delete invoice'
  );
}

export async function recordInvoicePayment(
  invoiceId: string,
  input: PaymentInput
): Promise<RecordPaymentResponse> {
  const res = await requestJson<ApiItemResponse<RecordPaymentResponse>>(
    `/api/finance/invoices/${invoiceId}/payments`,
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to record payment'
  );
  return res.data;
}

export async function deleteInvoicePayment(paymentId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/finance/payments/${paymentId}`,
    { method: 'DELETE' },
    'Unable to delete payment'
  );
}

export async function fetchExpenses(
  filters: {
    search?: string;
    category?: string;
    payment_method?: string;
    project_id?: string;
    customer_id?: string;
    date_from?: string;
    date_to?: string;
    sort_by?: string;
    sort_dir?: string;
    page?: number;
    per_page?: number;
  } = {},
  signal?: AbortSignal
): Promise<ExpensesListResponse> {
  const qs = buildQuery({
    search: filters.search,
    category: filters.category,
    payment_method: filters.payment_method,
    project_id: filters.project_id,
    customer_id: filters.customer_id,
    date_from: filters.date_from,
    date_to: filters.date_to,
    sort_by: filters.sort_by,
    sort_dir: filters.sort_dir,
    page: filters.page !== undefined ? String(filters.page) : undefined,
    per_page: filters.per_page !== undefined ? String(filters.per_page) : undefined,
  });
  return requestJson<ExpensesListResponse>(
    `/api/finance/expenses${qs}`,
    { method: 'GET', signal },
    'Unable to load expenses'
  );
}

export async function createExpense(input: ExpenseInput): Promise<Expense> {
  const res = await requestJson<ApiItemResponse<Expense>>(
    '/api/finance/expenses',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create expense'
  );
  return res.data;
}

export async function updateExpense(
  expenseId: string,
  input: Partial<ExpenseInput>
): Promise<Expense> {
  const res = await requestJson<ApiItemResponse<Expense>>(
    `/api/finance/expenses/${expenseId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update expense'
  );
  return res.data;
}

export async function deleteExpense(expenseId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/finance/expenses/${expenseId}`,
    { method: 'DELETE' },
    'Unable to delete expense'
  );
}

// ============================================================================
// Business Analytics Endpoints (Module 07)
// ============================================================================

export async function fetchAnalyticsOverview(
  params: {
    range?: AnalyticsRangePreset;
    start_date?: string;
    end_date?: string;
  } = {},
  signal?: AbortSignal
): Promise<AnalyticsOverviewResponse> {
  const qs = buildQuery({
    range: params.range,
    start_date: params.start_date,
    end_date: params.end_date,
  });
  return requestJson<AnalyticsOverviewResponse>(
    `/api/analytics/overview${qs}`,
    { method: 'GET', signal },
    'Unable to load business analytics'
  );
}

// ============================================================================
// AI Business Copilot Endpoints (Module 08)
// ============================================================================

export async function fetchCopilotSuggestions(
  signal?: AbortSignal
): Promise<CopilotSuggestionsResponse> {
  return requestJson<CopilotSuggestionsResponse>(
    '/api/copilot/suggestions',
    { method: 'GET', signal },
    'Unable to load AI Copilot suggestions'
  );
}

export async function sendCopilotMessage(input: {
  message: string;
  conversation_id?: string | null;
}, signal?: AbortSignal): Promise<CopilotChatResponse> {
  const res = await requestJson<ApiItemResponse<CopilotChatResponse>>(
    '/api/copilot/chat',
    {
      signal,
      method: 'POST',
      body: JSON.stringify({
        message: input.message,
        conversation_id: input.conversation_id || undefined,
      }),
    },
    'AI Business Copilot could not generate a response'
  );
  return res.data;
}

// ============================================================================
// Business Pulse Endpoints (Module 09)
// ============================================================================

export async function fetchPulseOverview(
  signal?: AbortSignal
): Promise<PulseOverviewResponse> {
  return requestJson<PulseOverviewResponse>(
    '/api/pulse/overview',
    { method: 'GET', signal },
    'Unable to load Business Pulse overview'
  );
}

export async function triggerPulseScan(): Promise<PulseOverviewResponse> {
  return requestJson<PulseOverviewResponse>(
    '/api/pulse/scan',
    { method: 'POST' },
    'Unable to run Business Pulse scan'
  );
}

export async function fetchPulseAlerts(
  params: {
    status?: string;
    severity?: string;
    category?: string;
    search?: string;
    include_history?: boolean;
    page?: number;
    per_page?: number;
  } = {},
  signal?: AbortSignal
): Promise<PulseAlertsListResponse> {
  const qs = buildQuery({
    status: params.status,
    severity: params.severity,
    category: params.category,
    search: params.search,
    include_history:
      params.include_history === undefined
        ? undefined
        : String(params.include_history),
    page: params.page !== undefined ? String(params.page) : undefined,
    per_page: params.per_page !== undefined ? String(params.per_page) : undefined,
  });
  return requestJson<PulseAlertsListResponse>(
    `/api/pulse/alerts${qs}`,
    { method: 'GET', signal },
    'Unable to load Business Pulse alerts'
  );
}

export async function updatePulseAlertStatus(
  alertId: string,
  status: PulseAlertStatus
): Promise<PulseAlertStatusUpdateResponse> {
  return requestJson<PulseAlertStatusUpdateResponse>(
    `/api/pulse/alerts/${encodeURIComponent(alertId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
    'Unable to update alert status'
  );
}

// ============================================================================
// Workflow Automation Endpoints (Module 10)
// ============================================================================

export async function fetchAutomationOverview(
  signal?: AbortSignal
): Promise<AutomationOverviewResponse> {
  return requestJson<AutomationOverviewResponse>(
    '/api/automation/overview',
    { method: 'GET', signal },
    'Unable to load Workflow Automation overview'
  );
}

export async function fetchAutomationTemplates(
  signal?: AbortSignal
): Promise<AutomationTemplatesResponse> {
  return requestJson<AutomationTemplatesResponse>(
    '/api/automation/templates',
    { method: 'GET', signal },
    'Unable to load workflow templates'
  );
}

export async function fetchWorkflows(
  params: { status?: string; trigger_event?: string; search?: string } = {},
  signal?: AbortSignal
): Promise<{ data: AutomationWorkflow[]; meta: { total: number; persistence_ready: boolean } }> {
  const qs = buildQuery({
    status: params.status,
    trigger_event: params.trigger_event,
    search: params.search,
  });
  return requestJson(
    `/api/automation/workflows${qs}`,
    { method: 'GET', signal },
    'Unable to load workflows'
  );
}

export async function createWorkflow(
  input: AutomationWorkflowInput
): Promise<AutomationWorkflow> {
  const res = await requestJson<ApiItemResponse<AutomationWorkflow>>(
    '/api/automation/workflows',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create workflow'
  );
  return res.data;
}

export async function updateWorkflow(
  workflowId: string,
  input: Partial<AutomationWorkflowInput>
): Promise<AutomationWorkflow> {
  const res = await requestJson<ApiItemResponse<AutomationWorkflow>>(
    `/api/automation/workflows/${encodeURIComponent(workflowId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update workflow'
  );
  return res.data;
}

export async function updateWorkflowStatus(
  workflowId: string,
  status: WorkflowStatus
): Promise<AutomationWorkflow> {
  const res = await requestJson<ApiItemResponse<AutomationWorkflow>>(
    `/api/automation/workflows/${encodeURIComponent(workflowId)}/status`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
    'Unable to change workflow status'
  );
  return res.data;
}

export async function duplicateWorkflow(
  workflowId: string
): Promise<AutomationWorkflow> {
  const res = await requestJson<ApiItemResponse<AutomationWorkflow>>(
    `/api/automation/workflows/${encodeURIComponent(workflowId)}/duplicate`,
    { method: 'POST' },
    'Unable to duplicate workflow'
  );
  return res.data;
}

export async function deleteWorkflow(workflowId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/automation/workflows/${encodeURIComponent(workflowId)}`,
    { method: 'DELETE' },
    'Unable to delete workflow'
  );
}

export async function runWorkflowManually(
  workflowId: string,
  input: { payload?: Record<string, unknown>; confirmed?: boolean } = {}
): Promise<AutomationExecution> {
  const res = await requestJson<ApiItemResponse<AutomationExecution>>(
    `/api/automation/workflows/${encodeURIComponent(workflowId)}/run`,
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to execute workflow'
  );
  return res.data;
}

export async function checkDueFollowUps(): Promise<{
  due_follow_ups_checked: number;
  executions_created: number;
  executions: AutomationExecution[];
}> {
  return requestJson(
    '/api/automation/check-due',
    { method: 'POST' },
    'Unable to check due follow-ups'
  );
}

export async function fetchAutomationExecutions(
  params: {
    workflow_id?: string;
    status?: string;
    trigger_event?: string;
    page?: number;
    per_page?: number;
  } = {},
  signal?: AbortSignal
): Promise<{
  data: AutomationExecution[];
  meta: { page: number; per_page: number; total: number; persistence_ready: boolean };
}> {
  const qs = buildQuery({
    workflow_id: params.workflow_id,
    status: params.status,
    trigger_event: params.trigger_event,
    page: params.page !== undefined ? String(params.page) : undefined,
    per_page: params.per_page !== undefined ? String(params.per_page) : undefined,
  });
  return requestJson(
    `/api/automation/executions${qs}`,
    { method: 'GET', signal },
    'Unable to load execution history'
  );
}

export async function retryAutomationExecution(
  executionId: string
): Promise<AutomationExecution> {
  const res = await requestJson<ApiItemResponse<AutomationExecution>>(
    `/api/automation/executions/${encodeURIComponent(executionId)}/retry`,
    { method: 'POST', body: JSON.stringify({ confirmed: true }) },
    'Unable to retry failed execution'
  );
  return res.data;
}

export async function confirmAutomationExecution(
  executionId: string
): Promise<AutomationExecution> {
  const res = await requestJson<ApiItemResponse<AutomationExecution>>(
    `/api/automation/executions/${encodeURIComponent(executionId)}/confirm`,
    { method: 'POST' },
    'Unable to confirm workflow execution'
  );
  return res.data;
}

// ============================================================================
// Team Management & RBAC Endpoints (Module 11)
// ============================================================================

export async function fetchTeamOverview(
  signal?: AbortSignal
): Promise<TeamOverviewResponse> {
  return requestJson<TeamOverviewResponse>(
    '/api/team/overview',
    { method: 'GET', signal },
    'Unable to load Team Management overview'
  );
}

export async function fetchTeamMembers(
  params: {
    search?: string;
    role?: string;
    status?: string;
    team_id?: string;
    sort_by?: string;
    sort_dir?: 'asc' | 'desc';
  } = {},
  signal?: AbortSignal
): Promise<{ data: TeamMember[]; meta: { total: number; persistence_ready: boolean } }> {
  const qs = buildQuery({
    search: params.search,
    role: params.role,
    status: params.status,
    team_id: params.team_id,
    sort_by: params.sort_by,
    sort_dir: params.sort_dir,
  });
  return requestJson(
    `/api/team/members${qs}`,
    { method: 'GET', signal },
    'Unable to load team members'
  );
}

export async function fetchTeamMemberDetail(
  memberId: string,
  signal?: AbortSignal
): Promise<{ member: TeamMember; activity: TeamActivityLog[] }> {
  const res = await requestJson<
    ApiItemResponse<{ member: TeamMember; activity: TeamActivityLog[] }>
  >(
    `/api/team/members/${encodeURIComponent(memberId)}`,
    { method: 'GET', signal },
    'Unable to load member details'
  );
  return res.data;
}

export async function addTeamMember(input: {
  full_name: string;
  email: string;
  role: WorkspaceRole;
  job_title?: string;
  phone?: string;
  team_id?: string | null;
}): Promise<TeamMember> {
  const res = await requestJson<ApiItemResponse<TeamMember>>(
    '/api/team/members',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to add team member'
  );
  return res.data;
}

export async function updateTeamMember(
  memberId: string,
  input: {
    full_name?: string;
    job_title?: string;
    phone?: string;
    role?: WorkspaceRole;
    status?: 'Active' | 'Inactive';
    team_id?: string | null;
  }
): Promise<TeamMember> {
  const res = await requestJson<ApiItemResponse<TeamMember>>(
    `/api/team/members/${encodeURIComponent(memberId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update team member'
  );
  return res.data;
}

export async function deleteTeamMember(memberId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/team/members/${encodeURIComponent(memberId)}`,
    { method: 'DELETE' },
    'Unable to remove team member'
  );
}

export async function fetchTeamInvitations(
  status = '',
  signal?: AbortSignal
): Promise<{ data: TeamInvitation[]; meta: { total: number; persistence_ready: boolean } }> {
  const qs = buildQuery({ status });
  return requestJson(
    `/api/team/invitations${qs}`,
    { method: 'GET', signal },
    'Unable to load invitations'
  );
}

export async function createTeamInvitation(input: {
  email: string;
  full_name?: string;
  role: WorkspaceRole;
  team_id?: string | null;
  expires_in_days?: number;
}): Promise<{ data: TeamInvitation; delivery_message: string }> {
  return requestJson(
    '/api/team/invitations',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create invitation'
  );
}

export async function resendTeamInvitation(
  invitationId: string
): Promise<{ data: TeamInvitation; delivery_message: string }> {
  return requestJson(
    `/api/team/invitations/${encodeURIComponent(invitationId)}/resend`,
    { method: 'POST', body: JSON.stringify({ expires_in_days: 7 }) },
    'Unable to resend invitation'
  );
}

export async function revokeTeamInvitation(
  invitationId: string
): Promise<TeamInvitation> {
  const res = await requestJson<ApiItemResponse<TeamInvitation>>(
    `/api/team/invitations/${encodeURIComponent(invitationId)}/revoke`,
    { method: 'POST' },
    'Unable to revoke invitation'
  );
  return res.data;
}

export async function acceptTeamInvitation(input: {
  token: string;
  full_name?: string;
  job_title?: string;
}): Promise<{ member: TeamMember; invitation: TeamInvitation }> {
  const res = await requestJson<
    ApiItemResponse<{ member: TeamMember; invitation: TeamInvitation }>
  >(
    '/api/team/invitations/accept',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to accept invitation'
  );
  return res.data;
}

export async function fetchTeamsList(
  signal?: AbortSignal
): Promise<{ data: TeamDepartment[]; meta: { total: number; persistence_ready: boolean } }> {
  return requestJson(
    '/api/team/teams',
    { method: 'GET', signal },
    'Unable to load teams'
  );
}

export async function createTeamDepartment(input: {
  name: string;
  department?: string;
  description?: string;
  lead_member_id?: string | null;
  member_ids?: string[];
}): Promise<TeamDepartment> {
  const res = await requestJson<ApiItemResponse<TeamDepartment>>(
    '/api/team/teams',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to create team'
  );
  return res.data;
}

export async function updateTeamDepartment(
  teamId: string,
  input: {
    name?: string;
    department?: string;
    description?: string;
    lead_member_id?: string | null;
    member_ids?: string[];
  }
): Promise<TeamDepartment> {
  const res = await requestJson<ApiItemResponse<TeamDepartment>>(
    `/api/team/teams/${encodeURIComponent(teamId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    'Unable to update team'
  );
  return res.data;
}

export async function deleteTeamDepartment(teamId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/team/teams/${encodeURIComponent(teamId)}`,
    { method: 'DELETE' },
    'Unable to delete team'
  );
}

export async function fetchTeamPermissions(
  signal?: AbortSignal
): Promise<TeamPermissionsResponse> {
  return requestJson<TeamPermissionsResponse>(
    '/api/team/permissions',
    { method: 'GET', signal },
    'Unable to load role permissions'
  );
}

export async function updateTeamPermissions(
  updates: Array<{
    role: WorkspaceRole;
    module_key: string;
    can_view: boolean;
    can_create: boolean;
    can_edit: boolean;
    can_delete: boolean;
    can_manage: boolean;
  }>
): Promise<TeamPermissionsResponse> {
  return requestJson<TeamPermissionsResponse>(
    '/api/team/permissions',
    { method: 'PUT', body: JSON.stringify({ updates }) },
    'Unable to save role permissions'
  );
}

export async function fetchTeamActivityLogs(
  params: { action?: string; target_type?: string; page?: number; per_page?: number } = {},
  signal?: AbortSignal
): Promise<{
  data: TeamActivityLog[];
  meta: { page: number; per_page: number; total: number; persistence_ready: boolean };
}> {
  const qs = buildQuery({
    action: params.action,
    target_type: params.target_type,
    page: params.page !== undefined ? String(params.page) : undefined,
    per_page: params.per_page !== undefined ? String(params.per_page) : undefined,
  });
  return requestJson(
    `/api/team/activity${qs}`,
    { method: 'GET', signal },
    'Unable to load team activity logs'
  );
}

// ============================================================================
// Authentication & Workspace RBAC Endpoints (Option A: Supabase Auth)
// ============================================================================

export function acceptAuthInvitation(token: string): Promise<AuthMeResponse> {
  return requestJson<AuthMeResponse>(
    '/api/auth/accept-invite',
    { method: 'POST', body: JSON.stringify({ token }) },
    'Unable to accept your workspace invitation'
  );
}

export async function fetchAuthMe(
  signal?: AbortSignal
): Promise<AuthMeResponse> {
  return requestJson<AuthMeResponse>(
    '/api/auth/me',
    { method: 'GET', signal },
    'Unable to load authenticated workspace profile'
  );
}

export async function bootstrapAuthWorkspace(
  input: { full_name?: string; workspace_name?: string; invite_token?: string } = {}
): Promise<AuthMeResponse> {
  return requestJson<AuthMeResponse>(
    '/api/auth/bootstrap',
    { method: 'POST', body: JSON.stringify(input) },
    'Unable to initialize workspace membership'
  );
}
