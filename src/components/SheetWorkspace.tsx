"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  DataEntrySheet,
  defaultDataEntryColumns,
} from "@/components/DataEntrySheet";

type SheetFile = {
  id: string;
  name: string;
  createdAt: string;
};

const SHEET_FILES_KEY = "data-entry-sheet:files";

const defaultSheet: SheetFile = {
  id: "default-entry-sheet",
  name: "Data Entry Sheet",
  createdAt: "2026-06-04T00:00:00.000Z",
};

function createSheetId(name: string, existingSheets: SheetFile[]) {
  const baseId =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "sheet";
  let id = baseId;
  let index = 2;

  while (existingSheets.some((sheet) => sheet.id === id)) {
    id = `${baseId}-${index}`;
    index += 1;
  }

  return id;
}

function parseSheetFiles(value: string | null) {
  if (!value) {
    return null;
  }

  try {
    const parsedValue: unknown = JSON.parse(value);

    if (
      Array.isArray(parsedValue) &&
      parsedValue.every(
        (sheet) =>
          sheet &&
          typeof sheet === "object" &&
          !Array.isArray(sheet) &&
          "id" in sheet &&
          "name" in sheet &&
          "createdAt" in sheet &&
          typeof sheet.id === "string" &&
          typeof sheet.name === "string" &&
          typeof sheet.createdAt === "string",
      )
    ) {
      return parsedValue as SheetFile[];
    }
  } catch {
    return null;
  }

  return null;
}

export function SheetWorkspace() {
  const [sheets, setSheets] = useState<SheetFile[]>([defaultSheet]);
  const [activeSheetId, setActiveSheetId] = useState(defaultSheet.id);
  const [newSheetName, setNewSheetName] = useState("");

  useEffect(() => {
    const loadSheets = window.setTimeout(() => {
      const storedSheets = parseSheetFiles(
        window.localStorage.getItem(SHEET_FILES_KEY),
      );
      const nextSheets = storedSheets?.length ? storedSheets : [defaultSheet];

      setSheets(nextSheets);
      setActiveSheetId((currentActiveSheetId) =>
        nextSheets.some((sheet) => sheet.id === currentActiveSheetId)
          ? currentActiveSheetId
          : nextSheets[0].id,
      );
      window.localStorage.setItem(SHEET_FILES_KEY, JSON.stringify(nextSheets));
    }, 0);

    return () => window.clearTimeout(loadSheets);
  }, []);

  const activeSheet = useMemo(
    () => sheets.find((sheet) => sheet.id === activeSheetId) ?? sheets[0],
    [activeSheetId, sheets],
  );

  function saveSheets(nextSheets: SheetFile[]) {
    setSheets(nextSheets);
    window.localStorage.setItem(SHEET_FILES_KEY, JSON.stringify(nextSheets));
  }

  function createSheet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = newSheetName.trim();

    if (!name) {
      return;
    }

    const nextSheet: SheetFile = {
      id: createSheetId(name, sheets),
      name,
      createdAt: new Date().toISOString(),
    };
    const nextSheets = [...sheets, nextSheet];

    saveSheets(nextSheets);
    setActiveSheetId(nextSheet.id);
    setNewSheetName("");
  }

  return (
    <main className="flex min-h-screen bg-[#f5f7fb] text-[#172033]">
      <aside className="flex w-[280px] shrink-0 flex-col border-r border-[#d8dee9] bg-white">
        <div className="border-b border-[#dde4ee] px-4 py-4">
          <h1 className="text-lg font-semibold text-[#111827]">Sheets</h1>
        </div>

        <div className="flex-1 overflow-auto px-3 py-3">
          <div className="space-y-1">
            {sheets.map((sheet) => {
              const isActive = sheet.id === activeSheet.id;

              return (
                <button
                  className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ${
                    isActive
                      ? "bg-[#e6f2ef] font-semibold text-[#124f45]"
                      : "text-[#243247] hover:bg-[#eef3f8]"
                  }`}
                  key={sheet.id}
                  onClick={() => setActiveSheetId(sheet.id)}
                  type="button"
                >
                  <span className="truncate">{sheet.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form className="border-t border-[#dde4ee] p-3" onSubmit={createSheet}>
          <input
            className="mb-2 h-9 w-full rounded-md border border-[#c9d2df] bg-white px-3 text-sm text-[#172033] outline-2 outline-offset-[-2px] outline-transparent focus:outline-[#0f766e]"
            onChange={(event) => setNewSheetName(event.target.value)}
            placeholder="New sheet name"
            value={newSheetName}
          />
          <button
            className="h-9 w-full rounded-md bg-[#256f61] px-3 text-sm font-semibold text-white hover:bg-[#1e5d51]"
            type="submit"
          >
            Create Sheet
          </button>
        </form>
      </aside>

      <section className="min-w-0 flex-1">
        <DataEntrySheet
          columns={defaultDataEntryColumns}
          eyebrow="Fast entry workbook"
          key={activeSheet.id}
          storageKey={activeSheet.id}
          title={activeSheet.name}
        />
      </section>
    </main>
  );
}
