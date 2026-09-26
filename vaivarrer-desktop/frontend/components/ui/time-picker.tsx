"use client";

import * as React from "react";
import { TimePicker as AntdTimePicker, ConfigProvider, theme } from "antd";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { cn } from "@/lib/utils";

dayjs.extend(customParseFormat);

export interface TimePickerProps {
  value?: string; // "HH:mm" in 24-hour format
  onChange?: (time: string) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
}

/**
 * Enterprise Ant Design TimePicker styled to match shadcn/ui.
 * Robust 2-column (HH:mm) picker with full keyboard, mouse and click support.
 */
export function TimePicker({
  value = "02:00",
  onChange,
  disabled = false,
  className,
  id,
}: TimePickerProps) {
  const dayjsValue = React.useMemo(() => {
    if (!value || !value.includes(":")) return dayjs("02:00", "HH:mm");
    return dayjs(value, "HH:mm");
  }, [value]);

  const handleChange = (time: dayjs.Dayjs | null, timeString: string | null) => {
    if (!time || !timeString) return;
    onChange?.(timeString);
  };

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorBgContainer: "var(--background)",
          colorBgElevated: "var(--popover)",
          colorBorder: "var(--border)",
          colorText: "var(--foreground)",
          colorTextPlaceholder: "var(--muted-foreground)",
          colorTextDescription: "var(--muted-foreground)",
          borderRadius: 6,
          controlHeight: 32,
          fontSize: 12,
          fontFamily: "var(--font-mono)",
        },
      }}
    >
      <div className={cn("w-full", className)}>
        <AntdTimePicker
          id={id}
          value={dayjsValue}
          onChange={handleChange}
          format="HH:mm"
          needConfirm={false}
          showNow={false}
          allowClear={false}
          disabled={disabled}
          className="w-full h-8 font-mono text-xs cursor-pointer border-border bg-background"
          popupClassName="vaivarrer-time-popup"
        />
      </div>
    </ConfigProvider>
  );
}
