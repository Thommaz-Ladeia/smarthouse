/** Espelho dos tipos do backend (backend/src/core/types.ts e core/executor.ts). */
export interface DeviceInstance {
  id: string;
  driverType: string;
  name: string;
  room?: string;
  tags?: string[];
  config: Record<string, unknown>;
  state: Record<string, unknown>;
  online: boolean;
  lastUpdated: string | null;
}

export interface JsonSchemaProperty {
  type?: string | string[];
  description?: string;
  enum?: Array<string | number>;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  default?: unknown;
  items?: JsonSchemaProperty;
  anyOf?: JsonSchemaProperty[];
}

export interface JsonObjectSchema {
  type?: string;
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
}

export interface ToolDescriptor {
  name: string;
  description: string;
  inputSchema: JsonObjectSchema;
  kind: 'action' | 'query';
  driverType?: string;
  capability?: string;
}

export interface CapabilityResult {
  success: boolean;
  message: string;
  state?: Record<string, unknown>;
  data?: unknown;
}

export interface DriverInfo {
  type: string;
  label: string;
  category: string;
  events: string[];
  canDiscover: boolean;
  configSchema: JsonObjectSchema;
  capabilities: ToolDescriptor[];
}

export interface DiscoveredDevice {
  externalId: string;
  driverType: string;
  name: string;
  config: Record<string, unknown>;
}

export interface AlertRecord {
  id: string;
  at: string;
  level: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  deviceId?: string;
  snapshotUrl?: string;
}

export interface NewDeviceInput {
  driverType: string;
  name: string;
  room?: string;
  tags?: string[];
  config: Record<string, unknown>;
}
