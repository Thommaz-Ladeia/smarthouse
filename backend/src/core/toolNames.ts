/** Nome de ferramenta gerada: `<driverType com '-'→'_'>_<capability>`. */
export const toolName = (driverType: string, capability: string): string =>
  `${driverType.replace(/-/g, '_')}_${capability}`;
