/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Liste déroulante de l'assistant au thème du launcher : le menu MUI est rendu dans un portail, hors du bloc des
 * réglages, il reprend donc le fond, le texte et la bordure du thème (comme `SelectSettings`).
 */

import { TextField, type TextFieldProps } from "@mui/material";

import { useTheme } from "../../../../../context/theme.context";

export default function ThemedSelect(props: Omit<TextFieldProps, "select">) {
  const { theme } = useTheme();
  return (
    <TextField
      {...props}
      select
      slotProps={{
        ...props.slotProps,
        select: {
          ...(typeof props.slotProps?.select === "object" ? props.slotProps.select : {}),
          MenuProps: {
            slotProps: {
              paper: {
                className: `${theme}-theme`,
                sx: { background: "var(--background)", border: "var(--color) 2px solid", borderRadius: "10px", boxShadow: "none", color: "var(--color)", maxHeight: 360 },
              },
            },
          },
        },
      }}
    />
  );
}

export { SelectItemSettings as Option } from "../../../component/select-settings/select-settings";
