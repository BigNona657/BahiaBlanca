"use client";

import { useState, useTransition } from "react";
import { saveStoreHours, type StoreHoursConfig } from "@/lib/actions/settings";

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

export default function StoreHoursForm({ initial }: { initial: StoreHoursConfig }) {
  const [config, setConfig] = useState<StoreHoursConfig>(initial);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  function toggleDay(i: number) {
    setConfig((prev) =>
      prev.map((d, idx) =>
        idx !== i ? d : { ...d, open: !d.open, ranges: d.open ? d.ranges : (d.ranges.length ? d.ranges : [{ from: "10:00", to: "14:30" }]) }
      )
    );
  }

  function updateRange(dayIdx: number, rangeIdx: number, field: "from" | "to", value: string) {
    setConfig((prev) =>
      prev.map((d, i) =>
        i !== dayIdx ? d : {
          ...d,
          ranges: d.ranges.map((r, j) => j !== rangeIdx ? r : { ...r, [field]: value }),
        }
      )
    );
  }

  function addRange(dayIdx: number) {
    setConfig((prev) =>
      prev.map((d, i) =>
        i !== dayIdx ? d : { ...d, ranges: [...d.ranges, { from: "19:00", to: "23:30" }] }
      )
    );
  }

  function removeRange(dayIdx: number, rangeIdx: number) {
    setConfig((prev) =>
      prev.map((d, i) =>
        i !== dayIdx ? d : { ...d, ranges: d.ranges.filter((_, j) => j !== rangeIdx) }
      )
    );
  }

  function handleSave() {
    startTransition(async () => {
      const res = await saveStoreHours(config);
      if (res.success) { setSaved(true); setTimeout(() => setSaved(false), 2500); }
    });
  }

  return (
    <div className="space-y-3">
      {config.map((day, i) => (
        <div key={i} className="border border-gray-100 rounded-2xl p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-gray-700">{DAY_NAMES[i]}</span>
            <button
              onClick={() => toggleDay(i)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                day.open ? "bg-brand-500" : "bg-gray-200"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  day.open ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {day.open && (
            <div className="space-y-2 mt-2">
              {day.ranges.map((range, j) => (
                <div key={j} className="flex items-center gap-2">
                  <input
                    type="time"
                    value={range.from}
                    onChange={(e) => updateRange(i, j, "from", e.target.value)}
                    className="flex-1 border border-gray-200 rounded-xl px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:border-brand-400"
                  />
                  <span className="text-xs text-gray-400">a</span>
                  <input
                    type="time"
                    value={range.to}
                    onChange={(e) => updateRange(i, j, "to", e.target.value)}
                    className="flex-1 border border-gray-200 rounded-xl px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:border-brand-400"
                  />
                  {day.ranges.length > 1 && (
                    <button
                      onClick={() => removeRange(i, j)}
                      className="text-gray-300 hover:text-red-400 transition text-lg leading-none"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              {day.ranges.length < 3 && (
                <button
                  onClick={() => addRange(i)}
                  className="text-xs text-brand-500 hover:underline"
                >
                  + Agregar franja horaria
                </button>
              )}
            </div>
          )}
        </div>
      ))}

      <button
        onClick={handleSave}
        disabled={isPending}
        className="w-full bg-brand-500 hover:bg-brand-600 text-white rounded-2xl py-2.5 text-sm font-semibold transition disabled:opacity-50"
      >
        {saved ? "✓ Guardado" : isPending ? "Guardando…" : "Guardar horarios"}
      </button>
    </div>
  );
}
