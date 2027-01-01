type PropSpec = {
  type?: string | readonly string[];
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
};

type ToolSchemaInput = {
  inputSchema: { properties?: Record<string, PropSpec>; required?: readonly string[] };
};

/**
 * Returns an error message naming the offending field, or null when args are valid.
 * Shared by the directory and catalog MCP surfaces so both validate identically.
 */
export function validateArgsAgainstSchema(
  tool: ToolSchemaInput,
  toolName: string,
  args: Record<string, unknown>
): string | null {
  const schema = tool.inputSchema as { properties?: Record<string, PropSpec>; required?: readonly string[] };
  const props = schema.properties ?? {};
  for (const key of Object.keys(args)) {
    if (!(key in props)) {
      const allowed = Object.keys(props);
      return 'Unknown argument "' + key + '" for ' + toolName + '. Allowed: ' + (allowed.length ? allowed.join(', ') : 'none') + '.';
    }
  }
  for (const key of schema.required ?? []) {
    if (args[key] === undefined || args[key] === null) return 'Missing required argument "' + key + '" for ' + toolName + '.';
  }
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined || value === null) continue;
    const spec = props[key];
    const types = Array.isArray(spec.type) ? spec.type : spec.type ? [spec.type] : [];
    if (types.includes('string')) {
      if (typeof value !== 'string') return 'Argument "' + key + '" must be a string.';
      if (spec.minLength !== undefined && value.trim().length < spec.minLength) return 'Argument "' + key + '" must not be empty.';
      if (spec.maxLength !== undefined && value.length > spec.maxLength) return 'Argument "' + key + '" must be at most ' + spec.maxLength + ' characters.';
      if (spec.enum && !spec.enum.includes(value)) return 'Argument "' + key + '" must be one of: ' + spec.enum.join(', ') + '.';
    } else if (types.includes('boolean')) {
      if (typeof value !== 'boolean') return 'Argument "' + key + '" must be a boolean.';
    } else if (types.includes('integer') || types.includes('number')) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'Argument "' + key + '" must be a number.';
      if (types.includes('integer') && !Number.isInteger(value)) return 'Argument "' + key + '" must be an integer.';
      if (spec.minimum !== undefined && value < spec.minimum) return 'Argument "' + key + '" must be at least ' + spec.minimum + '.';
      if (spec.maximum !== undefined && value > spec.maximum) return 'Argument "' + key + '" must be at most ' + spec.maximum + '.';
    }
  }
  return null;
}
