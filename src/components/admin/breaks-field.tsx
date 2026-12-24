"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldError, type FormResult } from "@/components/admin/form-utils";

export interface BreakLocal {
  startLocal: string;
  endLocal: string | null;
}

/** Editable list of breaks, submitted as paired breakStart / breakEnd fields. */
export function BreaksField({
  defaultBreaks = [],
  state,
}: {
  defaultBreaks?: BreakLocal[];
  state: FormResult | null;
}) {
  const [rows, setRows] = useState(() =>
    defaultBreaks.map((b, key) => ({ ...b, key }))
  );
  const [nextKey, setNextKey] = useState(defaultBreaks.length);

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">Breaks</legend>
      {rows.map((row, index) => (
        <div key={row.key} className="flex items-center gap-2">
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
            <Input
              name="breakStart"
              type="datetime-local"
              defaultValue={row.startLocal}
              aria-label={`Break ${index + 1} start`}
              className="min-w-0 px-2"
              required
            />
            <Input
              name="breakEnd"
              type="datetime-local"
              defaultValue={row.endLocal ?? ""}
              aria-label={`Break ${index + 1} end`}
              className="min-w-0 px-2"
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label={`Remove break ${index + 1}`}
            onClick={() => setRows(rows.filter((r) => r.key !== row.key))}
          >
            <X />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setRows([...rows, { key: nextKey, startLocal: "", endLocal: null }]);
          setNextKey(nextKey + 1);
        }}
      >
        <Plus />
        Add break
      </Button>
      <FieldError state={state} name="breaks" />
    </fieldset>
  );
}
