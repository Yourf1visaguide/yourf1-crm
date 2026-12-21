"use client";

import { useState } from "react";
import {
  Calendar as CalendarIcon,
  ChevronDown,
} from "lucide-react";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import {
  subDays,
  startOfMonth,
  endOfMonth,
  subMonths,
} from "date-fns";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";

import {
  ALL_TIME_FROM,
  dateStringToLocalDate,
  formatDateRangeLabel,
  formatDateRangeValue,
  getOfficeToday,
  isAllTime,
  pickDay,
  resolveDateRange,
} from "@/lib/date-range";
import { defaultDateRangeKind, shouldShowDateFilter } from "@/lib/config/page-ui-config";

type DayRange = { from: Date; to: Date };

function DateFilter() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const showDateFilter = shouldShowDateFilter(pathname);
  // Some pages (Users) open on "All time" instead of the last 7 days.
  const fallback = defaultDateRangeKind(pathname);

  const [open, setOpen] = useState(false);

  const dateRange = resolveDateRange({
    from: params.get("from"),
    to: params.get("to"),
  }, fallback);

  const today = getOfficeToday();

  const initialRange: DayRange = {
    from: dateStringToLocalDate(
      dateRange.from,
    ),
    to: dateStringToLocalDate(
      dateRange.to,
    ),
  };

  // The dates being picked in the popover. Nothing changes on the page (or on the button) until
  // Apply, so the button always shows the dates the page really uses.
  const [selectedDate, setSelectedDate] =
    useState<DayRange>(
      initialRange,
    );
  // true after one day was clicked: the next click makes it a range.
  const [extending, setExtending] = useState(false);

  // The URL (or page) changed: show its range (render-time reset instead of an effect).
  const rangeKey = `${dateRange.from}|${dateRange.to}`;
  const [previousRangeKey, setPreviousRangeKey] = useState(rangeKey);
  if (rangeKey !== previousRangeKey) {
    setPreviousRangeKey(rangeKey);
    setSelectedDate(initialRange);
  }

  // Opening always starts from the applied dates (a cancelled pick is forgotten).
  function changeOpen(next: boolean) {
    if (next) {
      setSelectedDate(initialRange);
      setExtending(false);
    }
    setOpen(next);
  }

  function updateUrl({ from, to }: DayRange) {
    const searchParams =
      new URLSearchParams(
        params.toString(),
      );

    searchParams.set(
      "from",
      formatDateRangeValue(from),
    );

    searchParams.set(
      "to",
      formatDateRangeValue(to),
    );

    router.push(
      `${pathname}?${searchParams.toString()}`,
    );

    setOpen(false);
  }

  function selectPreset(
    from: Date,
    to: Date = today,
  ) {
    updateUrl({ from, to });
  }

  const allTime = isAllTime(dateRange);

  const dateLabel = formatDateRangeLabel(dateRange);

  const draftLabel = formatDateRangeLabel({
    from: formatDateRangeValue(selectedDate.from),
    to: formatDateRangeValue(selectedDate.to),
  });
  
      if (!showDateFilter) {
  return null;
}
  return (
    <Popover
      open={open}
      onOpenChange={changeOpen}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="secondary"
            className="flex items-center gap-3 border border-foreground/20 shadow-xs"
          >
            <CalendarIcon className="size-5" />

            <span>{dateLabel}</span>

            <ChevronDown className="size-5" />
          </Button>
        }
      />

      <PopoverContent
        align="end"
        className="w-auto border-border bg-popover p-3 text-popover-foreground"
      >
        <div className="grid grid-cols-2 gap-2 pb-3 sm:grid-cols-3">
          {/* Everything since the CRM started, up to today. */}
          <Button
            variant={allTime ? "default" : "outline"}
            size="sm"
            onClick={() =>
              selectPreset(
                dateStringToLocalDate(ALL_TIME_FROM),
                today,
              )
            }
          >
            All time
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              selectPreset(today, today)
            }
          >
            Today
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const yesterday = subDays(
                today,
                1,
              );

              selectPreset(
                yesterday,
                yesterday,
              );
            }}
          >
            Yesterday
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              selectPreset(
                subDays(today, 6),
                today,
              )
            }
          >
            Last 7 days
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              selectPreset(
                subDays(
                  today,
                  30,
                ),
                today,
              )
            }
          >
            Last 30 days
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              selectPreset(
                startOfMonth(today),
                today,
              )
            }
          >
            This month
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const lastMonth =
                subMonths(today, 1);

              selectPreset(
                startOfMonth(
                  lastMonth,
                ),
                endOfMonth(
                  lastMonth,
                ),
              );
            }}
          >
            Last month
          </Button>
        </div>

        <Calendar
          mode="range"
          selected={selectedDate}
          onSelect={(_range, day) => {
            setSelectedDate(
              pickDay(selectedDate, day, extending),
            );
            setExtending(!extending);
          }}
          numberOfMonths={2}
        />

        <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <p className="text-sm sm:mr-auto" aria-live="polite">
            <span className="font-medium">{draftLabel}</span>
            {extending && (
              <span className="text-muted-foreground"> · click another day for a range</span>
            )}
          </p>
          <Button
            variant="outline"
            onClick={() =>
              setOpen(false)
            }
          >
            Cancel
          </Button>

          <Button
            onClick={() =>
              updateUrl(selectedDate)
            }
          >
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default DateFilter;