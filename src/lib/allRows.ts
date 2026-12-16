/**
 * Supabase (PostgREST) returns at most 1,000 rows per request by default, silently.
 * Whole-table loads (ledger, inventory, bouts...) must page through every row or
 * balances computed from them go wrong once a table grows past that.
 *
 * `page(from, to)` must build a FRESH query each call, with a stable order that ends
 * on a unique column (e.g. `.order("id")`) so rows never repeat or go missing between pages.
 * A failed first page returns its error with `data: null`, like a single query would
 * (callers treat a missing table as empty).
 */
export const PAGE_SIZE = 1000;

type Page<T> = { data: T[] | null; error?: unknown };

export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Page<T>>, size = PAGE_SIZE): Promise<{ data: T[] | null; error: unknown }> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error || !data) return from === 0 ? { data: null, error: error ?? null } : { data: rows, error: error ?? null };
    rows.push(...data);
    if (data.length < size) return { data: rows, error: null };
  }
}
