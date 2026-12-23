/** Vault colors, by the name stored in the vault. */
export const VAULT_COLORS: Record<string, string> = {
  blue: "#0572ec",
  purple: "#7c4dff",
  pink: "#e0457b",
  red: "#d9362b",
  orange: "#e0701a",
  green: "#16884a",
  teal: "#0b8494",
  gray: "#69707f",
};

export const vaultColor = (name: string) => VAULT_COLORS[name] ?? VAULT_COLORS.blue;
