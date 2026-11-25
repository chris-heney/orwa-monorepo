type ColumnMeta = { index: string | number; source?: string; label?: string };

/**
 * Identity of a Datagrid column registration: which columns exist (index,
 * source, label), NOT their order. The order of `availableColumns` is the
 * user's drag-and-drop layout, so two lists holding the same entries in a
 * different order are the same registration.
 */
export const columnsSignature = (columns: ColumnMeta[] | undefined): string =>
  JSON.stringify(
    (Array.isArray(columns) ? columns : [])
      .map((c) => [String(c.index), c.source ?? null, c.label ?? null] as const)
      .sort((a, b) => Number(a[0]) - Number(b[0]) || a[0].localeCompare(b[0]))
  );
