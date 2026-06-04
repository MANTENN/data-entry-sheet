"use client";

import {
  ClipboardEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type DataEntryColumn = {
  key: string;
  label: string;
  type?: "text" | "select";
  options?: DataEntrySelectOption[];
  width?: string;
};

export type DataEntrySelectOption = {
  id: number;
  label: string;
  isActive?: boolean;
  legacyId?: string;
  value?: string;
};

export type DataEntryCellValue = string | number;
export type DataEntryRow = Record<string, DataEntryCellValue>;

type ActiveCell = { row: number; col: number };

type DataEntrySheetProps = {
  columns: DataEntryColumn[];
  initialRows?: DataEntryRow[];
  initialRowCount?: number;
  title?: string;
  eyebrow?: string;
  className?: string;
  storageKey?: string;
  onRowsChange?: (rows: DataEntryRow[]) => void;
};

const DEFAULT_ROW_COUNT = 18;
const DEFAULT_COLUMN_WIDTH = "minmax(160px, 1fr)";
const STORAGE_PREFIX = "data-entry-sheet";
const SETTINGS_STORAGE_PREFIX = "data-entry-sheet-settings";

export const defaultDataEntryColumns: DataEntryColumn[] = [
  { key: "date", label: "Date", width: "minmax(132px, 0.9fr)" },
  { key: "customer", label: "Customer", width: "minmax(180px, 1.4fr)" },
  {
    key: "item",
    label: "Item",
    type: "select",
    width: "minmax(190px, 1.4fr)",
    options: [
      { id: 1, label: "Consulting" },
      { id: 2, label: "Hardware" },
      { id: 3, label: "Software" },
      { id: 4, label: "Support" },
    ],
  },
  { key: "quantity", label: "Qty", width: "minmax(92px, 0.6fr)" },
  { key: "unitPrice", label: "Unit price", width: "minmax(118px, 0.8fr)" },
  { key: "notes", label: "Notes", width: "minmax(240px, 1.8fr)" },
];

function createRows(columns: DataEntryColumn[], count: number): DataEntryRow[] {
  return Array.from({ length: count }, () =>
    Object.fromEntries(columns.map((column) => [column.key, ""])),
  );
}

function normalizeRows(
  columns: DataEntryColumn[],
  rows: DataEntryRow[],
): DataEntryRow[] {
  return rows.map((row) =>
    Object.fromEntries(
      columns.map((column) => [
        column.key,
        normalizeCellValue(column, row[column.key] ?? ""),
      ]),
    ),
  );
}

function cellName(cell: ActiveCell) {
  return `${String.fromCharCode(65 + cell.col)}${cell.row + 1}`;
}

function isEditingCell(
  editingCell: ActiveCell | null,
  row: number,
  col: number,
) {
  return editingCell?.row === row && editingCell.col === col;
}

function isPrintableKey(event: KeyboardEvent) {
  return (
    event.key.length === 1 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey
  );
}

function cellToString(value: DataEntryCellValue | undefined) {
  return value === undefined ? "" : String(value);
}

function getOptionLabel(column: DataEntryColumn, value: DataEntryCellValue) {
  const option = column.options?.find(
    (option) =>
      option.id === value ||
      String(option.id) === String(value) ||
      option.legacyId === value ||
      option.value === value,
  );

  return (
    option ? `${option.label}${option.isActive === false ? " (inactive)" : ""}` : value
  );
}

function normalizeCellValue(
  column: DataEntryColumn,
  value: DataEntryCellValue,
): DataEntryCellValue {
  if (column.type !== "select") {
    return value;
  }

  const normalizedValue = String(value).toLowerCase();
  const matchingOption = column.options?.find(
    (option) =>
      String(option.id).toLowerCase() === normalizedValue ||
      option.legacyId?.toLowerCase() === normalizedValue ||
      option.value?.toLowerCase() === normalizedValue ||
      option.label.toLowerCase() === normalizedValue,
  );

  return matchingOption?.id ?? value;
}

function getStorageKey(storageKey: string) {
  return `${STORAGE_PREFIX}:${storageKey}`;
}

function getSettingsStorageKey(storageKey: string) {
  return `${SETTINGS_STORAGE_PREFIX}:${storageKey}`;
}

function createOptionId(existingOptions: DataEntrySelectOption[]) {
  return Math.max(0, ...existingOptions.map((option) => option.id)) + 1;
}

function parseStoredRows(value: string | null) {
  if (!value) {
    return null;
  }

  try {
    const parsedValue: unknown = JSON.parse(value);

    if (
      Array.isArray(parsedValue) &&
      parsedValue.every(
        (row) =>
          row &&
          typeof row === "object" &&
          !Array.isArray(row) &&
          Object.values(row).every(
            (cell) => typeof cell === "string" || typeof cell === "number",
          ),
      )
    ) {
      return parsedValue as DataEntryRow[];
    }
  } catch {
    return null;
  }

  return null;
}

function parseStoredSettings(value: string | null) {
  if (!value) {
    return null;
  }

  try {
    const parsedValue: unknown = JSON.parse(value);

    if (
      parsedValue &&
      typeof parsedValue === "object" &&
      !Array.isArray(parsedValue) &&
      "selectOptions" in parsedValue &&
      parsedValue.selectOptions &&
      typeof parsedValue.selectOptions === "object" &&
      !Array.isArray(parsedValue.selectOptions)
    ) {
      return parsedValue as { selectOptions: Record<string, DataEntrySelectOption[]> };
    }
  } catch {
    return null;
  }

  return null;
}

function normalizeSelectOptions(options: DataEntrySelectOption[] = []) {
  return options.map((option, index) => {
    const rawId = (option as { id?: unknown }).id;
    const numericId = typeof rawId === "number" ? rawId : Number(rawId);

    return {
      ...option,
      id: Number.isFinite(numericId) ? numericId : index + 1,
      isActive: option.isActive ?? true,
      legacyId:
        typeof rawId === "string" && !Number.isFinite(numericId)
          ? rawId
          : option.legacyId,
    };
  });
}

function mergeColumnsWithSettings(
  columns: DataEntryColumn[],
  settings: { selectOptions: Record<string, DataEntrySelectOption[]> } | null,
) {
  if (!settings) {
    return columns;
  }

  return columns.map((column) =>
    column.type === "select" && settings.selectOptions[column.key]
      ? {
          ...column,
          options: normalizeSelectOptions(settings.selectOptions[column.key]),
        }
      : column,
  );
}

export function DataEntrySheet({
  columns: initialColumns,
  initialRows,
  initialRowCount = DEFAULT_ROW_COUNT,
  title = "Data Entry Sheet",
  eyebrow = "Fast entry workbook",
  className = "",
  storageKey,
  onRowsChange,
}: DataEntrySheetProps) {
  const [columns, setColumns] = useState<DataEntryColumn[]>(() => initialColumns);
  const [rows, setRows] = useState<DataEntryRow[]>(() =>
    initialRows?.length
      ? normalizeRows(initialColumns, initialRows)
      : createRows(initialColumns, initialRowCount),
  );
  const [activeCell, setActiveCell] = useState<ActiveCell>({ row: 0, col: 0 });
  const [editingCell, setEditingCell] = useState<ActiveCell | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [newOptionLabels, setNewOptionLabels] = useState<Record<string, string>>(
    {},
  );
  const hasLoadedStorage = useRef(!storageKey);
  const cellRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const inputRefs = useRef<
    Record<string, HTMLInputElement | HTMLSelectElement | null>
  >({});

  const gridTemplateColumns = useMemo(
    () =>
      `48px ${columns
        .map((column) => column.width ?? DEFAULT_COLUMN_WIDTH)
        .join(" ")}`,
    [columns],
  );

  const filledCells = rows.reduce(
    (total, row) =>
      total + columns.filter((column) => cellToString(row[column.key]).trim()).length,
    0,
  );
  const selectColumns = columns.filter((column) => column.type === "select");

  useEffect(() => {
    if (!storageKey) {
      return;
    }

    const loadStoredRows = window.setTimeout(() => {
      const settings = parseStoredSettings(
        window.localStorage.getItem(getSettingsStorageKey(storageKey)),
      );
      const nextColumns = mergeColumnsWithSettings(initialColumns, settings);
      const storedRows = parseStoredRows(
        window.localStorage.getItem(getStorageKey(storageKey)),
      );

      setColumns(nextColumns);
      if (storedRows) {
        const nextRows = normalizeRows(nextColumns, storedRows);

        setRows(nextRows);
        onRowsChange?.(nextRows);
      }

      hasLoadedStorage.current = true;
    }, 0);

    return () => window.clearTimeout(loadStoredRows);
  }, [initialColumns, onRowsChange, storageKey]);

  function setSheetRows(updater: (currentRows: DataEntryRow[]) => DataEntryRow[]) {
    setRows((currentRows) => {
      const nextRows = updater(currentRows);

      if (storageKey && hasLoadedStorage.current) {
        window.localStorage.setItem(
          getStorageKey(storageKey),
          JSON.stringify(nextRows),
        );
      }

      onRowsChange?.(nextRows);
      return nextRows;
    });
  }

  function saveColumnSettings(nextColumns: DataEntryColumn[]) {
    if (!storageKey) {
      return;
    }

    const selectOptions = Object.fromEntries(
      nextColumns
        .filter((column) => column.type === "select")
        .map((column) => [
          column.key,
          normalizeSelectOptions(column.options).map(({ id, isActive, label }) => ({
            id,
            isActive,
            label,
          })),
        ]),
    );

    window.localStorage.setItem(
      getSettingsStorageKey(storageKey),
      JSON.stringify({ selectOptions }),
    );
  }

  function addSelectOption(columnKey: string) {
    const label = newOptionLabels[columnKey]?.trim();

    if (!label) {
      return;
    }

    setColumns((currentColumns) => {
      const nextColumns = currentColumns.map((column) => {
        if (column.key !== columnKey || column.type !== "select") {
          return column;
        }

        const existingOptions = column.options ?? [];
        const existingOption = existingOptions.find(
          (option) => option.label.toLowerCase() === label.toLowerCase(),
        );

        if (existingOption) {
          return column;
        }

        return {
          ...column,
          options: [
            ...existingOptions,
            { id: createOptionId(existingOptions), label },
          ],
        };
      });

      saveColumnSettings(nextColumns);
      return nextColumns;
    });

    setNewOptionLabels((currentLabels) => ({ ...currentLabels, [columnKey]: "" }));
  }

  function setSelectOptionActive(
    columnKey: string,
    optionId: number,
    isActive: boolean,
  ) {
    setColumns((currentColumns) => {
      const nextColumns = currentColumns.map((column) =>
        column.key === columnKey && column.type === "select"
          ? {
              ...column,
              options: (column.options ?? []).map((option) =>
                option.id === optionId ? { ...option, isActive } : option,
              ),
            }
          : column,
      );

      saveColumnSettings(nextColumns);
      return nextColumns;
    });
  }

  function focusCell(row: number, col: number, rowCount = rows.length) {
    const nextRow = Math.max(0, Math.min(rowCount - 1, row));
    const nextCol = Math.max(0, Math.min(columns.length - 1, col));

    setEditingCell(null);
    setActiveCell({ row: nextRow, col: nextCol });
    requestAnimationFrame(() => {
      cellRefs.current[`${nextRow}-${nextCol}`]?.focus();
    });
  }

  function updateCell(rowIndex: number, key: string, value: DataEntryCellValue) {
    setSheetRows((currentRows) =>
      currentRows.map((row, index) =>
        index === rowIndex ? { ...row, [key]: value } : row,
      ),
    );
  }

  function startEditing(
    row: number,
    col: number,
    options: { select?: boolean; value?: string } = {},
  ) {
    const key = columns[col].key;

    if (options.value !== undefined) {
      updateCell(row, key, options.value);
    }

    setActiveCell({ row, col });
    setEditingCell({ row, col });
    requestAnimationFrame(() => {
      const field = inputRefs.current[`${row}-${col}`];

      field?.focus();
      if (field instanceof HTMLInputElement) {
        if (options.select) {
          field.select();
        } else {
          const cursorPosition = field.value.length;
          field.setSelectionRange(cursorPosition, cursorPosition);
        }
      }
    });
  }

  function moveToNextCell(row: number, col: number, shiftKey = false) {
    const nextCol = shiftKey ? col - 1 : col + 1;

    if (nextCol > columns.length - 1 && row === rows.length - 1) {
      const nextRowCount = rows.length + 1;

      setSheetRows((currentRows) => [...currentRows, ...createRows(columns, 1)]);
      requestAnimationFrame(() => focusCell(row + 1, 0, nextRowCount));
      return;
    }

    if (nextCol > columns.length - 1) {
      focusCell(row + 1, 0);
      return;
    }

    if (nextCol < 0) {
      focusCell(row - 1, columns.length - 1);
      return;
    }

    focusCell(row, nextCol);
  }

  function moveVerticallyFromInput(row: number, col: number, shiftKey = false) {
    if (shiftKey) {
      focusCell(row - 1, col);
      return;
    }

    if (row === rows.length - 1) {
      const nextRowCount = rows.length + 1;

      setSheetRows((currentRows) => [...currentRows, ...createRows(columns, 1)]);
      requestAnimationFrame(() => focusCell(row + 1, col, nextRowCount));
      return;
    }

    focusCell(row + 1, col);
  }

  function applyPastedText(pastedText: string) {
    if (!pastedText.includes("\t") && !pastedText.includes("\n")) {
      updateCell(
        activeCell.row,
        columns[activeCell.col].key,
        normalizeCellValue(
          columns[activeCell.col],
          pastedText.replace(/\r/g, ""),
        ),
      );
      return;
    }

    const pastedRows = pastedText
      .replace(/\r/g, "")
      .split("\n")
      .filter(
        (line, index, allLines) =>
          line.length > 0 || index < allLines.length - 1,
      )
      .map((line) => line.split("\t"));

    const requiredRows = activeCell.row + pastedRows.length;

    setSheetRows((currentRows) => {
      const nextRows =
        requiredRows > currentRows.length
          ? [
              ...currentRows,
              ...createRows(columns, requiredRows - currentRows.length),
            ]
          : currentRows.map((row) => ({ ...row }));

      pastedRows.forEach((pastedRow, pastedRowIndex) => {
        pastedRow.forEach((value, pastedColIndex) => {
          const targetCol = activeCell.col + pastedColIndex;
          const targetRow = activeCell.row + pastedRowIndex;

          if (targetCol < columns.length && targetRow < nextRows.length) {
            const column = columns[targetCol];

            nextRows[targetRow][column.key] = normalizeCellValue(column, value);
          }
        });
      });

      return nextRows;
    });
  }

  function handleCellKeyDown(
    event: KeyboardEvent<HTMLDivElement>,
    row: number,
    col: number,
  ) {
    if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      startEditing(row, col, { select: event.key === "Enter" });
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      moveToNextCell(row, col, event.shiftKey);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      focusCell(row - 1, col);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusCell(row + 1, col);
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusCell(row, col - 1);
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusCell(row, col + 1);
      return;
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      updateCell(row, columns[col].key, "");
      return;
    }

    if (isPrintableKey(event)) {
      event.preventDefault();
      const column = columns[col];

      if (column.type === "select") {
        const matchingOption = column.options?.find((option) =>
          option.label.toLowerCase().startsWith(event.key.toLowerCase()),
        );

        if (matchingOption) {
          updateCell(row, column.key, matchingOption.id);
        }

        startEditing(row, col);
        return;
      }

      startEditing(row, col, { value: event.key });
    }
  }

  function handleInputKeyDown(
    event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
  ) {
    const { row, col } = activeCell;

    if (event.key === "Enter") {
      event.preventDefault();
      moveVerticallyFromInput(row, col, event.shiftKey);
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      moveToNextCell(row, col, event.shiftKey);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      focusCell(row, col);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLElement>) {
    const pastedText = event.clipboardData.getData("text");

    event.preventDefault();
    applyPastedText(pastedText);
  }

  function addRows() {
    setSheetRows((currentRows) => [
      ...currentRows,
      ...createRows(columns, 10),
    ]);
  }

  function clearRows() {
    setSheetRows(() => createRows(columns, initialRowCount));
    focusCell(0, 0, initialRowCount);
  }

  function exportCsv() {
    const escapeCsv = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = [
      columns.map((column) => escapeCsv(column.label)).join(","),
      ...rows
        .filter((row) =>
          columns.some((column) => cellToString(row[column.key]).trim()),
        )
        .map((row) =>
          columns
            .map((column) =>
              escapeCsv(cellToString(getOptionLabel(column, row[column.key]))),
            )
            .join(","),
        ),
    ].join("\n");

    navigator.clipboard.writeText(csv);
  }

  return (
    <div className={`flex min-h-screen flex-col bg-[#f5f7fb] text-[#172033] ${className}`}>
      <header className="border-b border-[#d8dee9] bg-white">
        <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4 px-4 py-4 md:px-6">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5e6f8a]">
                {eyebrow}
              </p>
              <h1 className="mt-1 text-2xl font-semibold text-[#111827]">
                {title}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="h-9 rounded-md border border-[#c9d2df] bg-white px-3 text-sm font-medium text-[#243247] hover:bg-[#eef3f8]"
                onClick={() => setIsSettingsOpen(true)}
                type="button"
              >
                Settings
              </button>
              <button
                className="h-9 rounded-md border border-[#c9d2df] bg-white px-3 text-sm font-medium text-[#243247] hover:bg-[#eef3f8]"
                onClick={addRows}
                type="button"
              >
                Add 10 rows
              </button>
              <button
                className="h-9 rounded-md border border-[#c9d2df] bg-white px-3 text-sm font-medium text-[#243247] hover:bg-[#eef3f8]"
                onClick={clearRows}
                type="button"
              >
                Clear
              </button>
              <button
                className="h-9 rounded-md bg-[#256f61] px-3 text-sm font-semibold text-white hover:bg-[#1e5d51]"
                onClick={exportCsv}
                type="button"
              >
                Copy CSV
              </button>
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-[120px_1fr_160px]">
            <div className="flex h-9 items-center rounded-md border border-[#c9d2df] bg-[#eef3f8] px-3 font-mono text-sm font-semibold text-[#243247]">
              {cellName(activeCell)}
            </div>
            <div className="flex h-9 items-center overflow-hidden rounded-md border border-[#c9d2df] bg-white px-3 font-mono text-sm text-[#172033]">
              {getOptionLabel(
                columns[activeCell.col],
                rows[activeCell.row]?.[columns[activeCell.col].key] || "",
              )}
            </div>
            <div className="flex h-9 items-center justify-end rounded-md border border-[#c9d2df] bg-white px-3 text-sm text-[#5e6f8a]">
              {filledCells} filled cells
            </div>
          </div>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-[1500px] flex-1 flex-col px-4 py-4 md:px-6">
        <div className="overflow-auto border border-[#c9d2df] bg-white shadow-sm">
          <div className="min-w-[1100px]" role="grid">
            <div
              className="sticky top-0 z-10 grid border-b border-[#b7c3d2] bg-[#e7edf5]"
              role="row"
              style={{ gridTemplateColumns }}
            >
              <div className="border-r border-[#b7c3d2] px-2 py-2 text-center text-xs font-semibold text-[#5e6f8a]">
                #
              </div>
              {columns.map((column) => (
                <div
                  className="border-r border-[#b7c3d2] px-3 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#41516a] last:border-r-0"
                  key={column.key}
                  role="columnheader"
                >
                  {column.label}
                </div>
              ))}
            </div>

            {rows.map((row, rowIndex) => (
              <div
                className="grid border-b border-[#dde4ee] last:border-b-0"
                key={rowIndex}
                role="row"
                style={{ gridTemplateColumns }}
              >
                <div className="flex h-10 items-center justify-center border-r border-[#dde4ee] bg-[#f8fafc] font-mono text-xs text-[#6b788d]">
                  {rowIndex + 1}
                </div>
                {columns.map((column, colIndex) => {
                  const isActive =
                    activeCell.row === rowIndex && activeCell.col === colIndex;
                  const isEditing = isEditingCell(
                    editingCell,
                    rowIndex,
                    colIndex,
                  );
                  const cellKey = `${rowIndex}-${colIndex}`;

                  return isEditing ? (
                    column.type === "select" ? (
                      <select
                        aria-label={`${column.label} row ${rowIndex + 1}`}
                        className="relative z-[2] h-10 min-w-0 border-r border-[#dde4ee] bg-white px-3 text-sm text-[#172033] shadow-[inset_0_0_0_2px_#256f61] outline-2 outline-offset-[-2px] outline-transparent focus:outline-[#0f766e] last:border-r-0"
                        key={column.key}
                        onBlur={() => setEditingCell(null)}
                        onChange={(event) =>
                          updateCell(
                            rowIndex,
                            column.key,
                            event.target.value ? Number(event.target.value) : "",
                          )
                        }
                        onKeyDown={handleInputKeyDown}
                        onPaste={handlePaste}
                        ref={(element) => {
                          inputRefs.current[cellKey] = element;
                        }}
                        value={cellToString(row[column.key])}
                      >
                        <option value=""></option>
                        {column.options
                          ?.filter(
                            (option) =>
                              option.isActive !== false ||
                              row[column.key] === option.id,
                          )
                          .map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                              {option.isActive === false ? " (inactive)" : ""}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <input
                        aria-label={`${column.label} row ${rowIndex + 1}`}
                        className="relative z-[2] h-10 min-w-0 border-r border-[#dde4ee] bg-white px-3 text-sm text-[#172033] shadow-[inset_0_0_0_2px_#256f61] outline-2 outline-offset-[-2px] outline-transparent focus:outline-[#0f766e] last:border-r-0"
                        key={column.key}
                        onBlur={() => setEditingCell(null)}
                        onChange={(event) =>
                          updateCell(rowIndex, column.key, event.target.value)
                        }
                        onKeyDown={handleInputKeyDown}
                        onPaste={handlePaste}
                        ref={(element) => {
                          inputRefs.current[cellKey] = element;
                        }}
                        value={cellToString(row[column.key])}
                      />
                    )
                  ) : (
                    <div
                      aria-label={`${column.label} row ${rowIndex + 1}`}
                      aria-selected={isActive}
                      className={`flex h-10 min-w-0 items-center overflow-hidden border-r border-[#dde4ee] bg-white px-3 text-left text-sm text-[#172033] outline-none last:border-r-0 ${
                        isActive
                          ? "relative z-[1] shadow-[inset_0_0_0_2px_#256f61]"
                          : "hover:bg-[#f8fafc]"
                      }`}
                      key={column.key}
                      onClick={() => focusCell(rowIndex, colIndex)}
                      onDoubleClick={() =>
                        startEditing(rowIndex, colIndex, { select: true })
                      }
                      onFocus={() =>
                        setActiveCell({ row: rowIndex, col: colIndex })
                      }
                      onKeyDown={(event) =>
                        handleCellKeyDown(event, rowIndex, colIndex)
                      }
                      onPaste={handlePaste}
                      ref={(element) => {
                        cellRefs.current[cellKey] = element;
                      }}
                      role="gridcell"
                      tabIndex={isActive ? 0 : -1}
                    >
                      <span className="truncate">
                        {getOptionLabel(column, row[column.key])}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      {isSettingsOpen ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#101828]/35 p-4"
          role="dialog"
        >
          <div className="w-full max-w-2xl border border-[#c9d2df] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#dde4ee] px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-[#111827]">
                  Sheet Settings
                </h2>
                <p className="text-sm text-[#5e6f8a]">
                  Add choices to select columns for this sheet.
                </p>
              </div>
              <button
                className="h-9 rounded-md border border-[#c9d2df] bg-white px-3 text-sm font-medium text-[#243247] hover:bg-[#eef3f8]"
                onClick={() => setIsSettingsOpen(false)}
                type="button"
              >
                Close
              </button>
            </div>

            <div className="max-h-[70vh] overflow-auto px-5 py-4">
              {selectColumns.length ? (
                <div className="space-y-5">
                  {selectColumns.map((column) => (
                    <section
                      className="border border-[#dde4ee] bg-[#f8fafc]"
                      key={column.key}
                    >
                      <div className="border-b border-[#dde4ee] px-4 py-3">
                        <h3 className="text-sm font-semibold text-[#172033]">
                          {column.label}
                        </h3>
                      </div>
                      <div className="px-4 py-3">
                        <div className="mb-3 grid gap-2">
                          {column.options?.length ? (
                            column.options.map((option) => {
                              const isActive = option.isActive !== false;

                              return (
                              <div
                                className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 ${
                                  isActive
                                    ? "border-[#c9d2df] bg-white"
                                    : "border-[#dde4ee] bg-[#eef3f8]"
                                }`}
                                key={option.id}
                              >
                                <div className="min-w-0">
                                  <span className="truncate text-sm font-medium text-[#41516a]">
                                    {option.label}
                                  </span>
                                  {!isActive ? (
                                    <span className="ml-2 rounded-sm bg-[#d8dee9] px-1.5 py-0.5 text-[11px] font-semibold uppercase text-[#5e6f8a]">
                                      Inactive
                                    </span>
                                  ) : null}
                                </div>
                                <button
                                  className={`h-7 rounded-md border bg-white px-2 text-xs font-semibold ${
                                    isActive
                                      ? "border-[#f0b4b4] text-[#b42318] hover:bg-[#fff1f1]"
                                      : "border-[#b7d5cb] text-[#1e5d51] hover:bg-[#edf7f4]"
                                  }`}
                                  onClick={() =>
                                    setSelectOptionActive(
                                      column.key,
                                      option.id,
                                      !isActive,
                                    )
                                  }
                                  type="button"
                                >
                                  {isActive ? "Deactivate" : "Restore"}
                                </button>
                              </div>
                              );
                            })
                          ) : (
                            <span className="text-sm text-[#6b788d]">
                              No options yet
                            </span>
                          )}
                        </div>

                        <form
                          className="flex gap-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            addSelectOption(column.key);
                          }}
                        >
                          <input
                            className="h-9 min-w-0 flex-1 rounded-md border border-[#c9d2df] bg-white px-3 text-sm text-[#172033] outline-2 outline-offset-[-2px] outline-transparent focus:outline-[#0f766e]"
                            onChange={(event) =>
                              setNewOptionLabels((currentLabels) => ({
                                ...currentLabels,
                                [column.key]: event.target.value,
                              }))
                            }
                            placeholder={`Add ${column.label.toLowerCase()} option`}
                            value={newOptionLabels[column.key] ?? ""}
                          />
                          <button
                            className="h-9 rounded-md bg-[#256f61] px-3 text-sm font-semibold text-white hover:bg-[#1e5d51]"
                            type="submit"
                          >
                            Add
                          </button>
                        </form>
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="border border-[#dde4ee] bg-[#f8fafc] px-4 py-5 text-sm text-[#5e6f8a]">
                  This sheet does not have any select columns.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
