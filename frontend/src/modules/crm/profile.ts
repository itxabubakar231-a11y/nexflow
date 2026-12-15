import type { CustomerProfileData } from '../../types/api';

/** Reject mismatched or malformed profiles before showing related records. */
export function validCustomerProfile(data: unknown, id: string, workspace?: string | null): data is CustomerProfileData {
  if (!data || typeof data !== 'object') return false;
  const profile = data as Partial<CustomerProfileData>;
  const customer = profile.customer;
  if (!customer || customer.id !== id || !customer.workspace_id || (workspace && customer.workspace_id !== workspace)) return false;
  const related = (rows: unknown) => Array.isArray(rows) && rows.every((row) =>
    row && typeof row.id === 'string' && row.customer_id === id && row.workspace_id === customer.workspace_id,
  );
  return related(profile.leads) && related(profile.interactions) && related(profile.follow_ups);
}
