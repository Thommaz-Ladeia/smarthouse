import type { Driver } from './types';

export class DriverRegistry {
  private drivers = new Map<string, Driver>();

  register(driver: Driver): void {
    if (this.drivers.has(driver.type)) {
      throw new Error(`Driver já registrado: ${driver.type}`);
    }
    this.drivers.set(driver.type, driver);
  }

  get(type: string): Driver | undefined {
    return this.drivers.get(type);
  }

  list(): Driver[] {
    return [...this.drivers.values()];
  }
}
