/**
 * Registro de drivers do smartfrank — o ÚNICO ponto do núcleo a editar para adicionar um driver.
 */
import type { Driver } from '../core/types';
import { exampleSwitch } from './example-switch';
import { tuyaLight } from './tuya-light';
import { tuyaCamera } from './tuya-camera';
import { lgWebos } from './lg-webos';
import { lgThinq } from './lg-thinq';

export function loadDrivers(env: NodeJS.ProcessEnv = process.env): Driver[] {
  const drivers: Driver[] = [tuyaLight, tuyaCamera, lgWebos, lgThinq];
  if (env.SMARTFRANK_EXAMPLE_DRIVER === '1') drivers.push(exampleSwitch);
  return drivers;
}
