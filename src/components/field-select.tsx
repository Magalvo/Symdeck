"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Stands for null inside the select: Radix refuses an item with an empty value. */
const NONE = "none";

export interface FieldOption<Value extends string | null> {
  value: Value;
  label: string;
}

/**
 * A form field's select, as wide as the field (WS-250 section 4). An option's value may be
 * null ("No team"). The field's own `<label htmlFor={id}>` names it.
 */
export function FieldSelect<Value extends string | null>({
  id,
  value,
  options,
  onChange,
  disabled = false,
  ...described
}: Readonly<{
  id: string;
  value: Value;
  options: readonly FieldOption<Value>[];
  onChange: (value: Value) => void;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string | undefined;
}>) {
  return (
    <Select
      value={value ?? NONE}
      disabled={disabled}
      onValueChange={(next) => {
        const chosen = options.find((option) => (option.value ?? NONE) === next);
        if (chosen !== undefined) onChange(chosen.value);
      }}
    >
      <SelectTrigger
        id={id}
        className="w-full min-w-0 *:data-[slot=select-value]:truncate"
        {...described}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-w-(--radix-select-content-available-width)">
        {options.map((option) => (
          <SelectItem key={option.value ?? NONE} value={option.value ?? NONE}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
