import {
  ApiHttpError,
  fetchCustomers,
  fetchInvoices,
  fetchProjects,
  fetchSalesPipeline,
  fetchTasks,
} from './api';
import { emptyRows, type Source, type Rows } from '../modules/nexus/graph';

interface Page<T> {
  data: T[];
  meta: { page: number; per_page: number; total: number };
}
const pageLimit = 5;
export async function loadNexus(sources: Source[], signal: AbortSignal) {
  const rows = emptyRows();
  const failed: Source[] = [];
  const limited: Source[] = [];
  let denied = false;
  async function pages<T>(
    kind: Source,
    read: (params: { page: number; per_page: number }, signal: AbortSignal) => Promise<Page<T>>
  ) {
    const result: T[] = [];
    for (let i = 1; i <= pageLimit; i++) {
      signal.throwIfAborted();
      const { data, meta } = await read({ page: i, per_page: 100 }, signal);
      if (
        !Array.isArray(data) ||
        meta?.page !== i ||
        !Number.isInteger(meta.total) ||
        meta.total < 0 ||
        !(meta.per_page > 0)
      )
        throw Error('Invalid page');
      result.push(...data);
      if (result.length >= meta.total) return result;
      if (!data.length) break;
    }
    limited.push(kind);
    return result;
  }
  const loaders: { [K in Source]: () => Promise<Rows[K]> } = {
    customer: () => fetchCustomers({}, signal),
    deal: async () => (await fetchSalesPipeline({}, signal)).opportunities,
    project: () => pages('project', fetchProjects),
    task: () => pages('task', fetchTasks),
    invoice: () => pages('invoice', fetchInvoices),
  };
  await Promise.all(
    sources.map(async (kind) => {
      try {
        const result = await loaders[kind]();
        if (!Array.isArray(result)) throw Error('Invalid list');
        Object.assign(rows, { [kind]: result });
      } catch (error) {
        if (error instanceof ApiHttpError && [401, 403].includes(error.status)) denied = true;
        failed.push(kind);
      }
    })
  );
  signal.throwIfAborted();
  return { rows: denied ? emptyRows() : rows, failed, limited, denied };
}
