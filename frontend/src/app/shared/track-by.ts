/**
 * trackBy for the lists the templates still render with *ngFor.
 *
 * Rows are keyed by the id the API or the page already gives them (or by the
 * date/name for plain rows), so adding, removing or reordering an item moves
 * the existing DOM instead of rebuilding every row.
 */
export function trackByIdentity(index: number, item: unknown): unknown {
  if (item === null || item === undefined) {
    return index;
  }

  if (typeof item === 'object') {
    const record = item as Record<string, unknown>;

    return record['id'] ?? record['date'] ?? record['name'] ?? record['value'] ?? index;
  }

  return item;
}
