import { Link, useNavigate } from "react-router-dom";

import { TagChip } from "./TagChip";
import { TypeLabel } from "./TypeLabel";
import { formatDate } from "../lib/format";
import type { IndicatorSummary } from "../types";

interface IndicatorTableProps {
  items: IndicatorSummary[];
  dateField: "created_at" | "updated_at";
  onDelete?: (item: IndicatorSummary) => void;
}

export function IndicatorTable({ items, dateField, onDelete }: IndicatorTableProps) {
  const navigate = useNavigate();

  return (
    <div className="relative -mx-2 overflow-x-auto">
      <table className="min-w-full">
        <thead>
          <tr className="text-left text-xs text-subtle">
            <th className="px-2 pb-2 font-normal">Type</th>
            <th className="px-2 pb-2 font-normal">Value</th>
            <th className="px-2 pb-2 font-normal">Tags</th>
            <th className="px-2 pb-2 font-normal">{dateField === "created_at" ? "Added" : "Updated"}</th>
            {onDelete ? (
              <th className="px-2 pb-2">
                <span className="sr-only">Actions</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              onClick={() => navigate(`/indicators/${item.id}`)}
              className="cursor-pointer border-t border-lineSoft hover:bg-panelSoft"
            >
              <td className="px-2 py-2.5 align-top leading-5">
                <TypeLabel type={item.type} />
              </td>
              <td className="min-w-48 px-2 py-2.5 align-top">
                <Link
                  to={`/indicators/${item.id}`}
                  onClick={(event) => event.stopPropagation()}
                  className="block break-all font-mono text-sm leading-5 text-text hover:text-accent"
                >
                  {item.normalized_value}
                </Link>
                {item.note ? <p className="mt-0.5 line-clamp-1 break-all text-xs text-muted">{item.note}</p> : null}
              </td>
              <td className="px-2 py-2.5 align-top">
                <div className="flex flex-wrap gap-1">
                  {item.tags.map((tag) => (
                    <TagChip key={tag.id} name={tag.name} />
                  ))}
                </div>
              </td>
              <td className="whitespace-nowrap px-2 py-2.5 align-top text-xs leading-5 text-muted">
                {formatDate(item[dateField])}
              </td>
              {onDelete ? (
                <td className="px-2 py-2 align-top text-right">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDelete(item);
                    }}
                    aria-label={`Delete ${item.normalized_value}`}
                    className="btn-quiet-danger"
                  >
                    Delete
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
