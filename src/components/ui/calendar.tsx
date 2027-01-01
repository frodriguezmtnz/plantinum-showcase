"use client"

import * as React from "react"
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react"
import { DayPicker } from "react-day-picker"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

export type CalendarProps = React.ComponentProps<typeof DayPicker>

const START_MONTH = new Date(2006, 0) // PS3 launch — no platinum can predate it

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  weekStartsOn = 1,
  captionLayout = "dropdown",
  navLayout = "around",
  autoFocus = true,
  ...props
}: CalendarProps) {
  // Months after the current one are never selectable (platinum dates cannot
  // be in the future), so navigation must stop here instead of letting the
  // calendar page into future months full of disabled days.
  const endMonth = new Date()
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      weekStartsOn={weekStartsOn}
      captionLayout={captionLayout}
      navLayout={navLayout}
      startMonth={START_MONTH}
      endMonth={endMonth}
      autoFocus={autoFocus}
      // A definite width keeps the shared popover from stretching on phones.
      className={cn("w-[19.5rem] max-w-[calc(100vw-2rem)] p-3", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        // The month is the positioning context for the nav buttons (DayPicker
        // places them around the caption when navLayout="around").
        month: "relative space-y-3",
        month_caption: "flex min-h-10 items-center justify-center px-1",
        dropdowns: "flex items-center justify-center gap-1",
        // DayPicker renders each dropdown as a native <select> PLUS an
        // aria-hidden label span with a chevron. The select is the
        // interactive layer, so hide it and let the label carry the styling —
        // showing both painted the text twice ("October October", "2026 2026").
        dropdown_root:
          "relative rounded-md outline-hidden hover:bg-accent focus-within:ring-2 focus-within:ring-ring",
        dropdown:
          "absolute inset-0 w-full appearance-none bg-popover text-popover-foreground opacity-0",
        months_dropdown: "",
        years_dropdown: "",
        caption_label:
          "pointer-events-none flex h-9 max-sm:h-11 items-center gap-1 rounded-md px-2 text-sm font-medium select-none",
        // Sit the arrows in the caption row (top), not across the day grid:
        // the caption is min-h-10, so top-0.5 centres the 36px button.
        button_previous: cn(
          buttonVariants({ variant: "outline" }),
          "absolute left-1 top-0.5 h-9 w-9 bg-transparent p-0 opacity-60 hover:opacity-100 max-sm:-top-0.5 max-sm:h-11 max-sm:w-11"
        ),
        button_next: cn(
          buttonVariants({ variant: "outline" }),
          "absolute right-1 top-0.5 h-9 w-9 bg-transparent p-0 opacity-60 hover:opacity-100 max-sm:-top-0.5 max-sm:h-11 max-sm:w-11"
        ),
        chevron: "h-4 w-4",
        // React Day Picker renders a real <table>; keep it a table (no flex
        // rows) and let fixed layout split the width evenly on any screen.
        month_grid: "w-full border-collapse table-fixed",
        weekdays: "",
        weekday:
          "h-9 text-[0.8rem] font-normal text-muted-foreground align-middle",
        week: "",
        day: "p-0 text-center align-middle text-sm",
        // The pill is painted on the button (not the cell) so its own text
        // color always wins over the ghost variant's `text-secondary-foreground`
        // — otherwise the number vanished on the selected cell (white on white).
        day_button: cn(
          buttonVariants({ variant: "ghost" }),
          "aspect-square w-full p-0 font-normal",
          "data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground",
          "data-[selected=true]:hover:bg-primary data-[selected=true]:hover:text-primary-foreground"
        ),
        selected: "rounded-full",
        today: "rounded-full bg-accent text-accent-foreground",
        outside: "text-muted-foreground opacity-50",
        disabled: "text-muted-foreground opacity-50",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        // DayPicker puts the selection/today flags on the <td>; copy them onto
        // the button so the Tailwind `data-*` variants above can do their job.
        DayButton: ({ day, modifiers, className, ...props }) => (
          <button
            type="button"
            data-day={day.isoDate}
            data-selected={modifiers.selected || undefined}
            data-today={modifiers.today || undefined}
            data-outside={modifiers.outside || undefined}
            className={className}
            {...props}
          />
        ),
        Chevron: ({ orientation, className, ...props }) => {
          const Icon =
            orientation === "up"
              ? ChevronUp
              : orientation === "down"
                ? ChevronDown
                : orientation === "left"
                  ? ChevronLeft
                  : ChevronRight;
          return <Icon className={cn("h-4 w-4", className)} {...props} />;
        },
      }}
      {...props}
    />
  )
}
Calendar.displayName = "Calendar"

export { Calendar }
