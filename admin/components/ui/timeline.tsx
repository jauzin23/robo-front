"use client"

import { createContext, useCallback, useContext, useState } from "react"
import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"

import { cn } from "@/lib/utils"

// Types
type TimelineContextValue = {
  activeStep: number
  setActiveStep: (step: number) => void
}

// Context
const TimelineContext = createContext<TimelineContextValue | undefined>(
  undefined
)

const useTimeline = () => {
  const context = useContext(TimelineContext)
  if (!context) {
    throw new Error("useTimeline must be used within a Timeline")
  }
  return context
}

// Components
interface TimelineProps extends useRender.ComponentProps<"div"> {
  defaultValue?: number
  value?: number
  onValueChange?: (value: number) => void
  orientation?: "horizontal" | "vertical" | "centered"
}

function Timeline({
  defaultValue = 1,
  value,
  onValueChange,
  orientation = "vertical",
  className,
  render,
  children,
  ...props
}: TimelineProps) {
  const [activeStep, setInternalStep] = useState(defaultValue)

  const setActiveStep = useCallback(
    (step: number) => {
      if (value === undefined) {
        setInternalStep(step)
      }
      onValueChange?.(step)
    },
    [value, onValueChange]
  )

  const currentStep = value ?? activeStep

  const defaultProps = {
    className: cn(
      "group/timeline relative flex data-[orientation=horizontal]:w-full data-[orientation=horizontal]:flex-row data-[orientation=vertical]:flex-col data-[orientation=centered]:flex-col data-[orientation=centered]:w-full",
      className
    ),
    "data-orientation": orientation,
    "data-slot": "timeline",
    children,
  }

  return (
    <TimelineContext.Provider
      value={{ activeStep: currentStep, setActiveStep }}
    >
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </TimelineContext.Provider>
  )
}

// TimelineContent
function TimelineContent({
  className,
  render,
  children,
  ...props
}: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("text-muted-foreground text-xs leading-relaxed", className),
    "data-slot": "timeline-content",
    children,
  }

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  })
}

// TimelineDate
type TimelineDateProps = useRender.ComponentProps<"time">

function TimelineDate({
  className,
  render,
  children,
  ...props
}: TimelineDateProps) {
  const defaultProps = {
    className: cn(
      "mb-1 block font-mono text-[11px] text-muted-foreground",
      className
    ),
    "data-slot": "timeline-date",
    children,
  }

  return useRender({
    defaultTagName: "time",
    render,
    props: mergeProps<"time">(defaultProps, props),
  })
}

// TimelineHeader
function TimelineHeader({
  className,
  render,
  children,
  ...props
}: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex flex-wrap items-baseline gap-2", className),
    "data-slot": "timeline-header",
    children,
  }

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  })
}

// TimelineIndicator
type TimelineIndicatorProps = useRender.ComponentProps<"div"> & {
  side?: "left" | "right" | "center"
}

function TimelineIndicator({
  className,
  children,
  render,
  side,
  ...props
}: TimelineIndicatorProps) {
  const defaultProps = {
    "aria-hidden": true,
    className: cn(
      "absolute size-4 rounded-full border-2 border-primary/40 bg-background transition-colors",
      // Horizontal
      "group-data-[orientation=horizontal]/timeline:-top-6 group-data-[orientation=horizontal]/timeline:-translate-y-1/2 group-data-[orientation=horizontal]/timeline:left-0",
      // Vertical standard
      "group-data-[orientation=vertical]/timeline:-left-6 group-data-[orientation=vertical]/timeline:-translate-x-1/2 group-data-[orientation=vertical]/timeline:top-1",
      // Centered: on mobile left-4, on desktop center (left-1/2)
      "group-data-[orientation=centered]/timeline:left-4 group-data-[orientation=centered]/timeline:-translate-x-1/2 group-data-[orientation=centered]/timeline:top-3 md:group-data-[orientation=centered]/timeline:left-1/2",
      "group-data-completed/timeline-item:border-primary group-data-completed/timeline-item:bg-primary/20",
      className
    ),
    "data-slot": "timeline-indicator",
    children,
  }

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  })
}

// TimelineItem
interface TimelineItemProps extends useRender.ComponentProps<"div"> {
  step: number
  side?: "left" | "right"
}

function TimelineItem({
  step,
  side,
  className,
  render,
  children,
  ...props
}: TimelineItemProps) {
  const { activeStep } = useTimeline()

  const defaultProps = {
    className: cn(
      "group/timeline-item relative flex flex-1 flex-col gap-1",
      // Vertical standard
      "group-data-[orientation=vertical]/timeline:ms-7 group-data-[orientation=vertical]/timeline:not-last:pb-6",
      // Horizontal standard
      "group-data-[orientation=horizontal]/timeline:mt-8 group-data-[orientation=horizontal]/timeline:not-last:pe-8",
      // Centered layout
      "group-data-[orientation=centered]/timeline:w-full group-data-[orientation=centered]/timeline:pl-10 group-data-[orientation=centered]/timeline:not-last:pb-8",
      side === "left" &&
        "md:group-data-[orientation=centered]/timeline:w-[calc(50%-1.75rem)] md:group-data-[orientation=centered]/timeline:self-start md:group-data-[orientation=centered]/timeline:pl-0 md:group-data-[orientation=centered]/timeline:pr-2 md:group-data-[orientation=centered]/timeline:items-end md:group-data-[orientation=centered]/timeline:text-right",
      side === "right" &&
        "md:group-data-[orientation=centered]/timeline:w-[calc(50%-1.75rem)] md:group-data-[orientation=centered]/timeline:self-end md:group-data-[orientation=centered]/timeline:ml-auto md:group-data-[orientation=centered]/timeline:pl-6",
      "has-[+[data-completed]]:**:data-[slot=timeline-separator]:bg-primary/40",
      className
    ),
    "data-completed": step <= activeStep || undefined,
    "data-side": side,
    "data-slot": "timeline-item",
    children,
  }

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  })
}

// TimelineSeparator
function TimelineSeparator({
  className,
  render,
  children,
  ...props
}: useRender.ComponentProps<"div">) {
  const defaultProps = {
    "aria-hidden": true,
    className: cn(
      "absolute self-start bg-border/80 group-last/timeline-item:hidden transition-colors",
      // Horizontal
      "group-data-[orientation=horizontal]/timeline:-top-6 group-data-[orientation=horizontal]/timeline:-translate-y-1/2 group-data-[orientation=horizontal]/timeline:h-0.5 group-data-[orientation=horizontal]/timeline:w-[calc(100%-0.8rem)] group-data-[orientation=horizontal]/timeline:translate-x-3.5",
      // Vertical
      "group-data-[orientation=vertical]/timeline:-left-6 group-data-[orientation=vertical]/timeline:-translate-x-1/2 group-data-[orientation=vertical]/timeline:w-0.5 group-data-[orientation=vertical]/timeline:h-[calc(100%-0.8rem)] group-data-[orientation=vertical]/timeline:translate-y-4",
      // Centered: mobile left-4, desktop center
      "group-data-[orientation=centered]/timeline:left-4 group-data-[orientation=centered]/timeline:-translate-x-1/2 group-data-[orientation=centered]/timeline:w-0.5 group-data-[orientation=centered]/timeline:h-full group-data-[orientation=centered]/timeline:translate-y-5 md:group-data-[orientation=centered]/timeline:left-1/2",
      className
    ),
    "data-slot": "timeline-separator",
    children,
  }

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  })
}

// TimelineTitle
function TimelineTitle({
  className,
  render,
  children,
  ...props
}: useRender.ComponentProps<"h3">) {
  const defaultProps = {
    className: cn("font-semibold text-sm text-foreground", className),
    "data-slot": "timeline-title",
    children,
  }

  return useRender({
    defaultTagName: "h3",
    render,
    props: mergeProps<"h3">(defaultProps, props),
  })
}

export {
  Timeline,
  TimelineContent,
  TimelineDate,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
  TimelineTitle,
}
